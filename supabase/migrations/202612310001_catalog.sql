create extension if not exists pgcrypto;

create table if not exists public.card_classes (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.cards (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  cost integer not null default 0 check (cost >= 0),
  attack integer check (attack is null or attack >= 0),
  health integer check (health is null or health >= 0),
  rarity text not null default 'Обычная',
  card_type text not null default 'Миньон',
  race_school text not null default '',
  class_id uuid references public.card_classes(id) on delete set null,
  card_text text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.card_classes (name)
values ('Нейтральный'), ('Тестовый')
on conflict (name) do nothing;

alter table public.card_classes enable row level security;
alter table public.cards enable row level security;

create policy "Classes are readable by everyone"
on public.card_classes for select using (true);

create policy "Authenticated users manage classes"
on public.card_classes for all to authenticated
using (true) with check (true);

create policy "Cards are readable by everyone"
on public.cards for select using (true);

create policy "Authenticated users manage cards"
on public.cards for all to authenticated
using (true) with check (true);

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists cards_set_updated_at on public.cards;
create trigger cards_set_updated_at
before update on public.cards
for each row execute function public.set_updated_at();