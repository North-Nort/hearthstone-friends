import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import type { Card, CardKeyword } from './types'
import { ArrowLeft, Copy, RefreshCw, Shield, Swords, Users, Zap } from 'lucide-react'

type Unit = { instanceId: string; card: Card; attack: number; health: number; auraAttack?: number; auraHealth?: number; auraTargetId?: string; auraKeywords?: CardKeyword[]; baseKeywords?: CardKeyword[]; canAttack: boolean; canAttackHero: boolean; divineShield: boolean }
type ClassAssets = { id: string; class_name: string; portrait_path: string | null; hero_power_path: string | null; hero_power_name: string | null; hero_power_text: string | null }
type PlayerState = { id: string; name: string; health: number; armor?: number; mana: number; maxMana: number; hand: Card[]; board: Unit[]; heroPowerUsed: boolean }
type GameState = { players: [PlayerState, PlayerState]; decks: [Card[], Card[]]; turn: number; turnNumber: number; winner: number | null; discover?: { playerIndex: 0 | 1; options: Card[]; sourceCardName: string } | null; targeting?: { ownerIndex: 0 | 1; effect: NonNullable<Card['effects']>[number]; sourceCardName: string; phase?: 'transform_target' | 'transform_copy'; transformTargetId?: string } | null }

function hasKeyword(card: Card, keyword: string) { return (card.keywords ?? []).includes(keyword as never) }
function dealHeroDamage(player: PlayerState, amount: number) {
  const damage = Math.max(0, amount)
  const absorbed = Math.min(player.armor ?? 0, damage)
  player.armor = Math.max(0, (player.armor ?? 0) - absorbed)
  player.health = Math.max(0, player.health - (damage - absorbed))
}
function dealUnitDamage(unit: Unit, amount: number) {
  if (amount <= 0) return false
  if (unit.divineShield) { unit.divineShield = false; return false }
  unit.health -= amount
  return true
}
function countEffectCondition(state: GameState, ownerIndex: 0 | 1, condition: string | undefined) {
  const owner = state.players[ownerIndex]
  switch (condition) {
    case 'hand': return owner.hand.length
    case 'friendly_minions': return owner.board.length
    case 'deck': return state.decks[ownerIndex].length
    case 'all_minions': return state.players[0].board.length + state.players[1].board.length
    default: return 0
  }
}
function effectAmount(state: GameState, ownerIndex: 0 | 1, effect: NonNullable<Card['effects']>[number]) {
  const base = Number(effect.amount) || 0
  const perUnit = Number(effect.per_count) || 0
  return Math.max(0, base + countEffectCondition(state, ownerIndex, effect.count_condition) * perUnit)
}
function applyBuffToUnit(unit: Unit, effect: NonNullable<Card['effects']>[number], amount: number) {
  if (effect.buff_stat === 'attack' || effect.buff_stat === 'both') unit.attack += amount
  if (effect.buff_stat === 'health' || effect.buff_stat === 'both') unit.health += amount
  const granted = effect.buff_keywords ?? []
  unit.baseKeywords = [...new Set([...(unit.baseKeywords ?? unit.card.keywords ?? []), ...granted])]
  unit.card = { ...unit.card, keywords: [...new Set([...(unit.card.keywords ?? []), ...granted])] }
  if (granted.includes('divine_shield')) unit.divineShield = true
  if (granted.includes('charge')) { unit.canAttack = true; unit.canAttackHero = false }
}
function effectiveManaCost(card: Card, state: GameState, ownerIndex: 0 | 1) {
  const condition = card.mana_discount_condition
  const owner = state.players[ownerIndex]
  const count = condition === 'hand' ? owner.hand.length
    : condition === 'friendly_minions' ? owner.board.length
    : condition === 'deck' ? state.decks[ownerIndex].length
    : condition === 'all_minions' ? state.players[0].board.length + state.players[1].board.length : 0
  return Math.max(0, card.mana - count * Math.max(0, Number(card.mana_discount_per_count) || 0))
}
function refreshAuras(state: GameState) {
  state.players.forEach((owner, ownerIndex) => {
    const nextAura = new Map<string, { attack: number; health: number; keywords: CardKeyword[] }>()
    owner.board.forEach(source => {
      for (const effect of source.card.effects ?? []) {
        if (effect.action !== 'buff' || effect.mode !== 'aura') continue
        const amount = effectAmount(state, ownerIndex as 0 | 1, effect)
        owner.board.forEach(target => {
          if (effect.target === 'all_minions' ? false : effect.target === 'selected_minion' ? target.instanceId !== source.auraTargetId : target.instanceId !== source.instanceId) return
          const current = nextAura.get(target.instanceId) ?? { attack: 0, health: 0, keywords: [] }
          if (effect.buff_stat === 'attack' || effect.buff_stat === 'both') current.attack += amount
          if (effect.buff_stat === 'health' || effect.buff_stat === 'both') current.health += amount
          current.keywords.push(...(effect.buff_keywords || []))
          nextAura.set(target.instanceId, current)
        })
      }
    })
    owner.board.forEach(unit => {
      const aura = nextAura.get(unit.instanceId) ?? { attack: 0, health: 0, keywords: [] }
      const oldAttack = unit.auraAttack ?? 0
      const oldHealth = unit.auraHealth ?? 0
      unit.attack += aura.attack - oldAttack
      unit.health = Math.max(1, unit.health + aura.health - oldHealth)
      unit.auraAttack = aura.attack
      unit.auraHealth = aura.health
      const baseKeywords = unit.baseKeywords ?? unit.card.keywords ?? []
      const previousAuraKeywords = unit.auraKeywords ?? []
      unit.baseKeywords = [...baseKeywords]
      unit.auraKeywords = [...new Set(aura.keywords)]
      unit.card = { ...unit.card, keywords: [...new Set([...baseKeywords, ...aura.keywords])] }
      if (aura.keywords.includes('divine_shield')) unit.divineShield = true
      else if (previousAuraKeywords.includes('divine_shield')) unit.divineShield = baseKeywords.includes('divine_shield')
    })
  })
}
function resolveCardEffects(state: GameState, ownerIndex: 0 | 1, card: Card, trigger: 'on_play' | 'on_damage' | 'deathrattle', sourceInstanceId?: string) {
  const effects = card.effects ?? []
  for (const effect of effects) {
    if (effect.trigger !== trigger) continue
    const owner = state.players[ownerIndex]
    if (effect.action === 'buff') {
      const amount = effectAmount(state, ownerIndex, effect)
      const mode = effect.mode ?? 'battlecry'
      if (mode === 'aura') continue
      if (effect.target === 'all_minions') {
        for (const unit of owner.board) applyBuffToUnit(unit, effect, amount)
      } else if (effect.target === 'selected_minion') {
        if (owner.board.length > 0) state.targeting = { ownerIndex, effect, sourceCardName: card.name }
      } else {
        // New cards use "self"; legacy cards used "friendly_hero" for this same option.
        const source = sourceInstanceId
          ? owner.board.find(unit => unit.instanceId === sourceInstanceId)
          : [...owner.board].reverse().find(unit => unit.card.id === card.id)
        if (source) applyBuffToUnit(source, effect, amount)
      }
      continue
    }
    if (effect.action === 'transform_minion') {
      const boardCount = state.players.reduce((total, player) => total + player.board.length, 0)
      if (boardCount >= 2) state.targeting = { ownerIndex, effect, sourceCardName: card.name, phase: 'transform_target' }
      continue
    }
    if (effect.action === 'return_friendly_minion') {
      if (owner.board.length > 0) state.targeting = { ownerIndex, effect, sourceCardName: card.name }
      continue
    }
    if (effect.action === 'gain_armor') {
      owner.armor = (owner.armor ?? 0) + effectAmount(state, ownerIndex, effect)
      continue
    }
    if (effect.action === 'draw_card') {
      const drawType = effect.draw_type || 'any'
      const drawFor = (playerIndex: 0 | 1) => {
        const deck = state.decks[playerIndex]
        const perCount = effect.count_condition === 'all_minions' ? state.players[0].board.length + state.players[1].board.length : effect.count_condition === 'friendly_minions' ? state.players[playerIndex].board.length : 0
        const baseCount = effect.draw_count == null ? 1 : Math.max(0, Math.floor(Number(effect.draw_count) || 0))
        const count = Math.max(0, Math.min(10, baseCount + perCount * Math.max(0, Number(effect.draw_per_count) || 0)))
        for (let draw = 0; draw < count; draw++) {
          const eligible = drawType === 'any' ? deck.map((_, index) => index) : deck.map((candidate, index) => ({ candidate, index })).filter(item => item.candidate.card_type === (drawType === 'minion' ? 'Существо' : 'Заклинание')).map(item => item.index)
          if (!eligible.length) break
          const pickedIndex = eligible[Math.floor(Math.random() * eligible.length)]
          const [drawn] = deck.splice(pickedIndex, 1)
          if (drawn) state.players[playerIndex].hand.push(drawn)
        }
      }
      const enemyIndex: 0 | 1 = ownerIndex === 0 ? 1 : 0
      if (effect.draw_target === 'opponent' || effect.draw_target === 'both') drawFor(enemyIndex)
      if (effect.draw_target !== 'opponent') drawFor(ownerIndex)
      continue
    }
    if (effect.action !== 'deal_damage') continue
    const enemyIndex: 0 | 1 = ownerIndex === 0 ? 1 : 0
    const enemy = state.players[enemyIndex]
    const amount = effectAmount(state, ownerIndex, effect)
    if (effect.target === 'enemy_hero') dealHeroDamage(enemy, amount)
    else if (effect.target === 'friendly_hero') dealHeroDamage(state.players[ownerIndex], amount)
    else if (effect.target === 'all_enemies' || effect.target === 'all_enemy_minions') {
      if (effect.target === 'all_enemies') dealHeroDamage(enemy, amount)
      enemy.board.forEach(unit => { if (dealUnitDamage(unit, amount) && unit.health <= 0) resolveCardEffects(state, enemyIndex, unit.card, 'deathrattle') })
      enemy.board = enemy.board.filter(unit => unit.health > 0)
    } else if (effect.target === 'all_minions') {
      state.players.forEach((player, index) => { const playerIndex = index as 0 | 1; player.board.forEach(unit => { if (dealUnitDamage(unit, amount) && unit.health <= 0) resolveCardEffects(state, playerIndex, unit.card, 'deathrattle') }); player.board = player.board.filter(unit => unit.health > 0) })
    } else if (effect.target === 'random_enemy') {
      const targets = [...enemy.board.map(unit => ({ unit })), ...(enemy.health > 0 ? [{ hero: true as const }] : [])]
      const picked = targets[Math.floor(Math.random() * targets.length)]
      if (picked && 'unit' in picked) { if (dealUnitDamage(picked.unit, amount) && picked.unit.health <= 0) resolveCardEffects(state, enemyIndex, picked.unit.card, 'deathrattle'); enemy.board = enemy.board.filter(unit => unit.health > 0) }
      else if (picked) dealHeroDamage(enemy, amount)
    } else if (effect.target === 'selected_enemy' || effect.target === 'selected_minion') {
      state.targeting = { ownerIndex, effect, sourceCardName: card.name }
    }
  }
}
type Room = { id: string; room_code: string; player1_id: string; player2_id: string | null; player1_name: string; player2_name: string | null; player1_deck: string[] | null; player2_deck: string[] | null; status: string; game_state: GameState | null }

function playerId() {
  const key = 'card-game-player-id'
  let id = localStorage.getItem(key)
  if (!id) { id = crypto.randomUUID(); localStorage.setItem(key, id) }
  return id
}
function shuffle<T,>(items: T[]) {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}
function makeInitialState(ids: [string, string], names: [string, string], chosenDecks: [Card[], Card[]]): GameState {
  const decks: [Card[], Card[]] = [shuffle(chosenDecks[0]), shuffle(chosenDecks[1])]
  const makePlayer = (i: 0 | 1): PlayerState => ({
    id: ids[i], name: names[i], health: 30, armor: 0, mana: 1, maxMana: 1,
    hand: decks[i].splice(0, 3), board: [], heroPowerUsed: false
  })
  const players: [PlayerState, PlayerState] = [makePlayer(0), makePlayer(1)]
  return { players, decks: [decks[0], decks[1]], turn: 0, turnNumber: 1, winner: null, discover: null }
}
function code() { return Math.random().toString(36).slice(2, 8).toUpperCase() }
function cardImageUrl(path: string | null) { return path && supabase ? supabase.storage.from('card-art').getPublicUrl(path).data.publicUrl : '' }
function assetUrl(path: string | null | undefined) { return path && supabase ? supabase.storage.from('card-art').getPublicUrl(path).data.publicUrl : '' }

export default function Game({ cards, selectedDeck, onBack }: { cards: Card[]; selectedDeck: Card[]; onBack: () => void }) {
  const [me] = useState(playerId)
  const [room, setRoom] = useState<Room | null>(null)
  const [game, setGame] = useState<GameState | null>(null)
  const [roomCode, setRoomCode] = useState('')
  const [name, setName] = useState(localStorage.getItem('card-game-player-name') || 'Игрок')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [classAssets, setClassAssets] = useState<ClassAssets[]>([])

  useEffect(() => {
    if (!supabase) return
    let active = true
    supabase.from('class_assets').select('id,class_name,portrait_path,hero_power_path,hero_power_name,hero_power_text')
      .then(({ data }) => { if (active && data) setClassAssets(data as ClassAssets[]) })
    return () => { active = false }
  }, [])

  const myIndex = room ? (room.player1_id === me ? 0 : room.player2_id === me ? 1 : -1) : -1
  const myPlayerIndex: 0 | 1 = myIndex === 1 ? 1 : 0
  const opponentIndex: 0 | 1 = myIndex === 0 ? 1 : 0
  const isMyTurn = !!game && game.turn === myIndex && game.winner === null
  const mine = game && myIndex >= 0 ? game.players[myPlayerIndex] : null
  const opponent = game && myIndex >= 0 ? game.players[opponentIndex] : null
  const myDeckIds = myIndex === 0 ? room?.player1_deck : room?.player2_deck
  const opponentDeckIds = myIndex === 0 ? room?.player2_deck : room?.player1_deck
  const classNameForDeck = (ids: string[] | null | undefined) => cards.find(card => ids?.includes(card.id))?.card_class || 'Самый обычный класс'
  const myClassName = classNameForDeck(myDeckIds)
  const opponentClassName = classNameForDeck(opponentDeckIds)
  const myClassAssets = classAssets.find(item => item.class_name === myClassName)
  const opponentClassAssets = classAssets.find(item => item.class_name === opponentClassName)

  useEffect(() => {
    if (!room?.id || !supabase) return
    const channel = supabase.channel(`room-${room.id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'game_rooms', filter: `id=eq.${room.id}` }, payload => {
        const updated = payload.new as Room
        setRoom(updated)
        if (updated.game_state) setGame(updated.game_state)
      }).subscribe()
    return () => { void supabase?.removeChannel(channel) }
  }, [room?.id])

  async function createRoom() {
    if (!supabase) return
    if (selectedDeck.length !== 30) { setMessage('Перед созданием комнаты собери колоду ровно из 30 карт во вкладке «Колоды».'); return }
    setBusy(true); setMessage('')
    const roomCode = code()
    localStorage.setItem('card-game-player-name', name.trim() || 'Игрок')
    const { data, error } = await supabase.from('game_rooms').insert({
      room_code: roomCode, player1_id: me, player2_id: null, player1_name: name.trim() || 'Игрок 1', player2_name: null, player1_deck: selectedDeck.map(c => c.id), player2_deck: [], status: 'waiting', game_state: null
    }).select('*').single()
    if (error) setMessage(error.message)
    else { setRoom(data as Room); setRoomCode(roomCode); setGame(null) }
    setBusy(false)
  }

  async function joinRoom() {
    if (!supabase) return
    const wanted = roomCode.trim().toUpperCase()
    if (!wanted) { setMessage('Введи код комнаты.'); return }
    setBusy(true); setMessage('')
    const { data: found, error: findError } = await supabase.from('game_rooms').select('*').eq('room_code', wanted).eq('status', 'waiting').maybeSingle()
    if (findError || !found) { setMessage(findError?.message || 'Комната не найдена или матч уже начался.'); setBusy(false); return }
    const current = found as Room
    if (current.player1_id === me) { setMessage('Ты уже создатель этой комнаты. Открой её на другом устройстве для второго игрока.'); setRoom(current); setBusy(false); return }
    if (selectedDeck.length !== 30) { setMessage('Перед входом в комнату собери колоду ровно из 30 карт во вкладке «Колоды».'); setBusy(false); return }
    const firstDeck = (current.player1_deck || []).map(id => cards.find(c => c.id === id)).filter((c): c is Card => !!c)
    if (firstDeck.length !== 30) { setMessage('Колода создателя комнаты неполная или содержит удалённые карты. Попроси его пересоздать комнату.'); setBusy(false); return }
    const state = makeInitialState([current.player1_id, me], [current.player1_name || 'Игрок 1', name.trim() || 'Игрок 2'], [firstDeck, selectedDeck])
    const { data, error } = await supabase.from('game_rooms').update({
      player2_id: me, player2_name: name.trim() || 'Игрок 2', player2_deck: selectedDeck.map(c => c.id), status: 'playing', game_state: state
    }).eq('id', current.id).is('player2_id', null).select('*').maybeSingle()
    if (error || !data) setMessage(error?.message || 'В комнату уже вошёл другой игрок. Попробуй другой код.')
    else { setRoom(data as Room); setGame(state); localStorage.setItem('card-game-player-name', name.trim() || 'Игрок 2') }
    setBusy(false)
  }

  async function publish(next: GameState) {
    if (!supabase || !room) return
    setGame(next)
    const { error } = await supabase.from('game_rooms').update({ game_state: next }).eq('id', room.id)
    if (error) setMessage(`Не удалось сохранить ход: ${error.message}`)
  }

  async function playCard(card: Card) {
    if (!game || !mine || !isMyTurn || !room || game.discover || game.targeting) return
    const manaCost = effectiveManaCost(card, game, myPlayerIndex)
    if (manaCost > mine.mana) { setMessage('Недостаточно маны.'); return }
    const next = structuredClone(game)
    const player = next.players[myPlayerIndex]
    const index = player.hand.findIndex(c => c.id === card.id)
    if (index < 0) return
    player.hand.splice(index, 1)
    player.mana -= manaCost
    let summonedInstanceId: string | undefined
    if (card.card_type === 'Существо') {
      if (player.board.length >= 7) { setMessage('На поле может быть не больше 7 существ.'); return }
      summonedInstanceId = crypto.randomUUID()
      player.board.push({ instanceId: summonedInstanceId, card: { ...card }, baseKeywords: [...(card.keywords || [])], attack: card.current_attack ?? card.attack, health: card.current_health ?? card.health, canAttack: hasKeyword(card, 'charge'), canAttackHero: false, divineShield: hasKeyword(card, 'divine_shield') })
    } else if (!(card.effects ?? []).some(effect => effect.trigger === 'on_play')) {
      dealHeroDamage(next.players[opponentIndex], Math.max(1, card.attack || 2))
    }
    setMessage('')
    resolveCardEffects(next, myPlayerIndex, card, 'on_play', summonedInstanceId)
    refreshAuras(next)
    const discoverEffect = (card.effects ?? []).find(effect => effect.trigger === 'on_play' && effect.action === 'discover_card')
    if (discoverEffect) {
      const className = card.card_class || 'Самый обычный класс'
      const pool = shuffle(cards.filter(candidate => candidate.card_type === 'Существо' && candidate.card_class === className && candidate.id !== card.id))
      const options = pool.slice(0, 3)
      if (options.length) next.discover = { playerIndex: myPlayerIndex, options, sourceCardName: card.name }
      else setMessage('Для раскопки пока нет доступных существ этого класса.')
    }
    if (next.players[opponentIndex].health <= 0) next.winner = myIndex
    refreshAuras(next)
    await publish(next)
  }

  async function attack(target: 'hero' | string, attackerId: string) {
    if (!game || !isMyTurn || game.discover || game.targeting) return
    const next = structuredClone(game)
    const attacker = next.players[myPlayerIndex].board.find(u => u.instanceId === attackerId)
    if (!attacker || !attacker.canAttack) return
    const enemyBoard = next.players[opponentIndex].board
    const taunts = enemyBoard.filter(unit => hasKeyword(unit.card, 'taunt'))
    if (taunts.length && (target === 'hero' || !taunts.some(unit => unit.instanceId === target))) {
      setMessage('Сначала нужно атаковать существо с Провокацией.')
      return
    }
    if (target === 'hero' && !attacker.canAttackHero) { setMessage('Это существо пока может атаковать только других существ.'); return }
    attacker.canAttack = false
    if (target === 'hero') {
      dealHeroDamage(next.players[opponentIndex], attacker.card.attack)
    } else {
      const defender = next.players[opponentIndex].board.find(u => u.instanceId === target)
      if (!defender) return
      const defenderDamaged = dealUnitDamage(defender, attacker.attack)
      const attackerDamaged = dealUnitDamage(attacker, defender.attack)
      if (defenderDamaged) resolveCardEffects(next, opponentIndex, defender.card, 'on_damage')
      if (attackerDamaged) resolveCardEffects(next, myPlayerIndex, attacker.card, 'on_damage')
      if (defender.health <= 0) resolveCardEffects(next, opponentIndex, defender.card, 'deathrattle')
      if (attacker.health <= 0) resolveCardEffects(next, myPlayerIndex, attacker.card, 'deathrattle')
      next.players[opponentIndex].board = next.players[opponentIndex].board.filter(u => u.health > 0)
      next.players[myPlayerIndex].board = next.players[myPlayerIndex].board.filter(u => u.health > 0)
    }
    if (next.players[opponentIndex].health <= 0) next.winner = myIndex
    setSelected(null)
    refreshAuras(next)
    await publish(next)
  }

  async function chooseDiscoveredCard(cardId: string) {
    if (!game?.discover || game.discover.playerIndex !== myPlayerIndex || !isMyTurn) return
    const next = structuredClone(game)
    const discovery = next.discover
    if (!discovery) return
    const chosen = discovery.options.find(card => card.id === cardId)
    if (!chosen) return
    next.players[myPlayerIndex].hand.push(chosen)
    next.discover = null
    refreshAuras(next)
    setMessage('')
    await publish(next)
  }

  async function chooseEffectTarget(target: 'hero' | string) {
    if (!game?.targeting || game.targeting.ownerIndex !== myPlayerIndex) return
    const next = structuredClone(game)
    const pending = next.targeting
    if (!pending) return
    const enemyIndex: 0 | 1 = pending.ownerIndex === 0 ? 1 : 0
    const amount = pending.effect.action === 'buff' || pending.effect.action === 'gain_armor' || pending.effect.action === 'deal_damage' ? effectAmount(next, pending.ownerIndex, pending.effect) : Number(pending.effect.amount) || 0
    if (pending.effect.action === 'transform_minion') {
      const [side, instanceId] = target.split(':')
      const targetIndex = Number(side) as 0 | 1
      const chosenUnit = next.players[targetIndex].board.find(item => item.instanceId === instanceId)
      if (!chosenUnit) return
      if (pending.phase !== 'transform_copy') {
        pending.phase = 'transform_copy'
        pending.transformTargetId = target
        await publish(next)
        return
      }
      if (target === pending.transformTargetId) return
      const [copySide, copyId] = (pending.transformTargetId || '').split(':')
      const transformedIndex = Number(copySide) as 0 | 1
      const transformed = next.players[transformedIndex].board.find(item => item.instanceId === copyId)
      if (!transformed) return
      transformed.card = { ...chosenUnit.card, current_attack: undefined, current_health: undefined }
      transformed.attack = chosenUnit.attack
      transformed.health = chosenUnit.health
      transformed.baseKeywords = [...(chosenUnit.baseKeywords ?? chosenUnit.card.keywords ?? [])]
      transformed.auraAttack = 0
      transformed.auraHealth = 0
      transformed.auraKeywords = []
      transformed.auraTargetId = undefined
      transformed.canAttack = chosenUnit.canAttack
      transformed.canAttackHero = chosenUnit.canAttackHero
      transformed.divineShield = chosenUnit.divineShield
    } else if (pending.effect.action === 'buff') {
      const [side, instanceId] = target.split(':')
      const targetIndex = Number(side) as 0 | 1
      if (targetIndex !== pending.ownerIndex) return
      const unit = next.players[pending.ownerIndex].board.find(item => item.instanceId === instanceId)
      if (!unit) return
      if (pending.effect.mode === 'aura') {
        const source = [...next.players[pending.ownerIndex].board].reverse().find(item => item.card.name === pending.sourceCardName)
        if (!source) return
        source.auraTargetId = instanceId
      } else { if (pending.effect.buff_stat === 'attack' || pending.effect.buff_stat === 'both') unit.attack += amount; if (pending.effect.buff_stat === 'health' || pending.effect.buff_stat === 'both') unit.health += amount; unit.card = { ...unit.card, keywords: [...new Set([...(unit.card.keywords || []), ...(pending.effect.buff_keywords || [])])] }; if ((pending.effect.buff_keywords || []).includes('divine_shield')) unit.divineShield = true; if ((pending.effect.buff_keywords || []).includes('charge')) { unit.canAttack = true; unit.canAttackHero = false } }
    } else if (pending.effect.action === 'return_friendly_minion') {
      const [side, instanceId] = target.split(':')
      const targetIndex = Number(side) as 0 | 1
      if (targetIndex !== pending.ownerIndex) return
      const owner = next.players[pending.ownerIndex]
      const unitIndex = owner.board.findIndex(item => item.instanceId === instanceId)
      if (unitIndex < 0) return
      const [unit] = owner.board.splice(unitIndex, 1)
      owner.hand.push({ ...unit.card, current_attack: unit.attack, current_health: unit.health })
    } else if (target === 'hero') dealHeroDamage(next.players[enemyIndex], amount)
    else {
      const [side, instanceId] = target.split(':')
      const targetIndex = Number(side) as 0 | 1
      const unit = next.players[targetIndex].board.find(item => item.instanceId === instanceId)
      if (!unit) return
      if (dealUnitDamage(unit, amount) && unit.health <= 0) resolveCardEffects(next, targetIndex, unit.card, 'deathrattle')
      next.players[targetIndex].board = next.players[targetIndex].board.filter(item => item.health > 0)
    }
    next.targeting = null
    refreshAuras(next)
    if (next.players[enemyIndex].health <= 0) next.winner = pending.ownerIndex
    await publish(next)
  }

  async function useHeroPower() {
    if (!game || !mine || !isMyTurn || !room || game.discover || game.targeting) return
    if (mine.heroPowerUsed) { setMessage('Сила героя уже использована в этом ходу.'); return }
    if (mine.mana < 3) { setMessage('Для силы героя нужно 3 маны.'); return }
    const next = structuredClone(game)
    const player = next.players[myPlayerIndex]
    player.mana -= 3
    player.heroPowerUsed = true
    dealHeroDamage(next.players[opponentIndex], 2)
    if (next.players[opponentIndex].health <= 0) next.winner = myIndex
    setMessage('')
    await publish(next)
  }

  async function endTurn() {
    if (!game || !isMyTurn || game.discover || game.targeting) return
    const next = structuredClone(game)
    const nextIndex = opponentIndex
    const p = next.players[nextIndex]
    p.maxMana = Math.min(10, Math.ceil((next.turnNumber + 1) / 2))
    p.mana = p.maxMana
    p.heroPowerUsed = false
    const drawn = next.decks[nextIndex].shift()
    if (drawn) p.hand.push(drawn)
    p.board = p.board.map(u => ({ ...u, canAttack: true, canAttackHero: true }))
    next.turn = nextIndex
    next.turnNumber += 1
    refreshAuras(next)
    await publish(next)
  }

  async function copyCode() {
    try { await navigator.clipboard.writeText(room?.room_code || roomCode); setMessage('Код комнаты скопирован.') }
    catch { setMessage(`Код комнаты: ${room?.room_code || roomCode}`) }
  }

  const roomStatus = useMemo(() => room?.status === 'waiting' ? 'Ждём второго игрока' : room?.status === 'playing' ? 'Матч идёт' : '', [room?.status])

  return <main className="main arena-main">
    <div className="arena-heading">
      <div><div className="eyebrow"><Swords size={14}/> ОНЛАЙН-СРАЖЕНИЕ</div><h1>Арена <span>друзей</span></h1><p>Создай комнату и пригласи соперника по коду.</p></div>
      <button className="secondary-button" onClick={onBack}><ArrowLeft size={16}/> В библиотеку</button>
    </div>
    {!supabase && <div className="notice warning">Supabase не настроен. Проверь переменные окружения сайта.</div>}
    {message && <div className="notice error">{message}<button onClick={() => setMessage('')}>×</button></div>}

    {!room && <section className="room-panel">
      <div className="room-icon"><Users size={28}/></div><h2>Начнём игру?</h2><p>Один игрок создаёт комнату, второй вводит код приглашения.</p>
      <label className="room-name">Твоё имя<input maxLength={24} value={name} onChange={e => setName(e.target.value)} placeholder="Например, Алекс"/></label>
      <div className="room-actions"><button className="primary-button" disabled={busy || !supabase} onClick={createRoom}><PlusIcon/> Создать комнату</button><div className="join-box"><input value={roomCode} onChange={e => setRoomCode(e.target.value.toUpperCase())} maxLength={6} placeholder="КОД КОМНАТЫ"/><button className="secondary-button" disabled={busy || !supabase} onClick={joinRoom}>Войти</button></div></div>
      <small>Для теста открой сайт в двух браузерах или на двух устройствах.</small>
    </section>}

    {room && room.status === 'waiting' && <section className="room-panel waiting-panel">
      <div className="room-icon"><Users size={28}/></div><h2>Комната создана</h2><p>Отправь другу этот код. Игра начнётся, когда он подключится.</p>
      <button className="room-code" onClick={copyCode}>{room.room_code}<Copy size={18}/></button><div className="waiting-pulse"><span/> {roomStatus}</div>
      <button className="secondary-button" onClick={() => { setRoom(null); setGame(null) }}>Покинуть комнату</button>
    </section>}

    {room && room.status === 'playing' && game && myIndex >= 0 && mine && opponent && <section className="battle-layout">
      <div className="battle-topline"><span>МАТЧ · ХОД {game.turnNumber}</span><span className={isMyTurn ? 'turn-pill my-turn' : 'turn-pill'}>{isMyTurn ? 'ТВОЙ ХОД' : 'ХОД СОПЕРНИКА'}</span></div>
      <div className="player-strip opponent-strip">
        <div className="hero-token opponent-token">{assetUrl(opponentClassAssets?.portrait_path) ? <img src={assetUrl(opponentClassAssets?.portrait_path)} alt="Портрет класса соперника"/> : <Shield/>}</div><div className="player-meta"><strong>{opponent.name}</strong><span>{opponentClassName} · Соперник</span></div><div className="hero-health">{opponent.health} <small>HP</small>{(opponent.armor ?? 0) > 0 && <span className="hero-armor">🛡 {opponent.armor}</span>}</div><div className="mana-pips">{opponent.mana}/{opponent.maxMana} МАНЫ</div>
      </div>
      <div className="board-row opponent-board">{opponent.board.length ? opponent.board.map(u => <button key={u.instanceId} title={u.card.name} aria-label={`Цель: ${u.card.name}, здоровье ${u.health}`} className="unit-card enemy-unit image-unit-card" onClick={() => selected && attack(u.instanceId, selected)}>{cardImageUrl(u.card.image_path) ? <img src={cardImageUrl(u.card.image_path)} alt="" /> : <span className="image-card-fallback">{u.card.name}</span>}{selected && <small className="target-hint">Выбрать целью</small>}<span className="unit-attack-overlay">{u.attack}</span><span className="unit-health-overlay">{u.health}</span>{u.divineShield && <span className="keyword-bubble-overlay" title="Божественный щит">✦</span>}{hasKeyword(u.card, 'taunt') && <span className="keyword-taunt-overlay" title="Провокация">🛡</span>}{hasKeyword(u.card, 'charge') && <span className="keyword-charge-overlay" title="Натиск">⚡</span>}{(u.card.effects ?? []).some(effect => effect.trigger === 'deathrattle') && <span className="deathrattle-skull" title="Предсмертный хрип">☠</span>}</button>) : <div className="empty-board">Поле соперника пусто</div>}</div>
      <div className="battle-divider"><span>ПОЛЕ БОЯ</span></div>
      <div className="board-row my-board">{mine.board.length ? mine.board.map(u => <button key={u.instanceId} title={u.card.name} aria-label={`${u.card.name}, здоровье ${u.health}. ${u.canAttack ? 'Готов к атаке' : 'Ожидание'}`} className={`unit-card image-unit-card ${u.canAttack && isMyTurn ? 'ready-unit' : ''} ${selected === u.instanceId ? 'selected-unit' : ''}`} onClick={() => u.canAttack && isMyTurn ? setSelected(selected === u.instanceId ? null : u.instanceId) : undefined}>{cardImageUrl(u.card.image_path) ? <img src={cardImageUrl(u.card.image_path)} alt="" /> : <span className="image-card-fallback">{u.card.name}</span>}<span className="unit-attack-overlay">{u.attack}</span><span className="unit-health-overlay">{u.health}</span>{u.divineShield && <span className="keyword-bubble-overlay" title="Божественный щит">✦</span>}{hasKeyword(u.card, 'taunt') && <span className="keyword-taunt-overlay" title="Провокация">🛡</span>}{hasKeyword(u.card, 'charge') && <span className="keyword-charge-overlay" title="Натиск">⚡</span>}{(u.card.effects ?? []).some(effect => effect.trigger === 'deathrattle') && <span className="deathrattle-skull" title="Предсмертный хрип">☠</span>}</button>) : <div className="empty-board">Твои существа появятся здесь</div>}</div>
      <div className="player-strip my-strip">
        <div className="hero-token">{assetUrl(myClassAssets?.portrait_path) ? <img src={assetUrl(myClassAssets?.portrait_path)} alt="Портрет класса"/> : <Shield/>}</div><div className="player-meta"><strong>{mine.name} (ты)</strong><span>{myClassName} · Игрок</span></div><div className="hero-health">{mine.health} <small>HP</small>{(mine.armor ?? 0) > 0 && <span className="hero-armor">🛡 {mine.armor}</span>}</div><div className="mana-pips"><Zap size={14}/>{mine.mana}/{mine.maxMana} МАНЫ</div>
      </div>
      {selected && <div className="attack-hint">Выбери существо соперника или нажми «Атаковать героя».</div>}
      <div className="hand-heading"><strong>ТВОЯ РУКА</strong><span>{mine.hand.length} карт</span></div>
      <div className="hand-row">{mine.hand.map((c, i) => <button key={`${c.id}-${i}`} title={c.name} aria-label={`Сыграть карту: ${c.name}. Стоимость ${effectiveManaCost(c, game, myPlayerIndex)} маны`} className={`hand-card image-hand-card ${(c.keywords ?? []).includes('divine_shield') ? 'has-divine-shield' : ''} ${(c.keywords ?? []).includes('taunt') ? 'has-taunt' : ''} ${effectiveManaCost(c, game, myPlayerIndex) <= mine.mana && isMyTurn ? 'playable' : ''}`} onClick={() => playCard(c)} disabled={!isMyTurn || !!game.discover || !!game.targeting || effectiveManaCost(c, game, myPlayerIndex) > mine.mana}>{cardImageUrl(c.image_path) ? <img src={cardImageUrl(c.image_path)} alt="" /> : <span className="image-card-fallback">{c.name}</span>}<span className="card-mana-overlay">{effectiveManaCost(c, game, myPlayerIndex)}</span>{c.card_type === 'Существо' && <><span className="card-attack-overlay">{c.current_attack ?? c.attack}</span><span className="card-health-overlay">{c.current_health ?? c.health}</span></>}{(c.keywords ?? []).includes('divine_shield') && <span className="card-keyword-bubble" title="Божественный щит">✦</span>}{(c.keywords ?? []).includes('taunt') && <span className="card-keyword-taunt" title="Провокация">🛡</span>}{(c.keywords ?? []).includes('charge') && <span className="card-keyword-charge" title="Натиск">⚡</span>}</button>)}</div>
      {game.targeting && <div className="discover-overlay"><section className="discover-panel"><div className="eyebrow">{game.targeting.effect.action === 'transform_minion' ? 'ПРЕВРАЩЕНИЕ СУЩЕСТВА' : game.targeting.effect.action === 'return_friendly_minion' ? 'ВОЗВРАЩЕНИЕ В РУКУ' : game.targeting.effect.action === 'buff' ? 'УСИЛЕНИЕ СУЩЕСТВА' : '☠ ПРЕДСМЕРТНЫЙ ХРИП'}</div><h2>{game.targeting.ownerIndex !== myPlayerIndex ? 'Соперник выбирает цель' : game.targeting.effect.action === 'transform_minion' ? (game.targeting.phase === 'transform_copy' ? 'Выбери существо, чью копию создать' : 'Выбери существо для превращения') : game.targeting.effect.action === 'return_friendly_minion' || game.targeting.effect.action === 'buff' ? 'Выбери своё существо' : 'Выбери цель'}</h2><p>{game.targeting.effect.action === 'transform_minion' ? (game.targeting.phase === 'transform_copy' ? 'Выбери другое существо на любом поле. Первое станет его копией.' : `${game.targeting.sourceCardName}: выбери существо, которое превратится в копию другого.`) : game.targeting.effect.action === 'return_friendly_minion' ? `${game.targeting.sourceCardName}: верни своё существо в руку.` : game.targeting.effect.action === 'buff' ? `${game.targeting.sourceCardName}: выбери существо, на которое будет действовать аура.` : `${game.targeting.sourceCardName}: нанести ${game.targeting.effect.amount} урона.`}</p>{game.targeting.ownerIndex === myPlayerIndex && <div className="discover-options">{(game.targeting.effect.action === 'transform_minion' ? [...mine.board.map(unit => ({unit,side:myPlayerIndex})), ...opponent.board.map(unit => ({unit,side:opponentIndex}))].filter(({unit,side}) => game.targeting?.phase !== 'transform_copy' || `${side}:${unit.instanceId}` !== game.targeting.transformTargetId) : game.targeting.effect.action === 'return_friendly_minion' ? mine.board.map(unit => ({unit,side:myPlayerIndex})) : game.targeting.effect.target === 'selected_minion' ? [...mine.board.map(unit => ({unit,side:myPlayerIndex})), ...opponent.board.map(unit => ({unit,side:opponentIndex}))] : opponent.board.map(unit => ({unit,side:opponentIndex}))).map(({unit,side}) => <button key={`${side}:${unit.instanceId}`} className="discover-option" onClick={() => chooseEffectTarget(`${side}:${unit.instanceId}`)}><strong>{unit.card.name}</strong><small>{unit.attack}/{unit.health}</small></button>)}{game.targeting.effect.action !== 'return_friendly_minion' && game.targeting.effect.action !== 'transform_minion' && game.targeting.effect.target === 'selected_enemy' && <button className="discover-option" onClick={() => chooseEffectTarget('hero')}><strong>Герой противника</strong><small>{opponent.health} здоровья</small></button>}</div>}</section></div>}
      {game.discover && <div className="discover-overlay">
        <section className="discover-panel">
          <div className="eyebrow">РАСКОПКА</div>
          <h2>{game.discover.playerIndex === myPlayerIndex ? 'Выберите существо' : 'Соперник выбирает существо'}</h2>
          <p>{game.discover.sourceCardName}: выберите одну карту. Она добавится в вашу руку.</p>
          <div className="discover-options">{game.discover.options.map(option => <button key={option.id} className="discover-option" disabled={game.discover?.playerIndex !== myPlayerIndex} onClick={() => chooseDiscoveredCard(option.id)}>
            {cardImageUrl(option.image_path) ? <img src={cardImageUrl(option.image_path)} alt="" /> : <span className="image-card-fallback">{option.name}</span>}
            <strong>{option.name}</strong><small>{option.mana} маны · {option.attack}/{option.health}</small>
          </button>)}</div>
        </section>
      </div>}
      <div className="battle-controls">
        <button className="hero-power-button secondary-button" title={myClassAssets?.hero_power_text || 'Наносит 2 урона герою противника'} disabled={!isMyTurn || !!game.discover || !!game.targeting || mine.heroPowerUsed || mine.mana < 3 || game.winner !== null} onClick={useHeroPower}>{assetUrl(myClassAssets?.hero_power_path) ? <img src={assetUrl(myClassAssets?.hero_power_path)} alt=""/> : <Zap size={18}/>}<span><strong>{myClassAssets?.hero_power_name || 'Сила героя'}</strong><small>3 маны · 2 урона</small></span></button>
        <button className="secondary-button" disabled={!selected || !isMyTurn || !!game.discover || !!game.targeting} onClick={() => selected && attack('hero', selected)}><Swords size={15}/> Атаковать героя</button>
        <button className="primary-button" disabled={!isMyTurn || !!game.discover || !!game.targeting || game.winner !== null} onClick={endTurn}>Завершить ход</button>
      </div>
      {game.winner !== null && <div className="winner-panel"><h2>{game.winner === myIndex ? 'Победа!' : 'Поражение'}</h2><p>Матч завершён.</p><button className="secondary-button" onClick={() => { setRoom(null); setGame(null) }}>Выйти из матча</button></div>}
    </section>}
    {room && room.status === 'playing' && !game && <div className="room-panel"><RefreshCw className="spin"/><h2>Подключаем матч…</h2><p>Получаем состояние игры.</p></div>}
    <div className="arena-rules"><b>Правила первого прототипа</b><span>30 здоровья · мана растёт каждый ход · до 7 существ на поле · существа могут атаковать со следующего хода.</span></div>
  </main>
}

function PlusIcon() { return <span aria-hidden="true">＋</span> }
