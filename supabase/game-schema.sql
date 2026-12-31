-- TextHearthstone game schema — apply once in Supabase SQL Editor.
-- Game actions are SECURITY DEFINER RPCs so clients cannot edit health, mana,
-- turn ownership, deck contents, or minion stats directly.
create extension if not exists pgcrypto;

create table if not exists public.game_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null check (char_length(nickname) between 1 and 24),
  created_at timestamptz not null default now()
);
create table if not exists public.game_decks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 50),
  card_class text not null default 'Нейтральный',
  created_at timestamptz not null default now()
);
create table if not exists public.game_deck_cards (
  deck_id uuid not null references public.game_decks(id) on delete cascade,
  card_id uuid not null references public.cards(id) on delete restrict,
  quantity integer not null check (quantity between 1 and 30),
  primary key(deck_id,card_id)
);
create table if not exists public.game_rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  host_id uuid not null references auth.users(id),
  guest_id uuid references auth.users(id),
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
drop policy if exists "profile self read" on public.game_profiles;
create policy "profile self read" on public.game_profiles for select to authenticated using(user_id=auth.uid());
drop policy if exists "deck owner read" on public.game_decks;
create policy "deck owner read" on public.game_decks for select to authenticated using(owner_id=auth.uid());
drop policy if exists "deck cards owner read" on public.game_deck_cards;
create policy "deck cards owner read" on public.game_deck_cards for select to authenticated using(exists(select 1 from public.game_decks d where d.id=deck_id and d.owner_id=auth.uid()));
drop policy if exists "room participants read" on public.game_rooms;
grant select on public.game_profiles,public.game_decks,public.game_deck_cards,public.game_rooms to authenticated;

create or replace function public.game_set_nickname(p_nickname text)
returns void language plpgsql security definer set search_path=public,auth as $$
begin
 if auth.uid() is null then raise exception 'Guest session required'; end if;
 insert into game_profiles(user_id,nickname) values(auth.uid(),left(trim(p_nickname),24))
 on conflict(user_id) do update set nickname=excluded.nickname;
end $$;

create or replace function public.game_save_deck(p_deck_id uuid,p_name text,p_class text,p_cards jsonb)
returns uuid language plpgsql security definer set search_path=public,auth as $$
declare v_id uuid; v_total int;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 select coalesce(sum((x->>'quantity')::int),0) into v_total from jsonb_array_elements(p_cards) x;
 if v_total<>30 then raise exception 'Колода должна содержать ровно 30 карт'; end if;
 if exists(select 1 from jsonb_array_elements(p_cards) x where (x->>'quantity')::int not between 1 and 30) then raise exception 'Количество копий должно быть от 1 до 30'; end if;
 if exists(select 1 from jsonb_array_elements(p_cards) x left join cards c on c.id=(x->>'card_id')::uuid where c.id is null or c.card_type<>'Миньон') then raise exception 'В колоде разрешены только существа'; end if;
 if p_deck_id is null then
  insert into game_decks(owner_id,name,card_class) values(auth.uid(),left(trim(p_name),50),p_class) returning id into v_id;
 else
  update game_decks set name=left(trim(p_name),50),card_class=p_class where id=p_deck_id and owner_id=auth.uid() returning id into v_id;
  if v_id is null then raise exception 'Колода не найдена'; end if;
  delete from game_deck_cards where deck_id=v_id;
 end if;
 insert into game_deck_cards(deck_id,card_id,quantity)
 select v_id,(x->>'card_id')::uuid,(x->>'quantity')::int from jsonb_array_elements(p_cards) x;
 return v_id;
end $$;

create or replace function public.game_delete_deck(p_deck_id uuid)
returns void language plpgsql security definer set search_path=public,auth as $$
begin delete from game_decks where id=p_deck_id and owner_id=auth.uid(); end $$;

create or replace function public.game_create_room(p_deck_id uuid)
returns jsonb language plpgsql security definer set search_path=public,auth as $$
declare v_code text; v_room game_rooms;
begin
 if not exists(select 1 from game_decks where id=p_deck_id and owner_id=auth.uid()) then raise exception 'Колода не найдена'; end if;
 loop v_code:=upper(substr(encode(gen_random_bytes(6),'hex'),1,6)); exit when not exists(select 1 from game_rooms where code=v_code and status<>'finished'); end loop;
 insert into game_rooms(code,host_id,host_deck_id) values(v_code,auth.uid(),p_deck_id) returning * into v_room;
 return jsonb_build_object('id',v_room.id,'code',v_room.code,'status',v_room.status,'host_id',v_room.host_id,'guest_id',v_room.guest_id);
end $$;

create or replace function public.game_join_room(p_code text,p_deck_id uuid)
returns jsonb language plpgsql security definer set search_path=public,auth as $$
declare v_room game_rooms; v_state jsonb; v_host jsonb; v_guest jsonb; v_cards jsonb;
begin
 select * into v_room from game_rooms where code=upper(trim(p_code)) and status='waiting' for update;
 if not found then raise exception 'Комната не найдена или уже начат матч'; end if;
 if v_room.host_id=auth.uid() then raise exception 'Нельзя подключиться к собственной комнате'; end if;
 if not exists(select 1 from game_decks where id=p_deck_id and owner_id=auth.uid()) then raise exception 'Колода не найдена'; end if;
 if exists(select 1 from game_rooms where id=v_room.id and guest_id is not null) then raise exception 'Комната заполнена'; end if;
 select jsonb_agg(jsonb_build_object('card_id',dc.card_id,'quantity',dc.quantity,'cost',c.cost,'attack',c.attack,'health',c.health,'name',c.name) order by random())
 into v_cards from game_deck_cards dc join cards c on c.id=dc.card_id where dc.deck_id=v_room.host_deck_id;
 select jsonb_build_object('nickname',nickname,'health',30,'mana',0,'max_mana',0,'deck',coalesce((select jsonb_agg(x.card_id) from (select dc.card_id from game_deck_cards dc cross join lateral generate_series(1,dc.quantity) n where dc.deck_id=v_room.host_deck_id order by random()) x),'[]'::jsonb),'hand','[]'::jsonb,'board','[]'::jsonb,'fatigue',0) into v_host from game_profiles where user_id=v_room.host_id;
 select jsonb_build_object('nickname',nickname,'health',30,'mana',0,'max_mana',0,'deck',coalesce((select jsonb_agg(x.card_id) from (select dc.card_id from game_deck_cards dc cross join lateral generate_series(1,dc.quantity) n where dc.deck_id=p_deck_id order by random()) x),'[]'::jsonb),'hand','[]'::jsonb,'board','[]'::jsonb,'fatigue',0) into v_guest from game_profiles where user_id=auth.uid();
 -- First player starts with 3 cards, second with 4. Both decks are shuffled above.
 v_host:=jsonb_set(v_host,'{hand}',(select coalesce(jsonb_agg(jsonb_build_object('card_id',value,'instance_id',gen_random_uuid()::text)),'[]'::jsonb) from jsonb_array_elements(v_host->'deck') with ordinality where ordinality<=4));
 v_host:=jsonb_set(v_host,'{deck}',(select coalesce(jsonb_agg(value),'[]'::jsonb) from jsonb_array_elements(v_host->'deck') with ordinality where ordinality>4));
 v_host:=jsonb_set(v_host,'{mana}','1'::jsonb); v_host:=jsonb_set(v_host,'{max_mana}','1'::jsonb);
 v_guest:=jsonb_set(v_guest,'{hand}',(select coalesce(jsonb_agg(value),'[]'::jsonb) from jsonb_array_elements(v_guest->'deck') with ordinality where ordinality<=4));
 v_guest:=jsonb_set(v_guest,'{deck}',(select coalesce(jsonb_agg(value),'[]'::jsonb) from jsonb_array_elements(v_guest->'deck') with ordinality where ordinality>4));
 v_state:=jsonb_build_object('players',jsonb_build_object(v_room.host_id::text,v_host,auth.uid()::text,v_guest),'turn_player',v_room.host_id::text,'turn_number',1,'winner',null);
 update game_rooms set guest_id=auth.uid(),guest_deck_id=p_deck_id,status='playing',state=v_state where id=v_room.id returning * into v_room;
 return to_jsonb(v_room);
end $$;

create or replace function public.game_get_room(p_room_id uuid)
returns jsonb language plpgsql security definer set search_path=public,auth as $$
declare r game_rooms;
begin
 select * into r from game_rooms where id=p_room_id and (host_id=auth.uid() or guest_id=auth.uid());
 if not found then raise exception 'Комната не найдена'; end if;
 return jsonb_build_object('id',r.id,'code',r.code,'status',r.status,'host_id',r.host_id,'guest_id',r.guest_id);
end $$;

create or replace function public.game_get_match(p_room_id uuid)
returns jsonb language plpgsql security definer set search_path=public,auth as $$
declare r game_rooms; v_state jsonb; v_opponent text;
begin
 select * into r from game_rooms where id=p_room_id and (host_id=auth.uid() or guest_id=auth.uid());
 if not found then raise exception 'Матч не найден'; end if;
 v_state:=r.state; v_opponent:=case when auth.uid()=r.host_id then r.guest_id::text else r.host_id::text end;
 -- The opponent's hand and deck are private; board and hero stats are public.
 v_state:=jsonb_set(v_state,array['players',v_opponent,'hand'],'[]'::jsonb);
 v_state:=jsonb_set(v_state,array['players',v_opponent,'deck'],'[]'::jsonb);
 return jsonb_build_object('id',r.id,'code',r.code,'state',v_state,'status',r.status);
end $$;

-- RPC validates active player, mana, board capacity, summoning sickness and attack targets.
create or replace function public.game_play_minion(p_room_id uuid,p_instance_id text)
returns jsonb language plpgsql security definer set search_path=public,auth as $$
declare r game_rooms; s jsonb; pid text; p jsonb; h jsonb; item jsonb; cid uuid; c cards; newboard jsonb;
begin
 select * into r from game_rooms where id=p_room_id for update;
 if auth.uid()::text<>r.state->>'turn_player' then raise exception 'Сейчас не ваш ход'; end if;
 s:=r.state; pid:=auth.uid()::text; p:=s->'players'->pid; h:=p->'hand';
 select value into item from jsonb_array_elements(h) where value->>'instance_id'=p_instance_id;
 if item is null then raise exception 'Карта не найдена в руке'; end if;
 cid:=(item->>'card_id')::uuid; select * into c from cards where id=cid;
 if c.card_type<>'Миньон' then raise exception 'Пока можно разыгрывать только существ'; end if;
 if coalesce((p->>'mana')::int,0)<c.cost then raise exception 'Недостаточно маны'; end if;
 if jsonb_array_length(p->'board')>=7 then raise exception 'На столе может быть не более 7 существ'; end if;
 newboard:=coalesce(p->'board','[]'::jsonb)||jsonb_build_array(jsonb_build_object('instance_id',gen_random_uuid()::text,'card_id',cid,'attack',c.attack,'health',c.health,'max_health',c.health,'can_attack',false));
 p:=jsonb_set(p,'{hand}',(select coalesce(jsonb_agg(value),'[]'::jsonb) from jsonb_array_elements(h) where value->>'instance_id'<>p_instance_id));
 p:=jsonb_set(p,'{mana}',to_jsonb((p->>'mana')::int-c.cost)); p:=jsonb_set(p,'{board}',newboard);
 s:=jsonb_set(s,array['players',pid],p); update game_rooms set state=s where id=r.id;
 return jsonb_build_object('id',r.id,'state',s,'status',r.status);
end $$;

create or replace function public.game_attack(p_room_id uuid,p_attacker_id text,p_target text)
returns jsonb language plpgsql security definer set search_path=public,auth as $$
declare r game_rooms; s jsonb; pid text; oid text; p jsonb; o jsonb; a jsonb; t jsonb; ab int; tb int; ah int; th int; i int;
begin
 select * into r from game_rooms where id=p_room_id for update; s:=r.state; pid:=auth.uid()::text;
 if s->>'turn_player'<>pid then raise exception 'Сейчас не ваш ход'; end if;
 oid:=case when pid=r.host_id::text then r.guest_id::text else r.host_id::text end;
 p:=s->'players'->pid; o:=s->'players'->oid;
 select value into a from jsonb_array_elements(p->'board') where value->>'instance_id'=p_attacker_id;
 if a is null or coalesce((a->>'can_attack')::boolean,false)=false then raise exception 'Это существо не может атаковать'; end if;
 ab:=(a->>'attack')::int;
 if p_target='hero' then
  o:=jsonb_set(o,'{health}',to_jsonb((o->>'health')::int-ab));
 else
  select value into t from jsonb_array_elements(o->'board') where value->>'instance_id'=p_target;
  if t is null then raise exception 'Цель не найдена'; end if;
  tb:=(t->>'attack')::int; ah:=(a->>'health')::int; th:=(t->>'health')::int;
  -- Combat damage is simultaneous: both minions deal damage before either is removed.
  a:=jsonb_set(a,'{health}',to_jsonb(ah-tb)); t:=jsonb_set(t,'{health}',to_jsonb(th-ab));
  o:=jsonb_set(o,'{board}',(select coalesce(jsonb_agg(case when value->>'instance_id'=p_target then t else value end) filter(where (case when value->>'instance_id'=p_target then (t->>'health')::int else (value->>'health')::int end)>0),'[]'::jsonb) from jsonb_array_elements(o->'board')));
 end if;
 p:=jsonb_set(p,'{board}',(select coalesce(jsonb_agg(case when value->>'instance_id'=p_attacker_id then jsonb_set(a,'{can_attack}','false'::jsonb) else value end) filter(where (case when value->>'instance_id'=p_attacker_id then (a->>'health')::int else (value->>'health')::int end)>0),'[]'::jsonb) from jsonb_array_elements(p->'board') value));
 s:=jsonb_set(s,array['players',pid],p); s:=jsonb_set(s,array['players',oid],o);
 if (o->>'health')::int<=0 then s:=jsonb_set(s,'{winner}',to_jsonb(pid)); update game_rooms set state=s,status='finished' where id=r.id;
 else update game_rooms set state=s where id=r.id; end if;
 return jsonb_build_object('id',r.id,'state',s,'status',case when s->>'winner' is null then 'playing' else 'finished' end);
end $$;

create or replace function public.game_end_turn(p_room_id uuid)
returns jsonb language plpgsql security definer set search_path=public,auth as $$
declare r game_rooms; s jsonb; pid text; oid text; p jsonb; cardid text; cardjson jsonb; newhand jsonb; newdeck jsonb; nextmana int;
begin
 select * into r from game_rooms where id=p_room_id for update; s:=r.state; pid:=auth.uid()::text;
 if s->>'turn_player'<>pid then raise exception 'Сейчас не ваш ход'; end if;
 oid:=case when pid=r.host_id::text then r.guest_id::text else r.host_id::text end;
 p:=s->'players'->oid; nextmana:=least(10,(p->>'max_mana')::int+1);
 p:=jsonb_set(p,'{max_mana}',to_jsonb(nextmana)); p:=jsonb_set(p,'{mana}',to_jsonb(nextmana));
 p:=jsonb_set(p,'{board}',(select coalesce(jsonb_agg(jsonb_set(value,'{can_attack}','true'::jsonb)),'[]'::jsonb) from jsonb_array_elements(p->'board')));
 newdeck:=p->'deck'; newhand:=p->'hand';
 if jsonb_array_length(newdeck)>0 then
  cardid:=newdeck->>0;
  select jsonb_build_object('card_id',c.id,'instance_id',gen_random_uuid()::text) into cardjson from cards c where c.id=cardid::uuid;
  if jsonb_array_length(newhand)<10 then newhand:=newhand||jsonb_build_array(cardjson); end if;
  newdeck:=coalesce((select jsonb_agg(value) from jsonb_array_elements(newdeck) with ordinality where ordinality>1),'[]'::jsonb);
 else
  p:=jsonb_set(p,'{fatigue}',to_jsonb((p->>'fatigue')::int+1)); p:=jsonb_set(p,'{health}',to_jsonb((p->>'health')::int-(p->>'fatigue')::int));
 end if;
 p:=jsonb_set(p,'{hand}',newhand); p:=jsonb_set(p,'{deck}',newdeck);
 s:=jsonb_set(s,array['players',oid],p); s:=jsonb_set(s,'{turn_player}',to_jsonb(oid)); s:=jsonb_set(s,'{turn_number}',to_jsonb((s->>'turn_number')::int+1));
 if (p->>'health')::int<=0 then s:=jsonb_set(s,'{winner}',to_jsonb(pid)); update game_rooms set state=s,status='finished' where id=r.id;
 else update game_rooms set state=s where id=r.id; end if;
 return jsonb_build_object('id',r.id,'state',s,'status',case when s->>'winner' is null then 'playing' else 'finished' end);
end $$;

grant execute on all functions in schema public to authenticated;

-- Remove default PUBLIC execution grants, then allow authenticated guest sessions only.
revoke all on function public.game_set_nickname(text) from public, anon;
revoke all on function public.game_save_deck(uuid,text,text,jsonb) from public, anon;
revoke all on function public.game_delete_deck(uuid) from public, anon;
revoke all on function public.game_create_room(uuid) from public, anon;
revoke all on function public.game_join_room(text,uuid) from public, anon;
revoke all on function public.game_get_room(uuid) from public, anon;
revoke all on function public.game_get_match(uuid) from public, anon;
revoke all on function public.game_play_minion(uuid,text) from public, anon;
revoke all on function public.game_attack(uuid,text,text) from public, anon;
revoke all on function public.game_end_turn(uuid) from public, anon;
grant execute on all functions in schema public to authenticated;
