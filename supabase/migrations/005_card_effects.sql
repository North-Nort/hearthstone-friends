ALTER TABLE public.cards
ADD COLUMN IF NOT EXISTS effects jsonb NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN public.cards.effects IS
'Structured card effects consumed by the game engine. card_text remains player-facing description.';
