-- ВНИМАНИЕ: публичный доступ на чтение, создание, изменение и удаление карт.
-- Любой посетитель сайта сможет менять и удалять любые карты.
ALTER TABLE public.cards ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cards_read_all" ON public.cards;
DROP POLICY IF EXISTS "cards_insert_own" ON public.cards;
DROP POLICY IF EXISTS "cards_update_own" ON public.cards;
DROP POLICY IF EXISTS "cards_delete_own" ON public.cards;
DROP POLICY IF EXISTS "cards_public_read" ON public.cards;
DROP POLICY IF EXISTS "cards_public_insert" ON public.cards;
DROP POLICY IF EXISTS "cards_public_update" ON public.cards;
DROP POLICY IF EXISTS "cards_public_delete" ON public.cards;

CREATE POLICY "cards_public_read"
ON public.cards FOR SELECT TO anon, authenticated
USING (true);

CREATE POLICY "cards_public_insert"
ON public.cards FOR INSERT TO anon, authenticated
WITH CHECK (true);

CREATE POLICY "cards_public_update"
ON public.cards FOR UPDATE TO anon, authenticated
USING (true) WITH CHECK (true);

CREATE POLICY "cards_public_delete"
ON public.cards FOR DELETE TO anon, authenticated
USING (true);

-- Публичное хранилище иллюстраций: любой посетитель может загружать и удалять файлы.
DROP POLICY IF EXISTS "card_art_upload_own_folder" ON storage.objects;
DROP POLICY IF EXISTS "card_art_delete_own_folder" ON storage.objects;
DROP POLICY IF EXISTS "card_art_public_upload" ON storage.objects;
DROP POLICY IF EXISTS "card_art_public_delete" ON storage.objects;

CREATE POLICY "card_art_public_upload"
ON storage.objects FOR INSERT TO anon, authenticated
WITH CHECK (bucket_id = 'card-art');

CREATE POLICY "card_art_public_delete"
ON storage.objects FOR DELETE TO anon, authenticated
USING (bucket_id = 'card-art');
