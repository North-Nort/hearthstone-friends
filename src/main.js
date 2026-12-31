import { createClient } from '@supabase/supabase-js';
import './styles.css';

const $ = s => document.querySelector(s);
const esc = (v='') => String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const baseClasses=[{name:'Нейтральный'},{name:'Воин'}];
let cards=[], classes=[...baseClasses], supabase=null, shared=false, editingId=null, search='', activeClass='Все классы', toastTimer;
const savedConfig=()=>{try{return JSON.parse(localStorage.getItem('ths-config')||'{}')}catch{return {}}};
const localCards=()=>{try{return JSON.parse(localStorage.getItem('ths-cards')||'[]')}catch{return []}};
const localClasses=()=>{try{return JSON.parse(localStorage.getItem('ths-classes')||'null')||baseClasses}catch{return baseClasses}};
const saveLocal=()=>{localStorage.setItem('ths-cards',JSON.stringify(cards));localStorage.setItem('ths-classes',JSON.stringify(classes))};
function notify(m){const el=$('#toast');if(!el)return;el.textContent=m;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),3200)}
function configClient(c){if(c.url&&c.key){supabase=createClient(c.url,c.key);return true}supabase=null;return false}
async function loadData(){
 shared=configClient(savedConfig());
 if(shared){try{
  const [a,b]=await Promise.all([supabase.from('cards').select('*').order('created_at',{ascending:false}),supabase.from('card_classes').select('*').order('name')]);
  if(a.error)throw a.error;if(b.error)throw b.error;
  cards=a.data||[];classes=[...baseClasses,...(b.data||[]).filter(x=>!baseClasses.some(d=>d.name===x.name))];
 }catch(e){shared=false;cards=localCards();classes=localClasses();notify('Ошибка общей базы: '+e.message);console.error(e)}}
 else{cards=localCards();classes=localClasses()}
 render();
}
function classInfo(name){return classes.find(x=>(typeof x==='string'?x:x.name)===name)||{name}}
function className(x){return typeof x==='string'?x:x.name}
function classBadge(name){const c=classInfo(name);return '<span class="class-visuals">'+(c.portrait_url?'<img class="class-mini" src="'+esc(c.portrait_url)+'" alt="Портрет">':'')+(c.ability_url?'<img class="ability-mini" src="'+esc(c.ability_url)+'" alt="Абилка">':'')+'</span>'}
function cardMarkup(c){
 const art=c.art_url?'<img class="card-art" src="'+esc(c.art_url)+'" alt="">':'<div class="card-art-placeholder"><span>✧</span><small>АРТ КАРТЫ</small></div>';
 return `<article class="card-tile"><div class="art-frame">${art}<span class="mana">${esc(c.cost??0)}</span></div><div class="tile-content"><div class="tile-top"><span class="class-tag">${classBadge(c.card_class)}${esc(c.card_class||'Нейтральный')}</span><span class="tile-type">${esc(c.card_type||'')}</span></div><div class="tile-name">${esc(c.name)}</div><div class="tile-school">${esc(c.school_race||'')}</div><p class="tile-description">${esc(c.description||'Описание отсутствует')}</p><div class="tile-bottom"><span class="stat attack">⚔ ${esc(c.attack??'—')}</span><span class="stat health">♥ ${esc(c.health??'—')}</span></div><div class="tile-actions"><button class="small-btn edit-card" data-id="${esc(c.id)}">Изменить</button><button class="small-btn delete-card" data-id="${esc(c.id)}">Удалить</button></div></div></article>`;
}
function render(){
 const filtered=cards.filter(c=>(activeClass==='Все классы'||(c.card_class||'Нейтральный')===activeClass)&&[c.name,c.description,c.card_type,c.school_race,c.card_class].join(' ').toLowerCase().includes(search.toLowerCase()));
 $('#app').innerHTML=`<div class="ambient"></div><header class="topbar"><a class="brand" href="#"><span class="brand-mark">T</span><span>Text<span>Hearthstone</span></span></a><div class="top-actions"><span class="db-status ${shared?'connected':'local'}"><i></i>${shared?'Общая база':'Локальный режим'}</span><button class="settings-btn" id="settings">Настройки базы</button></div></header><main>
 <section class="hero"><div class="eyebrow"><span></span> БИБЛИОТЕКА КАРТ</div><h1>Коллекция, которая<br><em>всегда под рукой.</em></h1><p>Общая библиотека карт Hearthstone. Добавляй, редактируй и находи нужное.</p><div class="hero-actions"><button class="primary-btn" id="add-card">＋ Добавить карту</button><span class="card-count">${cards.length} ${plural(cards.length,'карта','карты','карт')} в коллекции</span></div></section>
 <section class="library"><div class="section-heading"><div><div class="eyebrow">АРХИВ</div><h2>Все карты</h2></div><div class="search-wrap"><span>⌕</span><input id="search" placeholder="Поиск по названию, описанию..." value="${esc(search)}"></div></div>
 <div class="filters"><button class="filter ${activeClass==='Все классы'?'active':''}" data-class="Все классы">Все классы <b>${cards.length}</b></button>${classes.map(x=>{const n=className(x);return `<button class="filter ${activeClass===n?'active':''}" data-class="${esc(n)}">${classBadge(n)}${esc(n)} <b>${cards.filter(c=>(c.card_class||'Нейтральный')===n).length}</b></button>`}).join('')}<button class="add-class" id="add-class">＋ Создать класс</button></div>
 ${filtered.length?'<div class="card-grid">'+filtered.map(cardMarkup).join('')+'</div>':'<div class="empty"><div class="empty-icon">✧</div><h3>'+(cards.length?'Ничего не найдено':'Здесь пока пусто')+'</h3><p>'+(cards.length?'Попробуй изменить запрос или выбрать другой класс.':'Добавь первую карту — и начни собирать свою библиотеку.')+'</p>'+(cards.length?'':'<button class="primary-btn" id="empty-add">＋ Добавить первую карту</button>')+'</div>'}
 </section><footer><span>TEXTHEARTHSTONE</span><span>Собираем знания. Сохраняем легенды.</span></footer></main><div id="modal-root"></div><div id="toast" class="toast"></div>`;
 $('#settings').onclick=openSettings;$('#add-card').onclick=()=>openCard();$('#empty-add')?.addEventListener('click',()=>openCard());$('#add-class').onclick=openClass;
 $('#search').addEventListener('input',e=>{search=e.target.value;const p=e.target.selectionStart;render();$('#search').focus();$('#search').setSelectionRange(p,p)});
 document.querySelectorAll('[data-class]').forEach(b=>b.onclick=()=>{activeClass=b.dataset.class;render()});
 document.querySelectorAll('.edit-card').forEach(b=>b.onclick=()=>openCard(cards.find(c=>String(c.id)===b.dataset.id)));
 document.querySelectorAll('.delete-card').forEach(b=>b.onclick=()=>deleteCard(b.dataset.id));
}
function plural(n,a,b,c){const x=n%10,y=n%100;return y>10&&y<20?c:x===1?a:x>1&&x<5?b:c}
function modal(html){$('#modal-root').innerHTML='<div class="modal-backdrop" id="backdrop">'+html+'</div>';$('#backdrop').addEventListener('click',e=>{if(e.target.id==='backdrop')closeModal()});$('#close-modal').onclick=closeModal}
function closeModal(){$('#modal-root').innerHTML='';editingId=null}
function fileField(label,name,current){return `<label class="field full"> ${label}<input type="file" name="${name}" accept="image/*"><span class="file-hint">${current?'<img class="file-preview" src="'+esc(current)+'" alt="Текущая картинка">':'PNG, JPG или WEBP'}</span></label>`}
async function uploadImage(file,folder){
 if(!file)return null;if(!shared)throw new Error('Загрузка изображений требует подключения общей базы Supabase.');
 if(!file.type.startsWith('image/'))throw new Error('Можно загружать только изображения.');
 if(file.size>8*1024*1024)throw new Error('Размер изображения не должен превышать 8 МБ.');
 const ext=(file.name.split('.').pop()||'jpg').replace(/[^a-z0-9]/gi,'').toLowerCase()||'jpg';
 const path=folder+'/'+crypto.randomUUID()+'.'+ext;
 const {error}=await supabase.storage.from('card-assets').upload(path,file,{upsert:false,contentType:file.type});
 if(error)throw error;
 return supabase.storage.from('card-assets').getPublicUrl(path).data.publicUrl;
}
function openCard(card=null){
 editingId=card?.id??null;
 modal(`<form class="modal" id="card-form"><div class="modal-head"><div><div class="eyebrow">${card?'РЕДАКТИРОВАНИЕ':'НОВАЯ ЗАПИСЬ'}</div><h2>${card?'Изменить карту':'Добавить карту'}</h2></div><button type="button" class="close" id="close-modal">×</button></div>
 <label class="field full">Название карты<input name="name" required maxlength="90" placeholder="Например, Огненный шар" value="${esc(card?.name||'')}"></label>
 ${fileField('Иллюстрация карты','art',card?.art_url)}
 <div class="form-grid"><label class="field">Стоимость<input name="cost" type="number" min="0" max="99" value="${esc(card?.cost??0)}"></label><label class="field">Атака<input name="attack" type="number" min="0" max="999" placeholder="—" value="${esc(card?.attack??'')}"></label><label class="field">Здоровье<input name="health" type="number" min="0" max="999" placeholder="—" value="${esc(card?.health??'')}"></label><label class="field">Тип карты<select name="card_type">${['Миньон','Заклинание','Оружие','Герой','Место','Другое'].map(x=>'<option '+(card?.card_type===x?'selected':'')+'>'+x+'</option>').join('')}</select></label><label class="field">Класс<select name="card_class">${classes.map(x=>{const n=className(x);return '<option '+((card?.card_class||'Нейтральный')===n?'selected':'')+'>'+esc(n)+'</option>'}).join('')}</select></label><label class="field">Раса / школа заклинаний<input name="school_race" placeholder="Дракон / Огонь" value="${esc(card?.school_race||'')}"></label></div>
 <label class="field full">Описание<textarea name="description" rows="4" placeholder="Текст карты...">${esc(card?.description||'')}</textarea></label><div class="modal-actions"><button type="button" class="secondary-btn" id="cancel">Отмена</button><button class="primary-btn" type="submit">${card?'Сохранить изменения':'Добавить карту'}</button></div></form>`);
 $('#cancel').onclick=closeModal;$('#card-form').onsubmit=saveCard;
}
async function saveCard(e){
 e.preventDefault();const form=e.target,f=new FormData(form),submit=form.querySelector('[type=submit]');submit.disabled=true;submit.textContent='Сохраняю…';
 try{
  const data={name:f.get('name').trim(),cost:Number(f.get('cost')||0),attack:f.get('attack')===''?null:Number(f.get('attack')),health:f.get('health')===''?null:Number(f.get('health')),card_type:f.get('card_type'),card_class:f.get('card_class'),school_race:f.get('school_race').trim(),description:f.get('description').trim()};
  if(!data.name)throw new Error('Укажи название карты.');
  const art=await uploadImage(f.get('art'),'cards');if(art)data.art_url=art;
  if(shared){const q=editingId?supabase.from('cards').update(data).eq('id',editingId):supabase.from('cards').insert(data);const {error}=await q;if(error)throw error;const {data:rows,error:re}=await supabase.from('cards').select('*').order('created_at',{ascending:false});if(re)throw re;cards=rows||[]}
  else{if(editingId)cards=cards.map(c=>String(c.id)===String(editingId)?{...c,...data}:c);else cards.unshift({...data,id:crypto.randomUUID(),created_at:new Date().toISOString()});saveLocal()}
  closeModal();render();notify('Карта сохранена');
 }catch(err){notify('Не удалось сохранить: '+err.message);submit.disabled=false;submit.textContent='Повторить сохранение';console.error(err)}
}
async function deleteCard(id){if(!confirm('Удалить эту карту? Это действие нельзя отменить.'))return;try{if(shared){const {error}=await supabase.from('cards').delete().eq('id',id);if(error)throw error}cards=cards.filter(c=>String(c.id)!==String(id));if(!shared)saveLocal();render();notify('Карта удалена')}catch(e){notify('Ошибка удаления: '+e.message)}}
function openClass(cls=null){
 const isEdit=!!cls;modal(`<form class="modal" id="class-form"><div class="modal-head"><div><div class="eyebrow">КЛАСС КОЛЛЕКЦИИ</div><h2>${isEdit?'Настроить класс':'Новый класс'}</h2></div><button type="button" class="close" id="close-modal">×</button></div>
 <label class="field full">Название класса<input name="name" required maxlength="50" placeholder="Например, Маг" value="${esc(cls?className(cls):'')}"></label>
 <div class="class-image-grid">${fileField('Портрет класса','portrait',cls?.portrait_url)}${fileField('Изображение абилки','ability',cls?.ability_url)}</div>
 <p class="settings-copy">Портрет и абилка будут отображаться в фильтре классов. Изображения можно менять позднее.</p>
 <div class="modal-actions"><button type="button" class="secondary-btn" id="cancel">Отмена</button><button class="primary-btn" type="submit">${isEdit?'Сохранить класс':'Создать класс'}</button></div></form>`);
 $('#cancel').onclick=closeModal;$('#class-form').onsubmit=async e=>{
  e.preventDefault();const form=e.target,f=new FormData(form),btn=form.querySelector('[type=submit]');btn.disabled=true;btn.textContent='Сохраняю…';
  try{
   const name=f.get('name').trim();if(!name)throw new Error('Укажи название класса.');
   const old=classes.find(x=>className(x)===className(cls||{name:''}));
   if(!isEdit&&classes.some(x=>className(x).toLowerCase()===name.toLowerCase()))throw new Error('Такой класс уже существует.');
   if(isEdit&&name!==className(cls)&&classes.some(x=>className(x).toLowerCase()===name.toLowerCase()))throw new Error('Такой класс уже существует.');
   const data={name,portrait_url:await uploadImage(f.get('portrait'),'classes/portraits')||cls?.portrait_url||null,ability_url:await uploadImage(f.get('ability'),'classes/abilities')||cls?.ability_url||null};
   if(shared){
    if(isEdit){const id=cls.id;if(!id)throw new Error('Этот встроенный класс нельзя переименовать.');const {error}=await supabase.from('card_classes').update(data).eq('id',id);if(error)throw error;if(name!==className(cls)){const {error:ce}=await supabase.from('cards').update({card_class:name}).eq('card_class',className(cls));if(ce)throw ce}}
    else{const {error}=await supabase.from('card_classes').insert(data);if(error)throw error}
   }
   classes=isEdit?classes.map(x=>x===cls?{...x,...data}:x):[...classes,data];
   if(!shared)saveLocal();activeClass=name;closeModal();render();notify('Класс сохранён');
  }catch(err){notify('Не удалось сохранить класс: '+err.message);btn.disabled=false;btn.textContent='Повторить сохранение';console.error(err)}
 };
}
function openSettings(){const c=savedConfig();modal(`<form class="modal settings-modal" id="settings-form"><div class="modal-head"><div><div class="eyebrow">ПОДКЛЮЧЕНИЕ</div><h2>Общая база данных</h2></div><button type="button" class="close" id="close-modal">×</button></div><p class="settings-copy">Подключи Supabase, чтобы все посетители работали с общей базой и могли загружать арты. Используй только публичный anon/publishable key, не service_role.</p><label class="field full">Project URL<input name="url" type="url" placeholder="https://xxxx.supabase.co" value="${esc(c.url||'')}"></label><label class="field full">Anon / publishable key<textarea name="key" rows="3" placeholder="Публичный ключ Supabase">${esc(c.key||'')}</textarea></label><div class="setup-note">Перед подключением выполни полный SQL из <code>supabase/schema.sql</code> в SQL Editor Supabase. Он создаст таблицы, поля изображений и открытое хранилище.</div><div class="modal-actions"><button type="button" class="secondary-btn" id="local-mode">Локальный режим</button><button class="primary-btn" type="submit">Подключить базу</button></div></form>`);
 $('#local-mode').onclick=()=>{localStorage.removeItem('ths-config');closeModal();loadData()};
 $('#settings-form').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),cfg={url:f.get('url').trim(),key:f.get('key').trim()};if(!cfg.url||!cfg.key){notify('Нужны оба значения');return}localStorage.setItem('ths-config',JSON.stringify(cfg));closeModal();await loadData()};
}
render();loadData();
