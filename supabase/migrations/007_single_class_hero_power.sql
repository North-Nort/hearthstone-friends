ALTER TABLE public.cards
ALTER COLUMN card_class SET DEFAULT 'Самый обычный класс';

UPDATE public.cards
SET card_class = 'Самый обычный класс'
WHERE card_class IS DISTINCT FROM 'Самый обычный класс';
