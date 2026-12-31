CREATE TABLE IF NOT EXISTS public.class_assets (
  id text PRIMARY KEY,
  class_name text NOT NULL DEFAULT 'Самый обычный класс',
  portrait_path text,
  hero_power_path text,
  hero_power_name text NOT NULL DEFAULT 'Сила героя',
  hero_power_text text NOT NULL DEFAULT 'Наносит 2 урона герою противника',
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.class_assets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read class assets" ON public.class_assets;
CREATE POLICY "Public can read class assets"
  ON public.class_assets FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Public can insert class assets" ON public.class_assets;
CREATE POLICY "Public can insert class assets"
  ON public.class_assets FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "Public can update class assets" ON public.class_assets;
CREATE POLICY "Public can update class assets"
  ON public.class_assets FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE ON public.class_assets TO anon, authenticated;
