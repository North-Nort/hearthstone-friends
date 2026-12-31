import { useEffect, useState, type ChangeEvent } from 'react'
import { ImagePlus, Shield, Zap, Save, X } from 'lucide-react'
import { supabase } from './supabase'

type Assets = {
  portrait_path: string | null
  hero_power_path: string | null
  hero_power_name: string | null
  hero_power_text: string | null
}

const emptyAssets: Assets = { portrait_path: null, hero_power_path: null, hero_power_name: 'Сила героя', hero_power_text: 'Наносит 2 урона герою противника' }

export default function ClassAssetsManager() {
  const [open, setOpen] = useState(false)
  const [assets, setAssets] = useState<Assets>(emptyAssets)
  const [portrait, setPortrait] = useState<File | null>(null)
  const [powerImage, setPowerImage] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (!supabase) return
    supabase.from('class_assets').select('*').eq('id', 'default').maybeSingle()
      .then(({ data, error }) => {
        if (data) setAssets({ ...emptyAssets, ...data })
        if (error) setMessage(error.message)
      })
  }, [])

  function url(path: string | null) {
    return path && supabase ? supabase.storage.from('card-art').getPublicUrl(path).data.publicUrl : ''
  }

  async function upload(file: File, label: string) {
    if (!supabase) throw new Error('Supabase не подключён.')
    const ext = file.name.split('.').pop()?.toLowerCase() || 'png'
    const path = `class-assets/${label}-${crypto.randomUUID()}.${ext}`
    const { error } = await supabase.storage.from('card-art').upload(path, file, { upsert: false, contentType: file.type })
    if (error) throw error
    return path
  }

  async function save() {
    if (!supabase) return
    setBusy(true)
    setMessage('')
    try {
      const portrait_path = portrait ? await upload(portrait, 'portrait') : assets.portrait_path
      const hero_power_path = powerImage ? await upload(powerImage, 'hero-power') : assets.hero_power_path
      const payload = { id: 'default', class_name: 'Самый обычный класс', portrait_path, hero_power_path, hero_power_name: assets.hero_power_name || 'Сила героя', hero_power_text: assets.hero_power_text || 'Наносит 2 урона герою противника', updated_at: new Date().toISOString() }
      const { error } = await supabase.from('class_assets').upsert(payload, { onConflict: 'id' })
      if (error) throw error
      setAssets(payload)
      setPortrait(null)
      setPowerImage(null)
      setMessage('Оформление класса сохранено.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось сохранить оформление класса.')
    } finally {
      setBusy(false)
    }
  }

  return <div className="class-assets-manager">
    <button className="secondary-button class-assets-open" onClick={() => setOpen(true)}><ImagePlus size={16}/> Оформление класса</button>
    {open && <div className="modal-backdrop" onMouseDown={event => event.target === event.currentTarget && setOpen(false)}>
      <section className="modal class-assets-modal">
        <button type="button" className="close" onClick={() => setOpen(false)}><X/></button>
        <div className="modal-heading"><div className="modal-icon"><Shield/></div><div><div className="eyebrow">НАСТРОЙКА ИГРОКА</div><h2>Оформление класса</h2></div></div>
        <p className="class-assets-help">Эти изображения будут отображаться у обоих игроков во время матча.</p>
        <label className="class-asset-upload"><span><Shield size={18}/> Портрет класса</span><input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(event: ChangeEvent<HTMLInputElement>) => setPortrait(event.target.files?.[0] ?? null)}/><small>{portrait?.name || (assets.portrait_path ? 'Изображение уже загружено — выбери файл для замены' : 'Выбери изображение портрета')}</small>{url(assets.portrait_path) && <img src={url(assets.portrait_path)} alt="Текущий портрет класса"/>}</label>
        <label className="class-asset-upload"><span><Zap size={18}/> Иллюстрация силы героя</span><input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(event: ChangeEvent<HTMLInputElement>) => setPowerImage(event.target.files?.[0] ?? null)}/><small>{powerImage?.name || (assets.hero_power_path ? 'Изображение уже загружено — выбери файл для замены' : 'Выбери изображение силы героя')}</small>{url(assets.hero_power_path) && <img src={url(assets.hero_power_path)} alt="Текущая иллюстрация силы героя"/>}</label>
        <label>Название силы героя<input value={assets.hero_power_name || ''} onChange={event => setAssets({ ...assets, hero_power_name: event.target.value })} maxLength={40}/></label>
        <label>Описание силы героя<input value={assets.hero_power_text || ''} onChange={event => setAssets({ ...assets, hero_power_text: event.target.value })} maxLength={120}/></label>
        {message && <div className={message.includes('сохранено') ? 'notice success' : 'notice error'}>{message}</div>}
        <button className="primary-button full" disabled={busy} onClick={save}><Save size={16}/> {busy ? 'Сохраняем…' : 'Сохранить оформление'}</button>
      </section>
    </div>}
  </div>
}
