import { useEffect, useState, type ChangeEvent } from 'react'
import { createPortal } from 'react-dom'
import { ImagePlus, Shield, Zap, Save, X, Plus, Trash2 } from 'lucide-react'
import { supabase } from './supabase'

type Assets = {
  id: string
  class_name: string
  portrait_path: string | null
  hero_power_path: string | null
  hero_power_name: string | null
  hero_power_text: string | null
}
type AssetFields = Omit<Assets, 'id' | 'class_name'>

const defaults: AssetFields = {
  portrait_path: null,
  hero_power_path: null,
  hero_power_name: 'Сила героя',
  hero_power_text: 'Наносит 2 урона герою противника',
}

export default function ClassAssetsManager({ onClassesChange }: { onClassesChange?: (names: string[]) => void }) {
  const [open, setOpen] = useState(false)
  const [classes, setClasses] = useState<Assets[]>([])
  const [id, setId] = useState('default')
  const [name, setName] = useState('Самый обычный класс')
  const [assets, setAssets] = useState<AssetFields>(defaults)
  const [portrait, setPortrait] = useState<File | null>(null)
  const [powerImage, setPowerImage] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  async function load() {
    if (!supabase) return
    const { data, error } = await supabase.from('class_assets').select('*').order('class_name')
    if (error) { setMessage(error.message); return }
    const rows = (data ?? []) as Assets[]
    setClasses(rows)
    onClassesChange?.(rows.map(x => x.class_name))
    if (rows.length) {
      const item = rows.find(x => x.id === id) || rows[0]
      setId(item.id)
      setName(item.class_name)
      setAssets({ ...defaults, ...item })
    }
  }

  useEffect(() => { void load() }, [])

  function choose(item: Assets) {
    setId(item.id)
    setName(item.class_name)
    setAssets({ ...defaults, ...item })
    setPortrait(null)
    setPowerImage(null)
    setMessage('')
  }

  function url(path: string | null) {
    return path && supabase ? supabase.storage.from('card-art').getPublicUrl(path).data.publicUrl : ''
  }

  async function upload(file: File, label: string) {
    if (!supabase) throw new Error('Supabase не подключён')
    const ext = file.name.split('.').pop() || 'png'
    const path = `class-assets/${label}-${crypto.randomUUID()}.${ext}`
    const { error } = await supabase.storage.from('card-art').upload(path, file, { upsert: false, contentType: file.type })
    if (error) throw error
    return path
  }

  async function add() {
    if (!supabase) return
    const value = window.prompt('Название нового класса')?.trim()
    if (!value) return
    if (classes.some(x => x.class_name.toLowerCase() === value.toLowerCase())) {
      setMessage('Такой класс уже существует.')
      return
    }
    setBusy(true)
    const { data, error } = await supabase.from('class_assets').insert({ id: crypto.randomUUID(), class_name: value, ...defaults }).select('*').single()
    if (error) setMessage(error.message)
    else if (data) {
      await load()
      choose(data as Assets)
      setMessage('Класс создан.')
    }
    setBusy(false)
  }

  async function save() {
    if (!supabase) return
    const value = name.trim()
    if (!value) { setMessage('Укажи название класса.'); return }
    if (classes.some(x => x.id !== id && x.class_name.toLowerCase() === value.toLowerCase())) {
      setMessage('Такой класс уже существует.')
      return
    }
    setBusy(true)
    setMessage('')
    try {
      const old = classes.find(x => x.id === id)
      const payload = {
        id,
        class_name: value,
        portrait_path: portrait ? await upload(portrait, 'portrait') : assets.portrait_path,
        hero_power_path: powerImage ? await upload(powerImage, 'hero-power') : assets.hero_power_path,
        hero_power_name: assets.hero_power_name || 'Сила героя',
        hero_power_text: assets.hero_power_text || 'Наносит 2 урона герою противника',
        updated_at: new Date().toISOString(),
      }
      const { error } = await supabase.from('class_assets').upsert(payload, { onConflict: 'id' })
      if (error) throw error
      if (old && old.class_name !== value) {
        const result = await supabase.from('cards').update({ card_class: value }).eq('card_class', old.class_name)
        if (result.error) throw result.error
      }
      setMessage('Класс и оформление сохранены.')
      setPortrait(null)
      setPowerImage(null)
      await load()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Ошибка сохранения')
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!supabase || classes.length < 2) { setMessage('Нельзя удалить последний класс.'); return }
    const old = classes.find(x => x.id === id)
    const fallback = classes.find(x => x.id !== id)
    if (!old || !fallback || !window.confirm(`Удалить «${old.class_name}»? Его карты перейдут в «${fallback.class_name}».`)) return
    setBusy(true)
    const result = await supabase.from('cards').update({ card_class: fallback.class_name }).eq('card_class', old.class_name)
    if (result.error) {
      setMessage(result.error.message)
      setBusy(false)
      return
    }
    const deleted = await supabase.from('class_assets').delete().eq('id', id)
    if (deleted.error) setMessage(deleted.error.message)
    else {
      setMessage('Класс удалён, карты перенесены.')
      setId(fallback.id)
      await load()
    }
    setBusy(false)
  }

  return (
    <div className="class-assets-manager">
      <button className="secondary-button class-assets-open" onClick={() => setOpen(true)}><ImagePlus size={16} /> Классы и оформление</button>
      {open && createPortal(<div className="modal-backdrop" onMouseDown={event => event.target === event.currentTarget && setOpen(false)}>
        <section className="modal class-assets-modal">
          <button type="button" className="close" onClick={() => setOpen(false)}><X /></button>
          <div className="modal-heading"><div className="modal-icon"><Shield /></div><div><div className="eyebrow">МАСТЕРСКАЯ ИГРЫ</div><h2>Управление классами</h2></div></div>
          <div className="class-manager-list">
            {classes.map(item => <button type="button" key={item.id} className={item.id === id ? 'class-manager-item active' : 'class-manager-item'} onClick={() => choose(item)}>{item.class_name}</button>)}
            <button type="button" className="class-manager-add" onClick={add} disabled={busy}><Plus size={15} /> Добавить класс</button>
          </div>
          <label>Название класса<input value={name} onChange={event => setName(event.target.value)} maxLength={60} /></label>
          <p className="class-assets-help">Оформление появится в матче у игрока, чья колода состоит из карт этого класса.</p>
          <label className="class-asset-upload"><span><Shield size={18} /> Портрет класса</span><input type="file" accept="image/*" onChange={(event: ChangeEvent<HTMLInputElement>) => setPortrait(event.target.files?.[0] ?? null)} /><small>{portrait?.name || 'Выбери портрет (можно оставить прежний)'}</small>{url(assets.portrait_path) && <img src={url(assets.portrait_path)} alt="Портрет класса" />}</label>
          <label className="class-asset-upload"><span><Zap size={18} /> Иллюстрация силы героя</span><input type="file" accept="image/*" onChange={(event: ChangeEvent<HTMLInputElement>) => setPowerImage(event.target.files?.[0] ?? null)} /><small>{powerImage?.name || 'Выбери иллюстрацию силы героя'}</small>{url(assets.hero_power_path) && <img src={url(assets.hero_power_path)} alt="Сила героя" />}</label>
          <label>Название силы героя<input value={assets.hero_power_name || ''} onChange={event => setAssets({ ...assets, hero_power_name: event.target.value })} maxLength={40} /></label>
          <label>Описание силы героя<input value={assets.hero_power_text || ''} onChange={event => setAssets({ ...assets, hero_power_text: event.target.value })} maxLength={120} /></label>
          {message && <div className={/сохран|создан|удалён/.test(message) ? 'notice success' : 'notice error'}>{message}</div>}
          <div className="class-manager-actions">
            <button className="secondary-button" disabled={busy || classes.length < 2} onClick={remove}><Trash2 size={15} /> Удалить класс</button>
            <button className="primary-button" disabled={busy} onClick={save}><Save size={16} /> {busy ? 'Сохраняем…' : 'Сохранить класс'}</button>
          </div>
        </section>
      </div>, document.body)}
    </div>
  )
}
