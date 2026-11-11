-- Esegui in Supabase -> SQL Editor per abilitare la sincronizzazione di riunioni,
-- raduni, assemblee e altri impegni inseriti nell'app.

CREATE TABLE IF NOT EXISTS public.impegni (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('riunione', 'raduno', 'assemblea', 'altro')),
  titolo text NOT NULL CHECK (char_length(trim(titolo)) BETWEEN 1 AND 120),
  data date NOT NULL,
  ora time,
  ora_fine time,
  luogo text CHECK (char_length(luogo) <= 160),
  note text CHECK (char_length(note) <= 4000),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.impegni
  ADD COLUMN IF NOT EXISTS ora_fine time;

ALTER TABLE public.impegni
  DROP CONSTRAINT IF EXISTS impegni_note_check;
ALTER TABLE public.impegni
  ADD CONSTRAINT impegni_note_check CHECK (char_length(note) <= 4000);

CREATE INDEX IF NOT EXISTS impegni_user_data_idx
  ON public.impegni (user_id, data);

ALTER TABLE public.impegni ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_impegni" ON public.impegni;
DROP POLICY IF EXISTS "anon_insert_impegni" ON public.impegni;
DROP POLICY IF EXISTS "anon_update_impegni" ON public.impegni;
DROP POLICY IF EXISTS "anon_delete_impegni" ON public.impegni;
DROP POLICY IF EXISTS "auth_select_own_impegni" ON public.impegni;
DROP POLICY IF EXISTS "auth_insert_own_impegni" ON public.impegni;
DROP POLICY IF EXISTS "auth_update_own_impegni" ON public.impegni;
DROP POLICY IF EXISTS "auth_delete_own_impegni" ON public.impegni;

REVOKE ALL ON TABLE public.impegni FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.impegni TO authenticated;

CREATE POLICY "auth_select_own_impegni" ON public.impegni
  FOR SELECT TO authenticated
  USING (user_id::text = auth.uid()::text);

CREATE POLICY "auth_insert_own_impegni" ON public.impegni
  FOR INSERT TO authenticated
  WITH CHECK (user_id::text = auth.uid()::text);

CREATE POLICY "auth_update_own_impegni" ON public.impegni
  FOR UPDATE TO authenticated
  USING (user_id::text = auth.uid()::text)
  WITH CHECK (user_id::text = auth.uid()::text);

CREATE POLICY "auth_delete_own_impegni" ON public.impegni
  FOR DELETE TO authenticated
  USING (user_id::text = auth.uid()::text);
