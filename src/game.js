// TextHearthstone — игровой модуль.
// Здесь находится интерфейс колод, гостевого входа, комнат и матча.
// Важные игровые изменения выполняются серверными RPC Supabase, а не локально в браузере.

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $ = (selector, root) => root.querySelector(selector);

export function initGame({ supabase, getCards, notify }) {
  const root = document.querySelector('#game-view');
  if (!root || !supabase) return;
  let user = null, nickname = '', decks = [], room = null, match = null, activeView = 'decks', busy = false, pollHandle = null, selectedAttacker = null;
  const call = async (name, args = {}) => {
    const { data, error } = await supabase.rpc(name, args);
    if (error) throw error;
    return data;
  };
  const setBusy = value => { busy = value; root.querySelectorAll('button').forEach(b => b.disabled = value); };
  const showError = error => notify('Игровая ошибка: ' + (error?.message || error));
  async function ensureGuest() {
    const { data: current } = await supabase.auth.getSession();
    if (current.session?.user) user = current.session.user;
    else {
      const { data, error } = await supabase.auth.signInAnonymously();
      if (error) throw new Error('Не удалось создать гостевой профиль. Включи Anonymous Sign-ins в Supabase → Authentication → Sign In / Providers.');
      user = data.user;
    }
    const saved = localStorage.getItem('ths-nickname') || '';
    nickname = saved;
    if (!saved) {
      const value = prompt('Как тебя называть в игре?');
      nickname = (value || 'Игрок').trim().slice(0, 24) || 'Игрок';
      localStorage.setItem('ths-nickname', nickname);
    }
    await call('game_set_nickname', { p_nickname: nickname });
  }
  async function loadDecks() {
    const { data, error } = await supabase.from('game_decks').select('id,name,card_class,created_at,game_deck_cards(card_id,quantity,cards(id,name,cost,attack,health,card_type,card_class,art_url))').order('created_at', { ascending: false });
    if (error) throw error;
    decks = data || [];
  }
  const deckCount = deck => (deck.game_deck_cards || []).reduce((n, x) => n + x.quantity, 0);
  function shell() {
    root.innerHTML = `<section class="game-shell">
      <div class="game-heading"><div><div class="eyebrow">ИГРОВАЯ ЗОНА</div><h2>Матчи и колоды</h2><p>Гостевой профиль: <b>${esc(nickname)}</b></p></div>
      <div class="game-nav"><button data-view="decks" class="${activeView==='decks'?'active':''}">Колоды</button><button data-view="rooms" class="${activeView==='rooms'?'active':''}">Комнаты</button></div></div>
      <div id="game-content"></div></section>`;
    root.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { activeView = b.dataset.view; render(); });
  }
  function renderDecks() {
    const cards = getCards().filter(c => (c.card_type || 'Миньон') === 'Миньон');
      $('#game-content', root).innerHTML = `<div class="deck-layout">
      <div class="game-panel"><div class="panel-title"><h3>Мои колоды</h3><button class="primary-btn" id="new-deck">＋ Новая колода</button></div>
      ${decks.length ? decks.map(d => `<article class="deck-row"><div><b>${esc(d.name)}</b><small>${esc(d.card_class)} · ${deckCount(d)}/30 карт</small></div><div><button class="small-btn" data-edit="${d.id}">Изменить</button><button class="small-btn" data-delete="${d.id}">Удалить</button></div></article>`).join('') : '<p class="muted">Колоды ещё не созданы.</p>'}</div>
      <div class="game-panel"><h3>Как устроена тестовая колода</h3><p class="muted">Ровно 30 карт. Для тестирования можно добавить до 30 копий одной карты. В матчах пока используются существа.</p></div></div>`;
    $('#new-deck', root).onclick = () => editDeck();
    root.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => editDeck(decks.find(d => d.id === b.dataset.edit)));
    root.querySelectorAll('[data-delete]').forEach(b => b.onclick = () => deleteDeck(b.dataset.delete));
  }
  function editDeck(deck = null) {
    const cards = getCards().filter(c => (c.card_type || 'Миньон') === 'Миньон');
    const quantities = new Map((deck?.game_deck_cards || []).map(x => [x.card_id, x.quantity]));
    const content = $('#game-content', root);
    content.innerHTML = `<div class="game-panel deck-editor"><div class="panel-title"><div><h3>${deck?'Редактировать колоду':'Новая колода'}</h3><p class="muted">Добавляй существ. Максимум 30 копий одной карты.</p></div><button class="secondary-btn" id="back-decks">Назад</button></div>
      <label class="field">Название колоды<input id="deck-name" maxlength="50" value="${esc(deck?.name || 'Новая колода')}"></label>
      <label class="field">Класс<select id="deck-class">${[...new Set(['Нейтральный','Воин',...cards.map(c=>c.card_class).filter(Boolean)])].map(c=>`<option ${c===(deck?.card_class||'Нейтральный')?'selected':''}>${esc(c)}</option>`).join('')}</select></label>
      <div class="deck-meter"><b id="deck-total">0/30</b><span>карт в колоде</span></div>
      <div class="deck-card-list">${cards.map(c => `<div class="deck-card-row"><div class="deck-card-info">${c.art_url?`<img src="${esc(c.art_url)}" alt="">`:'<span class="deck-card-placeholder">✧</span>'}<span><b>${esc(c.name)}</b><small>${c.cost} маны · ${c.attack??'—'}/${c.health??'—'}</small></span></div><div class="qty-control"><button data-minus="${c.id}">−</button><b data-qty="${c.id}">${quantities.get(c.id)||0}</b><button data-plus="${c.id}">＋</button></div></div>`).join('') || '<p class="muted">В библиотеке пока нет существ.</p>'}</div>
      <div class="modal-actions"><button class="primary-btn" id="save-deck">Сохранить колоду</button></div></div>`;
    const total = () => [...content.querySelectorAll('[data-qty]')].reduce((n, el) => n + Number(el.textContent), 0);
    const update = () => { $('#deck-total',root).textContent = total() + '/30'; };
    content.querySelectorAll('[data-plus]').forEach(b => b.onclick = () => { const q = content.querySelector('[data-qty="'+b.dataset.plus+'"]'); if (total() >= 30) return notify('В колоде уже 30 карт'); if (+q.textContent >= 30) return; q.textContent = +q.textContent + 1; update(); });
    content.querySelectorAll('[data-minus]').forEach(b => b.onclick = () => { const q = content.querySelector('[data-qty="'+b.dataset.minus+'"]'); q.textContent = Math.max(0, +q.textContent - 1); update(); });
    $('#back-decks',root).onclick = render;
    update();
    $('#save-deck',root).onclick = async () => {
      const count = total(); if (count !== 30) return notify('В колоде должно быть ровно 30 карт.');
      setBusy(true);
      try {
        const entries = [...content.querySelectorAll('[data-qty]')].map(el => ({card_id:el.dataset.qty, quantity:+el.textContent})).filter(x=>x.quantity>0);
        await call('game_save_deck',{p_deck_id:deck?.id||null,p_name:$('#deck-name',root).value.trim()||'Без названия',p_class:$('#deck-class',root).value,p_cards:entries});
        await loadDecks(); render(); notify('Колода сохранена');
      } catch(e) { showError(e); } finally { setBusy(false); }
    };
  }
  async function deleteDeck(id) {
    if (!confirm('Удалить колоду?')) return;
    try { await call('game_delete_deck',{p_deck_id:id}); await loadDecks(); render(); } catch(e) { showError(e); }
  }
  function renderRooms() {
    $('#game-content',root).innerHTML = `<div class="rooms-layout"><div class="game-panel"><h3>Создать комнату</h3><p class="muted">Выбери одну из своих колод. После создания отправь код второму игроку.</p><label class="field">Колода<select id="host-deck">${decks.map(d=>`<option value="${d.id}">${esc(d.name)} · ${deckCount(d)}/30</option>`).join('')}</select></label><button class="primary-btn" id="create-room" ${decks.length?'':'disabled'}>Создать комнату</button></div>
      <div class="game-panel"><h3>Подключиться</h3><label class="field">Код комнаты<input id="room-code" maxlength="8" placeholder="Например, A4K9P2"></label><label class="field">Моя колода<select id="join-deck">${decks.map(d=>`<option value="${d.id}">${esc(d.name)}</option>`).join('')}</select></label><button class="primary-btn" id="join-room" ${decks.length?'':'disabled'}>Войти в комнату</button></div></div>
      ${room?roomMarkup():''}`;
    $('#create-room',root).onclick = async () => { try { setBusy(true); room = await call('game_create_room',{p_deck_id:$('#host-deck',root).value}); await refreshRoom(); render(); } catch(e){showError(e)} finally{setBusy(false)} };
    $('#join-room',root).onclick = async () => { try { setBusy(true); room = await call('game_join_room',{p_code:$('#room-code',root).value.trim().toUpperCase(),p_deck_id:$('#join-deck',root).value}); await refreshRoom(); render(); } catch(e){showError(e)} finally{setBusy(false)} };
    bindRoom();
  }
  function roomMarkup() {
    return `<div class="game-panel room-status"><div><h3>Комната ${esc(room.code)}</h3><p class="muted">Статус: ${room.status==='waiting'?'Ожидание второго игрока':room.status==='playing'?'Матч начат':'Завершена'}</p></div><button class="secondary-btn" id="copy-code">Копировать код</button>${room.status==='playing'?'<button class="primary-btn" id="open-match">Открыть матч</button>':'<p class="muted">Ожидаем подключения соперника. Страница обновляет состояние комнаты автоматически при открытии раздела.</p>'}</div>`;
  }
  function bindRoom() {
    $('#copy-code',root)?.addEventListener('click',()=>{if(navigator.clipboard?.writeText)navigator.clipboard.writeText(room.code).then(()=>notify('Код скопирован')).catch(()=>notify('Код комнаты: '+room.code));else notify('Код комнаты: '+room.code)});
    $('#open-match',root)?.addEventListener('click',async()=>{try{match=await call('game_get_match',{p_room_id:room.id});activeView='match';render()}catch(e){showError(e)}});
  }
  async function refreshRoom() { const {data,error}=await supabase.from('game_rooms').select('*').eq('id',room.id).single(); if(error)throw error; room=data; }
  function renderMatch() {
    if(!match) return renderRooms();
    const state=match.state, me=user.id, mine=state.players[me], opponentId=Object.keys(state.players).find(id=>id!==me), opponent=state.players[opponentId];
    const cardById=id=>getCards().find(c=>c.id===id)||{};
    const creature=(c, friendly)=>`<div class="battle-minion"><b>${esc(cardById(c.card_id).name||c.name||'Существо')}</b><small>${c.attack} атаки</small><strong>${c.health} здоровья</strong>${friendly&&c.can_attack?'<button data-attack="'+c.instance_id+'">'+(selectedAttacker===c.instance_id?'Выбрано':'Атаковать')+'</button>':''}${!friendly&&selectedAttacker?'<button data-target="'+c.instance_id+'">Выбрать целью</button>':''}</div>`;
    const myTurn=state.turn_player===me;
    const winner=state.winner&&state.winner!=='null'?(state.winner==='draw'?'Ничья':state.winner===me?'Вы победили':'Вы проиграли'):'';
    $('#game-content',root).innerHTML = `<div class="battle-board">
      ${winner?'<div class="game-panel"><h3>'+esc(winner)+'</h3><button class="secondary-btn" id="back-rooms">К комнатам</button></div>':''}
      <div class="battle-player enemy"><h3>${esc(opponent.nickname)} · <span class="health-stat">♥ ${opponent.health}</span> ${selectedAttacker?'<button class="small-btn" data-target="hero">Атаковать героя</button>':''}</h3><div class="battle-board-row">${opponent.board.map(c=>creature(c,false)).join('')}</div></div>
      <div class="battle-center"><span>${myTurn?'Ваш ход':'Ход соперника'}</span><b>${mine.mana}/${mine.max_mana} маны</b><span>Ход ${state.turn_number}</span></div>
      <div class="battle-player"><h3>${esc(mine.nickname)} · <span class="health-stat">♥ ${mine.health}</span></h3><div class="battle-board-row">${mine.board.map(c=>creature(c,true)).join('')}</div></div>
      <div class="game-panel hand-panel"><h3>Ваша рука (${mine.hand.length}/10)</h3><div class="hand-row">${mine.hand.map(c=>{const info=cardById(c.card_id);return `<button class="hand-card" data-play="${c.instance_id}" ${!myTurn||mine.mana<(info.cost||0)||winner?'disabled':''}><small>${info.cost??'?'} маны</small><b>${esc(info.name||'Карта')}</b><span>${info.attack??0}/${info.health??0}</span></button>`}).join('')}</div><button class="primary-btn" id="end-turn" ${!myTurn||winner?'disabled':''}>Завершить ход</button></div>
    </div>`;
    $('#back-rooms',root)?.addEventListener('click',()=>{selectedAttacker=null;activeView='rooms';render()});
    root.querySelectorAll('[data-play]').forEach(b=>b.onclick=()=>act('game_play_minion',{p_room_id:room.id,p_instance_id:b.dataset.play}));
    root.querySelectorAll('[data-attack]').forEach(b=>b.onclick=()=>{selectedAttacker=b.dataset.attack;renderMatch()});
    root.querySelectorAll('[data-target]').forEach(b=>b.onclick=()=>{if(!selectedAttacker)return;const target=b.dataset.target;act('game_attack',{p_room_id:room.id,p_attacker_id:selectedAttacker,p_target:target});selectedAttacker=null;});
    $('#end-turn',root).onclick=()=>{selectedAttacker=null;act('game_end_turn',{p_room_id:room.id})};
  }
  async function act(name,args) { try { setBusy(true); match=await call(name,args); render(); } catch(e){showError(e)} finally{setBusy(false)} }
  function render() {
    shell();
    if(pollHandle) clearInterval(pollHandle); pollHandle=null;
    if(activeView==='decks') renderDecks();
    else if(activeView==='rooms') { renderRooms(); if(room?.id) pollHandle=setInterval(async()=>{try{const next=await call('game_get_room',{p_room_id:room.id});if(next.status!==room.status){room=next;render()} }catch{}},2500); }
    else { renderMatch(); if(room?.id) pollHandle=setInterval(async()=>{try{const next=await call('game_get_match',{p_room_id:room.id});match=next;renderMatch();}catch{}},1800); }
  }
  async function init() {
    try { await ensureGuest(); await loadDecks(); render(); }
    catch(e) { root.innerHTML='<div class="game-panel"><h3>Игровой вход не настроен</h3><p class="muted">'+esc(e.message)+'</p></div>'; }
  }
  init();
}
