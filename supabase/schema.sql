-- TextHearthstone: shared public card library
create extension if not exists pgcrypto;

create table if not exists public.cards (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  cost integer not null default 0 check (cost >= 0),
  attack integer null check (attack is null or attack >= 0),
  health integer null check (health is null or health >= 0),
  description text not null default '',
  card_type text not null default 'Миньон',
  school_race text not null default '',
  card_class text not null default 'Нейтральный',
  created_at timestamptz not null default now()
);

create table if not exists public.card_classes (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

insert into public.card_classes(name) values ('Нейтральный'),('Воин')
on conflict (name) do nothing;

alter table public.cards enable row level security;
alter table public.card_classes enable row level security;

-- Open editing is intentional: anyone with the public app key can read/write.
create policy "Anyone can read cards" on public.cards for select to anon, authenticated using (true);
create policy "Anyone can add cards" on public.cards for insert to anon, authenticated with check (true);
create policy "Anyone can edit cards" on public.cards for update to anon, authenticated using (true) with check (true);
create policy "Anyone can delete cards" on public.cards for delete to anon, authenticated using (true);

create policy "Anyone can read classes" on public.card_classes for select to anon, authenticated using (true);
create policy "Anyone can add classes" on public.card_classes for insert to anon, authenticated with check (true);
create policy "Anyone can delete classes" on public.card_classes for delete to anon, authenticated using (true);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.cards to anon, authenticated;
grant select, insert, delete on public.card_classes to anon, authenticated;
