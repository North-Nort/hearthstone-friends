-- TextHearthstone game backend
-- Run once in Supabase SQL Editor after schema.sql.
-- Guest players use Supabase Anonymous Auth; no email or password is requested.
-- All authoritative game state changes happen in these SECURITY DEFINER RPCs.

create extension if not exists pgcrypto;

create table if not exists public.game_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null default 'Игрок',
  updated_at timestamptz not null default now()
);

create table if not exists public.game_decks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null default 'Новая колода',
  card_class text not null default 'Нейтральный',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.game_deck_cards (
  deck_id uuid not null references public.game_decks(id) on delete cascade,
  card_id uuid not null references public.cards(id) on delete restrict,
  quantity integer not null check (quantity between 1 and 30),
  primary key (deck_id, card_id)
);

create table if not exists public.game_rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  host_id uuid not null references auth.users(id) on delete cascade,
  guest_id uuid references auth.users(id) on delete set null,
  host_deck_id uuid not null references public.game_decks(id),
  guest_deck_id uuid references public.game_decks(id),
  status text not null default 'waiting' check (status in ('waiting','playing','finished')),
  state jsonb,
  created_at timestamptz not null default now()
);

alter table public.game_profiles enable row level security;
alter table public.game_decks enable row level security;
alter table public.game_deck_cards enable row level security;
alter table public.game_rooms enable row level security;

drop policy if exists "Players read own profile" on public.game_profiles;
create policy "Players read own profile" on public.game_profiles for select to authenticated using (user_id = auth.uid());
drop policy if exists "Players read own decks" on public.game_decks;
create policy "Players read own decks" on public.game_decks for select to authenticated using (owner_id = auth.uid());
drop policy if exists "Players read own deck cards" on public.game_deck_cards;
create policy "Players read own deck cards" on public.game_deck_cards for select to authenticated using (
  exists (select 1 from public.game_decks d where d.id = deck_id and d.owner_id = auth.uid())
);
drop policy if exists "Players read their rooms" on public.game_rooms;
create policy "Players read their rooms" on public.game_rooms for select to authenticated using (host_id = auth.uid() or guest_id = auth.uid());

grant select on public.game_profiles, public.game_decks, public.game_deck_cards, public.game_rooms to authenticated;

create or replace function public.game_draw_player(p_player jsonb)
returns jsonb language plpgsql immutable as $$
declare
  v_deck jsonb := coalesce(p_player->'deck','[]'::jsonb);
  v_hand jsonb := coalesce(p_player->'hand','[]'::jsonb);
  v_card jsonb;
begin
  if jsonb_array_length(v_deck) = 0 then
    return jsonb_set(jsonb_set(jsonb_set(p_player,'{fatigue}',to_jsonb(coalesce((p_player->>'fatigue')::integer,0)+1)),'{health}',to_jsonb((p_player->>'health')::integer-(coalesce((p_player->>'fatigue')::integer,0)+1))),'{deck}',v_deck);
  end if;
  v_card := v_deck->0;
  v_deck := v_deck - 0;
  if jsonb_array_length(v_hand) < 10 then
    v_hand := v_hand || jsonb_build_array(jsonb_build_object('instance_id',gen_random_uuid(),'card_id',v_card));
  end if;
  return jsonb_set(jsonb_set(p_player,'{deck}',v_deck),'{hand}',v_hand);
end $$;

create or replace function public.game_set_nickname(p_nickname text)
returns jsonb language plpgsql security definer set search_path = public, auth as $$
declare v_name text := left(trim(coalesce(p_nickname,'')),24);
begin
  if auth.uid() is null then raise exception 'Требуется гостевой вход.'; end if;
  if v_name = '' then v_name := 'Игрок'; end if;
  insert into game_profiles(user_id,nickname) values(auth.uid(),v_name)
  on conflict(user_id) do update set nickname=excluded.nickname, updated_at=now();
  return jsonb_build_object('nickname',v_name);
end $$;

create or replace function public.game_save_deck(p_deck_id uuid, p_name text, p_class text, p_cards jsonb)
returns jsonb language plpgsql security definer set search_path = public, auth as $$
declare
  v_id uuid := p_deck_id;
  v_total integer;
  v_item jsonb;
begin
  if auth.uid() is null then raise exception 'Требуется гостевой вход.'; end if;
  if jsonb_typeof(p_cards) <> 'array' then raise exception 'Некорректный список карт.'; end if;
  select coalesce(sum((x->>'quantity')::integer),0) into v_total from jsonb_array_elements(p_cards) x;
  if v_total <> 30 then raise exception 'В колоде должно быть ровно 30 карт.'; end if;
  for v_item in select * from jsonb_array_elements(p_cards) loop
    if (v_item->>'quantity')::integer not between 1 and 30 then raise exception 'Количество копий должно быть от 1 до 30.'; end if;
    if not exists (select 1 from cards c where c.id=(v_item->>'card_id')::uuid and coalesce(c.card_type,'Миньон')='Миньон' and c.health is not null and c.attack is not null) then
      raise exception 'В тестовую колоду можно добавлять только существ с атакой и здоровьем.';
    end if;
  end loop;
  if v_id is null then
    insert into game_decks(owner_id,name,card_class) values(auth.uid(),left(coalesce(nullif(trim(p_name),''),'Без названия'),50),coalesce(nullif(p_class,''),'Нейтральный')) returning id into v_id;
  else
    update game_decks set name=left(coalesce(nullif(trim(p_name),''),'Без названия'),50),card_class=coalesce(nullif(p_class,''),'Нейтральный'),updated_at=now()
    where id=v_id and owner_id=auth.uid();
    if not found then raise exception 'Колода не найдена или принадлежит другому игроку.'; end if;
    delete from game_deck_cards where deck_id=v_id;
  end if;
  insert into game_deck_cards(deck_id,card_id,quantity)
  select v_id,(x->>'card_id')::uuid,(x->>'quantity')::integer from jsonb_array_elements(p_cards) x;
  return jsonb_build_object('id',v_id);
end $$;

create or replace function public.game_delete_deck(p_deck_id uuid)
returns jsonb language plpgsql security definer set search_path = public, auth as $$
begin
  delete from game_decks where id=p_deck_id and owner_id=auth.uid();
  if not found then raise exception 'Колода не найдена.'; end if;
  return jsonb_build_object('ok',true);
end $$;

create or replace function public.game_create_room(p_deck_id uuid)
returns jsonb language plpgsql security definer set search_path = public, auth as $$
declare v_code text; v_id uuid;
begin
  if not exists(select 1 from game_decks where id=p_deck_id and owner_id=auth.uid()) then raise exception 'Выбери свою колоду.'; end if;
  loop
    v_code := upper(substr(encode(gen_random_bytes(5),'hex'),1,6));
    exit when not exists(select 1 from game_rooms where code=v_code and status <> 'finished');
  end loop;
  insert into game_rooms(code,host_id,host_deck_id) values(v_code,auth.uid(),p_deck_id) returning id into v_id;
  return jsonb_build_object('id',v_id,'code',v_code,'status','waiting');
end $$;

create or replace function public.game_join_room(p_code text, p_deck_id uuid)
returns jsonb language plpgsql security definer set search_path = public, auth as $$
declare
  r game_rooms%rowtype;
  v_host_cards jsonb;
  v_guest_cards jsonb;
  v_host_name text;
  v_guest_name text;
  v_players jsonb;
  v_state jsonb;
  v_item record;
  v_player jsonb;
begin
  if not exists(select 1 from game_decks where id=p_deck_id and owner_id=auth.uid()) then raise exception 'Выбери свою колоду.'; end if;
  select * into r from game_rooms where code=upper(trim(p_code)) for update;
  if not found or r.status <> 'waiting' then raise exception 'Комната не найдена или матч уже начался.'; end if;
  if r.host_id=auth.uid() then raise exception 'Нельзя подключиться к собственной комнате.'; end if;

  select coalesce(jsonb_agg(card_id order by random()),'[]'::jsonb) into v_host_cards
  from (select dc.card_id from game_deck_cards dc cross join lateral generate_series(1,dc.quantity) as copies(n) where dc.deck_id=r.host_deck_id) q;
  select coalesce(jsonb_agg(card_id order by random()),'[]'::jsonb) into v_guest_cards
  from (select dc.card_id from game_deck_cards dc cross join lateral generate_series(1,dc.quantity) as copies(n) where dc.deck_id=p_deck_id) q;
  select nickname into v_host_name from game_profiles where user_id=r.host_id;
  select nickname into v_guest_name from game_profiles where user_id=auth.uid();

  v_player := jsonb_build_object('nickname',coalesce(v_host_name,'Игрок'),'health',30,'mana',1,'max_mana',1,'deck',v_host_cards,'hand','[]'::jsonb,'board','[]'::jsonb);
  for v_item in select value from jsonb_array_elements(v_host_cards) with ordinality as a(value,n) where n<=3 loop
    v_player := public.game_draw_player(v_player);
  end loop;
  -- The starting player receives the normal first-turn draw after the opening hand.
  v_player := public.game_draw_player(v_player);
  v_players := jsonb_build_object(r.host_id::text,v_player);

  v_player := jsonb_build_object('nickname',coalesce(v_guest_name,'Игрок'),'health',30,'mana',0,'max_mana',0,'deck',v_guest_cards,'hand','[]'::jsonb,'board','[]'::jsonb);
  for v_item in select value from jsonb_array_elements(v_guest_cards) with ordinality as a(value,n) where n<=4 loop
    v_player := public.game_draw_player(v_player);
  end loop;
  v_players := v_players || jsonb_build_object(auth.uid()::text,v_player);
  v_state := jsonb_build_object('players',v_players,'turn_player',r.host_id::text,'turn_number',1,'winner',null);
  update game_rooms set guest_id=auth.uid(),guest_deck_id=p_deck_id,status='playing',state=v_state where id=r.id;
  return jsonb_build_object('id',r.id,'code',r.code,'status','playing');
end $$;

create or replace function public.game_get_room(p_room_id uuid)
returns jsonb language plpgsql security definer set search_path = public, auth as $$
declare r game_rooms%rowtype;
begin
  select * into r from game_rooms where id=p_room_id and (host_id=auth.uid() or guest_id=auth.uid());
  if not found then raise exception 'Комната не найдена.'; end if;
  return jsonb_build_object('id',r.id,'code',r.code,'status',r.status,'state',r.state);
end $$;

create or replace function public.game_get_match(p_room_id uuid)
returns jsonb language plpgsql security definer set search_path = public, auth as $$
declare r game_rooms%rowtype;
begin
  select * into r from game_rooms where id=p_room_id and (host_id=auth.uid() or guest_id=auth.uid());
  if not found or r.status not in ('playing','finished') then raise exception 'Матч недоступен.'; end if;
  return jsonb_build_object('room_id',r.id,'code',r.code,'status',r.status,'state',r.state);
end $$;

create or replace function public.game_play_minion(p_room_id uuid, p_instance_id uuid)
returns jsonb language plpgsql security definer set search_path = public, auth as $$
declare r game_rooms%rowtype; s jsonb; ps jsonb; me jsonb; hand jsonb; chosen jsonb; info cards%rowtype; board jsonb;
begin
  select * into r from game_rooms where id=p_room_id and (host_id=auth.uid() or guest_id=auth.uid()) for update;
  if not found or r.status <> 'playing' then raise exception 'Матч недоступен.'; end if;
  s:=r.state; if s->>'turn_player' <> auth.uid()::text then raise exception 'Сейчас не ваш ход.'; end if;
  ps:=s->'players'; me:=ps->auth.uid()::text; hand:=me->'hand';
  select value into chosen from jsonb_array_elements(hand) where value->>'instance_id'=p_instance_id::text;
  if chosen is null then raise exception 'Карта не найдена в руке.'; end if;
  select * into info from cards where id=(chosen->>'card_id')::uuid;
  if info.card_type <> 'Миньон' or info.attack is null or info.health is null then raise exception 'Эту карту пока нельзя разыграть.'; end if;
  if info.cost > (me->>'mana')::integer then raise exception 'Недостаточно маны.'; end if;
  board:=me->'board'; if jsonb_array_length(board)>=7 then raise exception 'На поле может быть не более 7 существ.'; end if;
  hand:=(select coalesce(jsonb_agg(value),'[]'::jsonb) from jsonb_array_elements(hand) where value->>'instance_id'<>p_instance_id::text);
  board:=board||jsonb_build_array(jsonb_build_object('instance_id',gen_random_uuid(),'card_id',info.id,'attack',info.attack,'health',info.health,'max_health',info.health,'can_attack',false));
  me:=jsonb_set(jsonb_set(jsonb_set(me,'{hand}',hand),'{board}',board),'{mana}',to_jsonb((me->>'mana')::integer-info.cost));
  ps:=jsonb_set(ps,array[auth.uid()::text],me); s:=jsonb_set(s,'{players}',ps);
  update game_rooms set state=s where id=r.id;
  return jsonb_build_object('room_id',r.id,'state',s);
end $$;

create or replace function public.game_attack(p_room_id uuid, p_attacker_id uuid, p_target text)
returns jsonb language plpgsql security definer set search_path = public, auth as $$
declare
  r game_rooms%rowtype; s jsonb; ps jsonb; me jsonb; opp_id text; opp jsonb;
  attacker jsonb; defender jsonb; atk integer; retaliation integer; target_health integer;
  my_board jsonb; opp_board jsonb; target_is_hero boolean := lower(p_target)='hero';
begin
  select * into r from game_rooms where id=p_room_id and (host_id=auth.uid() or guest_id=auth.uid()) for update;
  if not found or r.status <> 'playing' then raise exception 'Матч недоступен.'; end if;
  s:=r.state; if s->>'turn_player' <> auth.uid()::text then raise exception 'Сейчас не ваш ход.'; end if;
  ps:=s->'players'; me:=ps->auth.uid()::text;
  select key into opp_id from jsonb_each(ps) where key<>auth.uid()::text;
  opp:=ps->opp_id; my_board:=me->'board'; opp_board:=opp->'board';
  select value into attacker from jsonb_array_elements(my_board) where value->>'instance_id'=p_attacker_id::text;
  if attacker is null or not coalesce((attacker->>'can_attack')::boolean,false) then raise exception 'Это существо не может атаковать.'; end if;
  atk:=(attacker->>'attack')::integer;
  if target_is_hero then
    opp:=jsonb_set(opp,'{health}',to_jsonb((opp->>'health')::integer-atk));
  else
    select value into defender from jsonb_array_elements(opp_board) where value->>'instance_id'=p_target;
    if defender is null then raise exception 'Цель атаки не найдена.'; end if;
    retaliation:=(defender->>'attack')::integer;
    target_health:=(defender->>'health')::integer-atk;
    opp_board:=(select coalesce(jsonb_agg(case when value->>'instance_id'=p_target then jsonb_set(value,'{health}',to_jsonb(target_health)) else value end order by ordinality),'[]'::jsonb) from jsonb_array_elements(opp_board) with ordinality);
    opp_board:=(select coalesce(jsonb_agg(value order by ordinality),'[]'::jsonb) from jsonb_array_elements(opp_board) with ordinality where (value->>'health')::integer>0);
    opp:=jsonb_set(opp,'{board}',opp_board);
  end if;
  my_board:=(select coalesce(jsonb_agg(case when value->>'instance_id'=p_attacker_id::text then jsonb_set(jsonb_set(value,'{can_attack}','false'::jsonb),'{health}',to_jsonb((value->>'health')::integer-coalesce(retaliation,0))) else value end order by ordinality),'[]'::jsonb) from jsonb_array_elements(my_board) with ordinality);
  my_board:=(select coalesce(jsonb_agg(value order by ordinality),'[]'::jsonb) from jsonb_array_elements(my_board) with ordinality where (value->>'health')::integer>0);
  me:=jsonb_set(me,'{board}',my_board);
  ps:=jsonb_set(jsonb_set(ps,array[auth.uid()::text],me),array[opp_id],opp);
  s:=jsonb_set(s,'{players}',ps);
  if (me->>'health')::integer<=0 and (opp->>'health')::integer<=0 then s:=jsonb_set(s,'{winner}','"draw"'::jsonb);
  elsif (opp->>'health')::integer<=0 then s:=jsonb_set(s,'{winner}',to_jsonb(auth.uid()::text));
  elsif (me->>'health')::integer<=0 then s:=jsonb_set(s,'{winner}',to_jsonb(opp_id)); end if;
  if s->'winner' <> 'null'::jsonb then update game_rooms set state=s,status='finished' where id=r.id;
  else update game_rooms set state=s where id=r.id; end if;
  return jsonb_build_object('room_id',r.id,'state',s,'status',case when s->'winner'<>'null'::jsonb then 'finished' else 'playing' end);
end $$;

create or replace function public.game_end_turn(p_room_id uuid)
returns jsonb language plpgsql security definer set search_path = public, auth as $$
declare r game_rooms%rowtype; s jsonb; ps jsonb; next_id text; next_player jsonb; next_mana integer; board jsonb;
begin
  select * into r from game_rooms where id=p_room_id and (host_id=auth.uid() or guest_id=auth.uid()) for update;
  if not found or r.status <> 'playing' then raise exception 'Матч недоступен.'; end if;
  s:=r.state; if s->>'turn_player' <> auth.uid()::text then raise exception 'Сейчас не ваш ход.'; end if;
  ps:=s->'players'; select key into next_id from jsonb_each(ps) where key<>auth.uid()::text;
  next_player:=ps->next_id;
  next_mana:=least(10,(next_player->>'max_mana')::integer+1);
  board:=(select coalesce(jsonb_agg(jsonb_set(value,'{can_attack}','true'::jsonb) order by ordinality),'[]'::jsonb) from jsonb_array_elements(next_player->'board') with ordinality);
  next_player:=jsonb_set(jsonb_set(jsonb_set(next_player,'{max_mana}',to_jsonb(next_mana)),'{mana}',to_jsonb(next_mana)),'{board}',board);
  next_player:=public.game_draw_player(next_player);
  ps:=jsonb_set(ps,array[next_id],next_player);
  s:=jsonb_set(jsonb_set(jsonb_set(s,'{players}',ps),'{turn_player}',to_jsonb(next_id)),'{turn_number}',to_jsonb((s->>'turn_number')::integer+1));
  update game_rooms set state=s where id=r.id;
  return jsonb_build_object('room_id',r.id,'state',s,'status','playing');
end $$;

grant execute on function public.game_set_nickname(text) to authenticated;
grant execute on function public.game_save_deck(uuid,text,text,jsonb) to authenticated;
grant execute on function public.game_delete_deck(uuid) to authenticated;
grant execute on function public.game_create_room(uuid) to authenticated;
grant execute on function public.game_join_room(text,uuid) to authenticated;
grant execute on function public.game_get_room(uuid) to authenticated;
grant execute on function public.game_get_match(uuid) to authenticated;
grant execute on function public.game_play_minion(uuid,uuid) to authenticated;
grant execute on function public.game_attack(uuid,uuid,text) to authenticated;
grant execute on function public.game_end_turn(uuid) to authenticated;
