-- Онлайн-комнаты для игры вдвоём (без регистрации, как в текущей версии сайта)
create table if not exists public.game_rooms (
  id uuid primary key default gen_random_uuid(),
  room_code text not null unique,
  player1_id text not null,
  player2_id text,
  player1_name text not null default 'Игрок 1',
  player2_name text,
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'finished')),
  game_state jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.game_rooms enable row level security;

drop policy if exists "game_rooms_public_select" on public.game_rooms;
create policy "game_rooms_public_select" on public.game_rooms
  for select to anon, authenticated using (true);

drop policy if exists "game_rooms_public_insert" on public.game_rooms;
create policy "game_rooms_public_insert" on public.game_rooms
  for insert to anon, authenticated with check (true);

drop policy if exists "game_rooms_public_update" on public.game_rooms;
create policy "game_rooms_public_update" on public.game_rooms
  for update to anon, authenticated using (true) with check (true);

drop policy if exists "game_rooms_public_delete" on public.game_rooms;
create policy "game_rooms_public_delete" on public.game_rooms
  for delete to anon, authenticated using (true);

grant select, insert, update, delete on public.game_rooms to anon, authenticated;

-- Добавляем таблицу в Realtime, если она ещё не добавлена.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'game_rooms'
  ) then
    alter publication supabase_realtime add table public.game_rooms;
  end if;
end $$;
