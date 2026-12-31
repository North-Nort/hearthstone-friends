import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { supabase, isSupabaseConfigured } from './supabase'
import type { Card, CardEffect, CardKeyword } from './types'
import Game from './Game'
import ClassAssetsManager from './ClassAssetsManager'
import DeckBuilder from './DeckBuilder'
import { Search, Plus, Swords, Shield, Sparkles, Pencil, Trash2, X, ImagePlus, BookOpen, Filter, Upload } from 'lucide-react'

const types = ['Существо', 'Заклинание', 'Оружие']
const rarities = ['Обычная', 'Редкая', 'Эпическая', 'Легендарная']
const emptyForm = { name: '', mana: 1, mana_discount_per_count: 0, mana_discount_condition: 'all_minions' as NonNullable<Card['mana_discount_condition']>, attack: 1, health: 1, card_type: 'Существо', tribe_school: '', card_class: 'Самый обычный класс', rarity: 'Обычная', card_text: '' }

function normalizeCardEffects(effects: CardEffect[]) {
  return effects.map(effect => effect.action === 'buff' && effect.target === 'friendly_hero'
    ? { ...effect, target: 'self' as const }
    : effect)
}

function App() {
  const [cards, setCards] = useState<Card[]>([])
  const [classNames, setClassNames] = useState<string[]>(['Самый обычный класс'])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [classFilter, setClassFilter] = useState('Все классы')
  const [typeFilter, setTypeFilter] = useState('Все типы')
  const [rarityFilter, setRarityFilter] = useState('Любая редкость')
  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<Card | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [effects, setEffects] = useState<CardEffect[]>([])
  const [keywords, setKeywords] = useState<CardKeyword[]>([])
  const [image, setImage] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [arenaOpen, setArenaOpen] = useState(false)
  const [decksOpen, setDecksOpen] = useState(false)
  const [deckIds, setDeckIds] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem('player-deck-ids') || '[]') } catch { return [] } })
  const selectedDeck = useMemo(() => deckIds.map(id => cards.find(card => card.id === id)).filter((card): card is Card => !!card), [cards, deckIds])
  function updateDeck(ids: string[]) { setDeckIds(ids); localStorage.setItem('player-deck-ids', JSON.stringify(ids)) }
  const importInput = useRef<HTMLInputElement>(null)

  async function loadCards() {
    if (!supabase) { setLoading(false); return }
    setLoading(true)
    const { data, error } = await supabase.from('cards').select('*').order('created_at', { ascending: false })
    if (error) setError(error.message)
    else setCards((data ?? []) as Card[])
    setLoading(false)
  }

  useEffect(() => {
    if (!supabase) { setLoading(false); return }
    loadCards()
    supabase.from('class_assets').select('class_name').order('class_name').then(({ data }) => {
      if (data?.length) setClassNames(data.map(item => item.class_name))
    })
  }, [])

  const filtered = useMemo(() => cards.filter(card => {
    const q = query.toLocaleLowerCase('ru')
    return (!q || card.name.toLocaleLowerCase('ru').includes(q) || (card.card_text ?? '').toLocaleLowerCase('ru').includes(q) || (card.tribe_school ?? '').toLocaleLowerCase('ru').includes(q))
      && (classFilter === 'Все классы' || card.card_class === classFilter)
      && (typeFilter === 'Все типы' || card.card_type === typeFilter)
      && (rarityFilter === 'Любая редкость' || card.rarity === rarityFilter)
  }), [cards, query, classFilter, typeFilter, rarityFilter])

  function imageUrl(path: string | null) {
    if (!path || !supabase) return ''
    return supabase.storage.from('card-art').getPublicUrl(path).data.publicUrl
  }

  async function importCardFile(file?: File) {
    if (!file) return
    setError('')
    try {
      const raw = JSON.parse(await file.text())
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('В JSON должен находиться один объект карты.')
      const typeMap: Record<string, string> = { minion: 'Существо', spell: 'Заклинание', weapon: 'Оружие' }
      const rarityMap: Record<string, string> = { common: 'Обычная', rare: 'Редкая', epic: 'Эпическая', legendary: 'Легендарная' }
      const rawType = String(raw.Type ?? raw.type ?? 'minion').toLowerCase()
      const rawRarity = String(raw.Rarity || 'Common')
      const text = String(raw.Text ?? raw.card_text ?? '').replace(/\[\/?b\]/gi, '').replace(/\[\/?i\]/gi, '').trim()
      const importedName = String(raw.Title ?? raw.name ?? '').trim()
      if (!importedName) throw new Error('В файле не найдено название карты (Title).')
      setEditing(null)
      setEffects(normalizeCardEffects(Array.isArray(raw.effects) ? raw.effects as CardEffect[] : []))
      setKeywords(Array.isArray(raw.keywords) ? raw.keywords as CardKeyword[] : [])
      setForm({
        name: importedName,
        mana: Number(raw.Cost?.Value ?? raw.mana ?? 0),
        mana_discount_per_count: Number(raw.mana_discount_per_count) || 0,
        mana_discount_condition: raw.mana_discount_condition === 'hand' || raw.mana_discount_condition === 'friendly_minions' || raw.mana_discount_condition === 'deck' || raw.mana_discount_condition === 'all_minions' ? raw.mana_discount_condition : 'all_minions',
        attack: Number(raw.Attack ?? raw.attack ?? 0),
        health: Number(raw.Health ?? raw.health ?? 0),
        card_type: typeMap[rawType] ?? 'Существо',
        tribe_school: String(raw.Tribe ?? raw.tribe_school ?? ''),
        card_class: classNames[0] || 'Самый обычный класс',
        rarity: rarityMap[rawRarity.toLowerCase()] ?? rawRarity,
        card_text: text,
      })
      setImage(null)
      setEditorOpen(true)
      if (raw.Art?.File) setError(`Данные карты загружены. В JSON указан путь к иллюстрации «${raw.Art.File}», но самого изображения в JSON нет. Выбери файл картинки в поле «Загрузить иллюстрацию» ниже.`)
    } catch (err) {
      setError(err instanceof Error ? `Не удалось импортировать карту: ${err.message}` : 'Не удалось прочитать JSON-файл.')
    } finally {
      if (importInput.current) importInput.current.value = ''
    }
  }

  function openNew() {
    setEditing(null); setForm({ ...emptyForm, card_class: classNames[0] || 'Самый обычный класс' }); setEffects([]); setKeywords([]); setImage(null); setError(''); setEditorOpen(true)
  }
  function openEdit(card: Card) {
    setEditing(card)
    setForm({ name: card.name, mana: card.mana, mana_discount_per_count: card.mana_discount_per_count ?? 0, mana_discount_condition: card.mana_discount_condition ?? 'all_minions', attack: card.attack, health: card.health, card_type: card.card_type, tribe_school: card.tribe_school ?? '', card_class: card.card_class || classNames[0] || 'Самый обычный класс', rarity: card.rarity ?? 'Обычная', card_text: card.card_text ?? '' })
    setEffects(normalizeCardEffects(Array.isArray(card.effects) ? card.effects : []))
    setKeywords(Array.isArray(card.keywords) ? card.keywords : [])
    setImage(null); setError(''); setEditorOpen(true)
  }

  async function saveCard(e: FormEvent) {
    e.preventDefault()
    if (!supabase) return
    setSaving(true); setError('')
    let image_path = editing?.image_path ?? null
    if (image) {
      const ext = image.name.split('.').pop()?.toLowerCase() || 'png'
      const path = `public/${crypto.randomUUID()}.${ext}`
      const { error: uploadError } = await supabase.storage.from('card-art').upload(path, image, { upsert: false, contentType: image.type })
      if (uploadError) { setError(uploadError.message); setSaving(false); return }
      image_path = path
    }
    const payload = { ...form, mana: Number(form.mana), mana_discount_per_count: Number(form.mana_discount_per_count) || 0, mana_discount_condition: form.mana_discount_condition, attack: Number(form.attack), health: Number(form.health), tribe_school: form.tribe_school || null, card_text: form.card_text || null, effects, keywords, image_path, updated_at: new Date().toISOString() }
    const result = editing
      ? await supabase.from('cards').update(payload).eq('id', editing.id)
      : await supabase.from('cards').insert(payload)
    if (result.error) setError(result.error.message)
    else { setEditorOpen(false); await loadCards() }
    setSaving(false)
  }

  async function deleteCard(card: Card) {
    if (!supabase || !confirm(`Удалить карту «${card.name}»?`)) return
    const { error } = await supabase.from('cards').delete().eq('id', card.id)
    if (error) setError(error.message)
    else { if (card.image_path) await supabase.storage.from('card-art').remove([card.image_path]); await loadCards() }
  }


  return <div className="app-shell">
    <header className="topbar">
      <a className="brand" href="#"><span className="brand-mark"><Swords size={21}/></span><span>КАРТОТЕКА<small>МАСТЕРСКАЯ КАРТ</small></span></a>
      <nav><a className={!arenaOpen ? "nav-active" : ""} onClick={() => setArenaOpen(false)}><BookOpen size={16}/> Библиотека</a><a className={decksOpen ? "nav-active" : ""} onClick={() => { setArenaOpen(false); setDecksOpen(true) }}><BookOpen size={16}/> Колоды</a><a className={arenaOpen ? "nav-active" : ""} onClick={() => setArenaOpen(true)}><Swords size={16}/> Арена</a></nav>
      <ClassAssetsManager onClassesChange={setClassNames} />
      <div className="account"><span className="public-label">ОБЩАЯ БИБЛИОТЕКА</span></div>
    </header>

    <div className="arena-presence" style={{ display: arenaOpen ? 'block' : 'none' }}><Game cards={cards} selectedDeck={selectedDeck} onBack={() => setArenaOpen(false)} /></div>{!arenaOpen && (decksOpen ? <DeckBuilder cards={cards} classNames={classNames} deckIds={deckIds} onChange={updateDeck} onBack={() => setDecksOpen(false)} /> : <main className="main">
      <section className="hero">
        <div><div className="eyebrow"><Sparkles size={14}/> ТВОРИ СВОЮ ИГРУ</div><h1>Библиотека <span>карт</span></h1><p>Создавай собственные карты, собирай коллекцию и готовься к сражениям.</p></div>
        <div className="hero-stat"><strong>{cards.length.toString().padStart(2, '0')}</strong><span>КАРТ В КОЛЛЕКЦИИ</span></div>
      </section>

      {!isSupabaseConfigured && <div className="notice warning">Подключи Supabase: создай файл <code>.env</code> по примеру <code>.env.example</code> и добавь URL проекта и публичный ключ.</div>}
      {error && <div className="notice error">{error}<button onClick={() => setError('')}><X size={15}/></button></div>}

      <section className="toolbar">
        <div className="search"><Search size={18}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Найти карту по названию или тексту..."/></div>
        <div className="toolbar-actions"><input ref={importInput} type="file" accept=".json,application/json" hidden onChange={e => importCardFile(e.target.files?.[0])}/><button className="secondary-button" onClick={() => importInput.current?.click()}><Upload size={17}/> Импорт из JSON</button><button className="primary-button" onClick={openNew}><Plus size={18}/> Создать карту</button></div>
      </section>
      <section className="filters">
        <span className="filter-label"><Filter size={15}/> ФИЛЬТРЫ</span>
        <select value={classFilter} onChange={e => setClassFilter(e.target.value)}><option>Все классы</option>{classNames.map(x => <option key={x}>{x}</option>)}</select>
        <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)}><option>Все типы</option>{types.map(x => <option key={x}>{x}</option>)}</select>
        <select value={rarityFilter} onChange={e => setRarityFilter(e.target.value)}><option>Любая редкость</option>{rarities.map(x => <option key={x}>{x}</option>)}</select>
        <span className="results">{filtered.length} карт</span>
      </section>

      {loading ? <div className="empty-state">Загружаем библиотеку...</div> : filtered.length === 0 ? <div className="empty-state"><div className="empty-icon"><BookOpen size={28}/></div><h2>{cards.length ? 'Ничего не найдено' : 'Коллекция пока пуста'}</h2><p>{cards.length ? 'Измени поиск или фильтры.' : 'Создай свою первую карту — она появится здесь.'}</p>{cards.length === 0 && <button className="primary-button" onClick={openNew}><Plus size={17}/> Создать первую карту</button>}</div> :
        <div className="card-grid">{filtered.map(card => <article className={`game-card rarity-${(card.rarity ?? 'Обычная').toLowerCase()}`} key={card.id}>
          <div className="art-wrap">{card.image_path ? <img src={imageUrl(card.image_path)} alt={card.name}/> : <div className="art-placeholder"><Sparkles size={30}/><span>НЕТ ИЛЛЮСТРАЦИИ</span></div>}
            <span className="mana">{card.mana}</span><span className="type-pill">{card.card_type}</span>
          </div>
          <div className="card-info"><div className="card-class">{card.card_class ?? 'Без класса'} · {card.rarity ?? 'Без редкости'}</div><h3>{card.name}</h3><p>{card.card_text || 'Описание карты пока не добавлено.'}</p>{card.tribe_school && <div className="tribe">{card.tribe_school}</div>}
            <div className="stats"><span className="attack"><Swords size={15}/>{card.attack}</span><span className="health"><Shield size={15}/>{card.health}</span></div>
            <div className="card-actions"><button onClick={() => openEdit(card)}><Pencil size={14}/> Изменить</button><button onClick={() => deleteCard(card)}><Trash2 size={14}/> Удалить</button></div>
          </div>
        </article>)}</div>}
      <footer>КАРТОТЕКА <span>·</span> ТВОЯ ИГРА — ТВОИ ПРАВИЛА</footer>
    </main>)}

    {editorOpen && <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && setEditorOpen(false)}><form className="modal editor-modal" onSubmit={saveCard}>
      <button type="button" className="close" onClick={() => setEditorOpen(false)}><X/></button><div className="modal-heading"><div className="modal-icon"><ImagePlus/></div><div><div className="eyebrow">МАСТЕРСКАЯ</div><h2>{editing ? 'Изменить карту' : 'Новая карта'}</h2></div></div>
      <label className="upload-area">{image ? image.name : editing?.image_path ? 'Заменить иллюстрацию' : 'Загрузить иллюстрацию'}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={e => setImage(e.target.files?.[0] ?? null)}/><small>PNG, JPG, WEBP или GIF · до 8 МБ</small></label>
      <label>Название карты<input required maxLength={80} value={form.name} onChange={e => setForm({...form, name:e.target.value})} placeholder="Например, Лесной страж"/></label>
      <div className="form-grid three">
        <label>Мана<input type="number" min="0" max="20" value={form.mana} onChange={e => setForm({...form, mana:Number(e.target.value)})}/></label>
        <label>Атака<input type="number" min="0" max="99" value={form.attack} onChange={e => setForm({...form, attack:Number(e.target.value)})}/></label>
        <label>Здоровье<input type="number" min="0" max="99" value={form.health} onChange={e => setForm({...form, health:Number(e.target.value)})}/></label>
      </div>
      <div className="form-grid two">
        <label>Тип карты<select value={form.card_type} onChange={e => setForm({...form, card_type:e.target.value})}>{types.map(x=><option key={x}>{x}</option>)}</select></label>
        <label>Класс<select value={form.card_class} onChange={e => setForm({...form, card_class:e.target.value})}>{classNames.map(x=><option key={x}>{x}</option>)}</select></label>
        <label>Редкость<select value={form.rarity} onChange={e => setForm({...form, rarity:e.target.value})}>{rarities.map(x=><option key={x}>{x}</option>)}</select></label>
        <label>Раса / школа магии<input value={form.tribe_school} onChange={e => setForm({...form, tribe_school:e.target.value})} placeholder="Дракон, Огонь..."/></label>
      </div>
      <label>Текст карты<textarea rows={3} value={form.card_text} onChange={e => setForm({...form, card_text:e.target.value})} placeholder="Описание и свойства карты..."/></label>
      <section className="keywords-builder">
        <div className="eyebrow">КЛЮЧЕВЫЕ МЕХАНИКИ</div>
        <h3>Свойства существа</h3>
        <p>Отметь механики, которые будут работать автоматически в матче.</p>
        <div className="keyword-options">
          {([
            ['divine_shield', 'Божественный щит', 'Первый полученный урон поглощается.'],
            ['taunt', 'Провокация', 'Противник должен атаковать это существо.'],
            ['charge', 'Натиск', 'Может сразу атаковать существ, но не героя.'],
          ] as [CardKeyword, string, string][]).map(([key, title, description]) => <label className="keyword-option" key={key}>
            <input type="checkbox" checked={keywords.includes(key)} onChange={e => setKeywords(current => e.target.checked ? [...current, key] : current.filter(item => item !== key))}/>
            <span><strong>{title}</strong><small>{description}</small></span>
          </label>)}
        </div>
      </section>
      <section className="effects-builder">
        <div className="effects-builder-heading"><div><div className="eyebrow">ИГРОВАЯ ЛОГИКА</div><h3>Способности карты</h3></div><button type="button" className="secondary-button" onClick={() => setEffects([...effects, { trigger: 'deathrattle', action: 'deal_damage', target: 'enemy_hero', amount: 1 }])}>＋ Добавить эффект</button></div>
        <p className="effects-help">Текст выше — описание для игрока. Здесь задаётся правило, которое реально выполнит игровой движок.</p>
        {effects.length === 0 && <div className="effects-empty">У карты пока нет автоматических способностей.</div>}
        {effects.map((effect, index) => <div className="effect-row" key={index}>
          <div className="effect-row-title"><strong>Эффект {index + 1}</strong><button type="button" className="text-button" onClick={() => setEffects(effects.filter((_, i) => i !== index))}>Удалить</button></div>
          <div className="form-grid two">
            <label>Когда срабатывает<select value={effect.trigger} disabled={!['deal_damage'].includes(effect.action)} onChange={e => setEffects(effects.map((item, i) => i === index ? { ...item, trigger: e.target.value as CardEffect['trigger'] } : item))}><option value="on_play">Когда разыграна</option><option value="on_damage">Когда получает урон</option><option value="deathrattle">Предсмертный хрип (при смерти)</option></select></label>
            <label>Действие<select value={effect.action} onChange={e => setEffects(effects.map((item, i) => i === index ? { ...item, action: e.target.value as CardEffect['action'], trigger: ['discover_card', 'draw_card', 'gain_armor', 'return_friendly_minion', 'buff', 'transform_minion'].includes(e.target.value) ? 'on_play' : item.trigger, target: e.target.value === 'discover_card' ? 'class_minions' : e.target.value === 'buff' ? 'self' : item.target, draw_type: e.target.value === 'draw_card' ? 'any' : item.draw_type } : item))}><option value="deal_damage">Нанести урон</option><option value="discover_card">Раскопать карту</option><option value="draw_card">Взять карту</option><option value="gain_armor">Получить броню</option><option value="return_friendly_minion">Вернуть своё существо в руку</option><option value="buff">Усилить существо</option><option value="transform_minion">Превратить в копию другого существа</option></select></label>
            {effect.action === 'deal_damage' && <><label>Цель<select value={effect.target} onChange={e => setEffects(effects.map((item, i) => i === index ? { ...item, target: e.target.value as CardEffect['target'] } : item))}><option value="selected_enemy">Выбранному противнику (существо или герой)</option><option value="enemy_hero">Герою противника</option><option value="random_enemy">Случайному противнику</option><option value="selected_minion">Выбранному существу</option><option value="all_enemies">Всем противникам (герой и существа)</option><option value="all_minions">Всем существам</option><option value="all_enemy_minions">Всем существам противника</option><option value="friendly_hero">Вашему герою</option></select></label>
            <label>Количество урона<input type="number" min="1" value={effect.amount} onChange={e => setEffects(effects.map((item, i) => i === index ? { ...item, amount: Number(e.target.value) } : item))}/></label></>}
            {effect.action === 'gain_armor' && <label>Количество брони<input type="number" min="0" value={effect.amount} onChange={e => setEffects(effects.map((item, i) => i === index ? { ...item, amount: Math.max(0, Number(e.target.value) || 0) } : item))}/></label>}
            {effect.action === 'draw_card' && <><label>Какую карту взять<select value={effect.draw_type || 'any'} onChange={e => setEffects(effects.map((item, i) => i === index ? { ...item, draw_type: e.target.value as NonNullable<CardEffect['draw_type']> } : item))}><option value="any">Любую карту</option><option value="minion">Существо</option><option value="spell">Заклинание</option></select></label><label>Кто берёт карту<select value={effect.draw_target || 'self'} onChange={e => setEffects(effects.map((item, i) => i === index ? { ...item, draw_target: e.target.value as NonNullable<CardEffect['draw_target']> } : item))}><option value="self">Я</option><option value="opponent">Противник</option><option value="both">Я и противник</option></select></label><label>Базовое количество карт (можно 0)<input type="number" min="0" max="10" value={effect.draw_count ?? 1} onChange={e => setEffects(effects.map((item, i) => i === index ? { ...item, draw_count: Math.max(0, Math.min(10, Number(e.target.value) || 0)) } : item))}/></label><label>Дополнительно за каждое существо в игре<input type="number" min="0" max="10" value={effect.draw_per_count ?? 0} onChange={e => setEffects(effects.map((item, i) => i === index ? { ...item, draw_per_count: Math.max(0, Math.min(10, Number(e.target.value) || 0)), count_condition: 'all_minions' } : item))}/></label></>}
            {effect.action === 'buff' && <><label>Тип усиления<select value={effect.buff_stat || 'attack'} onChange={e => setEffects(effects.map((item, i) => i === index ? { ...item, buff_stat: e.target.value as 'attack' | 'health' | 'both' } : item))}><option value="attack">Атака</option><option value="health">Здоровье</option><option value="both">Атака и здоровье</option></select></label><label>Режим<select value={effect.mode || 'battlecry'} onChange={e => setEffects(effects.map((item, i) => i === index ? { ...item, mode: e.target.value as 'battlecry' | 'aura', trigger: 'on_play', target: item.target } : item))}><option value="battlecry">Боевой клич — один раз</option><option value="aura">Аура — постоянно</option></select></label><label>Кого усилить<select value={effect.target} onChange={e => setEffects(effects.map((item, i) => i === index ? { ...item, target: e.target.value as CardEffect['target'] } : item))}><option value="self">Само существо</option><option value="selected_minion">Другое выбранное существо</option><option value="all_minions">Все ваши существа</option></select></label><label>Сколько прибавить<input type="number" min="0" value={effect.amount} onChange={e => setEffects(effects.map((item, i) => i === index ? { ...item, amount: Number(e.target.value) } : item))}/></label><div className="keyword-options"><strong>Дополнительные свойства</strong>{([['taunt','Провокация'],['divine_shield','Божественный щит'],['charge','Натиск']] as [CardKeyword,string][]).map(([key,title]) => <label className="keyword-option" key={key}><input type="checkbox" checked={(effect.buff_keywords || []).includes(key)} onChange={e => setEffects(effects.map((item,i) => i === index ? {...item,buff_keywords:e.target.checked ? [...(item.buff_keywords || []),key] : (item.buff_keywords || []).filter(value => value !== key)} : item))}/><span><strong>{title}</strong></span></label>)}</div></>}
            {(effect.action === 'buff' || effect.action === 'gain_armor' || effect.action === 'deal_damage') && <><label>Дополнительно за каждую единицу условия<input type="number" value={effect.per_count || 0} onChange={e => setEffects(effects.map((item, i) => i === index ? { ...item, per_count: Number(e.target.value) } : item))}/></label><label>Условие подсчёта<select value={effect.count_condition || 'hand'} onChange={e => setEffects(effects.map((item, i) => i === index ? { ...item, count_condition: e.target.value as NonNullable<CardEffect['count_condition']> } : item))}><option value="hand">Каждая карта в вашей руке</option><option value="friendly_minions">Каждое ваше существо на поле</option><option value="all_minions">Каждое существо на обоих полях</option><option value="deck">Каждая карта в вашей колоде</option></select></label></>}
            
          </div>
          <div className="effect-summary">{effect.action === 'discover_card' ? 'При розыгрыше: предложить выбрать одно из трёх случайных существ вашего класса.' : effect.action === 'draw_card' ? `При розыгрыше: ${effect.draw_target === 'opponent' ? 'противник' : effect.draw_target === 'both' ? 'каждый игрок' : 'ты'} берёт ${effect.draw_count ?? 1}${effect.draw_per_count ? ` + ${effect.draw_per_count} за каждое существо в игре` : ''} карту(ы) (${effect.draw_type === 'minion' ? 'существо' : effect.draw_type === 'spell' ? 'заклинание' : 'любые'}).` : effect.action === 'gain_armor' ? `При розыгрыше: получить ${effect.amount || 0}${effect.per_count ? ` + ${effect.per_count} за каждую единицу условия` : ''} ед. брони.` : effect.action === 'return_friendly_minion' ? 'При розыгрыше: выбрать своё существо и вернуть его в руку.' : effect.action === 'transform_minion' ? 'При розыгрыше: выбрать существо, затем другое существо — первое станет его копией.' : effect.action === 'buff' ? `${effect.mode === 'aura' ? 'Аура' : 'Боевой клич'}: ${effect.buff_stat === 'both' ? 'атаку и здоровье' : effect.buff_stat === 'health' ? 'здоровье' : 'атаку'} +${effect.amount}${effect.per_count ? ` + ${effect.per_count} за каждую карту/единицу условия` : ''}.` : <>{effect.trigger === 'deathrattle' ? 'Предсмертный хрип' : effect.trigger === 'on_damage' ? 'Когда это существо получает урон' : 'Когда карта разыграна'}: наносит {effect.amount} ед. урона (цель: {effect.target}).</>}</div>
        </div>)}
        <div className="effect-row">
          <div className="effect-row-title"><strong>Снижение стоимости карты в руке</strong></div>
          <p className="effects-help">Работает постоянно, пока карта находится у тебя в руке: стоимость пересчитывается при изменении условия.</p>
          <div className="form-grid two">
            <label>Снижение маны за каждую единицу условия<input type="number" min="0" max="20" value={form.mana_discount_per_count} onChange={e => setForm({...form, mana_discount_per_count:Number(e.target.value)})}/></label>
            <label>Условие снижения стоимости<select value={form.mana_discount_condition} onChange={e => setForm({...form, mana_discount_condition:e.target.value as NonNullable<Card['mana_discount_condition']>})}><option value="all_minions">За каждое существо на обоих полях</option><option value="friendly_minions">За каждое ваше существо на поле</option><option value="hand">За каждую карту в вашей руке</option><option value="deck">За каждую карту в вашей колоде</option></select></label>
          </div>
        </div>
      </section>
      {error && <div className="form-error">{error}</div>}
      <button className="primary-button full" disabled={saving} type="submit">{saving ? 'Сохраняем...' : editing ? 'Сохранить изменения' : 'Создать карту'}</button>
    </form></div>}
  </div>
}

export default App