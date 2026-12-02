-- Copia fiel de lo aplicado en producción.
ALTER TABLE public.promoters ADD COLUMN IF NOT EXISTS can_sell boolean NOT NULL DEFAULT true;
ALTER TABLE public.promoters ALTER COLUMN can_sell SET DEFAULT false;
