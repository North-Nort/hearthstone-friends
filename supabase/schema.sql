-- TEXTHEARTHSTONE — полная схема с нуля
-- Вставь целиком в Supabase → SQL Editor → New query → Run.
-- Создаёт общую публичную базу карт, классы и хранилище изображений.

create extension if not exists pgcrypto;

-- Таблица карт
create table public.cards (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  cost integer not null default 0 check (cost >= 0),
  attack integer check (attack is null or attack >= 0),
  health integer check (health is null or health >= 0),
  description text not null default '',
  card_type text not null default 'Миньон',
  school_race text not null default '',
  card_class text not null default 'Нейтральный',
  rarity text not null default 'Обычная',
  art_url text,
  created_at timestamptz not null default now()
);

-- Редкость карты для фильтров эффектов.
alter table public.cards add column if not exists rarity text not null default 'Обычная';

-- Служебные карты-токены.\nalter table public.cards add column if not exists is_token boolean not null default false;\n\n-- Структурированная настройка эффектов существ
alter table public.cards add column if not exists effect jsonb;
-- Свойство обмена карты (Tradeable)
alter table public.cards add column if not exists tradeable boolean not null default false;
-- Ключевые слова миньона: tradeable, divine_shield, rush, taunt, stealth.
alter table public.cards add column if not exists keywords jsonb not null default '[]'::jsonb;
update public.cards set keywords = keywords || '["tradeable"]'::jsonb where tradeable = true and not (keywords ? 'tradeable');

-- Пользовательские классы с портретом и изображением способности
create table public.card_classes (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  portrait_url text,
  ability_url text,
  created_at timestamptz not null default now()
);

alter table public.card_classes add column if not exists personal_mechanic jsonb;
alter table public.card_classes add column if not exists hero_power_name text not null default 'Зов богов';
alter table public.card_classes add column if not exists hero_power_cost integer not null default 2;
alter table public.card_classes add column if not exists hero_power_effect jsonb;


-- Базовые классы
insert into public.card_classes (name)
values ('Нейтральный'), ('Воин')
on conflict (name) do nothing;

-- Открытый доступ: любой посетитель сайта может читать, добавлять,
-- изменять и удалять карты и классы. Это намеренно публичная база.
alter table public.cards enable row level security;
alter table public.card_classes enable row level security;

create policy "Public read cards" on public.cards for select to anon, authenticated using (true);
create policy "Public insert cards" on public.cards for insert to anon, authenticated with check (true);
create policy "Public update cards" on public.cards for update to anon, authenticated using (true) with check (true);
create policy "Public delete cards" on public.cards for delete to anon, authenticated using (true);

create policy "Public read classes" on public.card_classes for select to anon, authenticated using (true);
create policy "Public insert classes" on public.card_classes for insert to anon, authenticated with check (true);
create policy "Public update classes" on public.card_classes for update to anon, authenticated using (true) with check (true);
create policy "Public delete classes" on public.card_classes for delete to anon, authenticated using (true);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.cards to anon, authenticated;
grant select, insert, update, delete on public.card_classes to anon, authenticated;

-- Публичное хранилище для артов карт, портретов и абилок классов
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('card-assets', 'card-assets', true, 8388608, array['image/png','image/jpeg','image/webp','image/gif'])
on conflict (id) do update set public = true, file_size_limit = 8388608,
  allowed_mime_types = array['image/png','image/jpeg','image/webp','image/gif'];

-- Все посетители могут смотреть и загружать изображения, а также заменять/удалять их.
create policy "Public view card assets" on storage.objects
for select to anon, authenticated using (bucket_id = 'card-assets');

create policy "Public upload card assets" on storage.objects
for insert to anon, authenticated with check (bucket_id = 'card-assets');

create policy "Public update card assets" on storage.objects
for update to anon, authenticated using (bucket_id = 'card-assets') with check (bucket_id = 'card-assets');

create policy "Public delete card assets" on storage.objects
for delete to anon, authenticated using (bucket_id = 'card-assets');


-- Личная механика необязательна и назначается только отдельным классам.
