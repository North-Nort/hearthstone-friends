import { createClient } from '@supabase/supabase-js';
import { EFFECT_TRIGGERS, EFFECT_TYPES, DAMAGE_TARGETS, DAMAGE_SCALING, normalizeCardEffects } from './effects.js';
import './styles.css';

const $ = s => document.querySelector(s);
const esc = (v='') => String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const baseClasses=[{name:'Нейтральный'},{name:'Воин'}];
const TARTARUS_EFFECTS=[
 {id:'zeus',name:'Зевс',effect:'Наносит 1 урон: если у противника есть существа, цель — существо; иначе герой противника.',growth:'урон +1 за каждое предыдущее выпадение'},
 {id:'poseidon',name:'Посейдон',effect:'Восстанавливает 2 здоровья выбранному персонажу.',growth:'лечение +2 за каждое предыдущее выпадение'},
 {id:'ares',name:'Арес',effect:'Выбранный персонаж получает +2 к атаке.',growth:'дополнительно +1 к атаке за каждое предыдущее выпадение'},
 {id:'artemis',name:'Артемида',effect:'Ваш герой получает +2 брони.',growth:'дополнительно +2 брони за каждое предыдущее выпадение'},
 {id:'hera',name:'Гера',effect:'Вы берёте 1 карту.',growth:'не растёт'},
 {id:'dionysus',name:'Дионис',effect:'Выбранное существо противника получает −1/−1.',growth:'штраф −1/−1 за каждое предыдущее выпадение'},
 {id:'aphrodite',name:'Афродита',effect:'Выбранную карту в руке заменяет картой из колоды за 0 маны.',growth:'не растёт'},
 {id:'athena',name:'Афина',effect:'Даёт божественный щит 1 выбранному персонажу.',growth:'число целей +1 за каждое предыдущее выпадение'},
 {id:'demeter',name:'Деметра',effect:'Замораживает 1 существо противника.',growth:'число целей +1 за каждое предыдущее выпадение'},
 {id:'chaos',name:'Хаос',effect:'Наносит 2 урона вашему герою и вызывает 2 других случайных бога.',growth:'не растёт; вызванные боги усиливаются как обычно'}
];
const SECRET_TRIGGERS=[
 {id:'opponent_plays_unforged_card',label:'Противник разыгрывает НЕВЫКОВАННУЮ карту'},
 {id:'opponent_plays_forged_card',label:'Противник разыгрывает ВЫКОВАННУЮ карту'},
 {id:'opponent_plays_minion',label:'Противник разыгрывает существо'},
 {id:'opponent_plays_spell',label:'Противник разыгрывает заклинание'},
 {id:'opponent_plays_weapon',label:'Противник экипирует оружие'},
 {id:'opponent_plays_location',label:'Противник разыгрывает локацию'},
 {id:'self_plays_unforged_card',label:'Вы разыгрываете НЕВЫКОВАННУЮ карту'},
 {id:'self_plays_forged_card',label:'Вы разыгрываете ВЫКОВАННУЮ карту'},
 {id:'self_plays_minion',label:'Вы разыгрываете существо'},
 {id:'self_plays_spell',label:'Вы разыгрываете заклинание'},
 {id:'self_plays_weapon',label:'Вы экипируете оружие'},
 {id:'self_plays_location',label:'Вы разыгрываете локацию'},
 {id:'opponent_attacks_hero',label:'Противник атакует вашего героя'},
 {id:'opponent_attacks_minion',label:'Противник атакует ваше существо'},
 {id:'self_attacks_hero',label:'Вы атакуете героя противника'},
 {id:'self_attacks_minion',label:'Вы атакуете существо противника'}
];
function classPersonalMechanic(cls){let v=cls?.personal_mechanic;try{if(typeof v==='string')v=JSON.parse(v)}catch{v=null}return v?.type==='tartarus'?{type:'tartarus',effects:TARTARUS_EFFECTS}:null}
function classHeroPower(cls){let effect=cls?.hero_power_effect;try{if(typeof effect==='string')effect=JSON.parse(effect)}catch{effect=null}const tartarus=!!classPersonalMechanic(cls);return tartarus||effect?.type?{name:cls?.hero_power_name||'Сила героя',cost:Math.max(0,Math.min(10,Number(cls?.hero_power_cost??2)||0)),effect:effect||null}:null}

let cards=[], classes=[...baseClasses], deckClass=localStorage.getItem('ths-deck-class')||'Воин', deckSearch='', supabase=null, shared=false, dbError=null, editingId=null, search='', activeClass='Все классы', tokenView=false, activeTab='library', deck=loadDeck(), toastTimer, arenaChannel=null, arenaConnected=false, arenaPresence=[], arenaError='', arenaName=localStorage.getItem('ths-arena-name')||'', arenaRoomCode='', arenaPlayerId=localStorage.getItem('ths-arena-player')||crypto.randomUUID(), arenaJoinedAt=Number(localStorage.getItem('ths-arena-joined-at'))||Date.now(), arenaDeckSubmitted=false, arenaDeckRetryTimer=null, arenaGame=null, arenaDecks={}, arenaSelectedAttacker=null, arenaExpandedMinionId=null, arenaVisualEventSeen=null, arenaActiveVisualEvent=null;
localStorage.setItem('ths-arena-player',arenaPlayerId);localStorage.setItem('ths-arena-joined-at',String(arenaJoinedAt));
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
  cards=a.data||[];classes=[...baseClasses.map(base=>(b.data||[]).find(row=>row.name===base.name)||base),...(b.data||[]).filter(row=>!baseClasses.some(base=>base.name===row.name))];
 }catch(e){dbError=e;shared=false;cards=localCards();classes=localClasses();notify('Ошибка общей базы: '+e.message);console.error(e)}}
 else{cards=localCards();classes=localClasses()}
 render();
}
function classInfo(name){return classes.find(x=>(typeof x==='string'?x:x.name)===name)||{name}}
function className(x){return typeof x==='string'?x:x.name}
function classBadge(name){const c=classInfo(name);return '<span class="class-visuals">'+(c.portrait_url?'<img class="class-mini" src="'+esc(c.portrait_url)+'" alt="Портрет" loading="lazy" decoding="async">':'')+(c.ability_url?'<img class="ability-mini" src="'+esc(c.ability_url)+'" alt="Абилка" loading="lazy" decoding="async">':'')+'</span>'}
function cardMarkup(c){
 const art=c.art_url?'<img class="card-art" src="'+esc(c.art_url)+'" alt="" loading="lazy" decoding="async">':'<div class="card-art-placeholder"><span>✧</span><small>АРТ КАРТЫ</small></div>';
 return `<article class="card-tile"><div class="art-frame">${art}<span class="mana">${esc(c.cost??0)}</span></div><div class="tile-content"><div class="tile-top"><span class="class-tag">${classBadge(c.card_class)}${esc(c.card_class||'Нейтральный')}</span><span class="tile-type">${esc(c.card_type||'')}</span></div><div class="tile-name">${esc(c.name)}</div><div class="tile-school">${esc(c.school_race||'')}</div>${c.card_type==='Локация'||c.card_type==='Оружие'?'<div class="tile-bottom"><span class="stat attack">'+(c.card_type==='Оружие'?'⚔ '+esc(c.attack??'—'):'')+'</span><span class="stat health">◆ Прочность '+esc(c.health??'—')+'</span></div>':'<div class="tile-bottom"><span class="stat attack">⚔ ${esc(c.attack??\'—\')}</span><span class="stat health">♥ ${esc(c.health??\'—\')}</span></div>'}<div class="tile-actions"><button class="small-btn edit-card" data-id="${esc(c.id)}">Изменить</button><button class="small-btn delete-card" data-id="${esc(c.id)}">Удалить</button></div></div></article>`;
}
function render(){
 const regularCards=cards.filter(c=>!c.is_token),tokenCards=cards.filter(c=>!!c.is_token),visibleCards=tokenView?tokenCards:regularCards;
 const filtered=visibleCards.filter(c=>(activeClass==='Все классы'||(c.card_class||'Нейтральный')===activeClass)&&[c.name,c.description,c.card_type,c.school_race,c.card_class].join(' ').toLowerCase().includes(search.toLowerCase()));
 $('#app').innerHTML=`<div class="ambient"></div><header class="topbar"><a class="brand" href="#"><span class="brand-mark">T</span><span>Text<span>Hearthstone</span></span></a><div class="top-actions"><span class="db-status ${shared?'connected':'local'}"><i></i>${shared?'Общая база':dbError?'Ошибка базы':'Подключение…'}</span></div></header><main>
 <div class="section-tabs"><button class="section-tab active" id="tab-library">Библиотека карт</button><button class="section-tab" id="tab-deck">Колода <b id="deck-tab-count">${deckCount()}</b></button><button class="section-tab" id="tab-arena">Арена</button></div>
 <section class="hero"><div class="eyebrow"><span></span> БИБЛИОТЕКА КАРТ</div><h1>Коллекция, которая<br><em>всегда под рукой.</em></h1><p>Общая библиотека карт Hearthstone. Добавляй, редактируй и находи нужное.</p><div class="hero-actions"><button class="primary-btn" id="add-card">＋ Добавить карту</button><span class="card-count">${regularCards.length} ${plural(regularCards.length,'карта','карты','карт')} в коллекции</span></div></section>
<section class="library" id="library-view"><div class="section-heading"><div><div class="eyebrow">АРХИВ</div><h2>${tokenView?'Токены':'Все карты'}</h2></div><div class="search-wrap"><span>⌕</span><input id="search" placeholder="Поиск по названию, описанию..." value="${esc(search)}"></div></div>
 <div class="filters"><button class="filter ${!tokenView?'active':''}" id="regular-cards-view">Основная галерея <b>${regularCards.length}</b></button><button class="filter ${tokenView?'active':''}" id="token-cards-view">Токены <b>${tokenCards.length}</b></button><button class="filter ${activeClass==='Все классы'?'active':''}" data-class="Все классы">Все классы <b>${visibleCards.length}</b></button>${classes.map(x=>{const n=className(x);return `<span class="class-filter-item"><button class="filter ${activeClass===n?'active':''}" data-class="${esc(n)}">${classBadge(n)}${esc(n)} <b>${visibleCards.filter(c=>(c.card_class||'Нейтральный')===n).length}</b></button><button type="button" class="class-edit-btn" data-edit-class="${esc(n)}" aria-label="Настроить класс ${esc(n)}" title="Настроить класс">✎</button></span>`}).join('')}<button class="add-class" id="add-class">＋ Создать класс</button><button class="add-class" id="class-mechanics">⚙ Личные классовые механики</button></div>
 ${filtered.length?'<div class="card-grid">'+filtered.map(cardMarkup).join('')+'</div>':'<div class="empty"><div class="empty-icon">✧</div><h3>'+(cards.length?'Ничего не найдено':'Здесь пока пусто')+'</h3><p>'+(cards.length?'Попробуй изменить запрос или выбрать другой класс.':'Добавь первую карту — и начни собирать свою библиотеку.')+'</p>'+(cards.length?'':'<button class="primary-btn" id="empty-add">＋ Добавить первую карту</button>')+'</div>'}
 </section>${deckMarkup()}${arenaMarkup()}<footer><span>TEXTHEARTHSTONE</span><span>Собираем знания. Сохраняем легенды.</span></footer></main><div id="modal-root"></div><div id="toast" class="toast"></div>`;
 $('#tab-library').onclick=()=>switchTab('library');$('#tab-deck').onclick=()=>switchTab('deck');$('#tab-arena').onclick=()=>switchTab('arena');
 $('#add-card').onclick=()=>openCard();$('#regular-cards-view').onclick=()=>{tokenView=false;activeClass='Все классы';render()};$('#token-cards-view').onclick=()=>{tokenView=true;activeClass='Все классы';render()};$('#empty-add')?.addEventListener('click',()=>openCard());$('#add-class').onclick=()=>openClass();$('#class-mechanics').onclick=()=>openClassMechanics();
 $('#search').addEventListener('input',e=>{search=e.target.value;const p=e.target.selectionStart;render();$('#search').focus();$('#search').setSelectionRange(p,p)});
 document.querySelectorAll('[data-class]').forEach(b=>b.onclick=()=>{activeClass=b.dataset.class;render()});
  document.querySelectorAll('[data-edit-class]').forEach(b=>b.onclick=e=>{e.stopPropagation();openClass(classInfo(b.dataset.editClass))});
 document.querySelectorAll('.edit-card').forEach(b=>b.onclick=()=>openCard(cards.find(c=>String(c.id)===b.dataset.id)));
 document.querySelectorAll('.delete-card').forEach(b=>b.onclick=()=>deleteCard(b.dataset.id));
 document.querySelectorAll('[data-deck-add]').forEach(b=>b.onclick=()=>changeDeck(b.dataset.deckAdd,1));
 document.querySelectorAll('[data-deck-remove]').forEach(b=>b.onclick=()=>changeDeck(b.dataset.deckRemove,-1));
 document.querySelectorAll('[data-deck-plus]').forEach(b=>b.onclick=()=>changeDeck(b.dataset.deckPlus,1));
 document.querySelectorAll('[data-deck-minus]').forEach(b=>b.onclick=()=>changeDeck(b.dataset.deckMinus,-1));
 $('#clear-deck')?.addEventListener('click',()=>{if(confirm('Очистить колоду?')){deck={};saveDeck();render()}});$('#deck-class-select')?.addEventListener('change',e=>{const next=e.target.value;const removed=Object.keys(deck).filter(id=>{const c=cards.find(x=>String(x.id)===String(id));return c&&!['Нейтральный',next].includes(c.card_class||'Нейтральный')});removed.forEach(id=>delete deck[id]);deckClass=next;localStorage.setItem('ths-deck-class',deckClass);saveDeck();render();switchTab('deck');if(removed.length)notify('Удалено карт другого класса: '+removed.length)});
 $('#deck-search')?.addEventListener('input',e=>{deckSearch=e.target.value;const q=deckSearch.toLowerCase();document.querySelectorAll('.deck-library-row').forEach(row=>row.hidden=!row.dataset.search.includes(q))});
 switchTab(activeTab);
 $('#arena-create')?.addEventListener('click',()=>startArena('create'));$('#arena-join-form')?.addEventListener('submit',e=>{e.preventDefault();startArena('join',$('#arena-room-code').value)});;
}
function loadDeck(){try{const value=JSON.parse(localStorage.getItem('ths-deck')||'{}');if(!value||typeof value!=='object'||Array.isArray(value))return {};const limited={};let remaining=30;for(const [id,raw] of Object.entries(value)){const qty=Math.max(0,Math.floor(Number(raw)||0));if(!qty||!remaining)continue;const accepted=Math.min(qty,remaining);limited[id]=accepted;remaining-=accepted}return limited}catch{return {}}}
function saveDeck(){localStorage.setItem('ths-deck',JSON.stringify(deck))}
function deckCount(){return Object.entries(deck).reduce((sum,[id,n])=>sum+(cards.find(c=>String(c.id)===String(id)&&!c.is_token)?Number(n||0):0),0)}
function switchTab(tab){activeTab=tab;$('#library-view').classList.toggle('hidden',tab!=='library');$('#deck-view').classList.toggle('hidden',tab!=='deck');$('#arena-view').classList.toggle('hidden',tab!=='arena');$('.hero').classList.toggle('hidden',tab!=='library');$('#tab-library').classList.toggle('active',tab==='library');$('#tab-deck').classList.toggle('active',tab==='deck');$('#tab-arena').classList.toggle('active',tab==='arena');$('#deck-tab-count').textContent=String(deckCount());if(tab==='arena')renderArenaStatus()}
function changeDeck(id,delta){
 const selected=cards.find(c=>String(c.id)===String(id));
 if(delta>0&&selected?.is_token){notify('Токены нельзя добавлять в колоду.');return}
 if(delta>0&&selected&&!['Нейтральный',deckClass].includes(selected.card_class||'Нейтральный')){notify('Эта карта не подходит выбранному классу колоды.');return}
 const current=Number(deck[id]||0),next=current+delta;
 if(delta>0&&deckCount()>=30){notify('В колоде уже 30 карт.');return}
 if(next<=0)delete deck[id];else deck[id]=next;
 saveDeck();
 const scrollTop=document.querySelector('.deck-available')?.scrollTop||0;
 deckSearch=$('#deck-search')?.value??deckSearch;
 render();switchTab('deck');
 const search=$('#deck-search');if(search)search.value=deckSearch;
 document.querySelectorAll('.deck-library-row').forEach(row=>row.hidden=!row.dataset.search.includes(deckSearch.toLowerCase()));
 const list=document.querySelector('.deck-available');if(list)list.scrollTop=scrollTop;
}
function deckMarkup(){
 const entries=Object.entries(deck).map(([id,qty])=>({card:cards.find(c=>String(c.id)===String(id)),qty:Number(qty)})).filter(x=>x.card&&!x.card.is_token&&x.qty>0);
 const total=deckCount(),full=total>=30;
 const chosen=entries.length?entries.map(({card,qty})=>'<div class="deck-selected-row"><div class="deck-choice-info">'+(card.art_url?'<img src="'+esc(card.art_url)+'" alt="" loading="lazy" decoding="async">':'<span class="deck-choice-placeholder">✧</span>')+'<span><b>'+esc(card.name)+'</b><small>'+esc(card.card_class||'Нейтральный')+' · '+esc(card.card_type||'')+' · '+esc(card.cost??0)+' маны</small></span></div><div class="qty-control"><button data-deck-minus="'+esc(card.id)+'" aria-label="Убрать карту">−</button><b>'+qty+'</b><button data-deck-plus="'+esc(card.id)+'" aria-label="Добавить копию" '+(full?'disabled':'')+'>＋</button></div></div>').join(''):'<div class="empty deck-empty"><div class="empty-icon">✧</div><h3>Колода пока пуста</h3><p>Добавляй карты из списка доступных справа.</p></div>';
 const allowed=cards.filter(card=>!card.is_token&&['Нейтральный',deckClass].includes(card.card_class||'Нейтральный'));
 const available=allowed.map(card=>{
  const qty=Number(deck[card.id]||0),description=String(card.description||'').trim();
  const stats=card.card_type==='Заклинание'||card.card_type==='Секрет'?'':(card.card_type==='Оружие'?'⚔ '+esc(card.attack??'—')+' · Прочность '+esc(card.health??'—'):'⚔ '+esc(card.attack??'—')+' / ♥ '+esc(card.health??'—'));
  return '<article class="deck-library-row'+(qty?' is-in-deck':'')+'" data-search="'+esc((card.name+' '+(card.card_class||'')+' '+(card.card_type||'')+' '+description).toLowerCase())+'"><div class="deck-choice-info">'+(card.art_url?'<img src="'+esc(card.art_url)+'" alt="" loading="lazy" decoding="async">':'<span class="deck-choice-placeholder">✧</span>')+'<span><b>'+esc(card.name)+'</b><small>'+esc(card.card_class||'Нейтральный')+' · '+esc(card.card_type||'')+' · '+esc(card.cost??0)+' маны'+(stats?' · '+stats:'')+'</small>'+(description?'<span class="deck-card-description">'+esc(description)+'</span>':'')+'</span></div><div class="deck-choice-actions"><small>'+qty+' в колоде</small><button class="deck-add" data-deck-add="'+esc(card.id)+'" aria-label="Добавить '+esc(card.name)+'" '+(full?'disabled':'')+'>＋</button></div></article>';
 }).join('');
 return '<section class="library hidden" id="deck-view"><div class="deck-heading"><div><div class="eyebrow">СОЗДАНИЕ КОЛОДЫ</div><h2>Моя колода</h2><p>Выбери класс героя. В колоду можно добавлять карты этого класса и нейтральные карты.</p></div><div class="deck-counter'+(full?' deck-counter-full':'')+'"><b>'+total+' / 30</b><span>карт в колоде</span></div></div><div class="deck-class-picker"><label class="field">Класс колоды<select id="deck-class-select">'+classes.map(x=>{const n=className(x);return '<option value="'+esc(n)+'" '+(n===deckClass?'selected':'')+'>'+esc(n)+'</option>'}).join('')+'</select></label><div class="deck-class-preview">'+classBadge(deckClass)+'<b>'+esc(deckClass)+'</b></div></div><div class="deck-workspace"><section class="deck-panel"><div class="panel-title"><h3>Карты в колоде</h3><button class="small-btn" id="clear-deck" '+(total?'':'disabled')+'>Очистить</button></div>'+chosen+'</section><section class="deck-panel"><div class="panel-title"><h3>Выбрать карты</h3><span class="muted">'+allowed.length+' доступно</span></div><div class="search-wrap deck-search"><span>⌕</span><input id="deck-search" placeholder="Поиск по названию и тексту карты..." value="'+esc(deckSearch)+'"></div><div class="deck-available">'+(allowed.length?available:'<p class="muted">Нет карт этого класса или нейтральных карт.</p>')+'</div></section></div></section>';
}

function arenaMarkup(){return '<section class="library hidden" id="arena-view"><div class="deck-heading"><div><div class="eyebrow">ОНЛАЙН-АРЕНА</div><h2>Арена</h2><p>Создай комнату и отправь её код сопернику — или введи код уже созданной комнаты.</p></div><span class="arena-live"><i></i> Комнаты по коду</span></div><div class="arena-lobby"><section class="arena-action-panel"><h3>Создать комнату</h3><p>Ты станешь первым игроком. После создания появится код для второго игрока.</p><button class="primary-btn" type="button" id="arena-create" '+(arenaConnected?'disabled':'')+'>＋ Создать комнату</button></section><section class="arena-action-panel"><h3>Подключиться к комнате</h3><p>Введи код, который отправил тебе другой игрок.</p><form id="arena-join-form"><input id="arena-room-code" maxlength="6" autocomplete="off" placeholder="КОД КОМНАТЫ" value="'+esc(localStorage.getItem('ths-arena-last-room')||'')+'" required '+(arenaConnected?'disabled':'')+'><button class="primary-btn" type="submit" '+(arenaConnected?'disabled':'')+'>Войти</button></form></section></div><label class="field arena-name-field">Твоё имя<input id="arena-name" maxlength="24" required placeholder="Например, Алекс" value="'+esc(arenaName)+'" '+(arenaConnected?'disabled':'')+'></label><div id="arena-status" class="arena-status"></div></section>'}
function arenaPlayers(){return [...arenaPresence].sort((a,b)=>(a.joinedAt||0)-(b.joinedAt||0)||String(a.id).localeCompare(String(b.id))).slice(0,2)}
function arenaPublicGame(game){
 const copy=JSON.parse(JSON.stringify(game));
 copy.players=(copy.players||[]).map(player=>player.id===arenaPlayerId?{...player,secrets:(player.secrets||[]).map(()=>({hidden:true}))}:player);
 return copy;
}
function arenaSaveGame(){if(!arenaGame||!arenaRoomCode)return;try{localStorage.setItem('ths-arena-game-'+arenaRoomCode,JSON.stringify(arenaGame))}catch(e){console.warn('Arena recovery snapshot failed',e)}}
function arenaSend(event,payload={}){
 if(event==='game_state'&&payload.game){arenaGame=payload.game;arenaSaveGame()}
 if(!arenaChannel)return;
 const safePayload=event==='game_state'&&payload.game?{...payload,game:arenaPublicGame(payload.game)}:payload;
 arenaChannel.send({type:'broadcast',event:'game_message',payload:{event,...safePayload,from:arenaPlayerId}}).catch(e=>console.warn('Arena broadcast failed',e));
}
function expandArenaDeck(entries){const list=Array.isArray(entries)?entries:[];return list.flatMap(entry=>{const card=cards.find(c=>String(c.id)===String(entry.id));if(!card||card.is_token||['Миньон','Локация','Оружие'].includes(card.card_type)&&(!Number.isFinite(Number(card.health))||Number(card.health)<=0))return [];const qty=Math.max(0,Math.floor(Number(entry.qty)||0));return Array.from({length:qty},()=>({id:card.id,name:card.name,cost:card.cost??0,attack:card.attack,health:card.health,card_type:card.card_type,card_class:card.card_class||'Нейтральный',rarity:card.rarity||'Обычная',school_race:card.school_race||'',description:card.description||'',art_url:card.art_url,effect:card.effect||null,keywords:Array.isArray(card.keywords)?card.keywords:(card.tradeable?['tradeable']:[]),tradeable:Array.isArray(card.keywords)?card.keywords.includes('tradeable'):!!card.tradeable}))})}function arenaDeckPayload(){return Object.entries(deck).filter(([id])=>!cards.find(c=>String(c.id)===String(id))?.is_token).map(([id,qty])=>({id,qty:Math.max(0,Number(qty)||0)})).filter(x=>x.qty>0)}
function shuffleCards(items){const a=[...items];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function arenaHostId(){return arenaPlayers()[0]?.id}
function submitArenaDeck(){if(arenaDeckSubmitted||!arenaConnected||arenaPlayers().length<2||arenaGame)return;const invalidCount=Object.entries(deck).reduce((sum,[id,qty])=>{const card=cards.find(c=>String(c.id)===String(id));return sum+(['Миньон','Локация'].includes(card?.card_type)&&(!Number.isFinite(Number(card.health))||Number(card.health)<=0)?Math.max(0,Number(qty)||0):0)},0);if(invalidCount)notify('Из колоды исключено миньонов с 0 или отрицательным здоровьем: '+invalidCount);const localDeck=expandArenaDeck(arenaDeckPayload());if(deckCount()>0&&localDeck.length===0){notify('Не удалось собрать колоду: проверь, что карты ещё есть в библиотеке.');arenaDeckSubmitted=false;return}arenaDeckSubmitted=true;arenaDecks[arenaPlayerId]=localDeck;const sendDeck=()=>{if(!arenaChannel||arenaGame){clearInterval(arenaDeckRetryTimer);arenaDeckRetryTimer=null;return}arenaSend('deck_submit',{playerId:arenaPlayerId,deck:arenaDeckPayload()})};sendDeck();arenaDeckRetryTimer=setInterval(sendDeck,1200);if(arenaPlayerId===arenaHostId()&&arenaPlayers().every(p=>Array.isArray(arenaDecks[p.id])))beginArenaGame();}
function beginArenaGame(){const players=arenaPlayers();if(players.length<2||arenaGame||arenaPlayerId!==arenaHostId()||!players.every(p=>Array.isArray(arenaDecks[p.id])))return;clearInterval(arenaDeckRetryTimer);arenaDeckRetryTimer=null;const first=players[0],second=players[1];const firstDeck=shuffleCards(arenaDecks[first.id]||[]),secondDeck=shuffleCards(arenaDecks[second.id]||[]);const p1={id:first.id,name:first.name,weapon:null,heroAttackedThisTurn:false,locations:[],heroClassName:first.heroClassName||'Воин',heroPortraitUrl:first.heroPortraitUrl||null,heroPower:first.heroPower||null,personalMechanic:first.personalMechanic||null,godPowerLevels:{},heroPowerUsed:false,hand:firstDeck.splice(0,3),deck:firstDeck,board:[],secrets:[],mana:1,maxMana:1,heroHealth:30,heroArmor:0,fatigue:0};const p2={id:second.id,name:second.name,weapon:null,heroAttackedThisTurn:false,locations:[],heroClassName:second.heroClassName||'Воин',heroPortraitUrl:second.heroPortraitUrl||null,heroPower:second.heroPower||null,personalMechanic:second.personalMechanic||null,godPowerLevels:{},heroPowerUsed:false,hand:secondDeck.splice(0,4),deck:secondDeck,board:[],secrets:[],mana:0,maxMana:0,heroHealth:30,heroArmor:0,fatigue:0};p2.hand.push({id:'coin',name:'Монетка',cost:0,card_type:'Особая карта'});arenaGame={started:true,players:[p1,p2],activePlayerId:first.id,turn:1,message:'Матч начался. Ход первого игрока.',winnerId:null,history:[{id:crypto.randomUUID(),turn:1,text:'Матч начался. '+first.name+' ходит первым.'}]};arenaSend('game_state',{game:arenaGame});renderArenaStatus()}function recordArenaEvent(text){if(!arenaGame)return;arenaGame.history=Array.isArray(arenaGame.history)?arenaGame.history:[];arenaGame.history.push({id:crypto.randomUUID(),turn:arenaGame.turn,text});if(arenaGame.history.length>60)arenaGame.history=arenaGame.history.slice(-60)}function drawForActivePlayer(){if(!arenaGame||arenaGame.winnerId)return;const p=arenaGame.players.find(x=>x.id===arenaGame.activePlayerId);if(!p)return;if(p.deck.length){const card=p.deck.shift();if(p.hand.length<10){p.hand.push(card);recordArenaEvent(p.name+' добирает карту.')}else{arenaGame.message=p.name+' не добирает карту: рука заполнена (10/10), карта сожжена.';recordArenaEvent(p.name+' не добирает карту: рука заполнена, карта сожжена.')}return}p.fatigue=(Number(p.fatigue)||0)+1;const damage=p.fatigue;p.heroHealth=(Number(p.heroHealth)||0)-damage;arenaGame.visualEvent={id:crypto.randomUUID(),type:'fatigue',playerId:p.id,damage,health:p.heroHealth};arenaGame.message=p.name+' получает '+damage+' урона от усталости.';recordArenaEvent(p.name+' получает '+damage+' урона от усталости. У героя осталось '+Math.max(0,p.heroHealth)+' здоровья.');if(p.heroHealth<=0){const winner=arenaGame.players.find(x=>x.id!==p.id);arenaGame.winnerId=winner?.id||null;arenaGame.message=(winner?.name||'Противник')+' побеждает: '+p.name+' погибает от усталости.';recordArenaEvent(arenaGame.message)}}
function handleArenaMessage(payload){if(!payload||payload.from===arenaPlayerId)return;const roomIds=arenaPlayers().map(p=>p.id);if(!roomIds.includes(payload.from))return;if(payload.event==='request_state'&&arenaPlayerId===arenaHostId()&&arenaGame){arenaSend('game_state',{game:arenaGame})}else if(payload.event==='deck_submit'&&arenaPlayerId===arenaHostId()){if(payload.from!==payload.playerId)return;arenaDecks[payload.playerId]=expandArenaDeck(payload.deck);if(arenaGame)arenaSend('game_state',{game:arenaGame});else if(arenaPlayers().every(p=>Array.isArray(arenaDecks[p.id])))beginArenaGame()}else if(payload.event==='game_state'){if(payload.from!==arenaHostId()||!payload.game||!Array.isArray(payload.game.players)||payload.game.players.length!==2)return;clearInterval(arenaDeckRetryTimer);arenaDeckRetryTimer=null;arenaGame=payload.game;arenaSaveGame();arenaSelectedAttacker=null;renderArenaStatus()}else if(payload.event==='effect_choice'&&arenaPlayerId===arenaHostId()&&arenaGame&&!arenaGame.winnerId){if(payload.from!==payload.playerId||payload.playerId!==arenaGame.pendingChoice?.playerId)return;if(applyArenaEffectChoice(payload.playerId,payload.index)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else if(payload.event==='hero_power'&&arenaPlayerId===arenaHostId()&&arenaGame&&!arenaGame.winnerId){if(payload.from===payload.playerId&&payload.playerId===arenaGame.activePlayerId&&applyArenaHeroPower(payload.playerId)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else if(payload.event==='god_target'&&arenaPlayerId===arenaHostId()&&arenaGame&&!arenaGame.winnerId){if(payload.from!==payload.playerId||payload.playerId!==arenaGame.pendingGodTarget?.playerId)return;if(applyArenaGodTarget(payload.playerId,payload.targetId)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else if(payload.event==='end_turn'&&arenaPlayerId===arenaHostId()&&arenaGame&&!arenaGame.winnerId){if(payload.from!==arenaGame.activePlayerId)return;advanceArenaTurn();arenaSend('game_state',{game:arenaGame});renderArenaStatus()}else if(payload.event==='damage_target'&&arenaPlayerId===arenaHostId()&&arenaGame&&!arenaGame.winnerId){if(payload.from!==payload.playerId||payload.playerId!==arenaGame.pendingDamage?.playerId)return;if(applyArenaDamageTarget(payload.playerId,payload.targetId)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else if(payload.event==='heal_target'&&arenaPlayerId===arenaHostId()&&arenaGame&&!arenaGame.winnerId){if(payload.from!==payload.playerId||payload.playerId!==arenaGame.pendingHeal?.playerId)return;if(applyArenaHealTarget(payload.playerId,payload.targetId)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else if(payload.event==='activate_location'&&arenaPlayerId===arenaHostId()&&arenaGame&&!arenaGame.winnerId){if(payload.from!==payload.playerId||payload.playerId!==arenaGame.activePlayerId)return;if(applyArenaLocationActivation(payload.playerId,payload.instanceId)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else if(payload.event==='play_card'&&arenaPlayerId===arenaHostId()&&arenaGame&&!arenaGame.winnerId){if(payload.from!==payload.playerId||payload.playerId!==arenaGame.activePlayerId)return;if(applyArenaCard(payload.playerId,payload.handIndex)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else if(payload.event==='trade_card'&&arenaPlayerId===arenaHostId()&&arenaGame&&!arenaGame.winnerId){if(payload.from!==payload.playerId||payload.playerId!==arenaGame.activePlayerId)return;if(applyArenaTrade(payload.playerId,payload.handIndex)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else if(payload.event==='forge_card'&&arenaPlayerId===arenaHostId()&&arenaGame&&!arenaGame.winnerId){if(payload.from!==payload.playerId||payload.playerId!==arenaGame.activePlayerId)return;if(applyArenaForge(payload.playerId,payload.handIndex)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else if(payload.event==='steal_target'&&arenaPlayerId===arenaHostId()&&arenaGame&&!arenaGame.winnerId){if(payload.from!==payload.playerId||payload.playerId!==arenaGame.pendingSteal?.playerId)return;if(applyArenaStealFromHand(payload.playerId,payload.handIndex)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else if(payload.event==='bounce_target'&&arenaPlayerId===arenaHostId()&&arenaGame&&!arenaGame.winnerId){if(payload.from!==payload.playerId||payload.playerId!==arenaGame.pendingBounce?.playerId)return;if(applyArenaBounce(payload.playerId,payload.instanceId)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else if(payload.event==='destroy_target'&&arenaPlayerId===arenaHostId()&&arenaGame&&!arenaGame.winnerId){if(payload.from!==payload.playerId||payload.playerId!==arenaGame.pendingDestroy?.playerId)return;if(applyArenaDestroy(payload.playerId,payload.instanceId)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else if(payload.event==='silence_target'&&arenaPlayerId===arenaHostId()&&arenaGame&&!arenaGame.winnerId){if(payload.from!==payload.playerId||payload.playerId!==arenaGame.pendingSilence?.playerId)return;if(applyArenaSilenceTarget(payload.playerId,payload.instanceId)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else if(payload.event==='freeze_target'&&arenaPlayerId===arenaHostId()&&arenaGame&&!arenaGame.winnerId){if(payload.from!==payload.playerId||payload.playerId!==arenaGame.pendingFreeze?.playerId)return;if(applyArenaFreezeTarget(payload.playerId,payload.instanceId)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else if(payload.event==='buff_target'&&arenaPlayerId===arenaHostId()&&arenaGame&&!arenaGame.winnerId){if(payload.from!==payload.playerId||payload.playerId!==arenaGame.pendingBuff?.playerId)return;if(applyArenaBuffTarget(payload.playerId,payload.instanceId)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else if(payload.event==='attack'&&arenaPlayerId===arenaHostId()&&arenaGame&&!arenaGame.winnerId){if(payload.from!==payload.playerId||payload.playerId!==arenaGame.activePlayerId)return;if(applyArenaAttack(payload.playerId,payload.attackerIndex,payload.targetIndex)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}}function advanceArenaTurn(){if(!arenaGame||arenaGame.winnerId||arenaGame.pendingChoice||arenaGame.pendingBounce||arenaGame.pendingDestroy||arenaGame.pendingFreeze||arenaGame.pendingBuff||arenaGame.pendingGodTarget||arenaGame.pendingDamage||arenaGame.pendingHeal||arenaGame.pendingSteal)return;const currentPlayer=arenaGame.players.find(p=>p.id===arenaGame.activePlayerId);(currentPlayer?.board||[]).slice().forEach(minion=>runArenaMinionTrigger(currentPlayer,minion,'end_turn'));if(currentPlayer?.weapon)runArenaMinionTrigger(currentPlayer,currentPlayer.weapon,'end_turn');(currentPlayer?.board||[]).forEach(minion=>{if(minion.frozen&&Number(minion.frozenAtTurn)<Number(arenaGame.turn)){minion.frozen=false;minion.frozenAtTurn=null;recordArenaEvent('Заморозка существа «'+minion.name+'» заканчивается.')}});if(arenaGame.winnerId)return;const current=arenaGame.players.findIndex(p=>p.id===arenaGame.activePlayerId);const next=arenaGame.players[(current+1)%2];arenaGame.activePlayerId=next.id;arenaGame.turn+=1;next.maxMana=Math.min(10,(next.maxMana||0)+1);next.mana=next.maxMana;next.heroPowerUsed=false;next.heroAttackedThisTurn=false;next.godsInvokedThisTurn=[];(next.locations||[]).forEach(location=>{location.exhausted=false;location.readyAtTurn=Number(arenaGame.turn)});(next.board||[]).forEach(card=>{card.canAttack=!card.frozen;card.canAttackHero=!card.frozen});arenaGame.message='Ход игрока: '+next.name;recordArenaEvent('Начинается ход '+next.name+'. Мана '+next.mana+'/'+next.maxMana+'.');(next.board||[]).slice().forEach(minion=>runArenaMinionTrigger(next,minion,'start_turn'));if(next.weapon)runArenaMinionTrigger(next,next.weapon,'start_turn');if(!arenaGame.winnerId)drawForActivePlayer();arenaSelectedAttacker=null;}function endArenaTurn(){if(!arenaGame||arenaGame.winnerId||arenaGame.pendingChoice||arenaGame.pendingBounce||arenaGame.pendingDestroy||arenaGame.pendingFreeze||arenaGame.pendingBuff||arenaGame.pendingGodTarget||arenaGame.pendingDamage||arenaGame.pendingHeal||arenaGame.pendingSteal||arenaGame.activePlayerId!==arenaPlayerId)return;if(arenaPlayerId===arenaHostId()){advanceArenaTurn();arenaSend('game_state',{game:arenaGame});renderArenaStatus()}else arenaSend('end_turn')}

function invokeArenaGod(owner,god,depth=0){
 if(!arenaGame||!owner||!god||depth>10)return;if(arenaGame.pendingGodTarget&&depth>0){arenaGame.pendingGodQueue=Array.isArray(arenaGame.pendingGodQueue)?arenaGame.pendingGodQueue:[];arenaGame.pendingGodQueue.push({playerId:owner.id,godId:god.id,depth});return}const enemy=arenaGame.players.find(p=>p.id!==owner.id);if(!enemy)return;
 owner.godsInvokedThisTurn=Array.isArray(owner.godsInvokedThisTurn)?owner.godsInvokedThisTurn:[];if(!owner.godsInvokedThisTurn.includes(god.id))owner.godsInvokedThisTurn.push(god.id);const level=Number(owner.godPowerLevels?.[god.id])||0,pending=(kind,count=1)=>{arenaGame.pendingGodTarget={playerId:owner.id,godId:god.id,kind,count,selected:[],level};arenaGame.message=owner.name+' выбирает цель для эффекта «'+god.name+'».';recordArenaEvent(owner.name+' выбирает цель для эффекта «'+god.name+'».')};
 if(god.id==='zeus'){const amount=1+level;if((enemy.board||[]).some(m=>!m.stealthed))pending('enemy_minion');else{dealArenaDamage({kind:'hero',player:enemy},amount);recordArenaEvent('Зевс наносит '+amount+' урона герою противника.')}}
 else if(god.id==='poseidon'||god.id==='ares')pending('friendly_character');
 else if(god.id==='artemis'){const amount=2+2*level;owner.heroArmor=(Number(owner.heroArmor)||0)+amount;recordArenaEvent('Артемида даёт '+amount+' брони.')}
 else if(god.id==='hera'){if(owner.deck?.length){const drawn=owner.deck.shift();if(owner.hand.length<10){owner.hand.push(drawn);recordArenaEvent('Гера: '+owner.name+' берёт карту.')}else recordArenaEvent('Гера: карта «'+drawn.name+'» сожжена: рука заполнена.')}else{owner.fatigue=(Number(owner.fatigue)||0)+1;dealArenaDamage({kind:'hero',player:owner},owner.fatigue);recordArenaEvent('Гера: усталость наносит '+owner.fatigue+' урона.')}}
 else if(god.id==='dionysus'){if((enemy.board||[]).some(m=>!m.stealthed))pending('enemy_minion');else recordArenaEvent('Дионис: нет доступных существ противника для ослабления.')}
 else if(god.id==='aphrodite'){if(owner.hand.length&&owner.deck.length)pending('hand_card');else recordArenaEvent('Афродита: нет карты для обмена или колода пуста.')}
 else if(god.id==='athena')pending('friendly_character',1+level);
 else if(god.id==='demeter'){const available=(enemy.board||[]).filter(m=>!m.stealthed&&!m.frozen).length;if(available)pending('enemy_minion',Math.min(1+level,available));else recordArenaEvent('Деметра: нет доступных существ противника для заморозки.')}
 else if(god.id==='chaos'){dealArenaDamage({kind:'hero',player:owner},2);recordArenaEvent('Хаос наносит 2 урона своему герою и вызывает двух других богов.');shuffleCards(TARTARUS_EFFECTS.filter(g=>g.id!=='chaos')).slice(0,2).forEach(g=>invokeArenaGod(owner,g,depth+1))}
 owner.godPowerLevels={...(owner.godPowerLevels||{}),[god.id]:level+1};
}
function applyArenaGodTarget(playerId,targetId){
 const p=arenaGame?.pendingGodTarget;if(!p||p.playerId!==playerId)return false;const owner=arenaGame.players.find(x=>x.id===playerId),enemy=arenaGame.players.find(x=>x.id!==playerId);if(!owner||!enemy)return false;
 if(p.kind==='god_roll'){const chosen=TARTARUS_EFFECTS.find(g=>g.id===p.chosenGodId);if(String(targetId)!=='roll:'+p.chosenGodId||!chosen||!p.eligible?.includes(chosen.id))return false;arenaGame.pendingGodTarget=null;recordArenaEvent('Выпал бог: '+chosen.name+'.');invokeArenaGod(owner,chosen);return true}if(p.kind==='god_choice'){const chosen=TARTARUS_EFFECTS.find(g=>g.id===String(targetId).replace(/^god:/,''));if(!chosen||!p.eligible?.includes(chosen.id))return false;arenaGame.pendingGodTarget=null;recordArenaEvent(owner.name+' призывает бога: '+chosen.name+'.');invokeArenaGod(owner,chosen);return true}
 const god=TARTARUS_EFFECTS.find(g=>g.id===p.godId);if(!god)return false;
 if(p.kind==='hand_card'){const index=Number(targetId);if(!Number.isInteger(index)||index<0||index>=owner.hand.length||!owner.deck?.length)return false;const discarded=owner.hand.splice(index,1)[0],replacement=owner.deck.shift();owner.hand.push(replacement);recordArenaEvent('Афродита обменивает «'+discarded.name+'» на карту из колоды за 0 маны.');arenaGame.pendingGodTarget=null;arenaGame.message='Афродита завершила обмен.';const queued=arenaGame.pendingGodQueue?.shift();if(queued){const player=arenaGame.players.find(x=>x.id===queued.playerId),next=TARTARUS_EFFECTS.find(g=>g.id===queued.godId);if(player&&next)invokeArenaGod(player,next,queued.depth)}return true}
 const hero=targetId==='hero';let target=null,targetPlayer=null;
 if(p.kind==='friendly_character'){targetPlayer=owner;target=hero?{hero:true}:(owner.board||[]).find(m=>m.instanceId===targetId&&!m.stealthed)}
 else if(p.kind==='enemy_minion'){targetPlayer=enemy;target=(enemy.board||[]).find(m=>m.instanceId===targetId&&!m.stealthed)}
 if(!target||p.selected.includes(targetId))return false;
 if(god.id==='zeus'){dealArenaDamage({kind:'minion',player:enemy,minion:target},1+p.level);recordArenaEvent('Зевс наносит '+(1+p.level)+' урона существу «'+target.name+'».')}
 else if(god.id==='poseidon'){const amount=2+2*p.level;if(hero)targetPlayer.heroHealth=Math.min(30,(Number(targetPlayer.heroHealth)||0)+amount);else target.health=(Number(target.health)||0)+amount;recordArenaEvent('Посейдон восстанавливает '+amount+' здоровья '+(hero?'вашему герою':'существу «'+target.name+'»')+'.')}
 else if(god.id==='ares'){const amount=2+p.level;if(hero)targetPlayer.heroAttack=(Number(targetPlayer.heroAttack)||0)+amount;else target.attack=(Number(target.attack)||0)+amount;recordArenaEvent('Арес даёт '+(hero?'вашему герою':'существу «'+target.name+'»')+' +'+amount+' к атаке.')}
 else if(god.id==='dionysus'){const amount=1+p.level;target.attack=(Number(target.attack)||0)-amount;target.health=(Number(target.health)||0)-amount;recordArenaEvent('Дионис ослабляет «'+target.name+'» на −'+amount+'/−'+amount+'.');if(target.health<=0){targetPlayer.board=targetPlayer.board.filter(m=>m.instanceId!==target.instanceId);recordArenaEvent('«'+target.name+'» погибает.');runArenaMinionTrigger(targetPlayer,target,'deathrattle')}}
 else if(god.id==='athena'){if(hero)targetPlayer.heroDivineShield=true;else target.divineShield=true;recordArenaEvent('Афина даёт божественный щит '+(hero?'вашему герою':'существу «'+target.name+'»')+'.')}
 else if(god.id==='demeter'){target.frozen=true;target.frozenAtTurn=arenaGame.turn;recordArenaEvent('Деметра замораживает существо «'+target.name+'».')}
 p.selected.push(targetId);if(p.selected.length>=p.count){arenaGame.pendingGodTarget=null;arenaGame.message='Выбор целей завершён.';const queued=arenaGame.pendingGodQueue?.shift();if(queued){const player=arenaGame.players.find(x=>x.id===queued.playerId),next=TARTARUS_EFFECTS.find(g=>g.id===queued.godId);if(player&&next)invokeArenaGod(player,next,queued.depth)}}return true;
}
function selectArenaGodTarget(targetId){const pending=arenaGame?.pendingGodTarget;if(!pending||pending.playerId!==arenaPlayerId)return;if(arenaPlayerId===arenaHostId()){if(applyArenaGodTarget(arenaPlayerId,targetId)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else arenaSend('god_target',{playerId:arenaPlayerId,targetId})}
function runArenaClassPowerEffect(owner,power){const effect=power?.effect;if(!effect||!arenaGame)return;const source={name:power.name||'Сила героя',card_type:'Сила героя'},context={sourceMinion:source,sourceTrigger:'hero_power',remaining:100};if(effect.type==='damage')runArenaDamageEffect(owner,effect,0,context);else if(effect.type==='heal')runArenaHealEffect(owner,effect,0,context);else if(effect.type==='draw')runArenaDrawEffect(owner,effect,0,context);else if(effect.type==='armor')runArenaArmorEffect(owner,effect,context);else if(effect.type==='bounce')runArenaBounceEffect(owner,source,context);else if(effect.type==='destroy')runArenaDestroyEffect(owner,effect,source,context);else if(effect.type==='silence')runArenaSilenceEffect(owner,effect,source,context);else if(effect.type==='freeze')runArenaFreezeEffect(owner,effect,source,context);else if(effect.type==='buff')runArenaBuffEffect(owner,source,effect,context);else if(effect.type==='summon_god')runArenaGodSummonEffect(owner,effect);else if(effect.type==='add_to_hand')runArenaAddToHandEffect(owner,effect,context);else if(effect.type==='steal_from_hand')runArenaStealFromHandEffect(owner,context);else if(effect.type==='summon_minion')runArenaSummonMinionEffect(owner,effect,context)}
function applyArenaHeroPower(id){const p=arenaGame?.players.find(x=>x.id===id);if(!p||arenaGame.winnerId||arenaGame.activePlayerId!==id||p.heroPowerUsed||arenaGame.pendingChoice||arenaGame.pendingBounce||arenaGame.pendingDestroy||arenaGame.pendingFreeze||arenaGame.pendingBuff||arenaGame.pendingGodTarget||arenaGame.pendingDamage||arenaGame.pendingSteal)return false;const power=p.heroPower;if(!power)return false;const cost=Math.max(0,Number(power.cost)||0);if((Number(p.mana)||0)<cost)return false;p.mana-=cost;p.heroPowerUsed=true;if(p.personalMechanic?.type==='tartarus'){const pool=p.personalMechanic.effects||[],god=pool[Math.floor(Math.random()*pool.length)];if(!god){p.heroPowerUsed=false;p.mana+=cost;return false}arenaGame.pendingGodTarget={playerId:p.id,kind:'god_roll',eligible:pool.map(g=>g.id),chosenGodId:god.id};arenaGame.message='Боги выбирают, кто ответит на зов…';recordArenaEvent(p.name+' использует '+power.name+' за '+cost+' маны и вызывает случайного бога.')}else if(power.effect){recordArenaEvent(p.name+' использует '+power.name+' за '+cost+' маны.');runArenaClassPowerEffect(p,power)}else{p.heroPowerUsed=false;p.mana+=cost;return false}return true;}
function useArenaHeroPower(){if(!arenaGame||arenaGame.activePlayerId!==arenaPlayerId)return;if(arenaPlayerId===arenaHostId()){if(applyArenaHeroPower(arenaPlayerId)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else arenaSend('hero_power',{playerId:arenaPlayerId})}
function arenaCardMarkup(card,index){const own=arenaGame.players.find(p=>p.id===arenaPlayerId),stealTarget=arenaGame.pendingSteal?.playerId===arenaPlayerId,effectiveCost=effectiveArenaCardCost(own,card);const full=['Миньон','Локация'].includes(card.card_type)&&((own?.board||[]).length+(own?.locations||[]).length)>=7;const active=arenaGame.activePlayerId===arenaPlayerId;const playable=!full&&active&&effectiveCost<=(own?.mana||0);const tradeable=arenaHasKeyword(card,'tradeable')&&active&&(own?.mana||0)>=1;const forgeable=arenaHasKeyword(card,'forge')&&!card.forged&&active&&(own?.mana||0)>=2;const godCard=arenaGame.pendingGodTarget?.playerId===arenaPlayerId&&arenaGame.pendingGodTarget.kind==='hand_card';return '<button type="button" class="arena-card-face '+(tradeable?'arena-card-tradeable ':'')+(stealTarget?'arena-card-steal-target ':'')+(card.forged?'arena-card-forged':'')+'" aria-label="'+esc(card.name)+(card.forged?' · Выкована':'')+'" '+(stealTarget?'data-arena-steal-target="'+index+'" ':'data-arena-play="'+index+'" ')+(godCard?'data-arena-god-card="'+index+'" ':'')+(stealTarget||godCard||playable||tradeable||forgeable?'':'disabled')+'>'+(card.art_url?'<img src="'+esc(card.art_url)+'" alt="" loading="lazy" decoding="async">':'<div class="arena-card-art-placeholder">✦</div>')+'<span class="arena-card-cost">'+esc(effectiveCost)+'</span><span class="arena-card-attack">'+esc(card.attack??'—')+'</span><span class="arena-card-health">'+esc(card.health??'—')+'</span>'+(card.forged?'<span class="arena-forged-label">ВЫКОВАНА</span>':'')+'</button>'}function arenaCardBack(){return '<div class="arena-card-back"><span>TH</span></div>'}
function arenaHasKeyword(card,keyword){return (Array.isArray(card?.keywords)&&card.keywords.includes(keyword))||(keyword==='tradeable'&&!!card?.tradeable)}
function arenaCostReductionAmount(effect,owner,sourceCard=null){const base=Math.max(0,Math.floor(Number(effect?.amount)||0));let multiplier=1;if(effect?.scaling==='per_friendly_minion')multiplier=(owner?.board||[]).filter(m=>!m.silenced).length;else if(effect?.scaling==='per_all_minions')multiplier=arenaGame.players.reduce((n,p)=>n+(p.board||[]).filter(m=>!m.silenced).length,0);else if(effect?.scaling==='per_hand_card')multiplier=Math.max(0,(owner?.hand||[]).length-(sourceCard?1:0));return base*multiplier}
function effectiveArenaCardCost(owner,card){if(!card)return 0;let discount=0;const groups=normalizeCardEffects(card);groups.filter(group=>group.trigger==='hand_cost').forEach(group=>(group.effects||[]).forEach(effect=>{if(effect.type==='cost_reduction'&&effect.target==='self')discount+=arenaCostReductionAmount(effect,owner,card)}));(owner?.board||[]).filter(source=>!source.silenced).forEach(source=>normalizeCardEffects(source).filter(group=>group.trigger==='aura').forEach(group=>(group.effects||[]).forEach(effect=>{if(effect.type==='cost_reduction'&&(effect.target||'hand')==='hand'&&arenaBuffFilterMatches(card,effect.filter))discount+=arenaCostReductionAmount(effect,owner)})));return Math.max(0,Math.floor(Number(card.cost)||0)-discount-Math.max(0,Number(card.temporaryCostReduction)||0))}
function arenaHasDeathrattle(card){return normalizeCardEffects(card).some(group=>group.trigger==='deathrattle')}
function arenaLocationMarkup(location,side,index){const own=side==='own',canActivate=own&&arenaGame.activePlayerId===arenaPlayerId&&!arenaGame.winnerId&&Number(location.readyAtTurn??(location.exhausted?arenaGame.turn+2:0))<=Number(arenaGame.turn)&&Number(location.durability)>0&&!arenaGame.pendingBounce&&!arenaGame.pendingDestroy&&!arenaGame.pendingBuff&&!arenaGame.pendingFreeze&&!arenaGame.pendingGodTarget;return '<div class="arena-location '+(own?'own-location':'opponent-location')+(location.exhausted?' location-exhausted':'')+'"><div class="arena-location-art">'+(location.art_url?'<img src="'+esc(location.art_url)+'" alt="" loading="lazy" decoding="async">':'<span>⌂</span>')+'</div><b>'+esc(location.name)+'</b><small>Прочность: '+Math.max(0,Number(location.durability)||0)+'</small>'+(own?'<button type="button" data-arena-location="'+esc(location.instanceId)+'" '+(canActivate?'':'disabled')+'>Активировать</button>':'<small>'+(location.exhausted?'Истощена':'Локация')+'</small>')+'</div>'}
function arenaMinionMarkup(card,side,index){const own=side==='own',selected=own&&arenaSelectedAttacker===index;const canAttack=own&&arenaGame.activePlayerId===arenaPlayerId&&card.canAttack&&!card.frozen&&!arenaGame.winnerId;const tauntRequired=!own&&(arenaGame.players.find(p=>p.id!==arenaPlayerId)?.board||[]).some(minion=>arenaHasKeyword(minion,'taunt')&&!minion.stealthed);const target=!own&&!card.stealthed&&arenaSelectedAttacker!==null&&arenaGame.activePlayerId===arenaPlayerId&&!arenaGame.winnerId&&(!tauntRequired||arenaHasKeyword(card,'taunt'));const bounceTarget=own&&!card.stealthed&&arenaGame.pendingBounce?.playerId===arenaPlayerId&&!arenaGame.winnerId;const pendingDestroy=arenaGame.pendingDestroy,destroySide=pendingDestroy?.side,silencePending=arenaGame.pendingSilence,silenceTarget=!!silencePending&&silencePending.playerId===arenaPlayerId&&!card.stealthed&&!card.silenced&&(own||!arenaHasKeyword(card,'immune'))&&(!['Заклинание','Секрет','Сила героя'].includes(silencePending.sourceType)||!arenaHasKeyword(card,'elusive'))&&(silencePending.mode==='selected_minion'||silencePending.mode==='selected_enemy_minion'&&!own||silencePending.mode==='selected_friendly_minion'&&own);const freezeTarget=!!arenaGame.pendingFreeze&&arenaGame.pendingFreeze.playerId===arenaPlayerId&&!card.stealthed&&!card.frozen;const damagePending=arenaGame.pendingDamage,damageTarget=!!damagePending&&damagePending.playerId===arenaPlayerId&&!card.stealthed&&!arenaHasKeyword(card,'immune')&&!(['Заклинание','Секрет','Сила героя'].includes(damagePending.sourceMinion?.card_type)&&arenaHasKeyword(card,'elusive'))&&(damagePending.mode==='selected_character'||damagePending.mode==='selected_minion'||damagePending.mode==='selected_friendly_minion'&&own||damagePending.mode==='selected_enemy_minion'&&!own||damagePending.mode==='selected_friendly_character'&&own||damagePending.mode==='selected_enemy_character'&&!own);const healPending=arenaGame.pendingHeal,healTarget=!!healPending&&healPending.playerId===arenaPlayerId&&!card.stealthed&&(healPending.mode==='selected_character'||healPending.mode==='selected_friendly_minion'&&own||healPending.mode==='selected_enemy_minion'&&!own||healPending.mode==='selected_friendly_character'&&own||healPending.mode==='selected_enemy_character'&&!own);const buffPending=arenaGame.pendingBuff,buffTarget=!!buffPending&&buffPending.playerId===arenaPlayerId&&own&&!card.stealthed&&(!buffPending.sourceInstanceId||card.instanceId!==buffPending.sourceInstanceId)&&arenaMinionMatchesBuff(card,buffPending.effect);const gp=arenaGame.pendingGodTarget,godTarget=!!gp&&gp.playerId===arenaPlayerId&&!card.stealthed&&((gp.kind==='friendly_character'&&own)||(gp.kind==='enemy_minion'&&!own));const destroyTarget=!!pendingDestroy&&pendingDestroy.playerId===arenaPlayerId&&!arenaGame.winnerId&&!card.stealthed&&(destroySide==='any'||(own?destroySide==='self':destroySide==='enemy'))&&arenaMinionMatchesDestroy(card,pendingDestroy);const visual=arenaActiveVisualEvent;const summon=visual?.type==='play'&&visual.playerId===(own?arenaPlayerId:arenaPlayers().find(p=>p.id!==arenaPlayerId)?.id)&&visual.minionId===card.instanceId;const lunge=visual?.type==='attack'&&visual.attackerId===card.instanceId;const impact=visual?.type==='attack'&&visual.targetId===card.instanceId;return '<button type="button" data-arena-minion-view="'+esc(card.instanceId||'')+'" class="arena-minion '+(bounceTarget?'bounce-target ':'')+(destroyTarget?'destroy-target ':'')+(silenceTarget?'silence-target ':'')+(freezeTarget?'freeze-target ':'')+(damageTarget?'damage-target ':'')+(healTarget?'heal-target ':'')+(buffTarget?'buff-target ':'')+(godTarget?'god-target ':'')+(card.frozen?'frozen ':'')+(arenaHasKeyword(card,'taunt')?'keyword-taunt ':'')+(card.stealthed?'keyword-stealth ':'')+(card.divineShield?'keyword-divine-shield ':'')+(card.forged?'minion-forged ':'')+(arenaHasDeathrattle(card)?'keyword-deathrattle ':'')+(arenaExpandedMinionId===card.instanceId?'minion-expanded ':'')+(selected?'selected-attacker ':'')+(canAttack?'can-attack ':'')+(target?'attack-target ':'')+(summon?'minion-summon ':'')+(lunge?(own?'attack-lunge-own ':'attack-lunge-opponent '):'')+(impact?'attack-impact ':'')+'" '+(own?'data-arena-attacker="'+index+'" '+(canAttack||bounceTarget||destroyTarget||silenceTarget||freezeTarget||buffTarget||godTarget||damageTarget||healTarget?'':'disabled')+' '+(bounceTarget?'data-arena-bounce-target="'+esc(card.instanceId||'')+'"':'')+' '+(destroyTarget?'data-arena-destroy-target="'+esc(card.instanceId||'')+'"':'')+(silenceTarget?'data-arena-silence-target="'+esc(card.instanceId||'')+'"':'')+(freezeTarget?'data-arena-freeze-target="'+esc(card.instanceId||'')+'"':'')+(damageTarget?'data-arena-damage-target="'+esc(card.instanceId||'')+'"':'')+(healTarget?'data-arena-heal-target="'+esc(card.instanceId||'')+'"':'')+(buffTarget?'data-arena-buff-target="'+esc(card.instanceId||'')+'"':''):'data-arena-target="'+index+'" '+(target||destroyTarget||silenceTarget||freezeTarget||buffTarget||godTarget||damageTarget||healTarget?'':'disabled')+' '+(destroyTarget?'data-arena-destroy-target="'+esc(card.instanceId||'')+'"':'')+(freezeTarget?'data-arena-freeze-target="'+esc(card.instanceId||'')+'"':'')+(damageTarget?'data-arena-damage-target="'+esc(card.instanceId||'')+'"':'')+(healTarget?'data-arena-heal-target="'+esc(card.instanceId||'')+'"':'')+(buffTarget?'data-arena-buff-target="'+esc(card.instanceId||'')+'"':'') )+'>'+(card.art_url?'<img src="'+esc(card.art_url)+'" alt="" loading="lazy" decoding="async">':'<div class="arena-minion-placeholder">✦</div>')+(arenaHasDeathrattle(card)?'<span class="minion-keyword-skull" title="Предсмертный хрип">☠</span>':'')+(arenaHasKeyword(card,'taunt')?'<span class="minion-keyword-shield" title="Провокация">⬟</span>':'')+(card.stealthed?'<span class="minion-keyword-stealth" title="Маскировка">◈</span>':'')+(card.divineShield?'<span class="minion-keyword-bubble" title="Божественный щит">✦</span>':'')+(card.forged?'<span class="minion-keyword-forged" title="Выкована">⚒</span>':'')+(card.frozen?'<span class="minion-keyword-frozen" title="Заморожено">❄</span>':'')+'<span class="minion-attack">'+esc(card.attack??0)+'</span><span class="minion-health">'+esc(card.health??0)+'</span></button>'}function finishArenaAfterDamage(){
 if(!arenaGame)return;
 const dead=arenaGame.players.filter(player=>Number(player.heroHealth)<=0);
 if(!dead.length)return;
 if(dead.length===2){if(arenaGame.winnerId!=='draw'){arenaGame.winnerId='draw';arenaGame.message='Ничья: оба героя повержены.';recordArenaEvent(arenaGame.message)}return}
 const loser=dead[0],winner=arenaGame.players.find(player=>player.id!==loser.id);
 if(arenaGame.winnerId===winner?.id)return;
 arenaGame.winnerId=winner?.id||null;arenaGame.message=(winner?.name||'Противник')+' побеждает!';recordArenaEvent(arenaGame.message);
}
function arenaDestroyConditionMatches(minion,condition){
 const field=condition.field||'attack',actual=minion?.[field],expected=condition.value??'',operator=condition.operator||'eq';
 if(['attack','health','cost'].includes(field)){const a=Number(actual),b=Number(expected);if(!Number.isFinite(a)||!Number.isFinite(b))return false;return operator==='eq'?a===b:operator==='ne'?a!==b:operator==='gt'?a>b:operator==='gte'?a>=b:operator==='lt'?a<b:operator==='lte'?a<=b:false}
 const a=String(actual??'').trim().toLocaleLowerCase(),b=String(expected).trim().toLocaleLowerCase();
 return operator==='ne'?a!==b:operator==='contains'?a.includes(b):a===b;
}
function arenaMinionMatchesDestroy(minion,effect){return (effect.conditions||[]).every(condition=>arenaDestroyConditionMatches(minion,condition))}
function runArenaDestroyEffect(owner,effect,sourceMinion,context={}){
 if(!arenaGame||!owner||arenaGame.pendingBounce||arenaGame.pendingDestroy)return;
 const enemy=arenaGame.players.find(player=>player.id!==owner.id),side=effect.side||'enemy',mode=effect.mode||'selected';
 const candidates=[...(side==='self'||side==='any'?(owner.board||[]).map(minion=>({player:owner,minion})):[]),...(side==='enemy'||side==='any'?(enemy?.board||[]).map(minion=>({player:enemy,minion})):[])];
 const conditions=Array.isArray(effect.conditions)?effect.conditions:[];
 const eligible=candidates.filter(item=>(mode!=='selected'||!item.minion.stealthed)&&arenaMinionMatchesDestroy(item.minion,{conditions}));
 if(!eligible.length){recordArenaEvent('Уничтожение: нет подходящих существ.');return}
 if(mode==='all'||mode==='random'){
  const targets=mode==='all'?eligible:eligible.slice().sort(()=>Math.random()-.5).slice(0,Math.max(1,Math.min(14,Math.floor(Number(effect.count)||1))));
  targets.forEach(item=>{item.minion.instanceId||=crypto.randomUUID();item.player.board=item.player.board.filter(card=>card.instanceId!==item.minion.instanceId)});
  targets.forEach(item=>{recordArenaEvent(item.player.name+' теряет существо «'+item.minion.name+'»: оно уничтожено эффектом.');runArenaMinionTrigger(item.player,item.minion,'deathrattle')});
  finishArenaAfterDamage();return;
 }
 eligible.forEach(item=>item.minion.instanceId||=crypto.randomUUID());
 arenaGame.pendingDestroy={playerId:owner.id,side,conditions,sourceName:sourceMinion?.name||'Эффект',sourceTrigger:context.sourceTrigger||'',sourceMinionId:sourceMinion?.instanceId||null};
 arenaGame.message=owner.name+' выбирает существо для уничтожения.';
 recordArenaEvent(arenaEffectPrefix(context,sourceMinion?.name||'существо')+owner.name+' должен выбрать существо для уничтожения.');
}
function freezeArenaMinion(minion){if(!minion||minion.frozen)return false;minion.frozen=true;minion.frozenAtTurn=arenaGame.turn;return true}
function silenceArenaMinion(owner,minion){
 if(!owner||!minion||minion.silenced)return false;
 const damageTaken=Math.max(0,(Number(minion.maxHealth)||Number(minion.health)||0)-(Number(minion.health)||0));
 minion.attack=Number(minion.baseAttack??minion.attack)||0;
 minion.maxHealth=Math.max(1,Number(minion.baseHealth??minion.maxHealth??minion.health)||1);
 minion.health=minion.maxHealth-damageTaken;
 minion.keywords=[];minion.effect=null;minion.divineShield=false;minion.stealthed=false;minion.frozen=false;minion.frozenAtTurn=null;minion.silenced=true;
 recordArenaEvent('Существо «'+minion.name+'» получает немоту: текст и усиления удалены.');
 if(minion.health<=0){owner.board=owner.board.filter(item=>item.instanceId!==minion.instanceId);recordArenaEvent('«'+minion.name+'» погибает после снятия усиления здоровья.')}
 return true;
}
function runArenaSilenceEffect(owner,effect,sourceMinion,context={}){
 if(!arenaGame||!owner||arenaGame.pendingSilence)return;
 const enemy=arenaGame.players.find(p=>p.id!==owner.id),mode=effect.target||'selected_enemy_minion';
 const eligible=[...(owner.board||[]).map(minion=>({player:owner,minion})),...(enemy?.board||[]).map(minion=>({player:enemy,minion}))].filter(({player,minion})=>!minion.stealthed&&!minion.silenced&&(player===owner||!arenaHasKeyword(minion,'immune'))&&(!['Заклинание','Секрет','Сила героя'].includes(sourceMinion?.card_type)||!arenaHasKeyword(minion,'elusive'))&&(mode!=='selected_enemy_minion'||player===enemy)&&(mode!=='selected_friendly_minion'||player===owner));
 if(!eligible.length){recordArenaEvent('Немота: нет доступных существ.');return}
 arenaGame.pendingSilence={playerId:owner.id,mode,sourceName:sourceMinion?.name||'Эффект',sourceType:sourceMinion?.card_type||'',sourceTrigger:context.sourceTrigger||''};
 arenaGame.message=owner.name+' выбирает существо для немоты.';
 recordArenaEvent(arenaEffectPrefix(context,sourceMinion?.name||'эффект')+owner.name+' выбирает существо для немоты.');
}
function applyArenaSilenceTarget(playerId,instanceId){
 const pending=arenaGame?.pendingSilence;if(!pending||pending.playerId!==playerId)return false;
 const owner=arenaGame.players.find(p=>p.id===playerId),enemy=arenaGame.players.find(p=>p.id!==playerId);
 const targetPlayer=(owner?.board||[]).some(m=>m.instanceId===instanceId)?owner:enemy;
 const minion=(targetPlayer?.board||[]).find(m=>m.instanceId===instanceId&&!m.stealthed&&!m.silenced);
 if(!minion||pending.mode==='selected_enemy_minion'&&targetPlayer!==enemy||pending.mode==='selected_friendly_minion'&&targetPlayer!==owner||(targetPlayer!==owner&&arenaHasKeyword(minion,'immune'))||(['Заклинание','Секрет','Сила героя'].includes(pending.sourceType)&&arenaHasKeyword(minion,'elusive')))return false;
 silenceArenaMinion(targetPlayer,minion);arenaGame.pendingSilence=null;arenaGame.message='Существо получает немоту.';return true;
}
function selectArenaSilenceTarget(instanceId){
 const pending=arenaGame?.pendingSilence;if(!pending||pending.playerId!==arenaPlayerId)return;
 if(arenaPlayerId===arenaHostId()){if(applyArenaSilenceTarget(arenaPlayerId,instanceId)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}
 else arenaSend('silence_target',{playerId:arenaPlayerId,instanceId});
}
function runArenaFreezeEffect(owner,effect,sourceMinion,context={}){if(!arenaGame||!owner||arenaGame.pendingBounce||arenaGame.pendingDestroy||arenaGame.pendingFreeze||arenaGame.pendingBuff)return;const enemy=arenaGame.players.find(p=>p.id!==owner.id),mode=effect.mode||'selected',all=[...(owner.board||[]).map(minion=>({player:owner,minion})),...(enemy?.board||[]).map(minion=>({player:enemy,minion}))];if(mode==='all_minions'){all.forEach(x=>freezeArenaMinion(x.minion));recordArenaEvent('Заморожены все существа на поле.');return}if(mode==='all_enemies'){(enemy?.board||[]).forEach(freezeArenaMinion);recordArenaEvent('Заморожены все существа противника.');return}const eligible=all.filter(x=>!x.minion.stealthed&&!x.minion.frozen);const count=Math.min(eligible.length,Math.max(1,Math.min(14,Math.floor(Number(effect.count)||1))));if(!count){recordArenaEvent('Заморозка: нет доступных целей.');return}if(mode==='random'){for(let i=0;i<count;i++){const n=Math.floor(Math.random()*eligible.length),[target]=eligible.splice(n,1);freezeArenaMinion(target.minion)}recordArenaEvent('Случайно заморожено существ: '+count+'.');return}arenaGame.pendingFreeze={playerId:owner.id,count,selected:[]};arenaGame.message=owner.name+' выбирает существ для заморозки.';recordArenaEvent(owner.name+' выбирает '+count+' '+plural(count,'существо','существа','существ')+' для заморозки.')}
function applyArenaFreezeTarget(playerId,instanceId){const p=arenaGame?.pendingFreeze;if(!p||p.playerId!==playerId)return false;const target=arenaGame.players.flatMap(player=>(player.board||[]).map(minion=>({player,minion}))).find(x=>x.minion.instanceId===instanceId&&!x.minion.stealthed&&!x.minion.frozen);if(!target)return false;freezeArenaMinion(target.minion);p.selected.push(instanceId);recordArenaEvent('Существо «'+target.minion.name+'» заморожено.');if(p.selected.length>=p.count){arenaGame.pendingFreeze=null;arenaGame.message='Выбор целей завершён.'}return true}
function applyArenaDestroy(playerId,instanceId){
 if(!arenaGame||arenaGame.winnerId)return false;
 const pending=arenaGame.pendingDestroy;if(!pending||pending.playerId!==playerId)return false;
 const owner=arenaGame.players.find(p=>p.id===playerId),enemy=arenaGame.players.find(p=>p.id!==playerId);
 const candidates=[...(pending.side==='self'||pending.side==='any'?(owner?.board||[]).map(minion=>({player:owner,minion})):[]),...(pending.side==='enemy'||pending.side==='any'?(enemy?.board||[]).map(minion=>({player:enemy,minion})):[])];
 const target=candidates.find(item=>item.minion.instanceId===instanceId&&!item.minion.stealthed&&arenaMinionMatchesDestroy(item.minion,pending));
 if(!target)return false;
 const {player,minion}=target;player.board=player.board.filter(card=>card.instanceId!==instanceId);
 arenaGame.pendingDestroy=null;arenaGame.message='«'+minion.name+'» уничтожено.';
 recordArenaEvent(player.name+' теряет существо «'+minion.name+'»: оно уничтожено эффектом.');
 runArenaMinionTrigger(player,minion,'deathrattle');finishArenaAfterDamage();return true;
}
function selectArenaDestroyTarget(instanceId){
 const pending=arenaGame?.pendingDestroy;if(!pending||pending.playerId!==arenaPlayerId)return;
 if(arenaPlayerId===arenaHostId()){if(applyArenaDestroy(arenaPlayerId,instanceId)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}
 else arenaSend('destroy_target',{playerId:arenaPlayerId,instanceId});
}
function applyArenaBuffToMinion(owner,minion,effect,context={}){
 if(!arenaGame||!owner||!minion)return;
 const handCount=(owner.hand||[]).length,multiplier=effect.scaling==='per_hand_card'?handCount:1;
 const amount=Math.max(0,Math.min(999,Math.floor(Number(effect.amount)||0)*multiplier)),stat=effect.stat||'health';
 if(amount>0){if(stat==='attack'||stat==='both')minion.attack=(Number(minion.attack)||0)+amount;if(stat==='health'||stat==='both'){const previousMax=Number(minion.maxHealth)||Number(minion.health)||0;minion.health=(Number(minion.health)||0)+amount;minion.maxHealth=previousMax+amount}}
 const keywords=Array.isArray(minion.keywords)?minion.keywords.slice():[],granted=(Array.isArray(effect.keywords)?effect.keywords:[]).filter(k=>['divine_shield','rush','charge','taunt','stealth','immune','lifesteal','cleave','elusive'].includes(k));
 granted.forEach(k=>{if(!keywords.includes(k))keywords.push(k)});minion.keywords=keywords;
 if(granted.includes('divine_shield'))minion.divineShield=true;if(granted.includes('stealth'))minion.stealthed=true;if(granted.includes('rush')){minion.canAttack=true;minion.canAttackHero=false}if(granted.includes('charge')){minion.canAttack=true;minion.canAttackHero=true}
 const statText=amount>0?((stat==='attack'||stat==='both'?' +'+amount+' к атаке':'')+(stat==='health'||stat==='both'?' +'+amount+' к здоровью':'')):'';
 const names={divine_shield:'Божественный щит',rush:'Натиск',charge:'Рывок',taunt:'Провокация',stealth:'Маскировка',immune:'Неуязвимость',lifesteal:'Похищение жизни',cleave:'Размах',elusive:'Неуловимость'};
 const prefix=arenaEffectPrefix(context,minion.name);
 recordArenaEvent(prefix+'«'+minion.name+'» получает усиление.'+statText+(granted.length?' Ключевые слова: '+granted.map(k=>names[k]).join(', ')+'.':'')+(effect.scaling==='per_hand_card'?' (карт в руке: '+handCount+').':''));
}
function arenaBuffFilterMatches(minion,filter){
 if(!filter?.enabled)return true;
 const field=filter.field||'name',operator=filter.operator||'contains',expected=String(filter.value??'').trim().toLocaleLowerCase();
 if(!expected)return false;
 if(['attack','health','maxHealth','cost'].includes(field)){
  const actual=Number(minion?.[field]),wanted=Number(expected);
  if(!Number.isFinite(actual)||!Number.isFinite(wanted))return false;
  if(operator==='eq')return actual===wanted;
  if(operator==='ne')return actual!==wanted;
  if(operator==='gt')return actual>wanted;
  if(operator==='gte')return actual>=wanted;
  if(operator==='lt')return actual<wanted;
  if(operator==='lte')return actual<=wanted;
  return false;
 }
 if(!BUFF_FILTER_FIELDS.some(([value])=>value===field))return false;
 const values=field==='keywords'?(Array.isArray(minion?.keywords)?minion.keywords:[]):[minion?.[field]??''];
 const normalized=values.map(value=>String(value??'').trim().toLocaleLowerCase());
 if(operator==='ne')return normalized.every(value=>value!==expected);
 if(operator==='contains')return normalized.some(value=>value.includes(expected));
 return normalized.some(value=>value===expected);
}
function arenaMinionMatchesBuff(minion,effect){return arenaBuffFilterMatches(minion,effect?.filter)}
function runArenaBuffEffect(owner,sourceMinion,effect,context={}){
 if(!arenaGame||!owner||!sourceMinion||arenaGame.pendingBuff)return;
 const board=owner.board||[],mode=effect.target||'self',index=board.findIndex(m=>m.instanceId===sourceMinion.instanceId);if(mode==='remembered'){const saved=context.variables?.[effect.rememberKey]||[],targets=saved.map(ref=>{const player=arenaGame.players.find(p=>p.id===ref.playerId);return {player,minion:(player?.board||[]).find(m=>m.instanceId===ref.instanceId)}}).filter(x=>x.player&&x.minion&&!x.minion.stealthed&&arenaMinionMatchesBuff(x.minion,effect));if(!targets.length){recordArenaEvent('Усиление: сохранённая цель больше недоступна.');return}targets.forEach(x=>applyArenaBuffToMinion(x.player,x.minion,effect,context));return}
 const eligible=board.filter(m=>!m.stealthed&&arenaMinionMatchesBuff(m,effect));
 const applyMany=targets=>{if(!targets.length){recordArenaEvent('Усиление: нет подходящих существ.');return}targets.forEach(m=>applyArenaBuffToMinion(owner,m,effect,context))};
 if(mode==='all_friendly'){applyMany(eligible);return}
 if(mode==='self'){if(arenaMinionMatchesBuff(sourceMinion,effect))applyArenaBuffToMinion(owner,sourceMinion,effect,context);else recordArenaEvent('Усиление: «'+sourceMinion.name+'» не подходит под фильтр.');return}
 if(mode==='adjacent'){applyMany([board[index-1],board[index+1]].filter(m=>m&&!m.stealthed&&arenaMinionMatchesBuff(m,effect)));return}
 const external=['Заклинание','Секрет','Сила героя','Локация'].includes(sourceMinion.card_type),selectable=eligible.filter(m=>external||mode!=='other'||m.instanceId!==sourceMinion.instanceId);
 if(mode==='random'){if(!selectable.length){recordArenaEvent('Усиление: нет подходящих существ.');return}applyArenaBuffToMinion(owner,selectable[Math.floor(Math.random()*selectable.length)],effect,context);return}
 if(!selectable.length){recordArenaEvent('Усиление: нет доступных существ для усиления.');return}
 arenaGame.pendingBuff={playerId:owner.id,sourceInstanceId:external?null:sourceMinion.instanceId,sourceIsSpell:external,sourceName:sourceMinion.name,effect:{...effect},sourceTrigger:context.sourceTrigger||''};
 arenaGame.message=owner.name+' выбирает существо для усиления.';
 recordArenaEvent(arenaEffectPrefix(context,sourceMinion.name)+owner.name+' выбирает существо для усиления.');
}
function applyArenaBuffTarget(playerId,instanceId){
 const pending=arenaGame?.pendingBuff;if(!pending||pending.playerId!==playerId)return false;
 const owner=arenaGame.players.find(p=>p.id===playerId),source=pending.sourceIsSpell?{name:pending.sourceName,card_type:'Заклинание'}:(owner?.board||[]).find(m=>m.instanceId===pending.sourceInstanceId);
 const target=(owner?.board||[]).find(m=>m.instanceId===instanceId&&!m.stealthed&&(!pending.sourceInstanceId||m.instanceId!==pending.sourceInstanceId)&&arenaMinionMatchesBuff(m,pending.effect));
 if(!source||!target)return false;
 applyArenaBuffToMinion(owner,target,pending.effect,{sourceTrigger:pending.sourceTrigger,sourceMinion:source});
 arenaGame.pendingBuff=null;arenaGame.message='«'+target.name+'» усилено.';return true;
}
function arenaEffectPrefix(context={},sourceName='существо'){if(context.sourceMinion?.card_type==='Секрет')return 'Секрет «'+(context.sourceMinion?.name||sourceName)+'»: ';if(context.sourceMinion?.card_type==='Заклинание')return '';if(context.sourceTrigger==='deathrattle')return 'Предсмертный хрип «'+(context.sourceMinion?.name||sourceName)+'»: ';if(context.sourceTrigger==='battlecry')return 'Боевой клич «'+(context.sourceMinion?.name||sourceName)+'»: ';return ''}
function runArenaGodSummonEffect(owner,effect){if(!arenaGame||!owner)return;const pool=TARTARUS_EFFECTS.filter(g=>effect.condition!=='not_this_turn'||!(owner.godsInvokedThisTurn||[]).includes(g.id));if(!pool.length){recordArenaEvent('Призывание: нет богов, подходящих под условие выбора.');return}if(effect.mode==='fixed'){const god=pool.find(g=>g.id===effect.godId);if(!god){recordArenaEvent('Выбранный бог недоступен для призыва.');return}recordArenaEvent(owner.name+' призывает выбранного бога: '+god.name+'.');invokeArenaGod(owner,god);return}if(effect.mode==='chosen'){arenaGame.pendingGodTarget={playerId:owner.id,kind:'god_choice',eligible:pool.map(g=>g.id)};arenaGame.message=owner.name+' выбирает бога для призывания.';recordArenaEvent(owner.name+' выбирает бога для призывания.');return}const god=pool[Math.floor(Math.random()*pool.length)];arenaGame.pendingGodTarget={playerId:owner.id,kind:'god_roll',eligible:pool.map(g=>g.id),chosenGodId:god.id};arenaGame.message='Боги выбирают, кто ответит на зов…';recordArenaEvent(owner.name+' вызывает случайного бога.');}
function arenaTriggerConditionsPass(owner,conditions){
 const rules=Array.isArray(conditions)?conditions.filter(rule=>String(rule.value??'').trim()!==''):[];
 if(!rules.length)return true;
 const enemy=arenaGame?.players?.find(player=>player.id!==owner?.id);
 return rules.every(rule=>{
  const player=rule.side==='opponent'?enemy:owner,board=Array.isArray(player?.board)?player.board:[];
  const field=rule.field||'name',expected=String(rule.value??'').trim().toLocaleLowerCase();
  const found=board.some(minion=>{
   const actual=minion?.[field];
   if(['attack','health','cost'].includes(field)){const x=Number(actual),y=Number(rule.value);return Number.isFinite(x)&&Number.isFinite(y)&&x===y}
   return String(actual??'').trim().toLocaleLowerCase()===expected;
  });
  return rule.presence==='missing'?!found:found;
 });
}
function arenaEffectHasPendingChoice(){return !!(arenaGame?.pendingChoice||arenaGame?.pendingBounce||arenaGame?.pendingDestroy||arenaGame?.pendingFreeze||arenaGame?.pendingBuff||arenaGame?.pendingGodTarget||arenaGame?.pendingDamage||arenaGame?.pendingHeal||arenaGame?.pendingSteal)}
function resumeArenaEffectQueue(){if(!arenaGame||arenaGame.effectQueueRunning||arenaEffectHasPendingChoice())return;arenaGame.effectQueueRunning=true;try{let steps=0;while(Array.isArray(arenaGame.pendingEffectQueue)&&arenaGame.pendingEffectQueue.length&&!arenaEffectHasPendingChoice()&&steps++<100){const item=arenaGame.pendingEffectQueue.shift(),owner=arenaGame.players.find(p=>p.id===item.ownerId);if(!owner||!item.effect||!item.context)continue;const context=item.context,source=item.sourceMinion||{name:'Эффект',card_type:'Заклинание'};context.sourceMinion=source;context.sourceTrigger=item.trigger;context.remaining=Math.max(0,Number(context.remaining??100));if(context.remaining<=0)continue;context.remaining--;const effect=item.effect;if(effect.type==='choose_effect'){const options=(effect.options||[]).filter(option=>option&&option.type&&option.type!=='choose_effect');if(options.length>=2){arenaGame.pendingChoice={playerId:owner.id,sourceName:source.name||'Эффект',trigger:item.trigger,options,context,sourceMinion:source};arenaGame.message=owner.name+' выбирает один из эффектов.';recordArenaEvent(owner.name+' должен выбрать один из '+options.length+' эффектов.')}else recordArenaEvent('Выбор эффекта пропущен: в настройках должно быть не менее двух вариантов.');continue}else if(effect.type==='damage')runArenaDamageEffect(owner,effect,0,context);else if(effect.type==='heal')runArenaHealEffect(owner,effect,0,context);else if(effect.type==='add_to_hand')runArenaAddToHandEffect(owner,effect,context);else if(effect.type==='steal_from_hand')runArenaStealFromHandEffect(owner,context);else if(effect.type==='summon_minion')runArenaSummonMinionEffect(owner,effect,context);else if(effect.type==='draw')runArenaDrawEffect(owner,effect,0,context);else if(effect.type==='armor')runArenaArmorEffect(owner,effect,context);else if(effect.type==='bounce')runArenaBounceEffect(owner,source,context);else if(effect.type==='destroy')runArenaDestroyEffect(owner,effect,source,context);else if(effect.type==='silence')runArenaSilenceEffect(owner,effect,source,context);else if(effect.type==='freeze')runArenaFreezeEffect(owner,effect,source,context);else if(effect.type==='buff')runArenaBuffEffect(owner,source,effect,context);else if(effect.type==='summon_god')runArenaGodSummonEffect(owner,effect);else if(effect.type==='cost_reduction')runArenaCostReductionEffect(owner,effect,context);}}finally{arenaGame.effectQueueRunning=false}}
function runArenaCostReductionEffect(owner,effect,context={}){if(effect.target!=='remembered_cards')return;const ids=new Set((context.variables?.[effect.rememberKey]||[]).filter(x=>x.playerId===owner.id).map(x=>x.instanceId));let applied=0;(owner.hand||[]).forEach(card=>{if(ids.has(card.instanceId)){card.temporaryCostReduction=Math.max(0,Number(card.temporaryCostReduction)||0)+arenaCostReductionAmount(effect,owner);applied++}});recordArenaEvent(applied?'Стоимость '+applied+' запомненных карт снижена.':'Сохранённые карты больше не находятся в руке.')}
function applyArenaEffectChoice(playerId,index){const pending=arenaGame?.pendingChoice;if(!pending||pending.playerId!==playerId)return false;const option=pending.options[Number(index)];if(!option)return false;const effects=Array.isArray(option.effects)?option.effects:(option.type?[option]:[]);if(!effects.length||effects.some(effect=>!effect||!effect.type||effect.type==='choose_effect'))return false;arenaGame.pendingChoice=null;arenaGame.pendingEffectQueue=Array.isArray(arenaGame.pendingEffectQueue)?arenaGame.pendingEffectQueue:[];arenaGame.pendingEffectQueue.unshift(...effects.map(effect=>({ownerId:playerId,sourceMinion:pending.sourceMinion,trigger:pending.trigger,effect:{...effect},context:pending.context})));const owner=arenaGame.players.find(p=>p.id===playerId);recordArenaEvent((owner?.name||'Игрок')+' выбрал вариант с '+effects.length+' '+(effects.length===1?'эффектом':'эффектами')+'.');resumeArenaEffectQueue();return true}
function selectArenaEffectChoice(index){const pending=arenaGame?.pendingChoice;if(!pending||pending.playerId!==arenaPlayerId)return;if(arenaPlayerId===arenaHostId()){if(applyArenaEffectChoice(arenaPlayerId,index)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else arenaSend('effect_choice',{playerId:arenaPlayerId,index})}
function runArenaMinionTrigger(owner,minion,trigger,depth=0,context=null){
 if(!arenaGame||depth>20||!owner||!minion||minion.silenced)return;
 const ctx=context||{remaining:100,variables:{}};ctx.variables=ctx.variables&&typeof ctx.variables==='object'?ctx.variables:{};
 const groups=normalizeCardEffects(minion).filter(group=>group.trigger===trigger&&arenaTriggerConditionsPass(owner,group.conditions));
 const items=[];groups.forEach(group=>(group.effects||[]).forEach(effect=>items.push({ownerId:owner.id,sourceMinion:{...minion},trigger,effect:{...effect},context:ctx})));
 if(!Array.isArray(arenaGame.pendingEffectQueue))arenaGame.pendingEffectQueue=[];
 if(arenaGame.effectQueueRunning)arenaGame.pendingEffectQueue.unshift(...items);else arenaGame.pendingEffectQueue.push(...items);
 resumeArenaEffectQueue();
}
function arenaHasPendingSecretChoice(){
 return arenaEffectHasPendingChoice();
}
function processArenaSecretQueue(){
 if(!arenaGame||arenaHasPendingSecretChoice())return false;
 arenaGame.pendingSecretQueue=Array.isArray(arenaGame.pendingSecretQueue)?arenaGame.pendingSecretQueue:[];
 let processed=false;
 while(arenaGame.pendingSecretQueue.length&&!arenaHasPendingSecretChoice()){
  const entry=arenaGame.pendingSecretQueue.shift();
  const owner=arenaGame.players.find(player=>player.id===entry.ownerId);
  const index=(owner?.secrets||[]).findIndex(secret=>secret.instanceId===entry.secretInstanceId);
  if(!owner||index<0)continue;
  const [secret]=owner.secrets.splice(index,1);
  processed=true;
  recordArenaEvent(owner.name+' раскрывает секрет «'+secret.name+'».');
  arenaGame.message='Секрет раскрыт: '+secret.name+'.';
  arenaGame.visualEvent={id:crypto.randomUUID(),type:'secret_reveal',playerId:owner.id};
  runArenaMinionTrigger(owner,secret,entry.trigger,0,{remaining:100,secretEvent:entry.event||null});
 }
 return processed;
}
function triggerArenaSecretsForEvent(actor,event={}){
 if(!arenaGame||arenaGame.winnerId||!actor||!event?.kind)return false;
 if(!arenaGame.players.some(player=>player.id===actor.id))return false;
 arenaGame.pendingSecretQueue=Array.isArray(arenaGame.pendingSecretQueue)?arenaGame.pendingSecretQueue:[];
 let queued=false;
 arenaGame.players.forEach(owner=>{
  if(!Array.isArray(owner.secrets)||!owner.secrets.length)return;
  const scope=owner.id===actor.id?'self':'opponent';
  let triggerId=null;
  if(event.kind==='play_card'){
   if(event.cardType==='Миньон')triggerId=scope+'_plays_minion';
   else if(event.cardType==='Заклинание'||event.cardType==='Секрет')triggerId=scope+'_plays_spell';
   else if(event.cardType==='Оружие')triggerId=scope+'_plays_weapon';
   else if(event.cardType==='Локация')triggerId=scope+'_plays_location';
   const forgedTrigger=scope+(event.forged?'_plays_forged_card':'_plays_unforged_card');
   owner.secrets.forEach(secret=>{
    if(arenaGame.pendingSecretQueue.some(item=>item.secretInstanceId===secret.instanceId))return;
    const legacyTrigger=event.cardType==='Миньон'?'opponent_plays_minion':event.cardType==='Заклинание'?'opponent_plays_spell':null;
    const group=normalizeCardEffects(secret).find(item=>(item.trigger===forgedTrigger||item.trigger===triggerId||(scope==='opponent'&&item.trigger===legacyTrigger))&&arenaTriggerConditionsPass(owner,item.conditions));
    if(!group)return;
    arenaGame.pendingSecretQueue.push({ownerId:owner.id,secretInstanceId:secret.instanceId,trigger:group.trigger,event:{...event,actorId:actor.id,actorScope:scope}});
    queued=true;
   });
  }else if(event.kind==='attack'){
   triggerId=scope+(event.targetType==='hero'?'_attacks_hero':'_attacks_minion');
   owner.secrets.forEach(secret=>{
    if(arenaGame.pendingSecretQueue.some(item=>item.secretInstanceId===secret.instanceId))return;
    const group=normalizeCardEffects(secret).find(item=>item.trigger===triggerId&&arenaTriggerConditionsPass(owner,item.conditions));
    if(!group)return;
    arenaGame.pendingSecretQueue.push({ownerId:owner.id,secretInstanceId:secret.instanceId,trigger:group.trigger,event:{...event,actorId:actor.id,actorScope:scope}});
    queued=true;
   });
  }
 });
 if(queued)processArenaSecretQueue();
 return queued;
}
function runArenaDrawEffect(owner,effect,depth=0,context={remaining:100}){
 if(!arenaGame||depth>20||!owner||context.remaining<=0)return;
 context.remaining--;
 const opponent=arenaGame.players.find(player=>player.id!==owner.id);
 const recipients=effect.who==='opponent'?[opponent]:effect.who==='both'?[owner,opponent]:[owner];
 const count=Math.max(0,Math.min(10,Math.floor(Number(effect.amount)||0)));
 const type=effect.cardType||'any',drawnCards=[];
 recipients.filter(Boolean).forEach(player=>{
  let drawn=0,burned=0,missed=0;
  for(let i=0;i<count;i++){
   if(!Array.isArray(player.deck)||!player.deck.length){
    player.fatigue=(Number(player.fatigue)||0)+1;const damage=player.fatigue;
    player.heroHealth=(Number(player.heroHealth)||0)-damage;
    recordArenaEvent(arenaEffectPrefix(context,'существо')+player.name+' получает '+damage+' урона от усталости.');
    if(player.heroHealth<=0){const winner=arenaGame.players.find(p=>p.id!==player.id);arenaGame.winnerId=winner?.id||null;recordArenaEvent((winner?.name||'Противник')+' побеждает: '+player.name+' погибает от усталости.');break}
    continue;
   }
   const index=type==='any'?0:player.deck.findIndex(card=>type==='minion'?card.card_type==='Миньон':type==='spell'?['Заклинание','Секрет'].includes(card.card_type):false);
   if(index<0){missed++;continue}
   const [card]=player.deck.splice(index,1);
   if((player.hand||[]).length<10){card.instanceId=card.instanceId||crypto.randomUUID();player.hand.push(card);drawnCards.push({playerId:player.id,instanceId:card.instanceId});drawn++}else burned++;
  }
  const source=context.sourceMinion?.name||'Эффект';
  const prefix=arenaEffectPrefix(context,source);
  if(drawn)recordArenaEvent(prefix+player.name+' берёт '+drawn+' '+plural(drawn,'карту','карты','карт')+'.');
  if(burned)recordArenaEvent(prefix+player.name+' сжигает '+burned+' '+plural(burned,'карту','карты','карт')+': рука заполнена.');
  if(missed)recordArenaEvent(prefix+'в колоде '+player.name+' не найдено карт подходящего типа ('+missed+').');
 });
 if(effect.rememberAs){context.variables=context.variables||{};context.variables[effect.rememberAs]=drawnCards.filter(item=>item.playerId===owner.id)}
}
function runArenaAddToHandEffect(owner,effect,context={}){
 if(!arenaGame||!owner)return;
 const opponent=arenaGame.players.find(player=>player.id!==owner.id),recipients=effect.who==='opponent'?[opponent]:effect.who==='both'?[owner,opponent]:[owner];
 const count=Math.max(1,Math.min(10,Math.floor(Number(effect.amount)||1))),mode=effect.mode||'random';
 const pool=mode==='token'?cards.filter(card=>card.is_token&&String(card.id)===String(effect.tokenId)):cards.filter(card=>!card.is_token);
 if(!pool.length){recordArenaEvent('Не удалось положить карту в руку: '+(mode==='token'?'выбранный токен не найден.':'в библиотеке нет обычных карт.'));return}
 recipients.filter(Boolean).forEach(player=>{let added=0,burned=0;for(let i=0;i<count;i++){const template=pool[Math.floor(Math.random()*pool.length)];const card={id:template.id,name:template.name,cost:template.cost??0,attack:template.attack,health:template.health,card_type:template.card_type,card_class:template.card_class||'Нейтральный',rarity:template.rarity||'Обычная',school_race:template.school_race||'',description:template.description||'',art_url:template.art_url,effect:template.effect||null,keywords:Array.isArray(template.keywords)?template.keywords:(template.tradeable?['tradeable']:[]),tradeable:Array.isArray(template.keywords)?template.keywords.includes('tradeable'):!!template.tradeable,is_token:!!template.is_token};if((player.hand||[]).length<10){player.hand.push(card);added++}else burned++}const source=context.sourceMinion?.name||'Эффект',prefix=arenaEffectPrefix(context,source);if(added)recordArenaEvent(prefix+player.name+' получает в руку '+added+' '+plural(added,'карту','карты','карт')+'.');if(burned)recordArenaEvent(prefix+player.name+' не получает '+burned+' '+plural(burned,'карту','карты','карт')+': рука заполнена.');});
}
function runArenaSummonMinionEffect(owner,effect,context={}){
 if(!arenaGame||!owner)return;
 const mode=effect.mode||'token',count=Math.max(1,Math.min(7,Math.floor(Number(effect.amount)||1)));
 const pool=mode==='token'?cards.filter(card=>card.is_token&&String(card.id)===String(effect.tokenId)&&card.card_type==='Миньон'):cards.filter(card=>card.card_type==='Миньон'&&Number(card.cost)===Math.max(0,Math.floor(Number(effect.cost)||0)));
 if(!pool.length){recordArenaEvent('Призыв не выполнен: '+(mode==='token'?'выбранный токен-существо не найден.':'в базе нет существ с указанной стоимостью.'));return}
 owner.board=owner.board||[];owner.locations=owner.locations||[];
 const capacity=Math.max(0,7-owner.board.length-owner.locations.length),summoned=[];
 for(let i=0;i<Math.min(count,capacity);i++){
  const template=pool[Math.floor(Math.random()*pool.length)];
  const minion={...template,instanceId:crypto.randomUUID(),attack:Number(template.attack)||0,health:Number(template.health)||1,baseAttack:Number(template.attack)||0,baseHealth:Number(template.health)||1,maxHealth:Number(template.health)||1,canAttack:false,canAttackHero:false,divineShield:!!(template.keywords||[]).includes('divine_shield'),stealthed:!!(template.keywords||[]).includes('stealth'),is_token:!!template.is_token};
  owner.board.push(minion);summoned.push(minion);
 }
 const source=context.sourceMinion?.name||'Эффект',prefix=arenaEffectPrefix(context,source);
 if(summoned.length)recordArenaEvent(prefix+owner.name+' призывает '+summoned.map(minion=>'«'+minion.name+'»').join(', ')+'.');
 if(summoned.length<count)recordArenaEvent('Не удалось призвать '+(count-summoned.length)+' существ: недостаточно мест на столе.');
}
function runArenaStealFromHandEffect(owner,context={}){
 if(!arenaGame||!owner||arenaGame.pendingSteal||arenaGame.pendingBounce||arenaGame.pendingDestroy||arenaGame.pendingFreeze||arenaGame.pendingBuff||arenaGame.pendingGodTarget||arenaGame.pendingDamage)return;
 const opponent=arenaGame.players.find(player=>player.id!==owner.id);
 if(!opponent||!(opponent.hand||[]).length){recordArenaEvent('Передача карты: у противника нет карт в руке.');return}
 if((owner.hand||[]).length>=10){recordArenaEvent('Передача карты отменена: ваша рука заполнена.');return}
 arenaGame.pendingSteal={ownerId:owner.id,playerId:opponent.id,sourceName:context.sourceMinion?.name||'Эффект',sourceTrigger:context.sourceTrigger||''};
 arenaGame.message=opponent.name+' должен выбрать карту из своей руки и передать её '+owner.name+'.';
 recordArenaEvent(arenaEffectPrefix(context,context.sourceMinion?.name||'эффект')+opponent.name+' выбирает карту из руки для передачи игроку '+owner.name+'.');
}
function applyArenaStealFromHand(playerId,handIndex){
 const pending=arenaGame?.pendingSteal;
 if(!pending||pending.playerId!==playerId||!Number.isInteger(handIndex))return false;
 const giver=arenaGame.players.find(player=>player.id===playerId),recipient=arenaGame.players.find(player=>player.id===pending.ownerId);
 if(!giver||!recipient||giver===recipient||!Array.isArray(giver.hand)||!Array.isArray(recipient.hand))return false;
 if(handIndex<0||handIndex>=giver.hand.length||recipient.hand.length>=10)return false;
 const [card]=giver.hand.splice(handIndex,1);
 recipient.hand.push(card);
 arenaGame.pendingSteal=null;
 arenaGame.message=giver.name+' передаёт карту «'+card.name+'» игроку '+recipient.name+'.';
 recordArenaEvent(giver.name+' отдаёт карту «'+card.name+'» игроку '+recipient.name+'.');
 return true;
}
function selectArenaStealTarget(handIndex){
 const pending=arenaGame?.pendingSteal;
 if(!pending||pending.playerId!==arenaPlayerId)return;
 if(arenaPlayerId===arenaHostId()){
  if(applyArenaStealFromHand(arenaPlayerId,handIndex)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}
 }else arenaSend('steal_target',{playerId:arenaPlayerId,handIndex});
}
function runArenaBounceEffect(owner,sourceMinion,context={}){
 if(!arenaGame||!owner||arenaGame.pendingBounce||arenaGame.pendingDestroy)return;
 if(!(owner.board||[]).some(minion=>!minion.stealthed)){recordArenaEvent('Возвращение в руку: нет доступных для выбора существ.');return}
 if((owner.hand||[]).length>=10){recordArenaEvent('Возвращение в руку: рука '+owner.name+' заполнена.');return}
 arenaGame.pendingBounce={playerId:owner.id,sourceName:sourceMinion?.name||'Эффект'};
 arenaGame.message=owner.name+' выбирает своё существо для возвращения в руку.';
 recordArenaEvent(arenaEffectPrefix(context,sourceMinion?.name||'существо')+owner.name+' должен выбрать своё существо для возвращения в руку.');
}
function applyArenaBounce(playerId,instanceId){
 if(!arenaGame||arenaGame.winnerId)return false;
 const pending=arenaGame.pendingBounce;if(!pending||pending.playerId!==playerId)return false;
 const player=arenaGame.players.find(p=>p.id===playerId),index=(player?.board||[]).findIndex(card=>card.instanceId===instanceId&&!card.stealthed);
 if(index<0)return false;
 if((player.hand||[]).length>=10){recordArenaEvent('Существо не возвращено: рука '+player.name+' заполнена.');arenaGame.pendingBounce=null;return true}
 const [minion]=player.board.splice(index,1),base=cards.find(card=>String(card.id)===String(minion.id));
 const returned=base?{id:base.id,name:base.name,cost:base.cost??0,attack:base.attack,health:base.health,card_type:base.card_type,card_class:base.card_class||'Нейтральный',school_race:base.school_race||'',description:base.description||'',art_url:base.art_url,effect:base.effect||null,keywords:base.keywords||[],tradeable:!!base.tradeable}:{id:minion.id,name:minion.name,cost:minion.cost??0,attack:minion.attack,health:minion.health,card_type:minion.card_type,card_class:minion.card_class||'Нейтральный',school_race:minion.school_race||'',description:minion.description||'',art_url:minion.art_url,effect:minion.effect||null,keywords:minion.keywords||[],tradeable:!!minion.tradeable};
 player.hand.push(returned);arenaGame.pendingBounce=null;arenaGame.message=player.name+' возвращает «'+minion.name+'» в руку.';
 recordArenaEvent(player.name+' возвращает «'+minion.name+'» в руку. Предсмертный хрип не срабатывает.');return true;
}
function runArenaArmorEffect(owner,effect,context={}){
 if(!arenaGame||!owner)return;
 const opponent=arenaGame.players.find(player=>player.id!==owner.id);
 const target=effect.who==='opponent'?opponent:owner;
 const amount=Math.max(0,Math.min(999,Math.floor(Number(effect.amount)||0)));
 if(!target||!amount)return;
 target.heroArmor=(Number(target.heroArmor)||0)+amount;
 const source=context.sourceMinion?.name||'Эффект';
 const prefix=arenaEffectPrefix(context,source);
 recordArenaEvent(prefix+target.name+' получает '+amount+' '+plural(amount,'единицу брони','единицы брони','единиц брони')+'. Всего брони: '+target.heroArmor+'.');
}
function runArenaHealEffect(owner,effect,depth=0,context={remaining:100}){
 if(!arenaGame||depth>20||!owner||context.remaining<=0)return;
 context.remaining--;const enemy=arenaGame.players.find(p=>p.id!==owner.id);if(!enemy)return;
 const amount=Math.max(0,Math.floor(Number(effect.amount)||0));if(!amount)return;
 const mode=effect.target||'selected_friendly_character';
 if(String(mode).startsWith('selected_')){
  const own=owner.board||[],opp=enemy.board||[];
  const hasOwn=mode==='selected_friendly_minion'?own.some(m=>!m.stealthed):['selected_friendly_character','selected_character','selected_minion'].includes(mode);
  const hasEnemy=mode==='selected_enemy_minion'?opp.some(m=>!m.stealthed):['selected_enemy_character','selected_character','selected_minion'].includes(mode);
  if(!hasOwn&&!hasEnemy){recordArenaEvent('Лечение: нет доступных целей.');return}
  arenaGame.pendingHeal={playerId:owner.id,amount,mode,sourceName:context.sourceMinion?.name||'Эффект',sourceTrigger:context.sourceTrigger||''};
  arenaGame.message=owner.name+' выбирает цель для восстановления '+amount+' здоровья.';recordArenaEvent(arenaEffectPrefix(context,context.sourceMinion?.name||'эффект')+owner.name+' выбирает цель для лечения.');return;
 }
 const own=owner.board||[],opp=enemy.board||[];let targets=[];
 switch(mode){
 case 'hero':targets=[{kind:'hero',player:enemy}];break;
 case 'minion':{const a=[...own.map(minion=>({kind:'minion',player:owner,minion})),...opp.map(minion=>({kind:'minion',player:enemy,minion}))];if(a.length)targets=[a[Math.floor(Math.random()*a.length)]];break}
 case 'random_enemy_minion':if(opp.length)targets=[{kind:'minion',player:enemy,minion:opp[Math.floor(Math.random()*opp.length)]}];break;
 case 'all_characters':targets=[{kind:'hero',player:owner},{kind:'hero',player:enemy},...own.map(minion=>({kind:'minion',player:owner,minion})),...opp.map(minion=>({kind:'minion',player:enemy,minion}))];break;
 case 'all_minions':targets=[...own.map(minion=>({kind:'minion',player:owner,minion})),...opp.map(minion=>({kind:'minion',player:enemy,minion}))];break;
 case 'enemy_minions':targets=opp.map(minion=>({kind:'minion',player:enemy,minion}));break;
 case 'enemy_characters':targets=[{kind:'hero',player:enemy},...opp.map(minion=>({kind:'minion',player:enemy,minion}))];break;
 case 'random_enemy_character':{const a=[{kind:'hero',player:enemy},...opp.map(minion=>({kind:'minion',player:enemy,minion}))];targets=[a[Math.floor(Math.random()*a.length)]];break}
 }
 targets.forEach(target=>applyArenaHealing(target,amount,context));
}
function applyArenaHealing(target,amount,context={}){
 if(!target||amount<=0)return 0;let restored=0;
 if(target.kind==='hero'){const current=Math.max(0,Number(target.player.heroHealth)||0),max=Number(target.player.maxHeroHealth)||30;restored=Math.min(amount,Math.max(0,max-current));target.player.heroHealth=current+restored}
 else{const minion=target.minion;if(!minion||(target.player.board||[]).find(m=>m.instanceId===minion.instanceId)!==minion)return 0;const current=Math.max(0,Number(minion.health)||0),max=Math.max(current,Number(minion.maxHealth)||Number(minion.health)||0);restored=Math.min(amount,Math.max(0,max-current));minion.health=current+restored}
 recordArenaEvent(arenaEffectPrefix(context,context.sourceMinion?.name||'эффект')+(target.kind==='hero'?target.player.name:target.minion.name)+' восстанавливает '+restored+' здоровья.');return restored;
}
function applyArenaHealTarget(playerId,targetId){
 const p=arenaGame?.pendingHeal;if(!p||p.playerId!==playerId)return false;
 const owner=arenaGame.players.find(x=>x.id===playerId),enemy=arenaGame.players.find(x=>x.id!==playerId);if(!owner||!enemy)return false;
 let target=null;const mode=p.mode;
 if(targetId==='hero:own'||targetId==='hero:enemy'){const player=targetId==='hero:own'?owner:enemy;if(!['selected_character','selected_friendly_character','selected_enemy_character'].includes(mode)||mode==='selected_friendly_character'&&player!==owner||mode==='selected_enemy_character'&&player!==enemy)return false;target={kind:'hero',player}}
 else{const player=(owner.board||[]).some(m=>m.instanceId===targetId)?owner:enemy,minion=(player.board||[]).find(m=>m.instanceId===targetId&&!m.stealthed&&!arenaHasKeyword(m,'immune')&&!(['Заклинание','Секрет','Сила героя'].includes(p.sourceMinion?.card_type)&&arenaHasKeyword(m,'elusive')));if(!minion||!['selected_character','selected_minion','selected_friendly_character','selected_enemy_character','selected_friendly_minion','selected_enemy_minion'].includes(mode)||['selected_friendly_character','selected_friendly_minion'].includes(mode)&&player!==owner||['selected_enemy_character','selected_enemy_minion'].includes(mode)&&player!==enemy)return false;target={kind:'minion',player,minion}}
 applyArenaHealing(target,p.amount,{sourceMinion:{name:p.sourceName||'Эффект',card_type:'Заклинание'},sourceTrigger:p.sourceTrigger});arenaGame.pendingHeal=null;arenaGame.message='Цель восстановила здоровье.';return true;
}
function selectArenaHealTarget(targetId){const p=arenaGame?.pendingHeal;if(!p||p.playerId!==arenaPlayerId)return;if(arenaPlayerId===arenaHostId()){if(applyArenaHealTarget(arenaPlayerId,targetId)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else arenaSend('heal_target',{playerId:arenaPlayerId,targetId})}
function runArenaDamageEffect(owner,effect,depth=0,context={remaining:100}){
 if(!arenaGame||depth>20||!owner||context.remaining<=0)return;
 context.remaining--;
 const enemy=arenaGame.players.find(player=>player.id!==owner.id);
 if(!enemy)return;
 const base=Math.max(0,Number(effect.amount)||0);
 const scaledDamage=base*(effect.scaling==='per_hand_card'?(owner.hand||[]).length:1);
 const spellDamage=['Заклинание','Секрет'].includes(context.sourceMinion?.card_type)
  ?(owner.board||[]).reduce((total,minion)=>total+(minion.keywords||[]).reduce((sum,value)=>{const match=String(value).match(/^spell_damage(?::(\d+))?$/);return sum+(match?(match[1]?Math.max(1,Number(match[1])||1):1):0)},0),0):0;
 const damage=scaledDamage+spellDamage;
 if(!damage)return;
 if(String(effect.target||'').startsWith('selected_')){const mode=effect.target,ownBoard=owner.board||[],enemyBoard=enemy.board||[],hasOwn=mode==='selected_friendly_minion'?ownBoard.some(m=>!m.stealthed):['selected_friendly_character','selected_character'].includes(mode),hasEnemy=mode==='selected_enemy_minion'?enemyBoard.some(m=>!m.stealthed):['selected_enemy_character','selected_character'].includes(mode);if(!hasOwn&&!hasEnemy){recordArenaEvent('Урон: нет доступных целей.');return}arenaGame.pendingDamage={playerId:owner.id,amount:damage,mode,sourceName:context.sourceMinion?.name||'Эффект',sourceTrigger:context.sourceTrigger||'',sourceMinion:{id:context.sourceMinion?.id,name:context.sourceMinion?.name,card_type:context.sourceMinion?.card_type,keywords:context.sourceMinion?.keywords||[]},rememberAs:effect.rememberAs||'',effectContext:context};arenaGame.message=owner.name+' выбирает цель для нанесения '+damage+' урона.';recordArenaEvent(arenaEffectPrefix(context,context.sourceMinion?.name||'эффект')+owner.name+' выбирает цель для нанесения '+damage+' урона.');return;}
 const ownMinions=owner.board||[],enemyMinions=enemy.board||[];
 let targets=[];
 switch(effect.target){
  case 'hero': targets=[{kind:'hero',player:enemy}];break;
  case 'minion': {const candidates=[...ownMinions.map(minion=>({kind:'minion',player:owner,minion})),...enemyMinions.map(minion=>({kind:'minion',player:enemy,minion}))];if(candidates.length)targets=[candidates[Math.floor(Math.random()*candidates.length)]];break}
  case 'random_enemy_minion': if(enemyMinions.length)targets=[{kind:'minion',player:enemy,minion:enemyMinions[Math.floor(Math.random()*enemyMinions.length)]}];break;
  case 'all_characters': targets=[{kind:'hero',player:owner},{kind:'hero',player:enemy},...ownMinions.map(minion=>({kind:'minion',player:owner,minion})),...enemyMinions.map(minion=>({kind:'minion',player:enemy,minion}))];break;
  case 'all_minions': targets=[...ownMinions.map(minion=>({kind:'minion',player:owner,minion})),...enemyMinions.map(minion=>({kind:'minion',player:enemy,minion}))];break;
  case 'enemy_minions': targets=enemyMinions.map(minion=>({kind:'minion',player:enemy,minion}));break;
  case 'enemy_characters': targets=[{kind:'hero',player:enemy},...enemyMinions.map(minion=>({kind:'minion',player:enemy,minion}))];break;
  case 'random_enemy_character': {const candidates=[{kind:'hero',player:enemy},...enemyMinions.map(minion=>({kind:'minion',player:enemy,minion}))];if(candidates.length)targets=[candidates[Math.floor(Math.random()*candidates.length)]];break}
 }
 targets.forEach(target=>dealArenaDamage(target,damage,depth+1,{...context,sourceOwner:owner}));
}
function applyArenaMinionHit(owner,minion,damage){
 if(!minion||damage<=0||arenaHasKeyword(minion,'immune'))return false;
 if(minion.divineShield){minion.divineShield=false;recordArenaEvent('Божественный щит существа «'+minion.name+'» поглощает урон.');return false}
 minion.health=(Number(minion.health)||0)-damage;return true;
}
function applyArenaLifesteal(owner,source,amount){if(!owner||amount<=0||!arenaHasKeyword(source,'lifesteal'))return;const before=Number(owner.heroHealth)||0;owner.heroHealth=Math.min(30,before+amount);const healed=owner.heroHealth-before;if(healed>0)recordArenaEvent(owner.name+' восстанавливает '+healed+' здоровья благодаря похищению жизни.');}
function dealArenaDamage(target,damage,depth=0,context={remaining:100}){
 if(!arenaGame||depth>20||!target||damage<=0||context.remaining<=0)return;
 context.remaining--;
 const source=context.sourceMinion?.name,triggerLabel=arenaEffectPrefix(context,source);
 if(target.kind==='hero'){
  if(target.player.heroDivineShield){target.player.heroDivineShield=false;recordArenaEvent(target.player.name+' теряет божественный щит: урон поглощён.');return}
  const armor=Math.max(0,Number(target.player.heroArmor)||0),absorbed=Math.min(armor,damage),healthDamage=damage-absorbed;
  target.player.heroArmor=armor-absorbed;
  target.player.heroHealth=(Number(target.player.heroHealth)||0)-healthDamage;
  applyArenaLifesteal(context.sourceOwner,context.sourceMinion,damage);
  const details=absorbed?' ('+absorbed+' поглощено бронёй)':'';
  recordArenaEvent(triggerLabel+target.player.name+' получает '+damage+' урона'+details+'. Здоровье героя: '+Math.max(0,target.player.heroHealth)+'. Броня: '+target.player.heroArmor+'.');
  finishArenaAfterDamage();return;
 }
 const owner=target.player,minion=target.minion;
 if(!(owner.board||[]).some(card=>card.instanceId===minion.instanceId))return;
 const dealt=applyArenaMinionHit(owner,minion,damage);
 if(!dealt){finishArenaAfterDamage();return}
 applyArenaLifesteal(context.sourceOwner,context.sourceMinion,damage);
 recordArenaEvent(triggerLabel+minion.name+' получает '+damage+' урона ('+Math.max(0,minion.health)+' здоровья).');
 runArenaMinionTrigger(owner,minion,'damaged',depth+1,context);
 if(Number(minion.health)<=0&&(owner.board||[]).some(card=>card.instanceId===minion.instanceId)){
  owner.board=owner.board.filter(card=>card.instanceId!==minion.instanceId);
  recordArenaEvent(minion.name+' погибает.');
  runArenaMinionTrigger(owner,minion,'deathrattle',depth+1,context);
 }
 finishArenaAfterDamage();
}
function applyArenaCard(playerId,handIndex){
 const player=arenaGame?.players.find(p=>p.id===playerId);
 if(!player||arenaGame.activePlayerId!==playerId||arenaGame.winnerId||arenaGame.pendingChoice||arenaGame.pendingBounce||arenaGame.pendingDestroy||arenaGame.pendingBuff||arenaGame.pendingFreeze||arenaGame.pendingGodTarget||arenaGame.pendingDamage||arenaGame.pendingHeal||arenaGame.pendingSteal)return false;
 const card=player.hand[handIndex];if(!card)return false;
 const isCoin=card.id==='coin';
 if(!['Миньон','Заклинание','Секрет','Локация','Оружие'].includes(card.card_type)&&!isCoin){arenaGame.message='Карта «'+card.name+'» пока не поддерживается и не может быть разыграна.';if(playerId===arenaPlayerId)notify(arenaGame.message);return false}
 if(['Миньон','Локация','Оружие'].includes(card.card_type)&&(!Number.isFinite(Number(card.health))||Number(card.health)<=0))return false;
 if(card.card_type==='Секрет'&&(player.secrets||[]).length>=5){if(playerId===arenaPlayerId)notify('У тебя уже 5 секретов.');return false}
 if(['Миньон','Локация'].includes(card.card_type)&&((player.board||[]).length+(player.locations||[]).length)>=7){if(playerId===arenaPlayerId)notify('На столе уже 7 существ.');return false}
 if(player.hand.length>10)return false;
 const cost=effectiveArenaCardCost(player,card);if(cost>player.mana)return false;
 player.mana-=cost;player.hand.splice(handIndex,1);
 if(card.card_type==='Секрет'){
  player.secrets=player.secrets||[];
  player.secrets.push({...card,instanceId:crypto.randomUUID()});
  arenaGame.visualEvent={id:crypto.randomUUID(),type:'secret_set',playerId};
  arenaGame.message=player.name+' устанавливает секрет.';
  recordArenaEvent(player.name+' устанавливает секрет. (Секрет скрыт.)');

 }else if(card.card_type==='Миньон'){
  player.board=player.board||[];
  const rush=arenaHasKeyword(card,'rush'),charge=arenaHasKeyword(card,'charge');const summoned={...card,instanceId:crypto.randomUUID(),attack:Number(card.attack)||0,health:Number(card.health),baseAttack:Number(card.attack)||0,baseHealth:Number(card.health),maxHealth:Number(card.health),canAttack:rush||charge,canAttackHero:!rush||charge,divineShield:arenaHasKeyword(card,'divine_shield'),stealthed:arenaHasKeyword(card,'stealth')};
  player.board.push(summoned);
  arenaGame.visualEvent={id:crypto.randomUUID(),type:'play',playerId,minionId:summoned.instanceId};
  arenaGame.message=player.name+' разыгрывает '+card.name+'. Существо сможет атаковать со следующего хода.';
  recordArenaEvent(player.name+' разыгрывает миньона «'+card.name+'» ('+summoned.attack+'/'+summoned.health+').');
  runArenaMinionTrigger(player,summoned,'battlecry');

 }else if(card.card_type==='Локация'){
  player.locations=player.locations||[];
  const location={...card,instanceId:crypto.randomUUID(),durability:Math.max(1,Number(card.health)||3),exhausted:false};
  player.locations.push(location);
  arenaGame.visualEvent={id:crypto.randomUUID(),type:'location',playerId,minionId:location.instanceId};
  arenaGame.message=player.name+' разыгрывает локацию «'+card.name+'». Её можно активировать один раз за ход.';
  recordArenaEvent(player.name+' разыгрывает локацию «'+card.name+'» ('+location.durability+' прочности).');
 }else if(card.card_type==='Оружие'){
  const previousWeapon=player.weapon;
  player.weapon={...card,instanceId:crypto.randomUUID(),attack:Math.max(0,Number(card.attack)||0),durability:Math.max(1,Number(card.health)||1),maxDurability:Math.max(1,Number(card.health)||1)};
  if(previousWeapon){recordArenaEvent('Оружие «'+previousWeapon.name+'» заменено.');runArenaMinionTrigger(player,previousWeapon,'deathrattle')}
  arenaGame.visualEvent={id:crypto.randomUUID(),type:'weapon',playerId};arenaGame.message=player.name+' экипирует оружие «'+card.name+'» ('+player.weapon.attack+'/'+player.weapon.durability+').';recordArenaEvent(player.name+' экипирует оружие «'+card.name+'» ('+player.weapon.attack+'/'+player.weapon.durability+').');
  runArenaMinionTrigger(player,player.weapon,'battlecry');
 }else if(card.card_type==='Заклинание'){
  arenaGame.visualEvent={id:crypto.randomUUID(),type:'spell',playerId};
  arenaGame.message=player.name+' разыгрывает заклинание «'+card.name+'».';
  recordArenaEvent(player.name+' разыгрывает заклинание «'+card.name+'».');
  runArenaMinionTrigger(player,card,'battlecry');
  arenaGame.lastSpellPlayed={id:crypto.randomUUID(),playerId,turn:arenaGame.turn,card:{...card}};

 }else if(isCoin){player.mana=Math.min(player.maxMana+1,player.mana+1);arenaGame.message=player.name+' использует Монетку.';recordArenaEvent(player.name+' использует Монетку и получает временную ману.')}
 if(card.card_type==='Заклинание')(player.board||[]).slice().forEach(source=>runArenaMinionTrigger(player,source,'owner_plays_spell'));
 if(!isCoin)triggerArenaSecretsForEvent(player,{kind:'play_card',cardType:card.card_type,forged:!!card.forged,cardId:card.id,cardName:card.name});
 return true;
}
function applyArenaForge(playerId,handIndex){
 const player=arenaGame?.players.find(p=>p.id===playerId);if(!player||arenaGame.activePlayerId!==playerId||arenaGame.winnerId||arenaGame.pendingChoice||arenaGame.pendingBounce||arenaGame.pendingDestroy||arenaGame.pendingBuff||arenaGame.pendingFreeze||arenaGame.pendingGodTarget||arenaGame.pendingDamage||arenaGame.pendingSteal)return false;
 const card=player.hand?.[handIndex];if(!card||!arenaHasKeyword(card,'forge')||card.forged||Number(player.mana)<2)return false;
 player.mana-=2;card.forged=true;
 arenaGame.message=player.name+' выковал карту за 2 маны.';
 arenaGame.visualEvent={id:crypto.randomUUID(),type:'forge',playerId};
 recordArenaEvent(player.name+' выковал карту за 2 маны.');
 return true;
}
function forgeArenaCard(handIndex){if(!arenaGame||arenaGame.activePlayerId!==arenaPlayerId)return;const player=arenaGame.players.find(p=>p.id===arenaPlayerId),card=player?.hand?.[handIndex];if(!card||!arenaHasKeyword(card,'forge')||card.forged)return;if(player.mana<2){notify('Для ковки нужно 2 маны.');return}if(arenaPlayerId===arenaHostId()){if(applyArenaForge(arenaPlayerId,handIndex)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else arenaSend('forge_card',{playerId:arenaPlayerId,handIndex})}
function applyArenaTrade(playerId,handIndex){
 const player=arenaGame?.players.find(p=>p.id===playerId);if(!player||arenaGame.activePlayerId!==playerId||arenaGame.winnerId||arenaGame.pendingBounce||arenaGame.pendingDestroy||arenaGame.pendingBuff||arenaGame.pendingSteal)return false;
 const card=player.hand?.[handIndex];if(!card||arenaGame.pendingSteal||!arenaHasKeyword(card,'tradeable')||Number(player.mana)<1)return false;
 player.mana-=1;player.hand.splice(handIndex,1);
 const position=Math.floor(Math.random()*(player.deck.length+1));player.deck.splice(position,0,card);
 const drawn=player.deck.shift();if(drawn){player.hand.push(drawn);arenaGame.message=player.name+' обменивает «'+card.name+'» и добирает карту.';recordArenaEvent(player.name+' обменивает «'+card.name+'» за 1 ману и добирает карту.');}
 return true;
}
function applyArenaAttack(playerId,attackerIndex,targetIndex){
 if(attackerIndex==='hero')return applyArenaHeroAttack(playerId,targetIndex);
 if(!arenaGame||arenaGame.winnerId||arenaGame.pendingChoice||arenaGame.pendingBounce||arenaGame.pendingDestroy||arenaGame.pendingFreeze||arenaGame.pendingBuff||arenaGame.pendingGodTarget||arenaGame.pendingDamage||arenaGame.pendingHeal||arenaGame.pendingSteal||arenaGame.activePlayerId!==playerId)return false;
 const attackerPlayer=arenaGame.players.find(p=>p.id===playerId),defender=arenaGame.players.find(p=>p.id!==playerId);
 const attacker=attackerPlayer?.board?.[attackerIndex];if(!attacker||!attacker.canAttack)return false;
 attackerPlayer.board.forEach(card=>{card.instanceId||=crypto.randomUUID()});defender.board.forEach(card=>{card.instanceId||=crypto.randomUUID()});
 const targetBefore=targetIndex===null||targetIndex===undefined?null:defender.board?.[targetIndex];
 if(targetIndex!==null&&targetIndex!==undefined&&!targetBefore)return false;
 const taunts=(defender.board||[]).filter(minion=>arenaHasKeyword(minion,'taunt')&&!minion.stealthed);
 if(targetIndex===null||targetIndex===undefined){if(taunts.length||attacker.canAttackHero===false)return false}
 else if(targetBefore.stealthed||arenaHasKeyword(targetBefore,'immune')||(taunts.length&&!arenaHasKeyword(targetBefore,'taunt')))return false;
 attacker.stealthed=false;
 arenaGame.visualEvent={id:crypto.randomUUID(),type:'attack',attackerId:attacker.instanceId,targetId:targetBefore?.instanceId||null,targetHero:targetIndex===null||targetIndex===undefined};
 const attack=Math.max(0,Number(attacker.attack)||0);attacker.canAttack=false;
 if(targetIndex===null||targetIndex===undefined){
  dealArenaDamage({kind:'hero',player:defender},attack,0,{sourceOwner:attackerPlayer,sourceMinion:attacker});
  arenaGame.message=attackerPlayer.name+' атакует героя противника на '+attack+'.';
  recordArenaEvent(attackerPlayer.name+' атакует героя: '+attack+' урона.');
 }else{
  const target=targetBefore,targetPosition=defender.board.indexOf(target),retaliation=Math.max(0,Number(target.attack)||0);
  const targetDamaged=applyArenaMinionHit(defender,target,attack),attackerDamaged=applyArenaMinionHit(attackerPlayer,attacker,retaliation);
  if(targetDamaged)applyArenaLifesteal(attackerPlayer,attacker,attack);
  if(attackerDamaged)applyArenaLifesteal(defender,target,retaliation);
  const splashTargets=arenaHasKeyword(attacker,'cleave')?defender.board.filter((minion,index)=>Math.abs(index-targetPosition)===1):[];
  const splashDamaged=splashTargets.map(minion=>({minion,dealt:applyArenaMinionHit(defender,minion,attack)}));
  splashDamaged.forEach(({dealt})=>{if(dealt)applyArenaLifesteal(attackerPlayer,attacker,attack)});
  recordArenaEvent(attackerPlayer.name+' атакует «'+target.name+'»: '+(targetDamaged?attack+' урона':'урон поглощён')+', размах задевает '+splashDamaged.length+' соседних существ, ответный удар '+(attackerDamaged?retaliation+' урона':'поглощён')+'.');
  if(targetDamaged)runArenaMinionTrigger(defender,target,'damaged');
  if(attackerDamaged)runArenaMinionTrigger(attackerPlayer,attacker,'damaged');
  splashDamaged.filter(item=>item.dealt).forEach(({minion})=>runArenaMinionTrigger(defender,minion,'damaged'));
  [defender,attackerPlayer].forEach(owner=>{
   const dead=(owner.board||[]).filter(minion=>Number(minion.health)<=0);
   if(dead.length){const deadIds=new Set(dead.map(minion=>minion.instanceId));owner.board=owner.board.filter(card=>!deadIds.has(card.instanceId));dead.forEach(minion=>{recordArenaEvent(minion.name+' погибает.');runArenaMinionTrigger(owner,minion,'deathrattle')})}
  });
  finishArenaAfterDamage();
  arenaGame.message=attackerPlayer.name+' атакует '+target.name+'. Оба существа наносят ответный урон.';
 }
 triggerArenaSecretsForEvent(attackerPlayer,{kind:'attack',targetType:targetIndex===null||targetIndex===undefined?'hero':'minion'});
 finishArenaAfterDamage();arenaSelectedAttacker=null;return true;
}
function applyArenaHeroAttack(playerId,targetIndex){
 if(!arenaGame||arenaGame.winnerId||arenaGame.activePlayerId!==playerId||arenaGame.pendingBounce||arenaGame.pendingDestroy||arenaGame.pendingFreeze||arenaGame.pendingBuff||arenaGame.pendingGodTarget||arenaGame.pendingDamage||arenaGame.pendingHeal||arenaGame.pendingSteal)return false;
 const attacker=arenaGame.players.find(p=>p.id===playerId),defender=arenaGame.players.find(p=>p.id!==playerId),weapon=attacker?.weapon;
 if(!attacker||!defender||!weapon||Number(weapon.durability)<=0||attacker.heroAttackedThisTurn)return false;
 const target=targetIndex===null||targetIndex===undefined?null:defender.board?.[targetIndex];
 if(targetIndex!==null&&targetIndex!==undefined&&!target)return false;
 const taunts=(defender.board||[]).filter(m=>arenaHasKeyword(m,'taunt')&&!m.stealthed);
 if(!target&&taunts.length)return false;
 if(target&&(target.stealthed||(taunts.length&&!arenaHasKeyword(target,'taunt'))))return false;
 const attack=Math.max(0,Number(weapon.attack)||0);attacker.heroAttackedThisTurn=true;
 arenaGame.visualEvent={id:crypto.randomUUID(),type:'hero_attack',playerId,targetId:target?.instanceId||null,targetHero:!target};
 if(target){
  const dealt=applyArenaMinionHit(defender,target,attack),retaliation=Math.max(0,Number(target.attack)||0);
  dealArenaDamage({kind:'hero',player:attacker},retaliation);
  recordArenaEvent(attacker.name+' атакует «'+target.name+'» оружием «'+weapon.name+'»: '+(dealt?attack+' урона':'урон поглощён')+', получает '+retaliation+' ответного урона.');
  if(dealt)runArenaMinionTrigger(defender,target,'damaged');
  if(Number(target.health)<=0&&(defender.board||[]).some(m=>m.instanceId===target.instanceId)){defender.board=defender.board.filter(m=>m.instanceId!==target.instanceId);recordArenaEvent(target.name+' погибает.');runArenaMinionTrigger(defender,target,'deathrattle')}
  arenaGame.message=attacker.name+' атакует «'+target.name+'» оружием.';
 }else{dealArenaDamage({kind:'hero',player:defender},attack);recordArenaEvent(attacker.name+' атакует героя противника оружием: '+attack+' урона.');arenaGame.message=attacker.name+' атакует героя противника оружием.'}
 weapon.durability=Math.max(0,Number(weapon.durability)-1);
 if(weapon.durability===0){recordArenaEvent('Оружие «'+weapon.name+'» ломается.');attacker.weapon=null;runArenaMinionTrigger(attacker,weapon,'deathrattle')}
 triggerArenaSecretsForEvent(attacker,{kind:'attack',targetType:target?'minion':'hero'});
 finishArenaAfterDamage();return true;
}
function selectArenaHeroAttacker(){if(!arenaGame||arenaGame.activePlayerId!==arenaPlayerId||arenaGame.winnerId)return;const p=arenaGame.players.find(x=>x.id===arenaPlayerId);if(!p?.weapon||Number(p.weapon.durability)<=0||p.heroAttackedThisTurn)return;arenaSelectedAttacker='hero';renderArenaStatus()}
function selectArenaBounceTarget(instanceId){if(!arenaGame?.pendingBounce||arenaGame.pendingBounce.playerId!==arenaPlayerId)return;if(arenaPlayerId===arenaHostId()){if(applyArenaBounce(arenaPlayerId,instanceId)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else arenaSend('bounce_target',{playerId:arenaPlayerId,instanceId})}
function attackArenaTarget(targetIndex){if(!arenaGame||arenaGame.pendingDestroy||arenaGame.pendingBounce||arenaGame.pendingFreeze||arenaGame.pendingBuff||arenaGame.pendingSteal||arenaGame.activePlayerId!==arenaPlayerId||arenaSelectedAttacker===null)return;if(arenaPlayerId===arenaHostId()){if(applyArenaAttack(arenaPlayerId,arenaSelectedAttacker,targetIndex)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else arenaSend('attack',{playerId:arenaPlayerId,attackerIndex:arenaSelectedAttacker,targetIndex});arenaSelectedAttacker=null}function chooseArenaCardAction(handIndex){const player=arenaGame?.players.find(p=>p.id===arenaPlayerId),card=player?.hand?.[handIndex];if(!card)return;const canTrade=arenaHasKeyword(card,'tradeable'),canForge=arenaHasKeyword(card,'forge')&&!card.forged;if(!canTrade&&!canForge){playArenaCard(handIndex);return}modal('<div class="modal"><div class="modal-head"><div><div class="eyebrow">ДЕЙСТВИЕ С КАРТОЙ</div><h2>'+esc(card.name)+'</h2></div><button type="button" class="close" id="close-modal">×</button></div><p>Выбери действие. Ковка улучшает эффект карты за 2 маны.</p><div class="modal-actions">'+(canForge?'<button type="button" class="secondary-btn" id="arena-card-forge" '+(player.mana>=2?'':'disabled')+'>⚒ Выковать · 2 маны</button>':'')+(canTrade?'<button type="button" class="secondary-btn" id="arena-card-trade" '+(player.mana>=1?'':'disabled')+'>Обменять · 1 мана</button>':'')+'<button type="button" class="primary-btn" id="arena-card-play" '+((Number(card.cost)||0)<=player.mana?'':'disabled')+'>Разыграть · '+(Number(card.cost)||0)+' маны</button></div></div>');$('#arena-card-forge')?.addEventListener('click',()=>{closeModal();forgeArenaCard(handIndex)});$('#arena-card-trade')?.addEventListener('click',()=>{closeModal();tradeArenaCard(handIndex)});$('#arena-card-play')?.addEventListener('click',()=>{closeModal();playArenaCard(handIndex)})}
function tradeArenaCard(handIndex){if(!arenaGame||arenaGame.activePlayerId!==arenaPlayerId)return;const player=arenaGame.players.find(p=>p.id===arenaPlayerId),card=player?.hand[handIndex];if(!arenaHasKeyword(card,'tradeable')){notify('Эту карту нельзя обменять.');return}if(player.mana<1){notify('Для обмена нужна 1 мана.');return}if(arenaPlayerId===arenaHostId()){if(applyArenaTrade(arenaPlayerId,handIndex)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else arenaSend('trade_card',{playerId:arenaPlayerId,handIndex})}
function applyArenaDamageTarget(playerId,targetId){const p=arenaGame?.pendingDamage;if(!p||p.playerId!==playerId)return false;const owner=arenaGame.players.find(x=>x.id===playerId),enemy=arenaGame.players.find(x=>x.id!==playerId);if(!owner||!enemy)return false;let target=null;const mode=p.mode;if(targetId==='hero:own'||targetId==='hero:enemy'){const player=targetId==='hero:own'?owner:enemy;if(!['selected_character','selected_friendly_character','selected_enemy_character'].includes(mode)||mode==='selected_friendly_character'&&player!==owner||mode==='selected_enemy_character'&&player!==enemy)return false;target={kind:'hero',player}}else{const player=(owner.board||[]).some(m=>m.instanceId===targetId)?owner:enemy,minion=(player.board||[]).find(m=>m.instanceId===targetId&&!m.stealthed);if(!minion||!['selected_character','selected_friendly_character','selected_enemy_character','selected_friendly_minion','selected_enemy_minion'].includes(mode)||['selected_friendly_character','selected_friendly_minion'].includes(mode)&&player!==owner||['selected_enemy_character','selected_enemy_minion'].includes(mode)&&player!==enemy)return false;target={kind:'minion',player,minion}}if(p.rememberAs&&p.effectContext){p.effectContext.variables=p.effectContext.variables||{};p.effectContext.variables[p.rememberAs]=[{kind:target.kind,playerId:target.player.id,instanceId:target.minion?.instanceId||null}]}dealArenaDamage(target,p.amount,0,{sourceMinion:p.sourceMinion||{name:p.sourceName||'Эффект',card_type:'Локация'},sourceTrigger:p.sourceTrigger});arenaGame.pendingDamage=null;arenaGame.message='Цель получила '+p.amount+' урона.';finishArenaAfterDamage();resumeArenaEffectQueue();return true}
function selectArenaDamageTarget(targetId){const p=arenaGame?.pendingDamage;if(!p||p.playerId!==arenaPlayerId)return;if(arenaPlayerId===arenaHostId()){if(applyArenaDamageTarget(arenaPlayerId,targetId)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else arenaSend('damage_target',{playerId:arenaPlayerId,targetId})}
function applyArenaLocationActivation(playerId,instanceId){const player=arenaGame?.players.find(p=>p.id===playerId);if(!player||arenaGame.activePlayerId!==playerId||arenaGame.winnerId||arenaGame.pendingBounce||arenaGame.pendingDestroy||arenaGame.pendingBuff||arenaGame.pendingFreeze||arenaGame.pendingGodTarget||arenaGame.pendingDamage||arenaGame.pendingSteal)return false;const location=(player.locations||[]).find(item=>item.instanceId===instanceId);if(!location||Number(location.readyAtTurn??(location.exhausted?arenaGame.turn+2:0))>Number(arenaGame.turn)||Number(location.durability)<=0)return false;location.exhausted=true;location.readyAtTurn=Number(arenaGame.turn)+2;location.durability=Math.max(0,Number(location.durability)-1);arenaGame.visualEvent={id:crypto.randomUUID(),type:'location_activate',playerId,locationId:location.instanceId};arenaGame.message=player.name+' активирует локацию «'+location.name+'». Прочность: '+location.durability+'.';recordArenaEvent(player.name+' активирует локацию «'+location.name+'» (осталось '+location.durability+' прочности).');runArenaMinionTrigger(player,location,'activation');if(location.durability<=0){player.locations=player.locations.filter(item=>item.instanceId!==location.instanceId);recordArenaEvent('Локация «'+location.name+'» разрушена.')}return true}
function activateArenaLocation(instanceId){if(!arenaGame||arenaGame.activePlayerId!==arenaPlayerId)return;if(arenaPlayerId===arenaHostId()){if(applyArenaLocationActivation(arenaPlayerId,instanceId)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else arenaSend('activate_location',{playerId:arenaPlayerId,instanceId})}
function playArenaCard(handIndex){if(!arenaGame||arenaGame.activePlayerId!==arenaPlayerId)return;const player=arenaGame.players.find(p=>p.id===arenaPlayerId),card=player?.hand[handIndex];if(!card)return;if(!['Миньон','Заклинание','Секрет','Локация','Оружие'].includes(card.card_type)&&card.id!=='coin'){notify('Эта карта пока не поддерживается в игре.');return}if(['Миньон','Локация','Оружие'].includes(card.card_type)&&(!Number.isFinite(Number(card.health))||Number(card.health)<=0)){notify('Нельзя разыграть карту с нулевой прочностью/здоровьем.');return}if(effectiveArenaCardCost(player,card)>player.mana){notify('Недостаточно маны.');return}if(arenaPlayerId===arenaHostId()){if(applyArenaCard(arenaPlayerId,handIndex)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else arenaSend('play_card',{playerId:arenaPlayerId,handIndex})}function arenaDeckBlock(p,position){return '<div class="arena-deck-block '+position+'"><div class="arena-deck-art"><span>✦</span></div><b>'+p.deck.length+'</b><small>КОЛОДА</small></div>'}
function arenaHeroMarkup(player,side){
 const own=side==='own',fatigue=arenaActiveVisualEvent?.type==='fatigue'&&arenaActiveVisualEvent.playerId===player.id;
 const portrait=player.heroPortraitUrl?'<img src="'+esc(player.heroPortraitUrl)+'" alt="" loading="lazy" decoding="async">':'<span class="arena-hero-fallback">'+esc((player.heroClassName||player.name||'?').slice(0,1).toUpperCase())+'</span>';
 const cls='arena-hero-portrait '+(own?'arena-own-hero':'arena-opponent-hero')+(fatigue?' arena-fatigue-hit':'');
 const armor=Number(player.heroArmor)||0,weapon=player.weapon&&Number(player.weapon.durability)>0?player.weapon:null;
 const heroCanAttack=own&&!!weapon&&!player.heroAttackedThisTurn&&arenaGame.activePlayerId===arenaPlayerId&&!arenaGame.winnerId,heroSelected=own&&arenaSelectedAttacker==='hero';
 const tauntBlocks=!own&&(player.board||[]).some(minion=>arenaHasKeyword(minion,'taunt')&&!minion.stealthed);
 const rushBlocks=!own&&arenaSelectedAttacker!==null&&arenaSelectedAttacker!=='hero'&&arenaGame.players.find(p=>p.id===arenaPlayerId)?.board?.[arenaSelectedAttacker]?.canAttackHero===false;
 const content='<span class="arena-hero-art">'+portrait+'</span><span class="arena-hero-info"><b>'+esc(player.name)+'</b><strong>♥ '+(player.heroHealth??30)+(armor?' · ◆ '+armor:'')+(weapon?' · ⚔ '+weapon.attack:'')+(fatigue?' · −'+arenaActiveVisualEvent.damage:'')+'</strong></span>';
 const weaponCard=weapon?'<div class="arena-weapon-card" title="'+esc(weapon.name)+'"><div class="arena-weapon-art">'+(weapon.art_url?'<img src="'+esc(weapon.art_url)+'" alt="" loading="lazy" decoding="async">':'<span>⚔</span>')+'</div><b>'+esc(weapon.name)+'</b><span class="arena-weapon-attack">'+esc(weapon.attack)+'</span><span class="arena-weapon-durability">'+esc(weapon.durability)+'</span></div>':'';
 const hp=player.heroPower,button=own&&hp?'<button type="button" class="arena-hero-power" id="arena-hero-power" '+(arenaGame.activePlayerId===arenaPlayerId&&!arenaGame.winnerId&&!player.heroPowerUsed&&Number(player.mana)>=Number(hp.cost||0)?'':'disabled')+'><b>✦ '+esc(hp.name||'Сила героя')+'</b><small>'+esc(hp.cost||0)+' маны · '+(player.heroPowerUsed?'использована':'1 раз за ход')+'</small></button>':'';
 const godHero=own&&arenaGame.pendingGodTarget?.playerId===arenaPlayerId&&arenaGame.pendingGodTarget.kind==='friendly_character';
 const dp=arenaGame.pendingDamage,damageHero=!!dp&&dp.playerId===arenaPlayerId&&(dp.mode==='selected_character'||dp.mode==='selected_friendly_character'&&own||dp.mode==='selected_enemy_character'&&!own);
 const hpending=arenaGame.pendingHeal,healHero=!!hpending&&hpending.playerId===arenaPlayerId&&(hpending.mode==='selected_character'||hpending.mode==='selected_friendly_character'&&own||hpending.mode==='selected_enemy_character'&&!own);
 if(own){
  const portraitNode=damageHero?'<button type="button" class="'+cls+' damage-target" data-arena-damage-hero="hero:own">'+content+'</button>':healHero?'<button type="button" class="'+cls+' heal-target" data-arena-heal-hero="hero:own">'+content+'</button>':godHero?'<button type="button" class="'+cls+' god-target" data-arena-god-hero>'+content+'</button>':heroCanAttack?'<button type="button" class="'+cls+' arena-hero-weapon-attacker '+(heroSelected?'selected-attacker':'')+'" data-arena-hero-attacker>'+content+'</button>':'<div class="'+cls+'">'+content+'</div>';
  return '<div class="arena-hero-wrap">'+weaponCard+portraitNode+button+'</div>';
 }
 if(damageHero)return '<button type="button" class="'+cls+' damage-target" data-arena-damage-hero="hero:enemy">'+content+'</button>';
 if(healHero)return '<button type="button" class="'+cls+' heal-target" data-arena-heal-hero="hero:enemy">'+content+'</button>';
 return weaponCard+'<button type="button" class="'+cls+'" id="arena-hero-target" data-arena-hero-target '+(arenaSelectedAttacker!==null&&!tauntBlocks&&!rushBlocks?'':'disabled')+'>'+content+'</button>';
}
function godEffectPreview(god,level=0){const n=Number(level)||0;switch(god.id){case 'zeus':return 'Наносит '+(1+n)+' урона существу противника, а если существ нет — герою.';case 'poseidon':return 'Восстанавливает '+(2+2*n)+' здоровья выбранному персонажу.';case 'ares':return 'Даёт выбранному персонажу +'+(2+n)+' к атаке.';case 'artemis':return 'Даёт вашему герою '+(2+2*n)+' брони.';case 'hera':return 'Вы берёте 1 карту.';case 'dionysus':return 'Ослабляет выбранное существо противника на −'+(1+n)+'/−'+(1+n)+'.';case 'aphrodite':return 'Заменяет выбранную карту в руке картой из колоды за 0 маны.';case 'athena':return 'Даёт божественный щит '+(1+n)+' выбранным персонажам.';case 'demeter':return 'Замораживает '+(1+n)+' существ противника.';case 'chaos':return 'Наносит 2 урона вашему герою и вызывает двух других случайных богов.';default:return god.effect||''}}
function inspectArenaCard(card,heading='Просмотр карты'){
 if(!card)return;
 modal('<div class="modal arena-inspect-modal"><div class="modal-head"><div><div class="eyebrow">'+esc(heading)+'</div><h2>'+esc(card.name||'Карта')+'</h2></div><button type="button" class="close" id="close-modal">×</button></div><div class="arena-inspect-body">'+(card.art_url?'<img src="'+esc(card.art_url)+'" alt="" loading="lazy" decoding="async">':'<div class="arena-inspect-placeholder">✦</div>')+'<div><p class="arena-inspect-type">'+esc(card.card_type||'')+' · '+esc(card.rarity||'Обычная')+' · '+esc(card.cost??0)+' маны</p><p>'+esc(card.description||'У карты нет текстового описания.')+'</p>'+(card.attack!==null&&card.attack!==undefined?'<p>Атака: '+esc(card.attack)+'</p>':'')+(card.health!==null&&card.health!==undefined?'<p>Здоровье / прочность: '+esc(card.health)+'</p>':'')+'</div></div></div>');
}
function arenaSidePanelsMarkup(own,opponent){
 const ownSecrets=(own.secrets||[]).filter(secret=>!secret.hidden),enemyCount=(opponent.secrets||[]).length;
 const ownMarkup=ownSecrets.length?ownSecrets.map((secret,index)=>'<button type="button" class="arena-secret-card" data-arena-inspect-secret="'+index+'">'+(secret.art_url?'<img src="'+esc(secret.art_url)+'" alt="" loading="lazy" decoding="async">':'<span class="arena-secret-symbol">?</span>')+'<span>'+esc(secret.name)+'</span></button>').join(''):'<small class="arena-sidebar-empty">Нет активных секретов</small>';
 const enemyMarkup=enemyCount?Array.from({length:enemyCount},()=>'<span class="arena-secret-back">?</span>').join(''):'<small class="arena-sidebar-empty">Нет секретов</small>';
 const last=arenaGame.lastSpellPlayed,spell=last?.card,spellPlayer=last?arenaGame.players.find(player=>player.id===last.playerId):null;
 const spellMarkup=spell?'<button type="button" class="arena-last-spell-card" data-arena-inspect-spell>'+(spell.art_url?'<img src="'+esc(spell.art_url)+'" alt="" loading="lazy" decoding="async">':'<span class="arena-secret-symbol">✦</span>')+'<span>'+esc(spell.name)+'</span><small>Разыграл: '+esc(spellPlayer?.name||'Игрок')+'</small></button>':'<small class="arena-sidebar-empty">Заклинаний пока не было</small>';
 return '<section class="arena-sidebar-section"><b>СЕКРЕТЫ</b><div class="arena-secret-group"><small>ТВОИ · '+ownSecrets.length+'</small><div class="arena-secret-list">'+ownMarkup+'</div></div><div class="arena-secret-group"><small>ПРОТИВНИК · '+enemyCount+'</small><div class="arena-secret-list">'+enemyMarkup+'</div></div></section><section class="arena-sidebar-section"><b>ПОСЛЕДНЕЕ ЗАКЛИНАНИЕ</b>'+spellMarkup+'</section>';
}
function inspectArenaSecret(index){
 const own=arenaGame?.players?.find(player=>player.id===arenaPlayerId),secret=own?.secrets?.filter(item=>!item.hidden)?.[index];
 if(secret)inspectArenaCard(secret,'Твой секрет');
}
function inspectArenaLastSpell(){
 const spell=arenaGame?.lastSpellPlayed?.card;
 if(spell)inspectArenaCard(spell,'Последнее разыгранное заклинание');
}
function arenaGameMarkup(players){const own=players.find(p=>p.id===arenaPlayerId),opponent=players.find(p=>p.id!==arenaPlayerId);if(!own||!opponent)return '<p class="arena-message">Синхронизируем игроков…</p>';const isTurn=arenaGame.activePlayerId===arenaPlayerId&&!arenaGame.winnerId;const cp=arenaGame.pendingChoice?.playerId===arenaPlayerId?arenaGame.pendingChoice:null,choiceOverlay=cp?'<div class="arena-effect-choice-overlay"><div class="arena-effect-choice-panel"><span class="eyebrow">ВЫБОР ЭФФЕКТА</span><h2>'+esc(cp.sourceName||'Выбери эффект')+'</h2><p>Выбери один вариант. Остальные эффекты не сработают.</p><div class="arena-effect-choice-grid">'+cp.options.map((option,index)=>{const effects=Array.isArray(option.effects)?option.effects:(option.type?[option]:[]);const labels=effects.map(effect=>{const label=EFFECT_TYPES.find(item=>item.id===effect.type)?.label||effect.type;const amount=['damage','heal','draw','armor'].includes(effect.type)?' · '+(effect.amount??1):'';return label+amount});return '<button type="button" class="arena-effect-choice-card" data-arena-effect-choice="'+index+'"><b>Вариант '+(index+1)+'</b><strong>'+esc(labels.join(' + '))+'</strong><span>'+esc(effects.length+' '+(effects.length===1?'эффект':'эффекта'))+'</span></button>'}).join('')+'</div></div></div>':'',gp=arenaGame.pendingGodTarget?.playerId===arenaPlayerId?arenaGame.pendingGodTarget:null,godChoice=gp&&(gp.kind==='god_choice'||gp.kind==='god_roll')?'<div class="arena-god-overlay"><div class="arena-god-panel"><div class="arena-god-panel-head"><span class="eyebrow">ЗОВ ОЛИМПА</span><b>'+(gp.kind==='god_roll'?'Боги услышали зов':'Выбери бога')+'</b><small>'+(gp.kind==='god_roll'?'Случайный выбор определён. Выпавший бог отмечен сиянием.':'Выбери одного из доступных богов.')+'</small></div><div class="arena-god-grid">'+TARTARUS_EFFECTS.map(g=>{const level=Number(own.godPowerLevels?.[g.id])||0,available=gp.eligible.includes(g.id);return '<article class="arena-god-card '+(gp.chosenGodId===g.id?'god-selected':'')+(!available?' god-unavailable':'')+'"><div class="arena-god-emblem">'+({zeus:'ϟ',poseidon:'♆',ares:'⚔',artemis:'☾',hera:'♛',dionysus:'♜',aphrodite:'♡',athena:'⌂',demeter:'❄',chaos:'✧'}[g.id]||'✦')+'</div><b>'+esc(g.name)+'</b><small>Уровень эффекта '+(level+1)+' · призывов: '+level+'</small><p>'+esc(godEffectPreview(g,level))+'</p>'+(gp.kind==='god_choice'?(available?'<button type="button" data-arena-god-choice="'+g.id+'">Призвать</button>':'<span class="god-result-label">УЖЕ ПРИЗЫВАЛСЯ В ЭТОМ ХОДУ</span>'):gp.chosenGodId===g.id?'<span class="god-result-label">ВЫПАЛ ЭТОТ БОГ</span>':'')+'</article>'}).join('')+'</div>'+(gp.kind==='god_roll'?'<button type="button" class="primary-btn god-confirm" data-arena-god-roll="'+gp.chosenGodId+'">Призвать '+esc(TARTARUS_EFFECTS.find(g=>g.id===gp.chosenGodId)?.name||'бога')+'</button>':'')+'</div></div>':'';const history=(arenaGame.history||[]).slice().reverse().map(item=>'<li><small>Ход '+esc(item.turn)+'</small><span> · '+esc(item.text)+'</span></li>').join('');return '<div class="arena-game-screen">'+choiceOverlay+godChoice+'<aside class="arena-history"><b>ИСТОРИЯ ХОДОВ</b><ol>'+(history||'<li>Событий пока нет.</li>')+'</ol>'+arenaSidePanelsMarkup(own,opponent)+'</aside><div class="arena-game-main">'+
'<section class="arena-side arena-opponent '+(opponent.id===arenaGame.activePlayerId?'turn-active':'')+'"><div class="arena-side-info arena-opponent-compact"><b>'+esc(opponent.name)+'</b><span>Карт: '+opponent.hand.length+'</span><span>Мана: '+(opponent.mana||0)+'/'+(opponent.maxMana||0)+'</span></div><div class="arena-opponent-cards">'+Array.from({length:opponent.hand.length},()=>arenaCardBack()).join('')+'</div>'+arenaDeckBlock(opponent,'opponent-deck')+'</section>'+
'<div class="arena-battlefield '+(arenaActiveVisualEvent?.type==='play'?'card-play-flash':arenaActiveVisualEvent?.type==='forge'?'card-forge-flash':'')+'"><div class="arena-battlefield-label">ПОЛЕ БОЯ · ВЫБЕРИ СВОЁ СУЩЕСТВО, ЗАТЕМ ЦЕЛЬ</div>'+(arenaActiveVisualEvent?.type==='forge'?'<div class="arena-forge-toast">⚒ '+esc(arenaGame.players.find(p=>p.id===arenaActiveVisualEvent.playerId)?.name||'Игрок')+' выковал карту · −2 маны</div>':'')+'<div class="arena-minion-rows"><div class="arena-hero-portrait-row opponent-hero-row">'+arenaHeroMarkup(opponent,'opponent')+'</div><div class="arena-minion-row opponent-minions"><span class="arena-row-cap">Существа: '+(opponent.board||[]).length+'/7</span>'+(opponent.board||[]).map((card,index)=>arenaMinionMarkup(card,'opponent',index)).join('')+'</div><div class="arena-location-row opponent-locations">'+(opponent.locations||[]).map((location,index)=>arenaLocationMarkup(location,'opponent',index)).join('')+'</div><div class="arena-minion-row own-minions"><span class="arena-row-cap">Существа: '+(own.board||[]).length+'/7</span>'+(own.board||[]).map((card,index)=>arenaMinionMarkup(card,'own',index)).join('')+'</div><div class="arena-location-row own-locations">'+(own.locations||[]).map((location,index)=>arenaLocationMarkup(location,'own',index)).join('')+'</div><div class="arena-hero-portrait-row own-hero-row">'+arenaHeroMarkup(own,'own')+'</div></div><div class="arena-turn-panel"><div><strong>'+esc(arenaGame.winnerId==='draw'?'Ничья':arenaGame.winnerId?(arenaGame.winnerId===arenaPlayerId?'Ты победил!':'Победил '+opponent.name):arenaGame.message||'Матч идёт')+'</strong><span>Ход '+arenaGame.turn+' · Твоё здоровье ♥ '+(own.heroHealth??30)+' · Мана '+(own.mana||0)+'/'+(own.maxMana||0)+'</span></div><button type="button" class="primary-btn" id="arena-end-turn" '+(isTurn?'':'disabled')+'>Завершить ход</button></div></div>'+
'<section class="arena-side arena-own '+(own.id===arenaGame.activePlayerId?'turn-active':'')+'"><div class="arena-side-info arena-own-compact"><b>'+esc(own.name)+' · ТЫ</b><span>Карт: '+own.hand.length+'</span><span>Мана: '+(own.mana||0)+'/'+(own.maxMana||0)+'</span></div><div class="arena-own-cards">'+own.hand.map((card,index)=>arenaCardMarkup(card,index)).join('')+'</div>'+arenaDeckBlock(own,'own-deck')+'</section></div></div>'}function renderArenaStatus(){const root=$('#arena-status');if(!root)return;if(arenaGame&&arenaPlayerId===arenaHostId()&&!arenaHasPendingSecretChoice()){const processed=processArenaSecretQueue();if(processed)arenaSend('game_state',{game:arenaGame})}const players=arenaPlayers();arenaActiveVisualEvent=null;if(arenaGame?.visualEvent&&arenaGame.visualEvent.id!==arenaVisualEventSeen){arenaActiveVisualEvent=arenaGame.visualEvent;arenaVisualEventSeen=arenaGame.visualEvent.id;}const ready=arenaConnected&&players.length>=2;const lobby=$('.arena-lobby'),nameField=$('.arena-name-field');lobby?.classList.toggle('hidden',ready);nameField?.classList.toggle('hidden',ready);root.innerHTML=ready?(arenaGame?arenaGameMarkup(arenaGame.players):'<div class="arena-waiting"><div class="arena-waiting-player"><span>ИГРОК 1</span><b>'+esc(players[0]?.name||'Игрок 1')+'</b></div><div class="arena-waiting-divider">VS</div><div class="arena-waiting-player"><span>ИГРОК 2</span><b>'+esc(players[1]?.name||'Игрок 2')+'</b></div><p>Игроки подключены. Передаём колоды…</p></div>')+'<button type="button" class="secondary-btn" id="arena-disconnect">Покинуть комнату</button>':(arenaConnected?'<div class="arena-room-code"><span>КОД КОМНАТЫ</span><strong>'+esc(arenaRoomCode)+'</strong><button type="button" class="small-btn" id="copy-arena-code">Копировать код</button></div>':'')+'<p class="arena-message">'+(arenaError?esc(arenaError):!arenaConnected?'Создай комнату или введи код приглашения.':'Комната создана. Ожидаем подключения второго игрока…')+'</p>'+(arenaConnected&&!ready?'<button type="button" class="secondary-btn" id="arena-disconnect">Покинуть комнату</button>':'');document.querySelectorAll('[data-arena-effect-choice]').forEach(button=>button.addEventListener('click',()=>selectArenaEffectChoice(Number(button.dataset.arenaEffectChoice))));$('#arena-disconnect')?.addEventListener('click',disconnectArena);$('#arena-end-turn')?.addEventListener('click',endArenaTurn);$('#arena-hero-power')?.addEventListener('click',useArenaHeroPower);document.querySelectorAll('[data-arena-inspect-secret]').forEach(button=>button.addEventListener('click',()=>inspectArenaSecret(Number(button.dataset.arenaInspectSecret))));$('#arena-status [data-arena-inspect-spell]')?.addEventListener('click',inspectArenaLastSpell);document.querySelectorAll('[data-arena-god-choice]').forEach(b=>b.addEventListener('click',()=>selectArenaGodTarget('god:'+b.dataset.arenaGodChoice)));document.querySelectorAll('[data-arena-god-roll]').forEach(b=>b.addEventListener('click',()=>selectArenaGodTarget('roll:'+b.dataset.arenaGodRoll)));document.querySelectorAll('[data-arena-steal-target]').forEach(b=>b.addEventListener('click',()=>selectArenaStealTarget(Number(b.dataset.arenaStealTarget))));document.querySelectorAll('[data-arena-play]').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.arenaGodCard!==undefined){selectArenaGodTarget(b.dataset.arenaGodCard);return}chooseArenaCardAction(Number(b.dataset.arenaPlay))}));document.querySelectorAll('[data-arena-bounce-target]').forEach(b=>b.addEventListener('click',()=>selectArenaBounceTarget(b.dataset.arenaBounceTarget)));document.querySelectorAll('[data-arena-destroy-target]').forEach(b=>b.addEventListener('click',()=>selectArenaDestroyTarget(b.dataset.arenaDestroyTarget)));document.querySelectorAll('[data-arena-silence-target]').forEach(b=>b.addEventListener('click',()=>selectArenaSilenceTarget(b.dataset.arenaSilenceTarget)));document.querySelectorAll('[data-arena-hero-attacker]').forEach(b=>b.addEventListener('click',selectArenaHeroAttacker));document.querySelectorAll('[data-arena-attacker]').forEach(b=>b.addEventListener('click',()=>{if(arenaGame?.pendingGodTarget){selectArenaGodTarget(b.dataset.arenaMinionView);return}if(arenaGame?.pendingBounce||arenaGame?.pendingDestroy||arenaGame?.pendingSilence||arenaGame?.pendingBuff||arenaGame?.pendingDamage||arenaGame?.pendingHeal||arenaGame?.pendingSteal||b.dataset.arenaBounceTarget||b.dataset.arenaDestroyTarget||b.dataset.arenaSilenceTarget||b.dataset.arenaBuffTarget)return;arenaSelectedAttacker=Number(b.dataset.arenaAttacker);renderArenaStatus()}));document.querySelectorAll('[data-arena-damage-target]').forEach(b=>b.addEventListener('click',()=>selectArenaDamageTarget(b.dataset.arenaDamageTarget)));document.querySelectorAll('[data-arena-damage-hero]').forEach(b=>b.addEventListener('click',()=>selectArenaDamageTarget(b.dataset.arenaDamageHero)));document.querySelectorAll('[data-arena-heal-target]').forEach(b=>b.addEventListener('click',()=>selectArenaHealTarget(b.dataset.arenaHealTarget)));document.querySelectorAll('[data-arena-heal-hero]').forEach(b=>b.addEventListener('click',()=>selectArenaHealTarget(b.dataset.arenaHealHero)));document.querySelectorAll('[data-arena-freeze-target]').forEach(b=>b.addEventListener('click',()=>{const id=b.dataset.arenaFreezeTarget;if(arenaPlayerId===arenaHostId()){if(applyArenaFreezeTarget(arenaPlayerId,id)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else arenaSend('freeze_target',{playerId:arenaPlayerId,instanceId:id})}));document.querySelectorAll('[data-arena-buff-target]').forEach(b=>b.addEventListener('click',()=>{const id=b.dataset.arenaBuffTarget;if(arenaPlayerId===arenaHostId()){if(applyArenaBuffTarget(arenaPlayerId,id)){arenaSend('game_state',{game:arenaGame});renderArenaStatus()}}else arenaSend('buff_target',{playerId:arenaPlayerId,instanceId:id})}));document.querySelectorAll('[data-arena-target]').forEach(b=>b.addEventListener('click',()=>{if(arenaGame?.pendingGodTarget){selectArenaGodTarget(b.dataset.arenaMinionView);return}if(!arenaGame?.pendingHeal&&!arenaGame?.pendingDestroy&&!arenaGame?.pendingSilence&&!arenaGame?.pendingFreeze&&!arenaGame?.pendingBuff&&!arenaGame?.pendingDamage&&!b.dataset.arenaDestroyTarget&&!b.dataset.arenaSilenceTarget&&!b.dataset.arenaBuffTarget&&!b.dataset.arenaDamageTarget)attackArenaTarget(Number(b.dataset.arenaTarget))}));document.querySelectorAll('[data-arena-minion-view]').forEach(b=>b.addEventListener('contextmenu',e=>{e.preventDefault();const id=b.dataset.arenaMinionView;arenaExpandedMinionId=arenaExpandedMinionId===id?null:id;renderArenaStatus()}));document.querySelectorAll('[data-arena-location]').forEach(b=>b.addEventListener('click',()=>activateArenaLocation(b.dataset.arenaLocation)));$('#arena-hero-target')?.addEventListener('click',()=>attackArenaTarget(null));document.querySelectorAll('[data-arena-god-hero]').forEach(b=>b.addEventListener('click',()=>selectArenaGodTarget('hero')));if(ready&&!arenaGame)submitArenaDeck();$('#copy-arena-code')?.addEventListener('click',()=>{if(!navigator.clipboard?.writeText){notify('Копирование недоступно в этом браузере');return}navigator.clipboard.writeText(arenaRoomCode).then(()=>notify('Код скопирован')).catch(()=>notify('Не удалось скопировать код'))})}
async function startArena(mode,code=''){const name=($('#arena-name')?.value||'').trim();if(!name){arenaError='Сначала введи своё имя.';renderArenaStatus();$('#arena-name')?.focus();return}if(!shared||!supabase){arenaError='Не удалось подключиться к Supabase Realtime.';renderArenaStatus();return}if(arenaChannel)return;arenaName=name;localStorage.setItem('ths-arena-name',name);arenaRoomCode=mode==='create'?Array.from(crypto.getRandomValues(new Uint8Array(6)),b=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b%32]).join(''):String(code||'').replace(/[^a-z0-9]/gi,'').toUpperCase();if(arenaRoomCode.length!==6){arenaError='Код комнаты должен состоять из 6 символов.';renderArenaStatus();return}localStorage.setItem('ths-arena-last-room',arenaRoomCode);if(mode==='join'){try{const saved=JSON.parse(localStorage.getItem('ths-arena-game-'+arenaRoomCode)||'null');arenaGame=saved?.started&&Array.isArray(saved.players)&&saved.players.some(p=>p.id===arenaPlayerId)?saved:null}catch{arenaGame=null}}else arenaGame=null;arenaError='Подключаемся к комнате…';renderArenaStatus();const channel=supabase.channel('ths-arena-room-'+arenaRoomCode,{config:{presence:{key:arenaPlayerId}}});arenaChannel=channel;let didTrack=false;channel.on('presence',{event:'sync'},()=>{arenaPresence=Object.values(channel.presenceState()).flat();renderArenaStatus()});channel.on('broadcast',{event:'game_message'},({payload})=>handleArenaMessage(payload));channel.subscribe(async status=>{if(status==='SUBSCRIBED'){const existing=Object.values(channel.presenceState()).flat();if(existing.length>=2&&!existing.some(p=>p.id===arenaPlayerId)){arenaError='В этой комнате уже два игрока.';arenaChannel=null;arenaConnected=false;await supabase.removeChannel(channel);render();switchTab('arena');renderArenaStatus();return}didTrack=true;const {error}=await channel.track({id:arenaPlayerId,name,joinedAt:arenaJoinedAt,heroClassName:deckClass,heroPortraitUrl:classInfo(deckClass).portrait_url||null,heroPower:classHeroPower(classInfo(deckClass)),personalMechanic:classPersonalMechanic(classInfo(deckClass))});if(error){arenaError='Не удалось войти: '+error.message;arenaChannel=null;arenaConnected=false;await supabase.removeChannel(channel);render();switchTab('arena');renderArenaStatus();return}arenaConnected=true;arenaError='';arenaPresence=Object.values(channel.presenceState()).flat();render();switchTab('arena');renderArenaStatus();arenaSend('request_state',{playerId:arenaPlayerId});if(arenaPlayerId===arenaHostId()&&arenaGame)arenaSend('game_state',{game:arenaGame});}else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'){arenaError='Связь прервана. Пытаемся восстановить соединение…';arenaConnected=false;arenaPresence=[];render();switchTab('arena');renderArenaStatus()}})}
async function disconnectArena(){const channel=arenaChannel;const leavingRoom=arenaRoomCode;arenaChannel=null;arenaConnected=false;arenaPresence=[];arenaRoomCode='';arenaError='';localStorage.removeItem('ths-arena-last-room');clearInterval(arenaDeckRetryTimer);arenaDeckRetryTimer=null;arenaDeckSubmitted=false;arenaGame=null;try{if(leavingRoom)localStorage.removeItem('ths-arena-game-'+leavingRoom)}catch{}arenaDecks={};arenaSelectedAttacker=null;arenaExpandedMinionId=null;arenaVisualEventSeen=null;arenaActiveVisualEvent=null;if(channel&&supabase){try{await channel.untrack()}catch(e){console.warn('Presence untrack failed',e)}try{await supabase.removeChannel(channel)}catch(e){console.warn('Channel removal failed',e)}}render();switchTab('arena')}
function plural(n,a,b,c){const x=n%10,y=n%100;return y>10&&y<20?c:x===1?a:x>1&&x<5?b:c}
function modal(html){$('#modal-root').innerHTML='<div class="modal-backdrop" id="backdrop">'+html+'</div>';$('#backdrop').addEventListener('click',e=>{if(e.target.id==='backdrop')closeModal()});$('#close-modal').onclick=closeModal}
function closeModal(){$('#modal-root').innerHTML='';editingId=null}
function fileField(label,name,current){return `<label class="field full"> ${label}<input type="file" name="${name}" accept="image/*"><span class="file-hint">${current?'<img class="file-preview" src="'+esc(current)+'" alt="Текущая картинка" loading="lazy" decoding="async">':'PNG, JPG или WEBP'}</span></label>`}
async function uploadImage(file,folder){
 if(!file||!file.size)return null;if(!shared)throw new Error('Загрузка изображений требует подключения общей базы Supabase.');
 if(!file.type.startsWith('image/'))throw new Error('Можно загружать только изображения.');
 if(file.size>8*1024*1024)throw new Error('Размер изображения не должен превышать 8 МБ.');
 const ext=(file.name.split('.').pop()||'jpg').replace(/[^a-z0-9]/gi,'').toLowerCase()||'jpg';
 const path=folder+'/'+crypto.randomUUID()+'.'+ext;
 const {error}=await supabase.storage.from('card-assets').upload(path,file,{upsert:false,contentType:file.type,cacheControl:'31536000'});
 if(error)throw error;
 return supabase.storage.from('card-assets').getPublicUrl(path).data.publicUrl;
}
function hearthcardsClass(value){
 const key=String(value||'Neutral').trim().toLowerCase();
 const map={'neutral':'Нейтральный','warrior':'Воин','death knight':'Рыцарь смерти','demon hunter':'Охотник на демонов','druid':'Друид','hunter':'Охотник','mage':'Маг','paladin':'Паладин','priest':'Жрец','rogue':'Разбойник','shaman':'Шаман','warlock':'Чернокнижник','рыцарь смерти':'Рыцарь смерти','охотник на демонов':'Охотник на демонов','друид':'Друид','охотник':'Охотник','маг':'Маг','паладин':'Паладин','жрец':'Жрец','разбойник':'Разбойник','шаман':'Шаман','чернокнижник':'Чернокнижник','воин':'Воин','нейтральный':'Нейтральный'};
 return map[key]||String(value||'Нейтральный');
}
function hearthcardsType(value){
 const key=String(value||'minion').toLowerCase();
 return ({minion:'Миньон',spell:'Заклинание',secret:'Секрет',weapon:'Оружие',hero:'Герой',location:'Место',place:'Место'})[key]||'Другое';
}
function hearthcardsRarity(value){
 const raw=typeof value==='object'&&value!==null?(value.Name??value.Value??value.name??value.value??''):value;
 const key=String(raw??'').trim().toLocaleLowerCase();
 const map={free:'Бесплатная',basic:'Бесплатная',бесплатная:'Бесплатная',common:'Обычная',обычная:'Обычная',rare:'Редкая',редкая:'Редкая',epic:'Эпическая',эпическая:'Эпическая',legendary:'Легендарная',легендарная:'Легендарная'};
 return map[key]||CARD_RARITIES.find(item=>item.toLocaleLowerCase()===key)||'Обычная';
}
function importHearthcardsJson(raw,form){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Файл должен содержать экспорт одной карты Hearthcards в формате JSON.');
 const name=String(raw.Title||raw.Name||'').trim();
 if(!name)throw new Error('В JSON не найдено название карты (Title).');
 const getNumber=value=>{if(value===null||value===undefined||String(value).trim()==='')return '';const n=Number(value);return Number.isFinite(n)?String(n):''};
 const values={
  name,cost:getNumber(raw.Cost?.Value??raw.Cost),attack:getNumber(raw.Attack),health:getNumber(raw.Health),
  card_type:hearthcardsType(raw.Type),card_class:hearthcardsClass(raw.Class),rarity:hearthcardsRarity(raw.Rarity),
  school_race:String(raw.Tribe||raw.School||'').trim(),description:String(raw.Text||raw.Description||'').trim()
 };
 Object.entries(values).forEach(([key,value])=>{const field=form.elements.namedItem(key);if(field)field.value=value});
 const classSelect=form.elements.namedItem('card_class');
 if(classSelect&&!Array.from(classSelect.options).some(option=>option.value===values.card_class)){
  const option=document.createElement('option');option.value=values.card_class;option.textContent=values.card_class;classSelect.append(option);
 }
 // Embedded Art.File is deliberately ignored: the user uploads the chosen art separately.
 return values;
}
function cardEffectConfig(card){const value=card?.effect;return normalizeCardEffects(Array.isArray(value)?value:(value&&typeof value==='object'&&Array.isArray(value.normal)?{effect:value.normal}:card))}
function cardForgedEffectConfig(card){const value=card?.effect;return normalizeCardEffects(value&&typeof value==='object'&&!Array.isArray(value)?{effect:value.forged||[]}:[])}
function serializeEffectGroups(list,forcedTrigger=null){return Array.from(list.querySelectorAll('.effect-trigger-group')).map(group=>({trigger:forcedTrigger||group.querySelector('[data-effect-trigger]').value,conditions:Array.from(group.querySelectorAll('[data-trigger-condition]')).map(row=>({side:row.querySelector('[data-trigger-condition-side]').value,presence:row.querySelector('[data-trigger-condition-presence]').value,field:row.querySelector('[data-trigger-condition-field]').value,value:row.querySelector('[data-trigger-condition-value]').value.trim()})).filter(x=>x.value!==''),effects:Array.from(group.querySelector('.effect-actions')?.children||[]).filter(action=>action.classList.contains('effect-action')).map(action=>{const type=action.querySelector('[data-effect-type]').value,amount=Math.max(0,Number(action.querySelector('[data-effect-amount]')?.value)||0);if(type==='choose_effect'){const options=Array.from(action.querySelectorAll(':scope > .choice-options > .choice-option')).map(option=>{const nodes=Array.from(option.querySelectorAll(':scope > .choice-option-effects > .effect-action'));const holder=document.createElement('div');holder.innerHTML='<section class="effect-trigger-group"><input data-effect-trigger value="choice"><div class="effect-actions">'+nodes.map(node=>node.outerHTML).join('')+'</div></section>';const effects=serializeEffectGroups(holder)[0]?.effects||[];return effects.length?{effects}:null}).filter(Boolean);return {type,options}}if(type==='cost_reduction'){const filterEnabled=!!action.querySelector('[data-buff-filter-enabled]')?.checked;return {type,target:action.querySelector('[data-cost-target]').value,rememberKey:action.querySelector('[data-cost-remember-key]').value.trim(),scaling:action.querySelector('[data-cost-scaling]').value,amount:Math.max(0,Math.min(99,Number(action.querySelector('[data-cost-amount]').value)||0)),filter:filterEnabled?{enabled:true,field:action.querySelector('[data-buff-filter-field]').value,operator:action.querySelector('[data-buff-filter-operator]').value,value:action.querySelector('[data-buff-filter-value]').value.trim()}:null}}if(type==='steal_from_hand')return {type};if(type==='add_to_hand')return {type,mode:action.querySelector('[data-add-hand-mode]').value,who:action.querySelector('[data-add-hand-who]').value,amount:Math.max(1,Math.min(10,amount)),tokenId:action.querySelector('[data-add-hand-token]')?.value||null};
 if(type==='summon_god')return {type,mode:action.querySelector('[data-god-mode]').value,condition:action.querySelector('[data-god-condition]').value,godId:action.querySelector('[data-god-id]')?.value||'zeus'};if(type==='summon_minion')return {type,mode:action.querySelector('[data-summon-minion-mode]').value,tokenId:action.querySelector('[data-summon-token]')?.value||null,cost:Math.max(0,Math.min(99,Number(action.querySelector('[data-summon-cost]')?.value)||0)),amount:Math.max(1,Math.min(7,Number(action.querySelector('[data-effect-amount]')?.value)||1))};if(type==='summon_minion')return {type,mode:action.querySelector('[data-summon-minion-mode]').value,tokenId:action.querySelector('[data-summon-token]')?.value||null,cost:Math.max(0,Math.min(99,Number(action.querySelector('[data-summon-cost]')?.value)||0)),amount:Math.max(1,Math.min(7,Number(action.querySelector('[data-effect-amount]')?.value)||1))};if(type==='draw')return {type,amount,who:action.querySelector('[data-effect-who]').value,cardType:action.querySelector('[data-effect-card-type]').value,rememberAs:action.querySelector('[data-effect-remember]')?.checked?action.querySelector('[data-effect-remember-key]')?.value.trim():''};if(type==='armor')return {type,amount,who:action.querySelector('[data-effect-armor-who]').value};if(type==='bounce')return {type};if(type==='freeze')return {type,mode:action.querySelector('[data-freeze-mode]').value,count:Math.max(1,Math.min(14,Number(action.querySelector('[data-freeze-count]')?.value)||1))};if(type==='destroy')return {type,mode:action.querySelector('[data-destroy-mode]').value,side:action.querySelector('[data-destroy-side]').value,count:Math.max(1,Math.min(14,Number(action.querySelector('[data-destroy-count]')?.value)||1)),conditions:Array.from(action.querySelectorAll('[data-destroy-condition]')).map(row=>({field:row.querySelector('[data-destroy-field]').value,operator:row.querySelector('[data-destroy-operator]').value,value:row.querySelector('[data-destroy-value]').value.trim()})).filter(condition=>condition.value!=='')};if(type==='buff'){const filterEnabled=!!action.querySelector('[data-buff-filter-enabled]')?.checked;return {type,target:action.querySelector('[data-buff-target]').value,rememberKey:action.querySelector('[data-buff-remember-key]').value.trim(),stat:action.querySelector('[data-buff-stat]').value,scaling:action.querySelector('[data-buff-scaling]').value,amount:Math.max(0,Number(action.querySelector('[data-buff-amount]').value)||0),keywords:Array.from(action.querySelectorAll('[data-buff-keyword]:checked')).map(input=>input.value),filter:filterEnabled?{enabled:true,field:action.querySelector('[data-buff-filter-field]').value,operator:action.querySelector('[data-buff-filter-operator]').value,value:action.querySelector('[data-buff-filter-value]').value.trim()}:null}};return {type,scaling:action.querySelector('[data-effect-scaling]').value,amount,target:Array.from(action.querySelectorAll('[data-effect-target]')).find(select=>!select.closest('[hidden]'))?.value||'enemy_characters',rememberAs:action.querySelector('[data-effect-remember]')?.checked?action.querySelector('[data-effect-remember-key]')?.value.trim():''}})})).filter(group=>group.trigger&&group.effects.length)}
function triggerConditionMarkup(condition={},index=0){
 const fields=[['name','Название'],['school_race','Раса / тип'],['card_class','Класс'],['attack','Атака'],['health','Здоровье'],['cost','Стоимость']];
 const side=condition.side||'self',presence=condition.presence||'exists';
 return '<div class="destroy-condition" data-trigger-condition="'+index+'"><select data-trigger-condition-side aria-label="Чья сторона"><option value="self" '+(side==='self'?'selected':'')+'>Ваше поле</option><option value="opponent" '+(side==='opponent'?'selected':'')+'>Поле противника</option></select><select data-trigger-condition-presence aria-label="Наличие"><option value="exists" '+(presence==='exists'?'selected':'')+'>Есть существо</option><option value="missing" '+(presence==='missing'?'selected':'')+'>Нет существа</option></select><select data-trigger-condition-field aria-label="Характеристика">'+fields.map(([v,l])=>'<option value="'+v+'" '+((condition.field||'name')===v?'selected':'')+'>'+l+'</option>').join('')+'</select><input data-trigger-condition-value aria-label="Значение" value="'+esc(condition.value??'')+'" placeholder="Имя существа"><button type="button" class="effect-remove-btn" data-remove-trigger-condition aria-label="Удалить условие">×</button></div>';
}
function effectGroupMarkup(group,index,isSpell=false,isLocation=false,isSecret=false){
 const triggerList=isSecret?SECRET_TRIGGERS:EFFECT_TRIGGERS;
 const triggerOptions='<option value="">Выбери, кто и что делает</option>'+triggerList.map(item=>'<option value="'+item.id+'" '+(group.trigger===item.id?'selected':'')+'>'+esc(item.label)+'</option>').join('');
 const actions=Array.isArray(group.effects)?group.effects:[];
 const triggerControl=isSpell?'<div class="spell-effect-trigger"><b>При розыгрыше заклинания</b><input type="hidden" data-effect-trigger value="battlecry"></div>':isLocation?'<div class="spell-effect-trigger"><b>При активации локации</b><input type="hidden" data-effect-trigger value="activation"></div>':isSecret?'<label class="field">Кто должен что сделать?<select data-effect-trigger required>'+triggerOptions+'</select></label>':'<label class="field">Триггер<select data-effect-trigger>'+triggerOptions+'</select></label><button type="button" class="effect-remove-btn" data-remove-trigger aria-label="Удалить триггер">×</button>';
 return '<section class="effect-trigger-group" data-effect-group="'+index+'"><div class="effect-trigger-head">'+triggerControl+'</div><div class="trigger-condition-editor"><b>Условие срабатывания (необязательно)</b><div class="destroy-condition-list">'+(Array.isArray(group.conditions)?group.conditions:[]).map(triggerConditionMarkup).join('')+'</div><button type="button" class="effect-add-action" data-add-trigger-condition>+ Добавить условие</button><small>Например: Ваше поле → Есть существо → Название = Древний бог. Все условия должны выполняться.</small></div><div class="effect-actions">'+actions.map((action,actionIndex)=>effectActionMarkup(action,actionIndex)).join('')+'</div><button type="button" class="effect-add-action" data-add-effect>+ Добавить эффект</button></section>';
}
function destroyConditionMarkup(condition={},index=0){
 const fields=[['name','Название'],['card_type','Тип карты'],['school_race','Раса / школа'],['card_class','Класс'],['attack','Атака'],['health','Здоровье'],['cost','Стоимость'],['description','Текст карты']];
 const numeric=['attack','health','cost'].includes(condition.field||'attack'),operators=numeric?[['eq','='],['ne','≠'],['gt','>'],['gte','≥'],['lt','<'],['lte','≤']]:[['eq','='],['ne','≠'],['contains','содержит']];
 return '<div class="destroy-condition" data-destroy-condition="'+index+'"><select data-destroy-field aria-label="Характеристика">'+fields.map(([v,l])=>'<option value="'+v+'" '+((condition.field||'attack')===v?'selected':'')+'>'+l+'</option>').join('')+'</select><select data-destroy-operator aria-label="Условие">'+operators.map(([v,l])=>'<option value="'+v+'" '+((condition.operator||'eq')===v?'selected':'')+'>'+l+'</option>').join('')+'</select><input data-destroy-value aria-label="Значение" value="'+esc(condition.value??'')+'" placeholder="Значение"><button type="button" class="effect-remove-btn" data-remove-destroy-condition aria-label="Удалить условие">×</button></div>';
}
const CARD_RARITIES=['Бесплатная','Обычная','Редкая','Эпическая','Легендарная'];
const BUFF_FILTER_FIELDS=[
 ['name','Название'],['school_race','Раса / тип'],['card_type','Тип карты'],['card_class','Класс'],
 ['attack','Атака'],['health','Текущее здоровье'],['maxHealth','Максимальное здоровье'],['cost','Стоимость'],
 ['description','Текст карты'],['rarity','Редкость'],['keywords','Ключевые слова']
];
function buffFilterOperatorOptions(field,selected='contains'){
 const numeric=['attack','health','maxHealth','cost'].includes(field);
 const options=numeric?[['eq','='],['ne','≠'],['gt','>'],['gte','≥'],['lt','<'],['lte','≤']]:[['eq','='],['ne','≠'],['contains','содержит']];
 return options.map(([value,label])=>'<option value="'+value+'" '+(selected===value?'selected':'')+'>'+label+'</option>').join('');
}
function buffTargetFilterMarkup(filter={}){
 const field=BUFF_FILTER_FIELDS.some(([value])=>value===filter.field)?filter.field:'name';
 const numeric=['attack','health','maxHealth','cost'].includes(field),enabled=filter.enabled===true;
 const operators=buffFilterOperatorOptions(field,filter.operator||(numeric||field==='rarity'?'eq':'contains'));
 const selectedValue=String(filter.value??(field==='rarity'?'Обычная':''));
 const valueControl=field==='rarity'?'<select data-buff-filter-value>'+CARD_RARITIES.map(value=>'<option value="'+value+'" '+(selectedValue===value?'selected':'')+'>'+value+'</option>').join('')+'</select>':'<input data-buff-filter-value value="'+esc(selectedValue)+'" placeholder="Значение">';
 return '<div class="buff-target-filter" data-buff-field><label class="buff-filter-enable"><input type="checkbox" data-buff-filter-enabled '+(enabled?'checked':'')+'> Ограничить цели фильтром</label><div class="buff-filter-controls" data-buff-filter-controls '+(enabled?'':'hidden')+'><label>Параметр<select data-buff-filter-field>'+BUFF_FILTER_FIELDS.map(([value,label])=>'<option value="'+value+'" '+(field===value?'selected':'')+'>'+label+'</option>').join('')+'</select></label><label>Сравнение<select data-buff-filter-operator>'+operators+'</select></label><label>Значение>'+valueControl+'</label></div><small>Фильтр применяется к существам, которые могут стать целью усиления.</small></div>';
}
function updateBuffFilterControl(target){
 if(target?.matches?.('[data-buff-filter-enabled]')){
  const controls=target.closest('.buff-target-filter')?.querySelector('[data-buff-filter-controls]');
  if(controls)controls.hidden=!target.checked;
 }
 if(target?.matches?.('[data-buff-filter-field]')){
  const filter=target.closest('.buff-target-filter');
  const operator=filter?.querySelector('[data-buff-filter-operator]');
  const valueControl=filter?.querySelector('[data-buff-filter-value]');
  const oldValue=valueControl?.value??'';
  const numeric=['attack','health','maxHealth','cost'].includes(target.value);
  if(operator)operator.innerHTML=buffFilterOperatorOptions(target.value,numeric||target.value==='rarity'?'eq':'contains');
  if(filter&&valueControl){
   if(target.value==='rarity'){
    const selected=CARD_RARITIES.includes(oldValue)?oldValue:'Обычная';
    valueControl.outerHTML='<select data-buff-filter-value>'+CARD_RARITIES.map(value=>'<option value="'+value+'" '+(selected===value?'selected':'')+'>'+value+'</option>').join('')+'</select>';
   }else if(valueControl.tagName==='SELECT'){
    valueControl.outerHTML='<input data-buff-filter-value value="'+esc(oldValue)+'" placeholder="Значение">';
   }
  }
 }
}
function effectActionMarkup(action={},index=0,nested=false){
 const typeOptions=EFFECT_TYPES.filter(item=>!nested||item.id!=='choose_effect').map(item=>'<option value="'+item.id+'" '+((action.type||'damage')===item.id?'selected':'')+'>'+esc(item.label)+'</option>').join('');
 const scalingOptions=DAMAGE_SCALING.map(item=>'<option value="'+item.id+'" '+((action.scaling||'fixed')===item.id?'selected':'')+'>'+esc(item.label)+'</option>').join('');
 const targetOptions=(action.type==='silence'?[{id:'selected_enemy_minion',label:'Существо противника'},{id:'selected_friendly_minion',label:'Своё существо'},{id:'selected_minion',label:'Любое существо'}]:DAMAGE_TARGETS).map(item=>'<option value="'+item.id+'" '+((action.target||(action.type==='silence'?'selected_enemy_minion':'enemy_characters'))===item.id?'selected':'')+'>'+esc(item.label)+'</option>').join('');
 const isCostReduction=action.type==='cost_reduction',isSummon=action.type==='summon_god',isSummonMinion=action.type==='summon_minion',isDraw=action.type==='draw',isArmor=action.type==='armor',isBounce=action.type==='bounce',isDestroy=action.type==='destroy',isFreeze=action.type==='freeze',isBuff=action.type==='buff',isAddToHand=action.type==='add_to_hand',isStealFromHand=action.type==='steal_from_hand',isHeal=action.type==='heal';
 const drawWho='<option value="self" '+((action.who||'self')==='self'?'selected':'')+'>Я</option><option value="opponent" '+(action.who==='opponent'?'selected':'')+'>Противник</option><option value="both" '+(action.who==='both'?'selected':'')+'>Оба</option>';
 const drawType='<option value="minion" '+((action.cardType||'any')==='minion'?'selected':'')+'>Существо</option><option value="spell" '+(action.cardType==='spell'?'selected':'')+'>Заклинание и секрет</option><option value="any" '+((action.cardType||'any')==='any'?'selected':'')+'>Любая</option>';
 const addHandMode='<option value="random" '+((action.mode||'random')==='random'?'selected':'')+'>Случайная карта (не токен)</option><option value="token" '+(action.mode==='token'?'selected':'')+'>Выбранный токен</option>';
 const addHandWho='<option value="self" '+((action.who||'self')==='self'?'selected':'')+'>Мне</option><option value="opponent" '+(action.who==='opponent'?'selected':'')+'>Противнику</option><option value="both" '+(action.who==='both'?'selected':'')+'>Обоим</option>';
 const tokenOptions=cards.filter(card=>card.is_token&&card.card_type==='Миньон').map(card=>'<option value="'+esc(card.id)+'" '+(String(action.tokenId||'')===String(card.id)?'selected':'')+'>'+esc(card.name)+' ('+esc(card.card_type||'')+')</option>').join('');
 const summonModes='<option value="token" '+((action.mode||'token')==='token'?'selected':'')+'>Выбранный токен</option><option value="random_cost" '+(action.mode==='random_cost'?'selected':'')+'>Случайное существо заданной стоимости</option>';
  const armorWho='<option value="self" '+((action.who||'self')==='self'?'selected':'')+'>Мой герой</option><option value="opponent" '+(action.who==='opponent'?'selected':'')+'>Герой противника</option>';
 const destroySide='<option value="enemy" '+((action.side||'enemy')==='enemy'?'selected':'')+'>Противника</option><option value="self" '+(action.side==='self'?'selected':'')+'>Мои</option><option value="any" '+(action.side==='any'?'selected':'')+'>Любые (обе стороны)</option>';
 const destroyMode=action.mode||'selected',destroyModes=[['selected','Выбрать одно существо'],['random','Случайные существа'],['all','Все существа']];
 const conditions=Array.isArray(action.conditions)?action.conditions:[];
 const freezeMode=action.mode||'selected',freezeModes=[['selected','Выбранные цели'],['random','Случайные цели'],['all_minions','Все существа'],['all_enemies','Все противники']];
 const buffStats=[['none','Только ключевые слова'],['attack','Атака'],['health','Здоровье'],['both','Атака и здоровье']];
 const buffTargets=[['self','Это существо (активировало эффект)'],['other','Другое ваше существо (выбрать)'],['random','Случайное ваше существо'],['adjacent','Соседние существа'],['all_friendly','Все ваши существа'],['remembered','Запомненное существо']];
 const buffScaling=[['fixed','Фиксированное усиление'],['per_hand_card','За каждую карту в руке']];
 const buffKeywords=[['divine_shield','Божественный щит'],['rush','Натиск'],['charge','Рывок'],['taunt','Провокация'],['stealth','Маскировка'],['immune','Неуязвимость'],['lifesteal','Похищение жизни'],['cleave','Размах'],['elusive','Неуловимость']];
 const selectedBuffKeywords=Array.isArray(action.keywords)?action.keywords:[];
 const costUi='<label class="field" data-cost-field>Что удешевить<select data-cost-target><option value="hand" '+((action.target||'hand')==='hand'?'selected':'')+'>Карты в вашей руке (аура)</option><option value="self" '+(action.target==='self'?'selected':'')+'>Саму карту-источник</option><option value="remembered_cards" '+(action.target==='remembered_cards'?'selected':'')+'>Запомненные карты</option></select></label><label class="field" data-cost-field>Расчёт скидки<select data-cost-scaling><option value="fixed" '+((action.scaling||'fixed')==='fixed'?'selected':'')+'>Фиксированная скидка</option><option value="per_friendly_minion" '+(action.scaling==='per_friendly_minion'?'selected':'')+'>За каждое ваше существо на поле</option><option value="per_all_minions" '+(action.scaling==='per_all_minions'?'selected':'')+'>За каждое существо на обоих полях</option><option value="per_hand_card" '+(action.scaling==='per_hand_card'?'selected':'')+'>За каждую карту в вашей руке</option></select></label><label class="field" data-cost-field>Скидка<input data-cost-amount type="number" min="0" max="99" value="'+esc(action.amount??1)+'"></label><label class="field" data-cost-field>Имя сохранённой переменной<input data-cost-remember-key value="'+esc(action.rememberKey||'карты_из_добора')+'"></label>'+buffTargetFilterMarkup(action.filter||{});
 const rememberUi='<div class="field full" data-remember-field><label><input type="checkbox" data-effect-remember '+(action.rememberAs?'checked':'')+'> Запомнить результат этого эффекта</label><input data-effect-remember-key value="'+esc(action.rememberAs||'')+'" placeholder="например выбранное_существо"></div>';
 const choiceOptions=Array.isArray(action.options)?action.options:[];
 if(action.type==='choose_effect')return '<div class="effect-action" data-effect-action="'+index+'"><input type="hidden" data-effect-type value="choose_effect"><div class="effect-action-head"><b>Выбор эффекта</b><button type="button" class="effect-remove-btn" data-remove-effect>Удалить</button></div><p class="choice-editor-note">Игрок выберет только один вариант. Каждый вариант использует обычные настройки эффектов.</p><div class="choice-options">'+choiceOptions.map((option,optionIndex)=>'<section class="choice-option" data-choice-option="'+optionIndex+'"><div class="choice-option-head"><b>Вариант '+(optionIndex+1)+'</b><button type="button" class="effect-remove-btn" data-remove-choice-option>Удалить вариант</button></div><div class="choice-option-effects">'+(Array.isArray(option.effects)?option.effects:(option.type?[option]:[])).map((nestedEffect,nestedIndex)=>effectActionMarkup(nestedEffect,nestedIndex,true)).join('')+'</div><button type="button" class="effect-add-action" data-add-choice-effect>＋ Добавить эффект в этот вариант</button></section>').join('')+'</div><button type="button" class="effect-add-action" data-add-choice-option>＋ Добавить вариант</button></div>';
  const godModes=[['random','Случайный бог'],['chosen','Выбрать бога во время матча'],['fixed','Конкретный бог']],godConditions=[['any','Любой из 10 богов'],['not_this_turn','Только бог, которого вы ещё не призывали в этом ходу']],godOptions=TARTARUS_EFFECTS.map(g=>'<option value="'+g.id+'" '+((action.godId||'zeus')===g.id?'selected':'')+'>'+g.name+'</option>').join('');
 return '<div class="effect-action" data-effect-action="'+index+'"><div class="effect-action-head"><b>Действие</b><button type="button" class="effect-remove-btn" data-remove-effect>Удалить</button></div><div class="effect-editor-grid"><label class="field">Эффект<select data-effect-type>'+typeOptions+'</select></label>'+costUi+'<label class="field" data-god-field '+(isSummon?'':'hidden')+'>Кого призвать<select data-god-mode>'+godModes.map(([v,l])=>'<option value="'+v+'" '+((action.mode||'random')===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label><label class="field" data-god-field '+(isSummon?'':'hidden')+'>Условие выбора<select data-god-condition>'+godConditions.map(([v,l])=>'<option value="'+v+'" '+((action.condition||'any')===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label><label class="field" data-god-fixed-field '+(isSummon&&action.mode==='fixed'?'':'hidden')+'>Выбрать бога<select data-god-id>'+godOptions+'</select></label><label class="field full" data-summon-minion-field '+(isSummonMinion?'':'hidden')+'>Как призывать<select data-summon-minion-mode>'+summonModes+'</select></label><label class="field full" data-summon-token-field '+(isSummonMinion&&action.mode!=='random_cost'?'':'hidden')+'>Какого токена призвать<select data-summon-token>'+(tokenOptions||'<option value="">Токенов-существ пока нет</option>')+'</select></label><label class="field" data-summon-cost-field '+(isSummonMinion&&action.mode==='random_cost'?'':'hidden')+'>Стоимость случайного существа<input data-summon-cost type="number" min="0" max="99" value="'+esc(action.cost??1)+'"></label><label class="field" data-damage-field '+(isDraw||isArmor||isBounce||isDestroy||isFreeze||isBuff||isStealFromHand?'hidden':'')+'>Расчёт урона<select data-effect-scaling>'+scalingOptions+'</select></label><label class="field" data-effect-amount-wrap '+(isBounce||isDestroy||isFreeze||isStealFromHand?'hidden':'')+'><span data-amount-label>'+(isDraw?'Количество карт':isArmor?'Количество брони':isHeal?'Количество лечения':'Количество урона')+'</span><input data-effect-amount type="number" min="0" max="999" value="'+esc(action.amount??1)+'"></label><label class="field" data-damage-field '+(isDraw||isArmor||isBounce||isDestroy||isFreeze||isBuff||isStealFromHand||isHeal?'hidden':'')+'>Цель<select data-effect-target>'+targetOptions+'</select></label><label class="field" data-heal-field '+(isHeal?'':'hidden')+'>Цель<select data-effect-target>'+targetOptions+'</select></label><label class="field" data-draw-field '+(isDraw?'':'hidden')+'>Кто берёт<select data-effect-who>'+drawWho+'</select></label><label class="field" data-draw-field '+(isDraw?'':'hidden')+'>Тип карты<select data-effect-card-type>'+drawType+'</select></label><label class="field" data-armor-field '+(isArmor?'':'hidden')+'>Кто получает броню<select data-effect-armor-who>'+armorWho+'</select></label>'+rememberUi+'<label class="field full" data-steal-field '+(isStealFromHand?'':'hidden')+'>Противник выбирает одну карту из своей руки и передаёт её вам.</label><label class="field full" data-add-hand-field '+(isAddToHand?'':'hidden')+'>Вариант<select data-add-hand-mode>'+addHandMode+'</select></label><label class="field" data-add-hand-field '+(isAddToHand?'':'hidden')+'>Кому положить<select data-add-hand-who>'+addHandWho+'</select></label><label class="field full" data-add-hand-token-field '+(isAddToHand&&action.mode==='token'?'':'hidden')+'>Какой токен<select data-add-hand-token>'+(tokenOptions||'<option value="">Токенов пока нет</option>')+'</select></label><label class="field full" data-destroy-field '+(isDestroy?'':'hidden')+'>Режим уничтожения<select data-destroy-mode>'+destroyModes.map(([v,l])=>'<option value="'+v+'" '+(destroyMode===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label><label class="field full" data-destroy-field '+(isDestroy?'':'hidden')+'>Чьи существа<select data-destroy-side>'+destroySide+'</select></label><label class="field" data-destroy-count-field '+(isDestroy&&destroyMode==='random'?'':'hidden')+'>Количество случайных целей<input data-destroy-count type="number" min="1" max="14" value="'+esc(action.count??1)+'"></label><div class="destroy-condition-editor" data-destroy-conditions '+(isDestroy&&conditions.length?'':'hidden')+'><b>Дополнительные условия (необязательно)</b><div class="destroy-condition-list">'+conditions.map(destroyConditionMarkup).join('')+'</div></div><div class="field full" data-destroy-field '+(isDestroy?'':'hidden')+'><button type="button" class="effect-add-action" data-add-destroy-condition>+ Добавить условие</button><small>Если условия не добавлены, подходят все существа выбранной области.</small></div><label class="field full" data-freeze-field '+(isFreeze?'':'hidden')+'>Кого замораживать<select data-freeze-mode>'+freezeModes.map(([v,l])=>'<option value="'+v+'" '+(freezeMode===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label><label class="field" data-freeze-count-field '+(isFreeze&&(freezeMode==='selected'||freezeMode==='random')?'':'hidden')+'>Количество целей<input data-freeze-count type="number" min="1" max="14" value="'+esc(action.count??1)+'"></label><label class="field" data-buff-field '+(isBuff?'':'hidden')+'>Кого усилить<select data-buff-target>'+buffTargets.map(([v,l])=>'<option value="'+v+'" '+((action.target||'self')===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label>'+buffTargetFilterMarkup(action.filter||{})+'<label class="field" data-buff-field '+(isBuff?'':'hidden')+'>Имя сохранённой переменной<input data-buff-remember-key value="'+esc(action.rememberKey||'выбранное_существо')+'"></label><label class="field" data-buff-field '+(isBuff?'':'hidden')+'>Что усилить<select data-buff-stat>'+buffStats.map(([v,l])=>'<option value="'+v+'" '+((action.stat||'health')===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label><label class="field" data-buff-field '+(isBuff?'':'hidden')+'>Тип усиления<select data-buff-scaling>'+buffScaling.map(([v,l])=>'<option value="'+v+'" '+((action.scaling||'fixed')===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label><label class="field" data-buff-field '+(isBuff?'':'hidden')+'>Размер усиления<input data-buff-amount type="number" min="0" max="999" value="'+esc(action.amount??1)+'"></label><div class="buff-keyword-editor" data-buff-field '+(isBuff?'':'hidden')+'><b>Добавить ключевые слова</b><div class="buff-keyword-list">'+buffKeywords.map(([v,l])=>'<label><input type="checkbox" data-buff-keyword value="'+v+'" '+(selectedBuffKeywords.includes(v)?'checked':'')+'><span>'+l+'</span></label>').join('')+'</div><small>Ключевые слова получит существо, активировавшее триггер.</small></div></div></div>';
}
function openCard(card=null){
 editingId=card?.id??null;const effectGroups=cardEffectConfig(card);
 modal(`<form class="modal" id="card-form"><div class="modal-head"><div><div class="eyebrow">${card?'РЕДАКТИРОВАНИЕ':'НОВАЯ ЗАПИСЬ'}</div><h2>${card?'Изменить карту':'Добавить карту'}</h2></div><button type="button" class="close" id="close-modal">×</button></div>
 ${card?'':'<label class="field full hearthcards-import">Импорт из Hearthcards (JSON)<input name="hearthcards_json" type="file" accept=".json,application/json"><span class="file-hint">Заполнит название, стоимость, характеристики, класс, расу и текст. Встроенный арт не импортируется — загрузи изображение ниже.</span></label>'}
 <label class="field full">Название карты<input name="name" required maxlength="90" placeholder="Например, Огненный шар" value="${esc(card?.name||'')}"></label>
 ${fileField(card?'Заменить иллюстрацию (необязательно)':'Иллюстрация карты','art',card?.art_url)}
 <div class="form-grid"><label class="field">Стоимость<input name="cost" type="number" min="0" max="99" value="${esc(card?.cost??0)}"></label><label class="field" data-stat-field="attack">Атака<input name="attack" type="number" min="0" max="999" placeholder="—" value="${esc(card?.attack??'')}"></label><label class="field" data-stat-field="health"><span data-health-label>${card?.card_type==='Локация'?'Прочность':'Здоровье'}</span><input name="health" type="number" min="1" max="999" placeholder="${card?.card_type==='Локация'?'3':'—'}" value="${esc(card?.health??(card?.card_type==='Локация'?3:''))}"></label><label class="field">Тип карты<select name="card_type">${['Миньон','Заклинание','Секрет','Оружие','Герой','Локация','Другое'].map(x=>'<option '+(card?.card_type===x?'selected':'')+'>'+x+'</option>').join('')}</select></label><label class="field">Класс<select name="card_class">${classes.map(x=>{const n=className(x);return '<option '+((card?.card_class||'Нейтральный')===n?'selected':'')+'>'+esc(n)+'</option>'}).join('')}</select></label><label class="field">Редкость<select name="rarity">${CARD_RARITIES.map(value=>'<option value="'+value+'" '+((card?.rarity||'Обычная')===value?'selected':'')+'>'+value+'</option>').join('')}</select></label><label class="field">Раса / школа заклинаний<input name="school_race" placeholder="Дракон / Огонь" value="${esc(card?.school_race||'')}"></label></div>
 <label class="field full token-option"><span><input type="checkbox" name="is_token" ${card?.is_token?'checked':''}> Служебная карта — токен</span><small>Не отображается в основной галерее, не добавляется в колоды и не берётся обычным добором. Токены остаются полноценными картами своего типа.</small></label><label class="field full">Текст карты<textarea name="description" rows="3" placeholder="Текст с карты">${esc(card?.description||'')}</textarea></label>
 <section class="card-keywords" id="card-keywords" ${card&&card.card_type!=='Миньон'?'hidden':''}><div class="card-keywords-head"><span class="eyebrow">СВОЙСТВА МИНЬОНА</span><b>Ключевые слова</b><small>Постоянные свойства существа, действующие на поле боя.</small></div><div class="card-keyword-list">
 <label class="card-keyword"><input type="checkbox" name="keywords" value="tradeable" ${(card?.keywords||[]).includes('tradeable')||card?.tradeable?'checked':''}><span class="keyword-symbol keyword-trade">↻</span><span><b>Обмен</b><small>Вернуть в колоду и взять карту · 1 мана</small></span></label>
 <label class="card-keyword"><input type="checkbox" name="keywords" value="divine_shield" ${(card?.keywords||[]).includes('divine_shield')?'checked':''}><span class="keyword-symbol keyword-bubble">✦</span><span><b>Божественный щит</b><small>Поглощает первый полученный урон</small></span></label>
 <label class="card-keyword"><input type="checkbox" name="keywords" value="rush" ${(card?.keywords||[]).includes('rush')?'checked':''}><span class="keyword-symbol keyword-rush">➤</span><span><b>Натиск</b><small>Может атаковать существ в ход призыва, но не героя</small></span></label>
 <label class="card-keyword"><input type="checkbox" name="keywords" value="charge" ${(card?.keywords||[]).includes('charge')?'checked':''}><span class="keyword-symbol keyword-rush">⚡</span><span><b>Рывок</b><small>Может атаковать существ и героя в ход призыва</small></span></label>
 <label class="card-keyword"><input type="checkbox" name="keywords" value="immune" ${(card?.keywords||[]).includes('immune')?'checked':''}><span class="keyword-symbol">⛨</span><span><b>Неуязвимость</b><small>Не получает урон; массовое и прямое уничтожение действуют</small></span></label>
 <label class="card-keyword"><input type="checkbox" name="keywords" value="lifesteal" ${(card?.keywords||[]).includes('lifesteal')?'checked':''}><span class="keyword-symbol">♥</span><span><b>Похищение жизни</b><small>Нанесённый картой урон восстанавливает здоровье героя</small></span></label>
 <label class="card-keyword"><input type="checkbox" name="keywords" value="cleave" ${(card?.keywords||[]).includes('cleave')?'checked':''}><span class="keyword-symbol">⚔</span><span><b>Размах</b><small>При атаке существа также задевает соседних с ним существ</small></span></label>
 <label class="card-keyword"><input type="checkbox" name="keywords" value="elusive" ${(card?.keywords||[]).includes('elusive')?'checked':''}><span class="keyword-symbol">◇</span><span><b>Неуловимость</b><small>Нельзя выбрать целью заклинаний и сил героя</small></span></label>
 <label class="card-keyword"><input type="checkbox" name="keywords" value="taunt" ${(card?.keywords||[]).includes('taunt')?'checked':''}><span class="keyword-symbol keyword-taunt">⬟</span><span><b>Провокация</b><small>Противник обязан атаковать существ с провокацией</small></span></label>
 <label class="card-keyword"><input type="checkbox" name="keywords" value="stealth" ${(card?.keywords||[]).includes('stealth')?'checked':''}><span class="keyword-symbol keyword-stealth">◈</span><span><b>Маскировка</b><small>Нельзя выбрать целью атаки или направленного эффекта. Снимается после атаки.</small></span></label>
 <label class="card-keyword spell-damage-keyword"><input type="checkbox" name="keywords" value="spell_damage" ${(card?.keywords||[]).some(value=>String(value).startsWith('spell_damage:'))?'checked':''}><span class="keyword-symbol">✧</span><span><b>Урон от заклинаний</b><small>Увеличивает урон ваших заклинаний на указанное число.</small><input class="spell-damage-amount" name="spell_damage_amount" type="number" min="1" max="99" value="${esc((card?.keywords||[]).find(value=>String(value).startsWith('spell_damage:'))?.split(':')[1]||1)}" aria-label="Дополнительный урон от заклинаний"></span></label>
 <label class="card-keyword"><input type="checkbox" name="keywords" value="forge" ${(card?.keywords||[]).includes('forge')?'checked':''}><span class="keyword-symbol keyword-forge">⚒</span><span><b>Ковка</b><small>Заплати 2 маны, чтобы улучшить карту в руке.</small></span></label>
 </div></section>
 <section class="effect-editor" id="minion-effect-editor"><div class="effect-editor-head"><div><b>Обычный эффект</b><small>Срабатывает, если карта не была выкована</small></div><span>ОБЫЧНЫЙ</span></div><div id="effect-groups">${effectGroups.map(group=>effectGroupMarkup(group,0,false,card?.card_type==='Локация')).join('')}</div><button type="button" class="effect-add-trigger" id="add-effect-trigger">+ Добавить триггер</button><p class="effect-editor-note">Триггер определяет, когда срабатывает эффект. Настройки ниже зависят от выбранного действия.</p></section>
 <section class="effect-editor forged-effect-editor" id="forged-effect-editor" ${(card?.keywords||[]).includes('forge')?'':'hidden'}><div class="effect-editor-head"><div><b>Кованный эффект</b><small>Полностью заменяет обычный эффект после ковки</small></div><span>ВЫКОВАН</span></div><div id="forged-effect-groups">${cardForgedEffectConfig(card).map(effectGroupMarkup).join('')}</div><button type="button" class="effect-add-trigger" id="add-forged-effect-trigger">+ Добавить триггер</button></section>
 <div class="modal-actions"><button type="button" class="secondary-btn" id="cancel">Отмена</button><button class="primary-btn" type="submit">${card?'Сохранить изменения':'Добавить карту'}</button></div></form>`);
 $('#cancel').onclick=closeModal;$('#card-form').onsubmit=saveCard;
 const form=$('#card-form'),type=form.querySelector('[name="card_type"]'),editor=form.querySelector('#minion-effect-editor'),list=form.querySelector('#effect-groups'),forgedEditor=form.querySelector('#forged-effect-editor'),forgedList=form.querySelector('#forged-effect-groups');
 const normalEffectGroups=cardEffectConfig(card),forgedEffectGroups=cardForgedEffectConfig(card);
 const importInput=form.querySelector('[name="hearthcards_json"]');
 importInput?.addEventListener('change',async event=>{
  const file=event.target.files?.[0];if(!file)return;
  try{const raw=JSON.parse(await file.text());const imported=importHearthcardsJson(raw,form);notify('Данные карты «'+imported.name+'» импортированы. Загрузи арт и настрой эффекты.');toggle()}
  catch(error){notify('Не удалось импортировать JSON: '+error.message);event.target.value=''}
 });
 const setupEffectEditor=(targetList,groups,addButton)=>{
  if(!targetList)return;
  const syncEffectActionFields=action=>{
   const type=action.querySelector('[data-effect-type]')?.value,summon=type==='summon_god',summonMinion=type==='summon_minion',draw=type==='draw',armor=type==='armor',bounce=type==='bounce',destroy=type==='destroy',freeze=type==='freeze',buff=type==='buff',addToHand=type==='add_to_hand',stealFromHand=type==='steal_from_hand',costReduction=type==='cost_reduction';
   action.querySelectorAll('[data-damage-field]').forEach(field=>{const target=!!field.querySelector('[data-effect-target]');field.hidden=target?!['damage','silence'].includes(type):type!=='damage'});action.querySelectorAll('[data-god-field]').forEach(field=>field.hidden=!summon);const godMode=action.querySelector('[data-god-mode]')?.value||'random';action.querySelector('[data-god-fixed-field]')?.toggleAttribute('hidden',!summon||godMode!=='fixed');
   action.querySelectorAll('[data-destroy-field]').forEach(field=>field.hidden=!destroy);const dm=action.querySelector('[data-destroy-mode]')?.value||'selected';action.querySelector('[data-destroy-count-field]')?.toggleAttribute('hidden',!destroy||dm!=='random');action.querySelector('[data-destroy-conditions]')?.toggleAttribute('hidden',!destroy||!action.querySelector('[data-destroy-condition]'));action.querySelectorAll('[data-freeze-field]').forEach(field=>field.hidden=!freeze);action.querySelectorAll('[data-buff-field]').forEach(field=>field.hidden=!buff&&!costReduction);action.querySelectorAll('[data-cost-field]').forEach(field=>field.hidden=!costReduction);action.querySelectorAll('[data-remember-field]').forEach(field=>field.hidden=!(draw||type==='damage'));const fm=action.querySelector('[data-freeze-mode]')?.value||'selected';action.querySelector('[data-freeze-count-field]')?.toggleAttribute('hidden',!freeze||!['selected','random'].includes(fm));
   action.querySelectorAll('[data-draw-field]').forEach(field=>field.hidden=!draw);
   action.querySelectorAll('[data-armor-field]').forEach(field=>field.hidden=!armor);action.querySelectorAll('[data-add-hand-field]').forEach(field=>field.hidden=!addToHand);action.querySelectorAll('[data-summon-minion-field]').forEach(field=>field.hidden=type!=='summon_minion');const summonMode=action.querySelector('[data-summon-minion-mode]')?.value||'token';action.querySelector('[data-summon-token-field]')?.toggleAttribute('hidden',type!=='summon_minion'||summonMode!=='token');action.querySelector('[data-summon-cost-field]')?.toggleAttribute('hidden',type!=='summon_minion'||summonMode!=='random_cost');action.querySelectorAll('[data-steal-field]').forEach(field=>field.hidden=!stealFromHand);const addMode=action.querySelector('[data-add-hand-mode]')?.value||'random';action.querySelector('[data-add-hand-token-field]')?.toggleAttribute('hidden',!addToHand||addMode!=='token');
   const amountLabel=action.querySelector('[data-amount-label]');
   if(amountLabel)amountLabel.textContent=draw?'Количество карт':armor?'Количество брони':addToHand?'Количество копий':type==='summon_minion'?'Количество существ':'Количество урона';
   action.querySelector('[data-effect-amount-wrap]')?.toggleAttribute('hidden',!['damage','heal','draw','armor','add_to_hand','summon_minion'].includes(type));action.querySelectorAll('[data-heal-field]').forEach(field=>field.hidden=type!=='heal');if(amountLabel&&type==='heal')amountLabel.textContent='Количество лечения';if(amountLabel&&type==='summon_minion')amountLabel.textContent='Количество существ';
  };
  const renderGroups=()=>{const isSpell=type.value==='Заклинание',isLocation=type.value==='Локация',isSecret=type.value==='Секрет';if(isSecret){if(!groups.length)groups.push({trigger:'opponent_plays_unforged_card',conditions:[],effects:[{type:'damage',scaling:'fixed',amount:1,target:'enemy_characters'}]});groups.forEach(group=>{if(!SECRET_TRIGGERS.some(item=>item.id===group.trigger))group.trigger='opponent_plays_unforged_card'})}targetList.innerHTML=groups.map((group,index)=>effectGroupMarkup(isSpell?{...group,trigger:'battlecry'}:isLocation?{...group,trigger:'activation'}:group,index,isSpell,isLocation,isSecret)).join('');targetList.querySelectorAll('.effect-action').forEach(syncEffectActionFields)};
  const captureGroupsFromDOM=()=>{const snapshot=Array.from(targetList.querySelectorAll('.effect-trigger-group')).map(group=>serializeEffectGroups({querySelectorAll:()=>[group]})[0]||{trigger:group.querySelector('[data-effect-trigger]')?.value||'',conditions:[],effects:[]});groups.splice(0,groups.length,...snapshot)};
  addButton.onclick=()=>{captureGroupsFromDOM();groups.push({trigger:type.value==='Заклинание'?'battlecry':type.value==='Локация'?'activation':'',effects:[{type:'damage',scaling:'fixed',amount:1,target:'enemy_characters'}]});renderGroups()};
  targetList.addEventListener('change',event=>{
   if(event.target.matches('[data-effect-type]')||event.target.matches('[data-freeze-mode]')||event.target.matches('[data-destroy-mode]')||event.target.matches('[data-god-mode]')||event.target.matches('[data-add-hand-mode]'))syncEffectActionFields(event.target.closest('.effect-action'));
   updateBuffFilterControl(event.target);
   if(event.target.matches('[data-destroy-field]')){const row=event.target.closest('[data-destroy-condition]'),operator=row.querySelector('[data-destroy-operator]'),numeric=['attack','health','cost'].includes(event.target.value),options=numeric?[['eq','='],['ne','≠'],['gt','>'],['gte','≥'],['lt','<'],['lte','≤']]:[['eq','='],['ne','≠'],['contains','содержит']];operator.innerHTML=options.map(([value,label])=>'<option value="'+value+'">'+label+'</option>').join('')}
  });
  targetList.addEventListener('click',event=>{
   const group=event.target.closest('[data-effect-group]');if(!group)return;
   captureGroupsFromDOM();
   const groupIndex=Number(group.dataset.effectGroup);
   
   if(event.target.closest('[data-remove-trigger]')){groups.splice(groupIndex,1);renderGroups();return}
   if(event.target.closest('[data-add-trigger-condition]')){groups[groupIndex].conditions=Array.isArray(groups[groupIndex].conditions)?groups[groupIndex].conditions:[];groups[groupIndex].conditions.push({side:'self',presence:'exists',field:'name',value:''});renderGroups();return}if(event.target.closest('[data-remove-trigger-condition]')){const row=event.target.closest('[data-trigger-condition]');groups[groupIndex].conditions.splice(Number(row.dataset.triggerCondition),1);renderGroups();return}if(event.target.closest('[data-add-choice-effect]')){const option=event.target.closest('[data-choice-option]'),choice=option.closest('.choice-options').closest('.effect-action'),choiceIndex=Number(choice.dataset.effectAction),optionIndex=Number(option.dataset.choiceOption);groups[groupIndex].effects[choiceIndex].options[optionIndex].effects=Array.isArray(groups[groupIndex].effects[choiceIndex].options[optionIndex].effects)?groups[groupIndex].effects[choiceIndex].options[optionIndex].effects:[];groups[groupIndex].effects[choiceIndex].options[optionIndex].effects.push({type:'damage',scaling:'fixed',amount:1,target:'enemy_characters'});renderGroups();return}if(event.target.closest('[data-add-choice-option]')){const action=event.target.closest('.effect-action'),actionIndex=Number(action.dataset.effectAction);groups[groupIndex].effects[actionIndex].options=Array.isArray(groups[groupIndex].effects[actionIndex].options)?groups[groupIndex].effects[actionIndex].options:[];groups[groupIndex].effects[actionIndex].options.push({effects:[{type:'damage',scaling:'fixed',amount:1,target:'enemy_characters'}]});renderGroups();return}if(event.target.closest('[data-remove-choice-option]')){const option=event.target.closest('[data-choice-option]'),action=option.closest('.choice-options').closest('.effect-action'),actionIndex=Number(action.dataset.effectAction);groups[groupIndex].effects[actionIndex].options.splice(Number(option.dataset.choiceOption),1);renderGroups();return}if(event.target.closest('[data-remove-choice-effect]')){const nested=event.target.closest('.effect-action'),option=nested.closest('[data-choice-option]'),choice=option.closest('.choice-options').closest('.effect-action'),choiceIndex=Number(choice.dataset.effectAction),optionIndex=Number(option.dataset.choiceOption),nestedIndex=Number(nested.dataset.effectAction);groups[groupIndex].effects[choiceIndex].options[optionIndex].effects.splice(nestedIndex,1);renderGroups();return}if(event.target.closest('[data-add-effect]')){groups[groupIndex].effects.push({type:'damage',scaling:'fixed',amount:1,target:'enemy_characters'});renderGroups();return}
   if(event.target.closest('[data-add-destroy-condition]')){const action=event.target.closest('.effect-action'),actionIndex=Number(action.dataset.effectAction),current=groups[groupIndex].effects[actionIndex];current.conditions=Array.isArray(current.conditions)?current.conditions:[];current.conditions.push({field:'attack',operator:'gte',value:0});renderGroups();return}
   if(event.target.closest('[data-remove-destroy-condition]')){const action=event.target.closest('.effect-action'),actionIndex=Number(action.dataset.effectAction),condition=event.target.closest('[data-destroy-condition]');groups[groupIndex].effects[actionIndex].conditions.splice(Number(condition.dataset.destroyCondition),1);renderGroups();return}if(event.target.closest('[data-remove-effect]')){const action=event.target.closest('.effect-action');if(action.closest('.choice-option')){const option=action.closest('.choice-option'),choice=option.closest('.choice-options').closest('.effect-action'),choiceIndex=Number(choice.dataset.effectAction),optionIndex=Number(option.dataset.choiceOption);groups[groupIndex].effects[choiceIndex].options[optionIndex].effects.splice(Number(action.dataset.effectAction),1)}else groups[groupIndex].effects.splice(Number(action.dataset.effectAction),1);renderGroups()}
  });
  renderGroups();
 };
 setupEffectEditor(list,normalEffectGroups,$('#add-effect-trigger'));
 setupEffectEditor(forgedList,forgedEffectGroups,$('#add-forged-effect-trigger'));
 const forgeCheckbox=form.querySelector('[name="keywords"][value="forge"]');
 forgeCheckbox?.addEventListener('change',()=>{if(forgedEditor)forgedEditor.hidden=!forgeCheckbox.checked});
 const keywordEditor=form.querySelector('#card-keywords');const effectTitle=editor.querySelector('.effect-editor-head b'),effectBadge=editor.querySelector('.effect-editor-head>span'),effectNote=editor.querySelector('.effect-editor-note'),addEffectButton=$('#add-effect-trigger');const toggle=()=>{const isMinion=type.value==='Миньон',isSpell=type.value==='Заклинание',isSecret=type.value==='Секрет',isLocation=type.value==='Локация',isWeapon=type.value==='Оружие';editor.hidden=!isMinion&&!isSpell&&!isSecret&&!isLocation&&!isWeapon;if(keywordEditor)keywordEditor.hidden=!isMinion;if(forgedEditor)forgedEditor.hidden=!isMinion||!forgeCheckbox?.checked;if(effectTitle)effectTitle.textContent=isSpell?'Эффект заклинания':isSecret?'Эффект секрета':isLocation?'Эффект активации локации':isWeapon?'Эффекты оружия':'Обычный эффект';if(effectBadge)effectBadge.textContent=isSecret?'СЕКРЕТ':isLocation?'ЛОКАЦИЯ':isSpell?'ЗАКЛИНАНИЕ':isWeapon?'ОРУЖИЕ':'ОБЫЧНЫЙ';if(addEffectButton){addEffectButton.textContent=isLocation?'+ Добавить эффект активации':isSpell?'+ Добавить эффект заклинания':isWeapon?'+ Добавить триггер оружия':'+ Добавить триггер';addEffectButton.hidden=isSecret}if(effectNote)effectNote.textContent=isSecret?'Секрет скрывается после розыгрыша и раскрывается, когда срабатывает выбранный триггер.':isSpell?'Все действия выполняются при розыгрыше заклинания.':isLocation?'Настроенные действия выполняются каждый раз при активации локации. После активации она перезаряжается до следующего вашего хода.':isWeapon?'Боевой клич — при экипировке; предсмертный хрип — при поломке или замене; начало и конец хода — пока оружие экипировано.':'Триггер определяет, когда срабатывает эффект. Настройки ниже зависят от выбранного действия.';form.querySelector('[data-stat-field="attack"]').hidden=!isMinion&&!isWeapon;form.querySelector('[data-stat-field="health"]').hidden=!isMinion&&!isLocation&&!isWeapon;form.querySelector('[data-health-label]').textContent=isLocation||isWeapon?'Прочность':'Здоровье';const healthInput=form.elements.namedItem('health');healthInput.placeholder=isLocation||isWeapon?'3':'—';if((isLocation||isWeapon)&&!healthInput.value)healthInput.value=3;renderGroups();if(forgedList)forgedList.innerHTML=forgedEffectGroups.map((group,index)=>effectGroupMarkup(group,index,false)).join('')};type.addEventListener('change',toggle);toggle();
}
async function saveCard(e){
 e.preventDefault();const form=e.target,f=new FormData(form),submit=form.querySelector('[type=submit]');submit.disabled=true;submit.textContent='Сохраняю…';
 try{
  const cardType=f.get('card_type'),data={is_token:f.get('is_token')==='on',name:f.get('name').trim(),cost:Number(f.get('cost')||0),attack:['Миньон','Оружие'].includes(cardType)&&f.get('attack')!==''?Number(f.get('attack')):null,health:['Миньон','Локация','Оружие'].includes(cardType)&&f.get('health')!==''?Number(f.get('health')):null,description:String(f.get('description')||'').trim(),card_type:cardType,card_class:f.get('card_class'),rarity:String(f.get('rarity')||'Обычная'),school_race:f.get('school_race').trim(),keywords:(()=>{const selected=Array.from(f.getAll('keywords'));const values=selected.filter(value=>value!=='spell_damage');if(selected.includes('spell_damage'))values.push('spell_damage:'+Math.max(1,Math.min(99,Math.floor(Number(f.get('spell_damage_amount'))||1))));return values})(),tradeable:Array.from(f.getAll('keywords')).includes('tradeable'),effect:['Миньон','Заклинание','Секрет','Локация','Оружие'].includes(cardType)?(cardType==='Миньон'&&Array.from(f.getAll('keywords')).includes('forge')?{normal:serializeEffectGroups(form.querySelector('#effect-groups')),forged:serializeEffectGroups(form.querySelector('#forged-effect-groups'))}:serializeEffectGroups(form.querySelector('#effect-groups'),cardType==='Локация'?'activation':cardType==='Заклинание'?'battlecry':null)):null};
  if(cardType==='Секрет'&&(!Array.isArray(data.effect)||!data.effect.length))throw new Error('Для секрета выбери триггер и добавь хотя бы один эффект.');if(data.is_token&&cardType==='Герой')throw new Error('Токен не может быть картой героя.');if(!data.name)throw new Error('Укажи название карты.');if(['Локация','Оружие'].includes(cardType)&&(!Number.isFinite(data.health)||data.health<1))throw new Error('Укажи прочность не меньше 1.');if(cardType==='Оружие'&&(!Number.isFinite(data.attack)||data.attack<0))throw new Error('Укажи атаку оружия.');
  const art=await uploadImage(f.get('art'),'cards');
  const existingCard=editingId?cards.find(c=>String(c.id)===String(editingId)):null;
  if(art)data.art_url=art;else if(existingCard?.art_url)data.art_url=existingCard.art_url;
  if(!shared)throw new Error(dbError?.message||'Общая база не подключена. Обнови страницу и проверь доступ Supabase.');
  {const q=editingId?supabase.from('cards').update(data).eq('id',editingId):supabase.from('cards').insert(data);const {data:saved,error}=await q.select('*').single();if(error)throw error;if(editingId)cards=cards.map(c=>String(c.id)===String(editingId)?saved:c);else cards=[saved,...cards].sort((a,b)=>new Date(b.created_at)-new Date(a.created_at))}

  closeModal();render();notify('Карта сохранена');
 }catch(err){notify('Не удалось сохранить: '+err.message);submit.disabled=false;submit.textContent='Повторить сохранение';console.error(err)}
}
async function deleteCard(id){if(!confirm('Удалить эту карту? Это действие нельзя отменить.'))return;try{if(!shared)throw new Error(dbError?.message||'Общая база не подключена. Удаление отменено.');const {error}=await supabase.from('cards').delete().eq('id',id);if(error)throw error;cards=cards.filter(c=>String(c.id)!==String(id));delete deck[id];saveDeck();render();notify('Карта удалена')}catch(e){notify('Ошибка удаления: '+e.message)}}

function openClassMechanics(){
 const list=classes.filter(c=>className(c)!=='Нейтральный');if(!list.length){notify('Сначала создай класс в меню классов.');return}
 let selected=list.find(c=>className(c)===deckClass)||list[0];
 const renderForm=()=>{
  const enabled=classPersonalMechanic(selected);
  modal('<form class="modal class-settings-modal" id="personal-mechanic-form"><div class="modal-head"><div><div class="eyebrow">ОСОБЫЕ ПРАВИЛА</div><h2>Личные классовые механики</h2></div><button type="button" class="close" id="close-modal">×</button></div><label class="field full">Класс<select id="mechanic-class">'+list.map(c=>'<option value="'+esc(className(c))+'" '+(c.id===selected.id?'selected':'')+'>'+esc(className(c))+'</option>').join('')+'</select></label><section class="hero-power-settings"><h3>Тартар — Зов богов</h3><p>Сила героя случайно вызывает одного из десяти богов. Действия, цели и рост эффектов зафиксированы и не редактируются в этом меню.</p><ul class="tartarus-fixed-list">'+TARTARUS_EFFECTS.map(g=>'<li><b>'+g.name+'</b><span>'+g.effect+'</span><small>'+g.growth+'</small></li>').join('')+'</ul><label class="field full"><span><input type="checkbox" name="enabled" '+(enabled?'checked':'')+'> Назначить Тартар этому классу</span></label></section><div class="modal-actions"><button type="button" class="secondary-btn" id="cancel">Отмена</button><button class="primary-btn" type="submit">Сохранить механику</button></div></form>');
  $('#cancel').onclick=closeModal;
  $('#mechanic-class').onchange=e=>{selected=list.find(c=>className(c)===e.target.value)||list[0];renderForm()};
  $('#personal-mechanic-form').onsubmit=async e=>{e.preventDefault();const btn=e.target.querySelector('[type=submit]');btn.disabled=true;btn.textContent='Сохраняю…';try{if(!shared||!selected.id)throw Error('Класс должен быть сохранён в общей базе Supabase.');const data={personal_mechanic:e.target.elements.enabled.checked?{type:'tartarus'}:null};const {error}=await supabase.from('card_classes').update(data).eq('id',selected.id);if(error)throw error;classes=classes.map(c=>c.id===selected.id?{...c,...data}:c);closeModal();render();notify('Личная механика класса сохранена.')}catch(err){notify('Ошибка сохранения: '+err.message);btn.disabled=false;btn.textContent='Повторить сохранение';console.error(err)}};
 };
 renderForm();
}
function serializeClassPowerEffect(action){
 const type=action.querySelector('[data-effect-type]').value,amount=Math.max(0,Number(action.querySelector('[data-effect-amount]')?.value)||0);
 if(type==='steal_from_hand')return {type};if(type==='add_to_hand')return {type,mode:action.querySelector('[data-add-hand-mode]').value,who:action.querySelector('[data-add-hand-who]').value,amount:Math.max(1,Math.min(10,amount)),tokenId:action.querySelector('[data-add-hand-token]')?.value||null};
 if(type==='summon_god')return {type,mode:action.querySelector('[data-god-mode]').value,condition:action.querySelector('[data-god-condition]').value,godId:action.querySelector('[data-god-id]')?.value||'zeus'};
 if(type==='summon_minion')return {type,mode:action.querySelector('[data-summon-minion-mode]').value,tokenId:action.querySelector('[data-summon-token]')?.value||null,cost:Math.max(0,Math.min(99,Number(action.querySelector('[data-summon-cost]')?.value)||0)),amount:Math.max(1,Math.min(7,amount))};
 if(type==='draw')return {type,amount,who:action.querySelector('[data-effect-who]').value,cardType:action.querySelector('[data-effect-card-type]').value};
 if(type==='armor')return {type,amount,who:action.querySelector('[data-effect-armor-who]').value};
 if(type==='bounce')return {type};
 if(type==='freeze')return {type,mode:action.querySelector('[data-freeze-mode]').value,count:Math.max(1,Math.min(14,Number(action.querySelector('[data-freeze-count]')?.value)||1))};
 if(type==='destroy')return {type,mode:action.querySelector('[data-destroy-mode]').value,side:action.querySelector('[data-destroy-side]').value,count:Math.max(1,Math.min(14,Number(action.querySelector('[data-destroy-count]')?.value)||1)),conditions:Array.from(action.querySelectorAll('[data-destroy-condition]')).map(row=>({field:row.querySelector('[data-destroy-field]').value,operator:row.querySelector('[data-destroy-operator]').value,value:row.querySelector('[data-destroy-value]').value.trim()})).filter(x=>x.value!=='')};
 if(type==='buff'){const filterEnabled=!!action.querySelector('[data-buff-filter-enabled]')?.checked;return {type,target:action.querySelector('[data-buff-target]').value,stat:action.querySelector('[data-buff-stat]').value,scaling:action.querySelector('[data-buff-scaling]').value,amount:Math.max(0,Number(action.querySelector('[data-buff-amount]').value)||0),keywords:Array.from(action.querySelectorAll('[data-buff-keyword]:checked')).map(input=>input.value),filter:filterEnabled?{enabled:true,field:action.querySelector('[data-buff-filter-field]').value,operator:action.querySelector('[data-buff-filter-operator]').value,value:action.querySelector('[data-buff-filter-value]').value.trim()}:null}};
 return {type,scaling:action.querySelector('[data-effect-scaling]').value,amount,target:Array.from(action.querySelectorAll('[data-effect-target]')).find(select=>!select.closest('[hidden]'))?.value||'enemy_characters'};
}
function syncClassPowerFields(action){
 const type=action.querySelector('[data-effect-type]')?.value,summon=type==='summon_god',summonMinion=type==='summon_minion',draw=type==='draw',armor=type==='armor',destroy=type==='destroy',freeze=type==='freeze',buff=type==='buff',addToHand=type==='add_to_hand',stealFromHand=type==='steal_from_hand';
 action.querySelectorAll('[data-damage-field]').forEach(x=>{const target=!!x.querySelector('[data-effect-target]');x.hidden=target?!['damage','silence'].includes(type):type!=='damage'});action.querySelectorAll('[data-god-field]').forEach(x=>x.hidden=!summon);const godMode=action.querySelector('[data-god-mode]')?.value||'random';action.querySelector('[data-god-fixed-field]')?.toggleAttribute('hidden',!summon||godMode!=='fixed');action.querySelectorAll('[data-draw-field]').forEach(x=>x.hidden=!draw);action.querySelectorAll('[data-armor-field]').forEach(x=>x.hidden=!armor);action.querySelectorAll('[data-add-hand-field]').forEach(x=>x.hidden=!addToHand);action.querySelectorAll('[data-summon-minion-field]').forEach(x=>x.hidden=!summonMinion);const summonMode=action.querySelector('[data-summon-minion-mode]')?.value||'token';action.querySelector('[data-summon-token-field]')?.toggleAttribute('hidden',!summonMinion||summonMode!=='token');action.querySelector('[data-summon-cost-field]')?.toggleAttribute('hidden',!summonMinion||summonMode!=='random_cost');action.querySelectorAll('[data-steal-field]').forEach(x=>x.hidden=!stealFromHand);const addMode=action.querySelector('[data-add-hand-mode]')?.value||'random';action.querySelector('[data-add-hand-token-field]')?.toggleAttribute('hidden',!addToHand||addMode!=='token');action.querySelectorAll('[data-destroy-field]').forEach(x=>x.hidden=!destroy);action.querySelectorAll('[data-freeze-field]').forEach(x=>x.hidden=!freeze);action.querySelectorAll('[data-buff-field]').forEach(x=>x.hidden=!buff);
 const dm=action.querySelector('[data-destroy-mode]')?.value||'selected';action.querySelector('[data-destroy-count-field]')?.toggleAttribute('hidden',!destroy||dm!=='random');action.querySelector('[data-destroy-conditions]')?.toggleAttribute('hidden',!destroy||!action.querySelector('[data-destroy-condition]'));const fm=action.querySelector('[data-freeze-mode]')?.value||'selected';action.querySelector('[data-freeze-count-field]')?.toggleAttribute('hidden',!freeze||!['selected','random'].includes(fm));
 const label=action.querySelector('[data-amount-label]');if(label)label.textContent=draw?'Количество карт':armor?'Количество брони':addToHand?'Количество копий':summonMinion?'Количество существ':'Количество урона';action.querySelector('[data-effect-amount-wrap]')?.toggleAttribute('hidden',!['damage','heal','draw','armor','add_to_hand','summon_minion'].includes(type));action.querySelectorAll('[data-heal-field]').forEach(field=>field.hidden=type!=='heal');if(amountLabel&&type==='heal')amountLabel.textContent='Количество лечения';
}
function openClass(cls=null){
 const isEdit=!!cls,initialEffect=cls?.hero_power_effect||{type:'damage',scaling:'fixed',amount:1,target:'enemy_characters'};
 modal(`<form class="modal" id="class-form"><div class="modal-head"><div><div class="eyebrow">КЛАСС КОЛЛЕКЦИИ</div><h2>${isEdit?'Настроить класс':'Новый класс'}</h2></div><button type="button" class="close" id="close-modal">×</button></div>
 <label class="field full">Название класса<input name="name" required maxlength="50" placeholder="Например, Маг" value="${esc(cls?className(cls):'')}"></label>
 <div class="class-image-grid">${fileField('Портрет класса','portrait',cls?.portrait_url)}${fileField('Изображение абилки','ability',cls?.ability_url)}</div>
 <div class="hero-power-settings"><h3>Сила героя</h3><label class="field full">Название силы героя<input name="hero_power_name" maxlength="60" value="${esc(cls?.hero_power_name||'Сила героя')}"></label><label class="field full">Стоимость маны<input name="hero_power_cost" type="number" min="0" max="10" value="${Number(cls?.hero_power_cost??2)}"></label>
 <section class="class-power-editor"><div class="class-power-editor-head"><b>Эффект абилки</b><small>Выбери действие. В матче оно сработает при использовании силы героя.</small></div>${effectActionMarkup(initialEffect,0)}</section></div>
 <p class="settings-copy">Портрет, изображение, название, стоимость и эффект силы героя задаются в настройках класса.</p>
 <div class="modal-actions"><button type="button" class="secondary-btn" id="cancel">Отмена</button><button class="primary-btn" type="submit">${isEdit?'Сохранить класс':'Создать класс'}</button></div></form>`);
 const form=$('#class-form'),action=form.querySelector('.class-power-editor .effect-action');syncClassPowerFields(action);form.querySelector('[data-remove-effect]')?.remove();
 form.addEventListener('change',event=>{updateBuffFilterControl(event.target);if(event.target.matches('[data-effect-type],[data-freeze-mode],[data-destroy-mode],[data-god-mode],[data-add-hand-mode]'))syncClassPowerFields(action);if(event.target.matches('[data-destroy-field]')){const row=event.target.closest('[data-destroy-condition]'),operator=row.querySelector('[data-destroy-operator]'),numeric=['attack','health','cost'].includes(event.target.value),opts=numeric?[['eq','='],['ne','≠'],['gt','>'],['gte','≥'],['lt','<'],['lte','≤']]:[['eq','='],['ne','≠'],['contains','содержит']];operator.innerHTML=opts.map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join('')}});
 form.addEventListener('click',event=>{if(event.target.closest('[data-add-destroy-condition]')){const list=action.querySelector('.destroy-condition-list');if(list)list.insertAdjacentHTML('beforeend',destroyConditionMarkup({field:'attack',operator:'gte',value:0}));else{const box=action.querySelector('[data-destroy-conditions]');box.hidden=false;box.querySelector('div').innerHTML=destroyConditionMarkup({field:'attack',operator:'gte',value:0})}syncClassPowerFields(action)}if(event.target.closest('[data-remove-destroy-condition]')){event.target.closest('[data-destroy-condition]').remove();syncClassPowerFields(action)}});
 $('#cancel').onclick=closeModal;$('#class-form').onsubmit=async e=>{e.preventDefault();const f=new FormData(form),btn=form.querySelector('[type=submit]');btn.disabled=true;btn.textContent='Сохраняю…';try{
 const name=String(f.get('name')||'').trim();if(!name)throw new Error('Укажи название класса.');if(!isEdit&&classes.some(x=>className(x).toLowerCase()===name.toLowerCase()))throw new Error('Такой класс уже существует.');if(isEdit&&name!==className(cls)&&classes.some(x=>className(x).toLowerCase()===name.toLowerCase()))throw new Error('Такой класс уже существует.');
 const data={name,portrait_url:await uploadImage(f.get('portrait'),'classes/portraits')||cls?.portrait_url||null,ability_url:await uploadImage(f.get('ability'),'classes/abilities')||cls?.ability_url||null,hero_power_name:String(f.get('hero_power_name')||'Сила героя').trim()||'Сила героя',hero_power_cost:Math.max(0,Math.min(10,Number(f.get('hero_power_cost'))||0)),hero_power_effect:serializeClassPowerEffect(action)};
 if(!shared)throw new Error(dbError?.message||'Общая база не подключена. Класс не сохранён.');
 let savedClass=data;
 if(isEdit){
  if(cls.id){const {error}=await supabase.from('card_classes').update(data).eq('id',cls.id);if(error)throw error}
  else{if(name!==className(cls))throw new Error('Для встроенного класса можно изменить настройки, но нельзя менять его системное название.');const {data:created,error}=await supabase.from('card_classes').insert(data).select().single();if(error)throw error;savedClass=created}
  if(name!==className(cls)){const {error:ce}=await supabase.from('cards').update({card_class:name}).eq('card_class',className(cls));if(ce)throw ce}
 }else{const {data:created,error}=await supabase.from('card_classes').insert(data).select().single();if(error)throw error;savedClass=created}
 classes=isEdit?classes.map(x=>x===cls?savedClass:x):[...classes,savedClass];activeClass=name;closeModal();render();notify('Класс сохранён');
 }catch(err){notify('Не удалось сохранить класс: '+err.message);btn.disabled=false;btn.textContent='Повторить сохранение';console.error(err)}};
}
render();loadData();
