ALTER TABLE public.partite
  ADD COLUMN IF NOT EXISTS gialli_s1 integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS rossi_s1 integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS gialli_s2 integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS rossi_s2 integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS nota_correzione text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS correzione_verificata boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS public.obiettivi_focus (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  obiettivi jsonb NOT NULL DEFAULT '["", "", ""]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.obiettivi_focus ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.obiettivi_focus TO authenticated;

DROP POLICY IF EXISTS "Users can read their focus goals" ON public.obiettivi_focus;
CREATE POLICY "Users can read their focus goals"
  ON public.obiettivi_focus FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their focus goals" ON public.obiettivi_focus;
CREATE POLICY "Users can insert their focus goals"
  ON public.obiettivi_focus FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their focus goals" ON public.obiettivi_focus;
CREATE POLICY "Users can update their focus goals"
  ON public.obiettivi_focus FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their focus goals" ON public.obiettivi_focus;
CREATE POLICY "Users can delete their focus goals"
  ON public.obiettivi_focus FOR DELETE TO authenticated
  USING (auth.uid() = user_id);
