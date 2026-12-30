import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { createClient } from "@supabase/supabase-js";
import "./style.css";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = url && key ? createClient(url, key) : null;

const blank = { name:"", mana:1, attack:1, health:1, card_type:"Существо", tribe_school:"", card_class:"Нейтральный", rarity:"Обычная", card_text:"" };
function App() {
  const [session,setSession] = useState(null);
  const [email,setEmail] = useState("");
  const [password,setPassword] = useState("");
  const [authMode,setAuthMode] = useState("in");
  const [cards,setCards] = useState([]);
  const [form,setForm] = useState(blank);
  const [file,setFile] = useState(null);
  const [editing,setEditing] = useState(null);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const [search,setSearch] = useState("");
  const [filterClass,setFilterClass] = useState("Все классы");

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({data}) => setSession(data.session));
    const {data:{subscription}} = supabase.auth.onAuthStateChange((_event,s) => setSession(s));
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => { loadCards(); }, []);
  async function loadCards() {
    if (!supabase) return;
    const {data,error} = await supabase.from("cards").select("*").order("created_at",{ascending:false});
    if (error) setMessage(error.message); else setCards(data || []);
  }
  async function signIn(e) {
    e.preventDefault(); setBusy(true); setMessage("");
    const fn = authMode === "up" ? supabase.auth.signUp : supabase.auth.signInWithPassword;
    const {error} = await fn({email,password});
    setMessage(error ? error.message : (authMode === "up" ? "Проверь почту для подтверждения регистрации." : "Вход выполнен."));
    setBusy(false);
  }
  function startEdit(card) {
    setEditing(card.id);
    setForm({...card});
    setFile(null);
    window.scrollTo({top:0,behavior:"smooth"});
  }
  function resetForm() { setForm(blank); setFile(null); setEditing(null); }
  async function saveCard(e) {
    e.preventDefault();
    if (!session) return setMessage("Сначала войди в аккаунт.");
    setBusy(true); setMessage("");
    let image_path = form.image_path || null;
    if (file) {
      const ext = file.name.split(".").pop().toLowerCase().replace(/[^a-z0-9]/g,"") || "jpg";
      const path = `${session.user.id}/${crypto.randomUUID()}.${ext}`;
      const {error:uploadError} = await supabase.storage.from("card-images").upload(path,file,{upsert:false,contentType:file.type});
      if (uploadError) { setMessage("Ошибка загрузки изображения: " + uploadError.message); setBusy(false); return; }
      image_path = path;
    }
    const payload = {
      name:form.name.trim(), mana:Number(form.mana), attack:Number(form.attack), health:Number(form.health),
      card_type:form.card_type, tribe_school:form.tribe_school || null, card_class:form.card_class || null,
      rarity:form.rarity || null, card_text:form.card_text || null, image_path
    };
    const result = editing
      ? await supabase.from("cards").update(payload).eq("id",editing)
      : await supabase.from("cards").insert({...payload,created_by:session.user.id});
    if (result.error) setMessage("Не удалось сохранить: " + result.error.message);
    else { setMessage(editing ? "Карта обновлена." : "Карта добавлена."); resetForm(); await loadCards(); }
    setBusy(false);
  }
  async function removeCard(card) {
    if (!confirm(`Удалить карту «${card.name}»?`)) return;
    const {error} = await supabase.from("cards").delete().eq("id",card.id);
    setMessage(error ? error.message : "Карта удалена.");
    if (!error) loadCards();
  }
  const visible = useMemo(() => cards.filter(c =>
    c.name.toLowerCase().includes(search.toLowerCase()) &&
    (filterClass === "Все классы" || c.card_class === filterClass)
  ),[cards,search,filterClass]);
  const classes = ["Все классы",...new Set(cards.map(c=>c.card_class).filter(Boolean))];

  if (!supabase) return <main className="setup"><h1>Hearthstone Friends</h1><p>Не заданы параметры Supabase. Добавь переменные окружения в файл <code>.env</code> по примеру из <code>.env.example</code>.</p></main>;
  return <main className="wrap">
    <header><div><div className="eyebrow">ВАША КОЛЛЕКЦИЯ</div><h1>Hearthstone <span>Friends</span></h1><p>Авторские карты вашей компании</p></div>
      {session ? <button className="secondary" onClick={()=>supabase.auth.signOut()}>Выйти</button> : null}
    </header>
    {!session ? <section className="panel auth"><h2>{authMode==="in"?"Вход":"Регистрация"}</h2><form onSubmit={signIn}>
      <label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required/></label>
      <label>Пароль<input type="password" value={password} onChange={e=>setPassword(e.target.value)} minLength="6" required/></label>
      <button disabled={busy}>{busy?"Подождите…":authMode==="in"?"Войти":"Создать аккаунт"}</button>
    </form><button className="link" onClick={()=>setAuthMode(authMode==="in"?"up":"in")}>{authMode==="in"?"Нет аккаунта? Зарегистрироваться":"Уже есть аккаунт? Войти"}</button></section>
    : <section className="panel"><h2>{editing?"Редактировать карту":"Добавить карту"}</h2><form className="editor" onSubmit={saveCard}>
      <label className="wide">Название<input value={form.name} onChange={e=>setForm({...form,name:e.target.value})} required maxLength="100"/></label>
      <label className="wide">Изображение карты<input type="file" accept="image/*" onChange={e=>setFile(e.target.files?.[0]||null)}/></label>
      {form.image_path && !file && <p className="hint wide">У изображения уже есть сохранённый файл. Выбери новый файл, чтобы заменить его.</p>}
      <label>Мана<input type="number" min="0" max="99" value={form.mana} onChange={e=>setForm({...form,mana:e.target.value})} required/></label>
      <label>Атака<input type="number" min="0" max="999" value={form.attack} onChange={e=>setForm({...form,attack:e.target.value})} required/></label>
      <label>Здоровье<input type="number" min="0" max="999" value={form.health} onChange={e=>setForm({...form,health:e.target.value})} required/></label>
      <label>Тип карты<select value={form.card_type} onChange={e=>setForm({...form,card_type:e.target.value})}><option>Существо</option><option>Заклинание</option><option>Оружие</option></select></label>
      <label>Раса / школа заклинаний<input value={form.tribe_school||""} onChange={e=>setForm({...form,tribe_school:e.target.value})} placeholder="Например, Зверь"/></label>
      <label>Класс<input value={form.card_class||""} onChange={e=>setForm({...form,card_class:e.target.value})} placeholder="Например, Охотник"/></label>
      <label>Редкость<select value={form.rarity||"Обычная"} onChange={e=>setForm({...form,rarity:e.target.value})}><option>Обычная</option><option>Редкая</option><option>Эпическая</option><option>Легендарная</option></select></label>
      <label className="wide">Текст карты<textarea rows="3" value={form.card_text||""} onChange={e=>setForm({...form,card_text:e.target.value})}/></label>
      <div className="actions wide"><button disabled={busy}>{busy?"Сохраняем…":editing?"Сохранить изменения":"Добавить карту"}</button>{editing&&<button type="button" className="secondary" onClick={resetForm}>Отмена</button>}</div>
    </form></section>}
    <section className="collection"><div className="collection-head"><div><div className="eyebrow">БИБЛИОТЕКА</div><h2>Карты <small>{cards.length}</small></h2></div><button className="secondary" onClick={loadCards}>Обновить</button></div>
      <div className="filters"><input placeholder="Поиск по названию…" value={search} onChange={e=>setSearch(e.target.value)}/><select value={filterClass} onChange={e=>setFilterClass(e.target.value)}>{classes.map(c=><option key={c}>{c}</option>)}</select></div>
      {visible.length===0?<div className="empty">Пока карт нет. Войди в аккаунт и добавь первую карту.</div>:<div className="grid">{visible.map(card=>{
        const img=card.image_path?supabase.storage.from("card-images").getPublicUrl(card.image_path).data.publicUrl:null;
        return <article className="card" key={card.id}><div className="art">{img?<img src={img} alt=""/>:<span>Нет изображения</span>}<b className="mana">{card.mana}</b></div><div className="cardbody"><h3>{card.name}</h3><div className="tags"><span>{card.card_class||"Без класса"}</span><span>{card.rarity||"Без редкости"}</span></div><p>{card.card_text||"Без текста карты"}</p><div className="stats"><b>⚔ {card.attack}</b><b>♥ {card.health}</b></div>{session&&<div className="cardactions"><button className="secondary" onClick={()=>startEdit(card)}>Изменить</button><button className="danger" onClick={()=>removeCard(card)}>Удалить</button></div>}</div></article>
      })}</div>}
    </section>
    {message&&<div className="notice">{message}</div>}
    <footer>Тестовая версия · Только каталог карт, без игровых механик</footer>
  </main>;
}
createRoot(document.getElementById("root")).render(<App/>);