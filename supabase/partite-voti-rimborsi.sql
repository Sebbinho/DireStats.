ALTER TABLE public.partite
  ADD COLUMN IF NOT EXISTS voto numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS percepito boolean NOT NULL DEFAULT false;

UPDATE public.partite
SET voto = COALESCE(voto, 0),
    percepito = COALESCE(percepito, false)
WHERE voto IS NULL OR percepito IS NULL;

ALTER TABLE public.partite
  ALTER COLUMN voto SET DEFAULT 0,
  ALTER COLUMN voto SET NOT NULL,
  ALTER COLUMN percepito SET DEFAULT false,
  ALTER COLUMN percepito SET NOT NULL;

ALTER TABLE public.partite
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.partite TO authenticated;
