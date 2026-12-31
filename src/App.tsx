import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { createClient, type Session } from '@supabase/supabase-js'
import { Plus, Search, SlidersHorizontal, Pencil, Trash2, X, LockKeyhole, Layers3, LogOut, ShieldCheck, Sparkles } from 'lucide-react'

type CardClass = { id: string; name: string }
type Card = {
  id: string; name: string; cost: number; attack: number | null; health: number | null
  rarity: string; card_type: string; race_school: string; class_id: string | null; card_text: string
  card_classes?: { name: string } | null
}
type CardDraft = Omit<Card, 'id' | 'card_classes'>

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
const adminEmail = import.meta.env.VITE_ADMIN_EMAIL as string | undefined
const supabase = url && anonKey ? createClient(url, anonKey) : null

const emptyDraft = (classId: string | null): CardDraft => ({
  name: '', cost: 0, attack: 0, health: 1, rarity: 'Обычная',
  card_type: 'Миньон', race_school: '', class_id: classId, card_text: '',
})
const rarities = ['Обычная', 'Редкая', 'Эпическая', 'Легендарная']
const types = ['Миньон', 'Заклинание', 'Оружие', 'Место', 'Герой']

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [cards, setCards] = useState<Card[]>([])
  const [classes, setClasses] = useState<CardClass[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [classFilter, setClassFilter] = useState('all')
  const [rarityFilter, setRarityFilter] = useState('all')
  const [typeFilter, setTypeFilter] = useState('all')
  const [modal, setModal] = useState<'card' | 'classes' | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState<CardDraft>(emptyDraft(null))
  const [password, setPassword] = useState('')
  const [loginError, setLoginError] = useState('')

  useEffect(() => {
    if (!supabase) { setLoading(false); return }
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!supabase) return
    void loadCatalog()
  }, [session])

  async function loadCatalog() {
    if (!supabase) return
    setLoading(true); setError('')
    const [classResult, cardResult] = await Promise.all([
      supabase.from('card_classes').select('*').order('name'),
      supabase.from('cards').select('*, card_classes(name)').order('created_at', { ascending: false }),
    ])
    if (classResult.error || cardResult.error) setError(classResult.error?.message || cardResult.error?.message || 'Не удалось загрузить каталог')
    else { setClasses(classResult.data || []); setCards(cardResult.data || []) }
    setLoading(false)
  }

  async function signIn(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !adminEmail) return
    setBusy(true); setLoginError('')
    const { error: authError } = await supabase.auth.signInWithPassword({ email: adminEmail, password })
    if (authError) setLoginError('Неверный пароль или ошибка авторизации.')
    else setPassword('')
    setBusy(false)
  }

  async function signOut() { await supabase?.auth.signOut() }

  function openNewCard() {
    setEditingId(null); setDraft(emptyDraft(classes[0]?.id ?? null)); setModal('card')
  }
  function openEditCard(card: Card) {
    setEditingId(card.id)
    setDraft({
      name: card.name, cost: card.cost, attack: card.attack, health: card.health,
      rarity: card.rarity, card_type: card.card_type, race_school: card.race_school,
      class_id: card.class_id, card_text: card.card_text,
    })
    setModal('card')
  }

  async function saveCard(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !session) return
    setBusy(true); setError('')
    const payload = { ...draft, attack: draft.card_type === 'Миньон' ? draft.attack : null, health: draft.card_type === 'Миньон' ? draft.health : null }
    const result = editingId
      ? await supabase.from('cards').update(payload).eq('id', editingId)
      : await supabase.from('cards').insert(payload)
    if (result.error) setError(result.error.message)
    else { setModal(null); await loadCatalog() }
    setBusy(false)
  }

  async function deleteCard(card: Card) {
    if (!supabase || !session || !window.confirm(`Удалить карту «${card.name}»?`)) return
    const { error: deleteError } = await supabase.from('cards').delete().eq('id', card.id)
    if (deleteError) setError(deleteError.message); else await loadCatalog()
  }

  async function addClass(name: string) {
    if (!supabase || !session || !name.trim()) return
    const { error: insertError } = await supabase.from('card_classes').insert({ name: name.trim() })
    if (insertError) setError(insertError.message); else await loadCatalog()
  }

  async function deleteClass(item: CardClass) {
    if (!supabase || !session || ['Нейтральный', 'Тестовый'].includes(item.name)) return
    if (!window.confirm(`Удалить класс «${item.name}»? Карты этого класса станут нейтральными без класса.`)) return
    const { error: deleteError } = await supabase.from('card_classes').delete().eq('id', item.id)
    if (deleteError) setError(deleteError.message); else await loadCatalog()
  }

  const filteredCards = useMemo(() => cards.filter(card => {
    const searchMatch = [card.name, card.card_text, card.race_school, card.card_classes?.name]
      .join(' ').toLocaleLowerCase().includes(query.toLocaleLowerCase())
    return searchMatch && (classFilter === 'all' || card.class_id === classFilter)
      && (rarityFilter === 'all' || card.rarity === rarityFilter)
      && (typeFilter === 'all' || card.card_type === typeFilter)
  }), [cards, query, classFilter, rarityFilter, typeFilter])

  if (!url || !anonKey || !adminEmail) return (
    <main className="setup-screen"><div className="setup-panel"><div className="brand-mark"><Layers3 /></div><p className="eyebrow">HEARTHSTONE / CARD DATABASE</p><h1>Конфигурация проекта</h1><p>Добавь переменные Supabase и email администратора в окружение Netlify или локальный файл <code>.env.local</code>.</p><code className="setup-code">VITE_SUPABASE_URL<br/>VITE_SUPABASE_ANON_KEY<br/>VITE_ADMIN_EMAIL</code></div></main>
  )

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand"><div className="brand-mark"><Layers3 size={19}/></div><span>HEARTHSTONE<span className="brand-light"> / STUDIO</span></span></div>
        <nav className="main-nav"><button className="nav-item active"><Layers3 size={16}/> Каталог</button></nav>
        <div className="top-actions">{session ? <><span className="admin-state"><ShieldCheck size={15}/> Режим редактора</span><button className="icon-button" title="Выйти" onClick={signOut}><LogOut size={17}/></button></> : <button className="access-button" onClick={() => document.getElementById('access-panel')?.scrollIntoView({ behavior: 'smooth' })}><LockKeyhole size={15}/> Доступ редактора</button>}</div>
      </header>

      <main className="workspace">
        <section className="page-heading">
          <div><p className="eyebrow">БИБЛИОТЕКА / 01</p><h1>Каталог карт</h1><p className="subtitle">Единая база карт пользовательского набора.</p></div>
          <div className="heading-meta"><span className="count-number">{cards.length.toString().padStart(2, '0')}</span><span className="count-label">КАРТ В БАЗЕ</span></div>
        </section>

        {error && <div className="notice error-notice">{error}<button onClick={() => setError('')}><X size={15}/></button></div>}

        <section className="toolbar">
          <div className="search-box"><Search size={17}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Поиск по названию и тексту карты"/></div>
          <div className="filter-group"><SlidersHorizontal size={15}/><select value={classFilter} onChange={e => setClassFilter(e.target.value)}><option value="all">Все классы</option>{classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select><select value={rarityFilter} onChange={e => setRarityFilter(e.target.value)}><option value="all">Любая редкость</option>{rarities.map(r => <option key={r}>{r}</option>)}</select><select value={typeFilter} onChange={e => setTypeFilter(e.target.value)}><option value="all">Любой тип</option>{types.map(t => <option key={t}>{t}</option>)}</select></div>
          {session && <div className="toolbar-actions"><button className="secondary-button" onClick={() => setModal('classes')}><Layers3 size={15}/> Классы</button><button className="primary-button" onClick={openNewCard}><Plus size={17}/> Добавить карту</button></div>}
        </section>

        <div className="catalog-caption"><span>КАРТЫ</span><span>{filteredCards.length} РЕЗУЛЬТАТОВ</span></div>
        {loading ? <div className="empty-state">Загрузка каталога…</div> : filteredCards.length === 0 ? <div className="empty-state"><Sparkles size={22}/><strong>{cards.length ? 'Карты не найдены' : 'Каталог пока пуст'}</strong><span>{cards.length ? 'Измени параметры поиска или фильтры.' : session ? 'Добавь первую карту, чтобы начать наполнение базы.' : 'Войдите в режим редактора, чтобы добавить первую карту.'}</span>{session && cards.length === 0 && <button className="primary-button" onClick={openNewCard}><Plus size={16}/> Добавить карту</button>}</div> : (
          <div className="card-grid">{filteredCards.map(card => <article className="game-card" key={card.id}>
            <div className="card-topline"><span className={`rarity rarity-${card.rarity.toLowerCase()}`}>{card.rarity}</span><span className="card-cost">{card.cost}</span></div>
            <div className="card-art"><div className="art-glyph">{card.card_type === 'Заклинание' ? '✧' : card.card_type === 'Оружие' ? '⚔' : card.card_type === 'Герой' ? '♙' : '◈'}</div><span>{card.card_type.toUpperCase()}</span></div>
            <div className="card-info"><h2>{card.name}</h2><div className="card-tags"><span>{card.card_classes?.name || 'Без класса'}</span>{card.race_school && <span>{card.race_school}</span>}</div><p className="card-description">{card.card_text || 'Нет описания.'}</p></div>
            <div className="card-stats"><div><strong>{card.attack ?? '—'}</strong><small>АТАКА</small></div><div className="stat-divider"/><div><strong>{card.health ?? '—'}</strong><small>ЗДОРОВЬЕ</small></div><span className="card-id">#{card.id.slice(0, 5).toUpperCase()}</span></div>
            {session && <div className="card-controls"><button onClick={() => openEditCard(card)}><Pencil size={14}/> Изменить</button><button className="delete-control" onClick={() => void deleteCard(card)}><Trash2 size={14}/></button></div>}
          </article>)}</div>
        )}

        {!session && <section className="access-panel" id="access-panel"><div className="access-icon"><LockKeyhole size={20}/></div><div className="access-copy"><h3>Управление каталогом</h3><p>Авторизация открывает создание, редактирование и удаление карт.</p></div><form className="access-form" onSubmit={signIn}><input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Пароль администратора" autoComplete="current-password"/><button className="primary-button" disabled={busy || !password}>{busy ? 'Проверка…' : 'Войти'} <span>→</span></button>{loginError && <small className="login-error">{loginError}</small>}</form></section>}
        <footer className="footer"><span>HEARTHSTONE STUDIO</span><span>CATALOG MODULE · V0.1</span></footer>
      </main>

      {modal === 'card' && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setModal(null) }}><form className="modal card-modal" onSubmit={saveCard}>
        <div className="modal-header"><div><p className="eyebrow">КАРТОЧКА / РЕДАКТОР</p><h2>{editingId ? 'Редактирование карты' : 'Новая карта'}</h2></div><button type="button" className="icon-button" onClick={() => setModal(null)}><X/></button></div>
        <div className="form-grid"><label className="field full"><span>Название карты</span><input required maxLength={80} value={draft.name} onChange={e => setDraft({...draft, name:e.target.value})} placeholder="Название"/></label>
          <label className="field"><span>Стоимость</span><input type="number" min="0" max="99" required value={draft.cost} onChange={e => setDraft({...draft, cost:Number(e.target.value)})}/></label>
          <label className="field"><span>Редкость</span><select value={draft.rarity} onChange={e => setDraft({...draft, rarity:e.target.value})}>{rarities.map(r => <option key={r}>{r}</option>)}</select></label>
          <label className="field"><span>Тип карты</span><select value={draft.card_type} onChange={e => setDraft({...draft, card_type:e.target.value})}>{types.map(t => <option key={t}>{t}</option>)}</select></label>
          <label className="field"><span>Раса / школа</span><input value={draft.race_school} onChange={e => setDraft({...draft, race_school:e.target.value})} placeholder="Например, Дракон"/></label>
          <label className="field"><span>Класс</span><select value={draft.class_id ?? ''} onChange={e => setDraft({...draft, class_id:e.target.value || null})}><option value="">Без класса</option>{classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          {draft.card_type === 'Миньон' && <><label className="field"><span>Атака</span><input type="number" min="0" max="99" value={draft.attack ?? 0} onChange={e => setDraft({...draft, attack:Number(e.target.value)})}/></label><label className="field"><span>Здоровье</span><input type="number" min="0" max="99" value={draft.health ?? 1} onChange={e => setDraft({...draft, health:Number(e.target.value)})}/></label></>}
          <label className="field full"><span>Текст карты</span><textarea rows={4} value={draft.card_text} onChange={e => setDraft({...draft, card_text:e.target.value})} placeholder="Описание эффекта или способности"/></label>
        </div>
        <div className="modal-footer"><button type="button" className="secondary-button" onClick={() => setModal(null)}>Отмена</button><button className="primary-button" disabled={busy || !draft.name.trim()}>{busy ? 'Сохранение…' : 'Сохранить карту'}</button></div>
      </form></div>}

      {modal === 'classes' && <ClassManager classes={classes} onAdd={addClass} onDelete={deleteClass} onClose={() => setModal(null)}/>}
    </div>
  )
}

function ClassManager({ classes, onAdd, onDelete, onClose }: { classes: CardClass[]; onAdd: (name: string) => Promise<void>; onDelete: (item: CardClass) => Promise<void>; onClose: () => void }) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent) { event.preventDefault(); setBusy(true); await onAdd(name); setName(''); setBusy(false) }
  return <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}><section className="modal class-modal">
    <div className="modal-header"><div><p className="eyebrow">НАСТРОЙКИ СПРАВОЧНИКА</p><h2>Классы карт</h2></div><button className="icon-button" onClick={onClose}><X/></button></div>
    <form className="add-class-form" onSubmit={submit}><input value={name} onChange={e => setName(e.target.value)} placeholder="Название нового класса" maxLength={40}/><button className="primary-button" disabled={!name.trim() || busy}><Plus size={16}/> Добавить</button></form>
    <div className="class-list">{classes.map(item => <div className="class-row" key={item.id}><span><span className="class-dot"/>{item.name}</span>{['Нейтральный', 'Тестовый'].includes(item.name) ? <small>БАЗОВЫЙ</small> : <button className="delete-control" onClick={() => void onDelete(item)} title="Удалить класс"><Trash2 size={15}/></button>}</div>)}</div>
    <div className="modal-footer"><button className="secondary-button" onClick={onClose}>Закрыть</button></div>
  </section></div>
}
