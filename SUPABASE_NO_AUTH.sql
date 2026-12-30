-- ВРЕМЕННЫЙ РЕЖИМ БЕЗ АККАУНТОВ.
-- ВНИМАНИЕ: любой посетитель сайта сможет читать, добавлять,
-- изменять и удалять карты, а также загружать/удалять изображения.

-- Анонимные записи не имеют auth.uid(), поэтому поле должно допускать NULL.
alter table public.cards alter column created_by drop not null;

alter table public.cards enable row level security;

drop policy if exists "cards_anon_insert" on public.cards;
create policy "cards_anon_insert"
on public.cards for insert to anon
with check (true);

drop policy if exists "cards_anon_update" on public.cards;
create policy "cards_anon_update"
on public.cards for update to anon
using (true) with check (true);

drop policy if exists "cards_anon_delete" on public.cards;
create policy "cards_anon_delete"
on public.cards for delete to anon
using (true);

-- Чтение у вас уже открыто прежним SQL. На всякий случай добавим
-- отдельную политику с новым именем.
drop policy if exists "cards_anon_select" on public.cards;
create policy "cards_anon_select"
on public.cards for select to anon
using (true);

-- Доступ к файлам в публичном bucket card-images.
drop policy if exists "card_images_anon_insert" on storage.objects;
create policy "card_images_anon_insert"
on storage.objects for insert to anon
with check (bucket_id = 'card-images');

drop policy if exists "card_images_anon_update" on storage.objects;
create policy "card_images_anon_update"
on storage.objects for update to anon
using (bucket_id = 'card-images')
with check (bucket_id = 'card-images');

drop policy if exists "card_images_anon_delete" on storage.objects;
create policy "card_images_anon_delete"
on storage.objects for delete to anon
using (bucket_id = 'card-images');

-- Bucket должен быть публичным, чтобы браузер мог показывать изображения.
update storage.buckets
set public = true
where id = 'card-images';