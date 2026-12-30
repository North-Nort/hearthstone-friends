ALTER TABLE public.cards
ADD COLUMN IF NOT EXISTS keywords jsonb NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN public.cards.keywords IS
'Built-in gameplay keywords: divine_shield, taunt, charge.';
