ALTER TABLE public.partite
  ADD COLUMN IF NOT EXISTS focus_corretti jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS focus_da_correggere jsonb NOT NULL DEFAULT '[]'::jsonb;
