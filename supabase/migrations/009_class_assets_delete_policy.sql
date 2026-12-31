-- Allow the class manager to remove a class after its cards are reassigned.
DROP POLICY IF EXISTS "Public can delete class assets" ON public.class_assets;
CREATE POLICY "Public can delete class assets"
  ON public.class_assets FOR DELETE
  TO anon, authenticated
  USING (true);

GRANT DELETE ON public.class_assets TO anon, authenticated;
