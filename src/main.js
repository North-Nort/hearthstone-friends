import { createClient } from '@supabase/supabase-js';
import './styles.css';

const $ = (s) => document.querySelector(s);
const esc = (v='') => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const defaults = ['Нейтральный','Воин'];
let cards = [];
let classes = [...defaults];
let supabase = null;
let shared = false;
let editingId = null;
let activeClass = 'Все классы';
let search = '';
let toastTimer;

const savedConfig = () => {
  try { return JSON.parse(localStorage.getItem('ths-config') || '{}'); } catch { return {}; }
};
const localCards = () => {
  try { return JSON.parse(localStorage.getItem('ths-cards') || '[]'); } catch { return []; }
};
const saveLocal = () => localStorage.setItem('ths-cards', JSON.stringify(cards));
function notify(message) {
  const el = $('#toast'); el.textContent = message; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}
function configClient(config) {
  if (config.url && config.key) {
    supabase = createClient(config.url, config.key);
    return true;
  }
  supabase = null; return false;
}
async function loadData() {
  const config = savedConfig();
  shared = configClient(config);
  if (shared) {
    try {
      const [c, k] = await Promise.all([
        supabase.from('cards').select('*').order('created_at', {ascending:false}),
        supabase.from('card_classes').select('*').order('name')
      ]);
      if (c.error) throw c.error;
      if (k.error) throw k.error;
      cards = c.data || [];
      classes = [...new Set([...defaults, ...(k.data || []).map(x => x.name)])];
    } catch (e) {
      shared = false; cards = localCards(); classes = [...defaults];
      notify('Не удалось подключиться к общей базе. Проверь настройки подключения.');
      console.error(e);
    }
  } else {
    cards = localCards(); classes = [...defaults];
  }
  render();
}
function cardMarkup(card) {
  const cost = Number(card.cost ?? 0);
  return `<article class="card-tile" data-id="${esc(card.id)}">
    <div class="tile-top"><span class="mana">${cost}</span><span class="class-tag">${esc(card.card_class || 'Нейтральный')}</span></div>
    <div class="tile-name">${esc(card.name)}</div>
    <div class="tile-type">${esc(card.card_type || 'Тип не указан')}${card.school_race ? ' · '+esc(card.school_race) : ''}</div>
    <p class="tile-description">${esc(card.description || 'Описание отсутствует')}</p>
    <div class="tile-bottom"><span class="stat attack"><b>⚔</b> ${esc(card.attack ?? '—')}</span><span class="stat health"><b>♥</b> ${esc(card.health ?? '—')}</span></div>
    <div class="tile-actions"><button class="small-btn edit-card" data-id="${esc(card.id)}">Изменить</button><button class="small-btn delete-card" data-id="${esc(card.id)}">Удалить</button></div>
  </article>`;
}
function render() {
  const filtered = cards.filter(c => (activeClass === 'Все классы' || (c.card_class || 'Нейтральный') === activeClass) &&
    [c.name,c.description,c.card_type,c.school_race,c.card_class].join(' ').toLowerCase().includes(search.toLowerCase()));
  $('#app').innerHTML = `
    <div class="ambient"></div>
    <header class="topbar"><a class="brand" href="#"><span class="brand-mark">T</span><span>Text<span>Hearthstone</span></span></a>
      <div class="top-actions"><span class="db-status ${shared?'connected':'local'}"><i></i>${shared?'Общая база':'Локальный режим'}</span><button class="settings-btn" id="settings">Настройки базы</button></div>
    </header>
    <main>
      <section class="hero"><div class="eyebrow"><span></span> БИБЛИОТЕКА КАРТ</div><h1>Коллекция, которая<br><em>всегда под рукой.</em></h1>
        <p>Общая библиотека карт Hearthstone. Добавляй, редактируй и находи нужное.</p>
        <div class="hero-actions"><button class="primary-btn" id="add-card"><span>＋</span> Добавить карту</button><span class="card-count">${cards.length} ${plural(cards.length,'карта','карты','карт')} в коллекции</span></div>
      </section>
      <section class="library">
        <div class="section-heading"><div><div class="eyebrow">АРХИВ</div><h2>Все карты</h2></div><div class="search-wrap"><span>⌕</span><input id="search" placeholder="Поиск по названию, описанию..." value="${esc(search)}"></div></div>
        <div class="filters"><button class="filter ${activeClass==='Все классы'?'active':''}" data-class="Все классы">Все классы <b>${cards.length}</b></button>${classes.map(c=>`<button class="filter ${activeClass===c?'active':''}" data-class="${esc(c)}">${esc(c)} <b>${cards.filter(x=>(x.card_class||'Нейтральный')===c).length}</b></button>`).join('')}<button class="add-class" id="add-class">＋ Класс</button></div>
        ${filtered.length ? `<div class="card-grid">${filtered.map(cardMarkup).join('')}</div>` : `<div class="empty"><div class="empty-icon">✧</div><h3>${cards.length?'Ничего не найдено':'Здесь пока пусто'}</h3><p>${cards.length?'Попробуй изменить запрос или выбрать другой класс.':'Добавь первую карту — и начни собирать свою библиотеку.'}</p>${cards.length?'':'<button class="primary-btn" id="empty-add">＋ Добавить первую карту</button>'}</div>`}
      </section>
      <footer><span>TEXTHEARTHSTONE</span><span>Собираем знания. Сохраняем легенды.</span></footer>
    </main>
    <div id="modal-root"></div><div id="toast" class="toast"></div>`;
  $('#settings').onclick = openSettings;
  $('#add-card').onclick = () => openCard();
  $('#empty-add')?.addEventListener('click', () => openCard());
  $('#add-class').onclick = addClass;
  $('#search').addEventListener('input', e => { search=e.target.value; const pos=e.target.selectionStart; render(); $('#search').focus(); $('#search').setSelectionRange(pos,pos); });
  document.querySelectorAll('[data-class]').forEach(b=>b.onclick=()=>{activeClass=b.dataset.class;render();});
  document.querySelectorAll('.edit-card').forEach(b=>b.onclick=()=>openCard(cards.find(c=>String(c.id)===b.dataset.id)));
  document.querySelectorAll('.delete-card').forEach(b=>b.onclick=()=>deleteCard(b.dataset.id));
}
function plural(n,a,b,c){const x=n%10,y=n%100;return y>10&&y<20?c:x===1?a:x>1&&x<5?b:c;}
function openCard(card=null) {
  editingId = card?.id ?? null;
  $('#modal-root').innerHTML = `<div class="modal-backdrop" id="backdrop"><form class="modal" id="card-form">
    <div class="modal-head"><div><div class="eyebrow">${card?'РЕДАКТИРОВАНИЕ':'НОВАЯ ЗАПИСЬ'}</div><h2>${card?'Изменить карту':'Добавить карту'}</h2></div><button type="button" class="close" id="close-modal">×</button></div>
    <label class="field full">Название карты<input name="name" required maxlength="90" placeholder="Например, Огненный шар" value="${esc(card?.name||'')}"></label>
    <div class="form-grid">
      <label class="field">Стоимость<input name="cost" type="number" min="0" max="99" value="${esc(card?.cost??0)}"></label>
      <label class="field">Атака<input name="attack" type="number" min="0" max="999" placeholder="—" value="${esc(card?.attack??'')}"></label>
      <label class="field">Здоровье<input name="health" type="number" min="0" max="999" placeholder="—" value="${esc(card?.health??'')}"></label>
      <label class="field">Тип карты<select name="card_type">${['Миньон','Заклинание','Оружие','Герой','Место','Другое'].map(x=>`<option ${card?.card_type===x?'selected':''}>${x}</option>`).join('')}</select></label>
      <label class="field">Класс<select name="card_class">${classes.map(x=>`<option ${(card?.card_class||'Нейтральный')===x?'selected':''}>${esc(x)}</option>`).join('')}</select></label>
      <label class="field">Раса / школа заклинаний<input name="school_race" placeholder="Например, Дракон / Огонь" value="${esc(card?.school_race||'')}"></label>
    </div>
    <label class="field full">Описание<textarea name="description" rows="4" placeholder="Текст карты...">${esc(card?.description||'')}</textarea></label>
    <div class="modal-actions"><button type="button" class="secondary-btn" id="cancel">Отмена</button><button class="primary-btn" type="submit">${card?'Сохранить изменения':'Добавить карту'}</button></div>
  </form></div>`;
  $('#close-modal').onclick=closeModal; $('#cancel').onclick=closeModal;
  $('#backdrop').addEventListener('click',e=>{if(e.target.id==='backdrop')closeModal();});
  $('#card-form').onsubmit=saveCard;
}
function closeModal(){ $('#modal-root').innerHTML=''; editingId=null; }
async function saveCard(e){
  e.preventDefault();
  const f=new FormData(e.target);
  const data={name:f.get('name').trim(),cost:Number(f.get('cost')||0),attack:f.get('attack')===''?null:Number(f.get('attack')),health:f.get('health')===''?null:Number(f.get('health')),card_type:f.get('card_type'),card_class:f.get('card_class'),school_race:f.get('school_race').trim(),description:f.get('description').trim()};
  if(!data.name){notify('Укажи название карты');return;}
  try{
    if(shared){
      const q=editingId?supabase.from('cards').update(data).eq('id',editingId):supabase.from('cards').insert(data);
      const {error}=await q; if(error)throw error;
      const {data:rows,error:readError}=await supabase.from('cards').select('*').order('created_at',{ascending:false});if(readError)throw readError;cards=rows||[];
    }else{
      if(editingId){cards=cards.map(c=>String(c.id)===String(editingId)?{...c,...data}:c);}
      else cards.unshift({...data,id:crypto.randomUUID(),created_at:new Date().toISOString()});
      saveLocal();
    }
    closeModal();render();notify('Карта сохранена');
  }catch(err){notify('Не удалось сохранить: '+err.message);console.error(err);}
}
async function deleteCard(id){
  if(!confirm('Удалить эту карту? Это действие нельзя отменить.'))return;
  try{
    if(shared){const {error}=await supabase.from('cards').delete().eq('id',id);if(error)throw error;cards=cards.filter(c=>String(c.id)!==String(id));}
    else{cards=cards.filter(c=>String(c.id)!==String(id));saveLocal();}
    render();notify('Карта удалена');
  }catch(e){notify('Ошибка удаления: '+e.message);}
}
async function addClass(){
  const name=prompt('Название нового класса');if(!name||!name.trim())return;
  const value=name.trim();
  if(classes.some(c=>c.toLowerCase()===value.toLowerCase())){notify('Такой класс уже есть');return;}
  try{
    if(shared){const {error}=await supabase.from('card_classes').insert({name:value});if(error)throw error;}
    classes.push(value);activeClass=value;render();notify('Класс добавлен');
  }catch(e){notify('Не удалось добавить класс: '+e.message);}
}
function openSettings(){
  const c=savedConfig();
  $('#modal-root').innerHTML=`<div class="modal-backdrop" id="backdrop"><form class="modal settings-modal" id="settings-form">
    <div class="modal-head"><div><div class="eyebrow">ПОДКЛЮЧЕНИЕ</div><h2>Общая база данных</h2></div><button type="button" class="close" id="close-modal">×</button></div>
    <p class="settings-copy">Чтобы все посетители видели одни и те же карты и могли их редактировать, подключи проект Supabase. Ключ должен быть публичным <b>anon/publishable</b>, не service_role.</p>
    <label class="field full">Project URL<input name="url" type="url" placeholder="https://xxxx.supabase.co" value="${esc(c.url||'')}"></label>
    <label class="field full">Anon / publishable key<textarea name="key" rows="3" placeholder="Вставь публичный ключ Supabase">${esc(c.key||'')}</textarea></label>
    <div class="setup-note">Сначала выполни SQL из файла <code>supabase/schema.sql</code> в SQL Editor своего проекта Supabase. Без этого приложение работает в локальном режиме только в этом браузере.</div>
    <div class="modal-actions"><button type="button" class="secondary-btn" id="local-mode">Локальный режим</button><button class="primary-btn" type="submit">Подключить базу</button></div>
  </form></div>`;
  $('#close-modal').onclick=closeModal;$('#backdrop').onclick=e=>{if(e.target.id==='backdrop')closeModal();};
  $('#local-mode').onclick=()=>{localStorage.removeItem('ths-config');closeModal();loadData();};
  $('#settings-form').onsubmit=async e=>{
    e.preventDefault();const f=new FormData(e.target);const cfg={url:f.get('url').trim(),key:f.get('key').trim()};
    if(!cfg.url||!cfg.key){notify('Нужны оба значения');return;}
    localStorage.setItem('ths-config',JSON.stringify(cfg));closeModal();await loadData();
  };
}
render();
loadData();
