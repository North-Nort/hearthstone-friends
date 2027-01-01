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
  art_url text,
  created_at timestamptz not null default now()
);

-- Структурированная настройка эффектов существ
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
  hero_power jsonb not null default '{"name":"Призыв Олимпа","cost":2}'::jsonb,
  gods jsonb not null default '[{"id":"zeus","name":"Зевс","effect":"damage","amount":1,"growth":"amount","growthAmount":1},{"id":"poseidon","name":"Посейдон","effect":"heal","amount":2,"growth":"amount","growthAmount":2},{"id":"ares","name":"Арес","effect":"attack","amount":2,"growth":"amount","growthAmount":1},{"id":"artemis","name":"Артемида","effect":"armor","amount":2,"growth":"amount","growthAmount":1},{"id":"hera","name":"Гера","effect":"draw","amount":1,"growth":"none","growthAmount":0},{"id":"dionysus","name":"Дионис","effect":"debuff","amount":1,"growth":"amount","growthAmount":1},{"id":"aphrodite","name":"Афродита","effect":"trade","amount":1,"growth":"none","growthAmount":0},{"id":"athena","name":"Афина","effect":"shield","amount":1,"growth":"targets","growthAmount":1},{"id":"demeter","name":"Деметра","effect":"freeze","amount":1,"growth":"targets","growthAmount":1},{"id":"chaos","name":"Хаос","effect":"chaos","amount":2,"growth":"none","growthAmount":0}]'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.card_classes add column if not exists hero_power jsonb not null default '{"name":"Призыв Олимпа","cost":2}'::jsonb;
alter table public.card_classes add column if not exists gods jsonb not null default '[{"id":"zeus","name":"Зевс","effect":"damage","amount":1,"growth":"amount","growthAmount":1},{"id":"poseidon","name":"Посейдон","effect":"heal","amount":2,"growth":"amount","growthAmount":2},{"id":"ares","name":"Арес","effect":"attack","amount":2,"growth":"amount","growthAmount":1},{"id":"artemis","name":"Артемида","effect":"armor","amount":2,"growth":"amount","growthAmount":1},{"id":"hera","name":"Гера","effect":"draw","amount":1,"growth":"none","growthAmount":0},{"id":"dionysus","name":"Дионис","effect":"debuff","amount":1,"growth":"amount","growthAmount":1},{"id":"aphrodite","name":"Афродита","effect":"trade","amount":1,"growth":"none","growthAmount":0},{"id":"athena","name":"Афина","effect":"shield","amount":1,"growth":"targets","growthAmount":1},{"id":"demeter","name":"Деметра","effect":"freeze","amount":1,"growth":"targets","growthAmount":1},{"id":"chaos","name":"Хаос","effect":"chaos","amount":2,"growth":"none","growthAmount":0}]'::jsonb;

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

update public.card_classes set hero_power=coalesce(hero_power,'{"name":"Призыв Олимпа","cost":2}'::jsonb),gods=coalesce(gods,'[{"id":"zeus","name":"Зевс","effect":"damage","amount":1,"growth":"amount","growthAmount":1},{"id":"poseidon","name":"Посейдон","effect":"heal","amount":2,"growth":"amount","growthAmount":2},{"id":"ares","name":"Арес","effect":"attack","amount":2,"growth":"amount","growthAmount":1},{"id":"artemis","name":"Артемида","effect":"armor","amount":2,"growth":"amount","growthAmount":1},{"id":"hera","name":"Гера","effect":"draw","amount":1,"growth":"none","growthAmount":0},{"id":"dionysus","name":"Дионис","effect":"debuff","amount":1,"growth":"amount","growthAmount":1},{"id":"aphrodite","name":"Афродита","effect":"trade","amount":1,"growth":"none","growthAmount":0},{"id":"athena","name":"Афина","effect":"shield","amount":1,"growth":"targets","growthAmount":1},{"id":"demeter","name":"Деметра","effect":"freeze","amount":1,"growth":"targets","growthAmount":1},{"id":"chaos","name":"Хаос","effect":"chaos","amount":2,"growth":"none","growthAmount":0}]'::jsonb) where name <> 'Нейтральный';
