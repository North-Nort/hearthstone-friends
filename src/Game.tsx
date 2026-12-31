import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import type { Card } from './types'
import { ArrowLeft, Copy, RefreshCw, Shield, Swords, Users, Zap } from 'lucide-react'

type Unit = { instanceId: string; card: Card; attack: number; health: number; canAttack: boolean; canAttackHero: boolean; divineShield: boolean }
type ClassAssets = { id: string; class_name: string; portrait_path: string | null; hero_power_path: string | null; hero_power_name: string | null; hero_power_text: string | null }
type PlayerState = { id: string; name: string; health: number; armor?: number; mana: number; maxMana: number; hand: Card[]; board: Unit[]; heroPowerUsed: boolean }
type GameState = { players: [PlayerState, PlayerState]; decks: [Card[], Card[]]; turn: number; turnNumber: number; winner: number | null; discover?: { playerIndex: 0 | 1; options: Card[]; sourceCardName: string } | null; targeting?: { ownerIndex: 0 | 1; effect: NonNullable<Card['effects']>[number]; sourceCardName: string; phase?: 'transform_target' | 'transform_copy'; transformTargetId?: string } | null }

function dealHeroDamage(player: PlayerState, amount: number) {
  player.health = Math.max(0, player.health - Math.max(0, amount))
}
function dealUnitDamage(unit: Unit, amount: number) {
  if (amount <= 0) return false
  unit.health -= amount
  return true
}
function effectiveManaCost(card: Card) {
  return Math.max(0, Number(card.mana) || 0)
}
function refreshAuras(_state: GameState) {
  // Дополнительные механики временно отключены в тестовом режиме.
}
function resolveCardEffects(
  _state: GameState,
  _ownerIndex: 0 | 1,
  _card: Card,
  _trigger: 'on_play' | 'on_damage' | 'deathrattle',
  _sourceInstanceId?: string
) {
  // Эффекты карт временно отключены: тестируем только базовые характеристики существ.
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
    if (card.card_type !== 'Существо') { setMessage('В тестовом режиме доступны только существа.'); return }
    const manaCost = effectiveManaCost(card)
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
      player.board.push({ instanceId: summonedInstanceId, card: { ...card }, attack: card.attack, health: card.health, canAttack: false, canAttackHero: true, divineShield: false })
    }
    setMessage('')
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
    if (target === 'hero' && !attacker.canAttackHero) { setMessage('Это существо пока может атаковать только других существ.'); return }
    attacker.canAttack = false
    if (target === 'hero') {
      dealHeroDamage(next.players[opponentIndex], attacker.card.attack)
    } else {
      const defender = next.players[opponentIndex].board.find(u => u.instanceId === target)
      if (!defender) return
      dealUnitDamage(defender, attacker.attack)
      dealUnitDamage(attacker, defender.attack)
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
    const amount = Number(pending.effect.amount) || 0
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
      <div className="board-row opponent-board">{opponent.board.length ? opponent.board.map(u => <button key={u.instanceId} title={u.card.name} aria-label={`Цель: ${u.card.name}, здоровье ${u.health}`} className="unit-card enemy-unit image-unit-card" onClick={() => selected && attack(u.instanceId, selected)}>{cardImageUrl(u.card.image_path) ? <img src={cardImageUrl(u.card.image_path)} alt="" /> : <span className="image-card-fallback">{u.card.name}</span>}{selected && <small className="target-hint">Выбрать целью</small>}<span className="unit-attack-overlay">{u.attack}</span><span className="unit-health-overlay">{u.health}</span></button>) : <div className="empty-board">Поле соперника пусто</div>}</div>
      <div className="battle-divider"><span>ПОЛЕ БОЯ</span></div>
      <div className="board-row my-board">{mine.board.length ? mine.board.map(u => <button key={u.instanceId} title={u.card.name} aria-label={`${u.card.name}, здоровье ${u.health}. ${u.canAttack ? 'Готов к атаке' : 'Ожидание'}`} className={`unit-card image-unit-card ${u.canAttack && isMyTurn ? 'ready-unit' : ''} ${selected === u.instanceId ? 'selected-unit' : ''}`} onClick={() => u.canAttack && isMyTurn ? setSelected(selected === u.instanceId ? null : u.instanceId) : undefined}>{cardImageUrl(u.card.image_path) ? <img src={cardImageUrl(u.card.image_path)} alt="" /> : <span className="image-card-fallback">{u.card.name}</span>}<span className="unit-attack-overlay">{u.attack}</span><span className="unit-health-overlay">{u.health}</span>{u.divineShield && <span className="keyword-bubble-overlay" title="Божественный щит">✦</span>}{hasKeyword(u.card, 'taunt') && <span className="keyword-taunt-overlay" title="Провокация">🛡</span>}{hasKeyword(u.card, 'charge') && <span className="keyword-charge-overlay" title="Натиск">⚡</span>}{(u.card.effects ?? []).some(effect => effect.trigger === 'deathrattle') && <span className="deathrattle-skull" title="Предсмертный хрип">☠</span>}</button>) : <div className="empty-board">Твои существа появятся здесь</div>}</div>
      <div className="player-strip my-strip">
        <div className="hero-token">{assetUrl(myClassAssets?.portrait_path) ? <img src={assetUrl(myClassAssets?.portrait_path)} alt="Портрет класса"/> : <Shield/>}</div><div className="player-meta"><strong>{mine.name} (ты)</strong><span>{myClassName} · Игрок</span></div><div className="hero-health">{mine.health} <small>HP</small>{(mine.armor ?? 0) > 0 && <span className="hero-armor">🛡 {mine.armor}</span>}</div><div className="mana-pips"><Zap size={14}/>{mine.mana}/{mine.maxMana} МАНЫ</div>
      </div>
      {selected && <div className="attack-hint">Выбери существо соперника или нажми «Атаковать героя».</div>}
      <div className="hand-heading"><strong>ТВОЯ РУКА</strong><span>{mine.hand.length} карт</span></div>
      <div className="hand-row">{mine.hand.map((c, i) => <button key={`${c.id}-${i}`} title={c.name} aria-label={`Сыграть карту: ${c.name}. Стоимость ${effectiveManaCost(c)} маны`} className={`hand-card image-hand-card ${effectiveManaCost(c) <= mine.mana && isMyTurn && c.card_type === 'Существо' ? 'playable' : ''}`} onClick={() => playCard(c)} disabled={!isMyTurn || !!game.discover || !!game.targeting || effectiveManaCost(c, game, myPlayerIndex) > mine.mana}>{cardImageUrl(c.image_path) ? <img src={cardImageUrl(c.image_path)} alt="" /> : <span className="image-card-fallback">{c.name}</span>}<span className="card-mana-overlay">{effectiveManaCost(c, game, myPlayerIndex)}</span>{c.card_type === 'Существо' && <><span className="card-attack-overlay">{c.current_attack ?? c.attack}</span><span className="card-health-overlay">{c.current_health ?? c.health}</span></>}</button>)}</div>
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

        <button className="secondary-button" disabled={!selected || !isMyTurn || !!game.discover || !!game.targeting} onClick={() => selected && attack('hero', selected)}><Swords size={15}/> Атаковать героя</button>
        <button className="primary-button" disabled={!isMyTurn || !!game.discover || !!game.targeting || game.winner !== null} onClick={endTurn}>Завершить ход</button>
      </div>
      {game.winner !== null && <div className="winner-panel"><h2>{game.winner === myIndex ? 'Победа!' : 'Поражение'}</h2><p>Матч завершён.</p><button className="secondary-button" onClick={() => { setRoom(null); setGame(null) }}>Выйти из матча</button></div>}
    </section>}
    {room && room.status === 'playing' && !game && <div className="room-panel"><RefreshCw className="spin"/><h2>Подключаем матч…</h2><p>Получаем состояние игры.</p></div>}
    <div className="arena-rules"><b>Правила первого прототипа</b><span>30 здоровья · мана растёт каждый ход · до 7 существ на поле · только существа с базовыми характеристиками.</span></div>
  </main>
}

function PlusIcon() { return <span aria-hidden="true">＋</span> }
