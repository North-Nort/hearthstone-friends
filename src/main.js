import { createClient } from '@supabase/supabase-js';
import './styles.css';

const $ = s => document.querySelector(s);
const esc = (v='') => String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const baseClasses=[{name:'Нейтральный'},{name:'Воин'}];
let cards=[], classes=[...baseClasses], supabase=null, shared=false, dbError=null, editingId=null, search='', activeClass='Все классы', activeTab='library', deck=loadDeck(), toastTimer, arenaChannel=null, arenaConnected=false, arenaPresence=[], arenaError='', arenaName=localStorage.getItem('ths-arena-name')||'', arenaRoomCode='', arenaPlayerId=sessionStorage.getItem('ths-arena-player')||crypto.randomUUID();
sessionStorage.setItem('ths-arena-player',arenaPlayerId);
const DEFAULT_SUPABASE_CONFIG={url:'https://jyemijuvqisdcpucrtvr.supabase.co',key:'sb_publishable_KQ1HF3Pkx34kE95LknwFaw_WDU7dc35'};
const savedConfig=()=>{try{return {...DEFAULT_SUPABASE_CONFIG,...(JSON.parse(localStorage.getItem('ths-config')||'{}'))}}catch{return DEFAULT_SUPABASE_CONFIG}};
const localCards=()=>{try{return JSON.parse(localStorage.getItem('ths-cards')||'[]')}catch{return []}};
const localClasses=()=>{try{return JSON.parse(localStorage.getItem('ths-classes')||'null')||baseClasses}catch{return baseClasses}};
const saveLocal=()=>{localStorage.setItem('ths-cards',JSON.stringify(cards));localStorage.setItem('ths-classes',JSON.stringify(classes))};
function notify(m){const el=$('#toast');if(!el)return;el.textContent=m;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),3200)}
function configClient(c){if(c.url&&c.key){supabase=createClient(c.url,c.key);return true}supabase=null;return false}
async function loadData(){
 dbError=null;shared=configClient(savedConfig());
 if(shared){try{
  const [a,b]=await Promise.all([supabase.from('cards').select('*').order('created_at',{ascending:false}),supabase.from('card_classes').select('*').order('name')]);
  if(a.error)throw a.error;if(b.error)throw b.error;
  cards=a.data||[];classes=[...baseClasses,...(b.data||[]).filter(x=>!baseClasses.some(d=>d.name===x.name))];
 }catch(e){dbError=e;shared=false;cards=localCards();classes=localClasses();notify('Ошибка общей базы: '+e.message);console.error(e)}}
 else{cards=localCards();classes=localClasses()}
 render();
}
function classInfo(name){return classes.find(x=>(typeof x==='string'?x:x.name)===name)||{name}}
function className(x){return typeof x==='string'?x:x.name}
function classBadge(name){const c=classInfo(name);return '<span class="class-visuals">'+(c.portrait_url?'<img class="class-mini" src="'+esc(c.portrait_url)+'" alt="Портрет">':'')+(c.ability_url?'<img class="ability-mini" src="'+esc(c.ability_url)+'" alt="Абилка">':'')+'</span>'}
function cardMarkup(c){
 const art=c.art_url?'<img class="card-art" src="'+esc(c.art_url)+'" alt="">':'<div class="card-art-placeholder"><span>✧</span><small>АРТ КАРТЫ</small></div>';
 return `<article class="card-tile"><div class="art-frame">${art}<span class="mana">${esc(c.cost??0)}</span></div><div class="tile-content"><div class="tile-top"><span class="class-tag">${classBadge(c.card_class)}${esc(c.card_class||'Нейтральный')}</span><span class="tile-type">${esc(c.card_type||'')}</span></div><div class="tile-name">${esc(c.name)}</div><div class="tile-school">${esc(c.school_race||'')}</div><div class="tile-bottom"><span class="stat attack">⚔ ${esc(c.attack??'—')}</span><span class="stat health">♥ ${esc(c.health??'—')}</span></div><div class="tile-actions"><button class="small-btn edit-card" data-id="${esc(c.id)}">Изменить</button><button class="small-btn delete-card" data-id="${esc(c.id)}">Удалить</button></div></div></article>`;
}
function render(){
 const filtered=cards.filter(c=>(activeClass==='Все классы'||(c.card_class||'Нейтральный')===activeClass)&&[c.name,c.description,c.card_type,c.school_race,c.card_class].join(' ').toLowerCase().includes(search.toLowerCase()));
 $('#app').innerHTML=`<div class="ambient"></div><header class="topbar"><a class="brand" href="#"><span class="brand-mark">T</span><span>Text<span>Hearthstone</span></span></a><div class="top-actions"><span class="db-status ${shared?'connected':'local'}"><i></i>${shared?'Общая база':dbError?'Ошибка базы':'Подключение…'}</span></div></header><main>
 <div class="section-tabs"><button class="section-tab active" id="tab-library">Библиотека карт</button><button class="section-tab" id="tab-deck">Колода <b id="deck-tab-count">${deckCount()}/30</b></button><button class="section-tab" id="tab-arena">Арена</button></div>
 <section class="hero"><div class="eyebrow"><span></span> БИБЛИОТЕКА КАРТ</div><h1>Коллекция, которая<br><em>всегда под рукой.</em></h1><p>Общая библиотека карт Hearthstone. Добавляй, редактируй и находи нужное.</p><div class="hero-actions"><button class="primary-btn" id="add-card">＋ Добавить карту</button><span class="card-count">${cards.length} ${plural(cards.length,'карта','карты','карт')} в коллекции</span></div></section>
<section class="library" id="library-view"><div class="section-heading"><div><div class="eyebrow">АРХИВ</div><h2>Все карты</h2></div><div class="search-wrap"><span>⌕</span><input id="search" placeholder="Поиск по названию, описанию..." value="${esc(search)}"></div></div>
 <div class="filters"><button class="filter ${activeClass==='Все классы'?'active':''}" data-class="Все классы">Все классы <b>${cards.length}</b></button>${classes.map(x=>{const n=className(x);return `<button class="filter ${activeClass===n?'active':''}" data-class="${esc(n)}">${classBadge(n)}${esc(n)} <b>${cards.filter(c=>(c.card_class||'Нейтральный')===n).length}</b></button>`}).join('')}<button class="add-class" id="add-class">＋ Создать класс</button></div>
 ${filtered.length?'<div class="card-grid">'+filtered.map(cardMarkup).join('')+'</div>':'<div class="empty"><div class="empty-icon">✧</div><h3>'+(cards.length?'Ничего не найдено':'Здесь пока пусто')+'</h3><p>'+(cards.length?'Попробуй изменить запрос или выбрать другой класс.':'Добавь первую карту — и начни собирать свою библиотеку.')+'</p>'+(cards.length?'':'<button class="primary-btn" id="empty-add">＋ Добавить первую карту</button>')+'</div>'}
 </section>${deckMarkup()}${arenaMarkup()}<footer><span>TEXTHEARTHSTONE</span><span>Собираем знания. Сохраняем легенды.</span></footer></main><div id="modal-root"></div><div id="toast" class="toast"></div>`;
 $('#tab-library').onclick=()=>switchTab('library');$('#tab-deck').onclick=()=>switchTab('deck');$('#tab-arena').onclick=()=>switchTab('arena');
 $('#add-card').onclick=()=>openCard();$('#empty-add')?.addEventListener('click',()=>openCard());$('#add-class').onclick=openClass;
 $('#search').addEventListener('input',e=>{search=e.target.value;const p=e.target.selectionStart;render();$('#search').focus();$('#search').setSelectionRange(p,p)});
 document.querySelectorAll('[data-class]').forEach(b=>b.onclick=()=>{activeClass=b.dataset.class;render()});
 document.querySelectorAll('.edit-card').forEach(b=>b.onclick=()=>openCard(cards.find(c=>String(c.id)===b.dataset.id)));
 document.querySelectorAll('.delete-card').forEach(b=>b.onclick=()=>deleteCard(b.dataset.id));
 document.querySelectorAll('[data-deck-add]').forEach(b=>b.onclick=()=>changeDeck(b.dataset.deckAdd,1));
 document.querySelectorAll('[data-deck-remove]').forEach(b=>b.onclick=()=>changeDeck(b.dataset.deckRemove,-1));
 document.querySelectorAll('[data-deck-plus]').forEach(b=>b.onclick=()=>changeDeck(b.dataset.deckPlus,1));
 document.querySelectorAll('[data-deck-minus]').forEach(b=>b.onclick=()=>changeDeck(b.dataset.deckMinus,-1));
 $('#clear-deck')?.addEventListener('click',()=>{if(confirm('Очистить колоду?')){deck={};saveDeck();render()}});
 $('#deck-search')?.addEventListener('input',e=>{const q=e.target.value.toLowerCase();document.querySelectorAll('.deck-library-row').forEach(row=>row.hidden=!row.dataset.search.includes(q))});
 switchTab(activeTab);
 $('#arena-create')?.addEventListener('click',()=>startArena('create'));$('#arena-join-form')?.addEventListener('submit',e=>{e.preventDefault();startArena('join',$('#arena-room-code').value)});;
}
function loadDeck(){try{const value=JSON.parse(localStorage.getItem('ths-deck')||'{}');return value&&typeof value==='object'?value:{}}catch{return {}}}
function saveDeck(){localStorage.setItem('ths-deck',JSON.stringify(deck))}
function deckCount(){return Object.values(deck).reduce((sum,n)=>sum+Number(n||0),0)}
function switchTab(tab){activeTab=tab;$('#library-view').classList.toggle('hidden',tab!=='library');$('#deck-view').classList.toggle('hidden',tab!=='deck');$('#arena-view').classList.toggle('hidden',tab!=='arena');$('.hero').classList.toggle('hidden',tab!=='library');$('#tab-library').classList.toggle('active',tab==='library');$('#tab-deck').classList.toggle('active',tab==='deck');$('#tab-arena').classList.toggle('active',tab==='arena');$('#deck-tab-count').textContent=deckCount()+'/30';if(tab==='arena')renderArenaStatus()}
function changeDeck(id,delta){const current=Number(deck[id]||0),next=current+delta;if(delta>0&&deckCount()>=30){notify('В колоде уже 30 карт.');return}if(next>30){notify('Одной карты можно добавить максимум 30 копий.');return}if(next<=0)delete deck[id];else deck[id]=next;saveDeck();render();switchTab('deck')}
function deckMarkup(){const entries=Object.entries(deck).map(([id,qty])=>({card:cards.find(c=>String(c.id)===String(id)),qty:Number(qty)})).filter(x=>x.card&&x.qty>0);const total=deckCount();const chosen=entries.length?entries.map(({card,qty})=>'<div class="deck-selected-row"><div class="deck-choice-info">'+(card.art_url?'<img src="'+esc(card.art_url)+'" alt="">':'<span class="deck-choice-placeholder">✧</span>')+'<span><b>'+esc(card.name)+'</b><small>'+esc(card.card_class||'Нейтральный')+' · '+esc(card.card_type||'')+' · '+esc(card.cost??0)+' маны</small></span></div><div class="qty-control"><button data-deck-minus="'+esc(card.id)+'">−</button><b>'+qty+'</b><button data-deck-plus="'+esc(card.id)+'" '+(total>=30||qty>=30?'disabled':'')+'>＋</button></div></div>').join(''):'<div class="empty deck-empty"><div class="empty-icon">✧</div><h3>Колода пока пуста</h3><p>Добавляй карты из списка справа. Всего в колоде — 30 карт.</p></div>';const available=cards.map(card=>'<div class="deck-library-row" data-search="'+esc((card.name+' '+(card.card_class||'')+' '+(card.card_type||'')).toLowerCase())+'"><div class="deck-choice-info">'+(card.art_url?'<img src="'+esc(card.art_url)+'" alt="">':'<span class="deck-choice-placeholder">✧</span>')+'<span><b>'+esc(card.name)+'</b><small>'+esc(card.card_class||'Нейтральный')+' · '+esc(card.card_type||'')+' · '+esc(card.cost??0)+' маны</small></span></div><div class="deck-choice-actions"><small>'+Number(deck[card.id]||0)+'</small><button class="deck-add" data-deck-add="'+esc(card.id)+'" '+(total>=30||Number(deck[card.id]||0)>=30?'disabled':'')+'>＋</button></div></div>').join('');return '<section class="library hidden" id="deck-view"><div class="deck-heading"><div><div class="eyebrow">СОЗДАНИЕ КОЛОДЫ</div><h2>Моя колода</h2><p>Лимит — 30 карт. Для тестирования разрешено до 30 копий одной карты.</p></div><div class="deck-counter"><b>'+total+'</b><span>/ 30 карт</span></div></div><div class="deck-workspace"><section class="deck-panel"><div class="panel-title"><h3>Карты в колоде</h3><button class="small-btn" id="clear-deck" '+(total?'':'disabled')+'>Очистить</button></div>'+chosen+'</section><section class="deck-panel"><div class="panel-title"><h3>Библиотека карт</h3><span class="muted">'+cards.length+' карт</span></div><div class="search-wrap deck-search"><span>⌕</span><input id="deck-search" placeholder="Найти карту..."></div><div class="deck-available">'+(cards.length?available:'<p class="muted">Сначала добавь карты в библиотеку.</p>')+'</div></section></div></section>'}
function arenaMarkup(){return '<section class="library hidden" id="arena-view"><div class="deck-heading"><div><div class="eyebrow">ОНЛАЙН-АРЕНА</div><h2>Арена</h2><p>Создай комнату и отправь её код сопернику — или введи код уже созданной комнаты.</p></div><span class="arena-live"><i></i> Комнаты по коду</span></div><div class="arena-lobby"><section class="arena-action-panel"><h3>Создать комнату</h3><p>Ты станешь первым игроком. После создания появится код для второго игрока.</p><button class="primary-btn" type="button" id="arena-create" '+(arenaConnected?'disabled':'')+'>＋ Создать комнату</button></section><section class="arena-action-panel"><h3>Подключиться к комнате</h3><p>Введи код, который отправил тебе другой игрок.</p><form id="arena-join-form"><input id="arena-room-code" maxlength="6" autocomplete="off" placeholder="КОД КОМНАТЫ" required '+(arenaConnected?'disabled':'')+'><button class="primary-btn" type="submit" '+(arenaConnected?'disabled':'')+'>Войти</button></form></section></div><label class="field arena-name-field">Твоё имя<input id="arena-name" maxlength="24" required placeholder="Например, Алекс" value="'+esc(arenaName)+'" '+(arenaConnected?'disabled':'')+'></label><div id="arena-status" class="arena-status"></div></section>'}
function arenaPlayers(){return [...arenaPresence].sort((a,b)=>(a.joinedAt||0)-(b.joinedAt||0)||String(a.id).localeCompare(String(b.id))).slice(0,2)}
function renderArenaStatus(){const root=$('#arena-status');if(!root)return;const players=arenaPlayers();const ready=arenaConnected&&players.length>=2;const lobby=$('.arena-lobby'),nameField=$('.arena-name-field');lobby?.classList.toggle('hidden',ready);nameField?.classList.toggle('hidden',ready);root.innerHTML=ready?'<div class="arena-board"><div class="arena-slot filled"><span>'+esc(players[0]?.name||'Игрок 1')+'</span></div><div class="arena-slot filled"><span>'+esc(players[1]?.name||'Игрок 2')+'</span></div></div><button type="button" class="secondary-btn" id="arena-disconnect">Покинуть комнату</button>':(arenaConnected?'<div class="arena-room-code"><span>КОД КОМНАТЫ</span><strong>'+esc(arenaRoomCode)+'</strong><button type="button" class="small-btn" id="copy-arena-code">Копировать код</button></div>':'')+'<p class="arena-message">'+(arenaError?esc(arenaError):!arenaConnected?'Создай комнату или введи код приглашения.':'Комната создана. Ожидаем подключения второго игрока…')+'</p>'+(arenaConnected&&!ready?'<button type="button" class="secondary-btn" id="arena-disconnect">Покинуть комнату</button>':'');$('#arena-disconnect')?.addEventListener('click',disconnectArena);$('#copy-arena-code')?.addEventListener('click',()=>{if(!navigator.clipboard?.writeText){notify('Копирование недоступно в этом браузере');return}navigator.clipboard.writeText(arenaRoomCode).then(()=>notify('Код скопирован')).catch(()=>notify('Не удалось скопировать код'))})}
async function startArena(mode,code=''){const name=($('#arena-name')?.value||'').trim();if(!name){arenaError='Сначала введи своё имя.';renderArenaStatus();$('#arena-name')?.focus();return}if(!shared||!supabase){arenaError='Не удалось подключиться к Supabase Realtime.';renderArenaStatus();return}if(arenaChannel)return;arenaName=name;localStorage.setItem('ths-arena-name',name);arenaRoomCode=mode==='create'?Array.from(crypto.getRandomValues(new Uint8Array(6)),b=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b%32]).join(''):String(code||'').replace(/[^a-z0-9]/gi,'').toUpperCase();if(arenaRoomCode.length!==6){arenaError='Код комнаты должен состоять из 6 символов.';renderArenaStatus();return}arenaError='Подключаемся к комнате…';renderArenaStatus();const channel=supabase.channel('ths-arena-room-'+arenaRoomCode,{config:{presence:{key:arenaPlayerId}}});arenaChannel=channel;let didTrack=false;channel.on('presence',{event:'sync'},()=>{arenaPresence=Object.values(channel.presenceState()).flat();renderArenaStatus()});channel.subscribe(async status=>{if(status==='SUBSCRIBED'&&!didTrack){const existing=Object.values(channel.presenceState()).flat();if(existing.length>=2&&!existing.some(p=>p.id===arenaPlayerId)){arenaError='В этой комнате уже два игрока.';arenaChannel=null;arenaConnected=false;await supabase.removeChannel(channel);render();switchTab('arena');renderArenaStatus();return}didTrack=true;const {error}=await channel.track({id:arenaPlayerId,name,joinedAt:Date.now()});if(error){arenaError='Не удалось войти: '+error.message;arenaChannel=null;arenaConnected=false;await supabase.removeChannel(channel);render();switchTab('arena');renderArenaStatus();return}arenaConnected=true;arenaError='';arenaPresence=Object.values(channel.presenceState()).flat();render();switchTab('arena');renderArenaStatus()}else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'){arenaError='Комната недоступна. Проверь код и попробуй снова.';arenaConnected=false;arenaChannel=null;render();switchTab('arena');renderArenaStatus()}})}
async function disconnectArena(){const channel=arenaChannel;arenaChannel=null;arenaConnected=false;arenaPresence=[];arenaRoomCode='';arenaError='';if(channel&&supabase){try{await channel.untrack()}catch(e){console.warn('Presence untrack failed',e)}try{await supabase.removeChannel(channel)}catch(e){console.warn('Channel removal failed',e)}}render();switchTab('arena')}
function plural(n,a,b,c){const x=n%10,y=n%100;return y>10&&y<20?c:x===1?a:x>1&&x<5?b:c}
function modal(html){$('#modal-root').innerHTML='<div class="modal-backdrop" id="backdrop">'+html+'</div>';$('#backdrop').addEventListener('click',e=>{if(e.target.id==='backdrop')closeModal()});$('#close-modal').onclick=closeModal}
function closeModal(){$('#modal-root').innerHTML='';editingId=null}
function fileField(label,name,current){return `<label class="field full"> ${label}<input type="file" name="${name}" accept="image/*"><span class="file-hint">${current?'<img class="file-preview" src="'+esc(current)+'" alt="Текущая картинка">':'PNG, JPG или WEBP'}</span></label>`}
async function uploadImage(file,folder){
 if(!file||!file.size)return null;if(!shared)throw new Error('Загрузка изображений требует подключения общей базы Supabase.');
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
 ${fileField(card?'Заменить иллюстрацию (необязательно)':'Иллюстрация карты','art',card?.art_url)}
 <div class="form-grid"><label class="field">Стоимость<input name="cost" type="number" min="0" max="99" value="${esc(card?.cost??0)}"></label><label class="field">Атака<input name="attack" type="number" min="0" max="999" placeholder="—" value="${esc(card?.attack??'')}"></label><label class="field">Здоровье<input name="health" type="number" min="0" max="999" placeholder="—" value="${esc(card?.health??'')}"></label><label class="field">Тип карты<select name="card_type">${['Миньон','Заклинание','Оружие','Герой','Место','Другое'].map(x=>'<option '+(card?.card_type===x?'selected':'')+'>'+x+'</option>').join('')}</select></label><label class="field">Класс<select name="card_class">${classes.map(x=>{const n=className(x);return '<option '+((card?.card_class||'Нейтральный')===n?'selected':'')+'>'+esc(n)+'</option>'}).join('')}</select></label><label class="field">Раса / школа заклинаний<input name="school_race" placeholder="Дракон / Огонь" value="${esc(card?.school_race||'')}"></label></div>
 <div class="modal-actions"><button type="button" class="secondary-btn" id="cancel">Отмена</button><button class="primary-btn" type="submit">${card?'Сохранить изменения':'Добавить карту'}</button></div></form>`);
 $('#cancel').onclick=closeModal;$('#card-form').onsubmit=saveCard;
}
async function saveCard(e){
 e.preventDefault();const form=e.target,f=new FormData(form),submit=form.querySelector('[type=submit]');submit.disabled=true;submit.textContent='Сохраняю…';
 try{
  const data={name:f.get('name').trim(),cost:Number(f.get('cost')||0),attack:f.get('attack')===''?null:Number(f.get('attack')),health:f.get('health')===''?null:Number(f.get('health')),card_type:f.get('card_type'),card_class:f.get('card_class'),school_race:f.get('school_race').trim()};
  if(!data.name)throw new Error('Укажи название карты.');
  const art=await uploadImage(f.get('art'),'cards');
  const existingCard=editingId?cards.find(c=>String(c.id)===String(editingId)):null;
  if(art)data.art_url=art;else if(existingCard?.art_url)data.art_url=existingCard.art_url;
  if(!shared)throw new Error(dbError?.message||'Общая база не подключена. Обнови страницу и проверь доступ Supabase.');
  {const q=editingId?supabase.from('cards').update(data).eq('id',editingId):supabase.from('cards').insert(data);const {error}=await q;if(error)throw error;const {data:rows,error:re}=await supabase.from('cards').select('*').order('created_at',{ascending:false});if(re)throw re;cards=rows||[]}

  closeModal();render();notify('Карта сохранена');
 }catch(err){notify('Не удалось сохранить: '+err.message);submit.disabled=false;submit.textContent='Повторить сохранение';console.error(err)}
}
async function deleteCard(id){if(!confirm('Удалить эту карту? Это действие нельзя отменить.'))return;try{if(!shared)throw new Error(dbError?.message||'Общая база не подключена. Удаление отменено.');const {error}=await supabase.from('cards').delete().eq('id',id);if(error)throw error;cards=cards.filter(c=>String(c.id)!==String(id));delete deck[id];saveDeck();render();notify('Карта удалена')}catch(e){notify('Ошибка удаления: '+e.message)}}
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
   if(!shared)throw new Error(dbError?.message||'Общая база не подключена. Класс не сохранён.');
   {
    if(isEdit){const id=cls.id;if(!id)throw new Error('Этот встроенный класс нельзя переименовать.');const {error}=await supabase.from('card_classes').update(data).eq('id',id);if(error)throw error;if(name!==className(cls)){const {error:ce}=await supabase.from('cards').update({card_class:name}).eq('card_class',className(cls));if(ce)throw ce}}
    else{const {error}=await supabase.from('card_classes').insert(data);if(error)throw error}
   }
   classes=isEdit?classes.map(x=>x===cls?{...x,...data}:x):[...classes,data];
   activeClass=name;closeModal();render();notify('Класс сохранён');
  }catch(err){notify('Не удалось сохранить класс: '+err.message);btn.disabled=false;btn.textContent='Повторить сохранение';console.error(err)}
 };
}
render();loadData();
