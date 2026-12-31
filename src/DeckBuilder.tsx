import { useMemo, useState } from 'react'
import type { Card } from './types'
import { supabase } from './supabase'
import { ArrowLeft, Plus, Minus, Search, CheckCircle2 } from 'lucide-react'

export default function DeckBuilder({ cards, classNames, deckIds, onChange, onBack }: {
  cards: Card[]
  classNames: string[]
  deckIds: string[]
  onChange: (ids: string[]) => void
  onBack: () => void
}) {
  const [query, setQuery] = useState('')
  const [classFilter, setClassFilter] = useState('Все классы')
  const count = deckIds.length
  const selectedClass = cards.find(card => deckIds.includes(card.id))?.card_class || null
  const selected = useMemo(() => {
    const counts = new Map<string, number>()
    deckIds.forEach(id => counts.set(id, (counts.get(id) || 0) + 1))
    return counts
  }, [deckIds])
  const filtered = cards.filter(card =>
    card.card_type === 'Существо' &&
    (!query || card.name.toLocaleLowerCase('ru').includes(query.toLocaleLowerCase('ru'))) &&
    (classFilter === 'Все классы' || card.card_class === classFilter) &&
    (!selectedClass || card.card_class === selectedClass)
  )
  const classes = ['Все классы', ...classNames]
  function add(card: Card) {
    if (count >= 30 || (selected.get(card.id) || 0) >= 2 || (selectedClass && card.card_class !== selectedClass)) return
    onChange([...deckIds, card.id])
  }
  function remove(cardId: string) {
    const index = deckIds.lastIndexOf(cardId)
    if (index < 0) return
    onChange(deckIds.filter((_, i) => i !== index))
  }
  function clear() { onChange([]) }
  function imageUrl(path: string | null) { return path && supabase ? supabase.storage.from('card-art').getPublicUrl(path).data.publicUrl : '' }

  return <main className="main deck-builder">
    <div className="arena-heading">
      <div><div className="eyebrow">МАСТЕРСКАЯ КОЛОД</div><h1>Собери свою <span>колоду</span></h1><p>Добавь 30 карт из общей библиотеки. Одну карту можно взять не более двух раз.</p></div>
      <button className="secondary-button" onClick={onBack}><ArrowLeft size={16}/> Назад</button>
    </div>
    <div className="deck-progress">
      <div><strong>{count} / 30</strong><span>КАРТ В КОЛОДЕ</span></div>
      <div className="deck-progress-track"><i style={{ width: `${Math.min(100, count / 30 * 100)}%` }}/></div>
      <span className={count === 30 ? 'deck-valid' : 'deck-invalid'}>{selectedClass ? `Класс: ${selectedClass} · ` : ''}{count === 30 ? 'Колода готова' : `Осталось добавить ${30 - count}`}</span>
    </div>
    <div className="deck-workspace">
      <section className="deck-library">
        <div className="deck-toolbar"><div className="search"><Search size={17}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Поиск карт..."/></div><select value={classFilter} onChange={e => setClassFilter(e.target.value)}>{classes.map(c => <option key={c}>{c}</option>)}</select></div>
        <div className="deck-card-list deck-gallery">
          {filtered.map(card => <article className={`deck-pick-card ${(selected.get(card.id) || 0) > 0 ? 'is-selected' : ''}`} key={card.id} title={card.name}>
            <div className="deck-pick-art">{card.image_path && imageUrl(card.image_path) ? <img src={imageUrl(card.image_path)} alt={card.name}/> : <div className="deck-pick-empty">✦<span>Нет иллюстрации</span></div>}
              <span className="deck-pick-count">{selected.get(card.id) || 0}/2</span>
              <button aria-label={`Добавить ${card.name}`} disabled={count >= 30 || (selected.get(card.id) || 0) >= 2 || (!!selectedClass && card.card_class !== selectedClass)} onClick={() => add(card)}><Plus size={18}/></button>
            </div><div className="deck-pick-name">{card.name}</div>
          </article>)}
          {!filtered.length && <div className="empty-state">Карты не найдены.</div>}
        </div>
      </section>
      <aside className="deck-current">
        <div className="deck-current-heading"><h2>Твоя колода</h2><button className="text-button" onClick={clear} disabled={!count}>Очистить</button></div>
        {deckIds.length ? <ol className="deck-selected-grid">{deckIds.map((id, i) => {
          const card = cards.find(c => c.id === id)
          return <li key={`${id}-${i}`} title={card?.name || 'Карта удалена'}>{card?.image_path && imageUrl(card.image_path) ? <img className="deck-current-thumb" src={imageUrl(card.image_path)} alt={card.name}/> : <span className="deck-current-thumb deck-card-thumb-empty" aria-hidden="true">✦</span>}<button aria-label={`Убрать ${card?.name || 'карту'}`} onClick={() => remove(id)}><Minus size={14}/></button></li>
        })}</ol> : <div className="deck-empty">Добавляй карты из библиотеки слева.</div>}
        <div className="deck-footer">{count === 30 ? <><CheckCircle2 size={17}/> Колода готова к матчу</> : 'Для игры нужно ровно 30 карт'}</div>
      </aside>
    </div>
  </main>
}
