-- Esegui in Supabase → SQL Editor (sostituisce le policy anon)
-- Sync solo per utenti autenticati: ogni riga appartiene a auth.uid()

ALTER TABLE public.partite ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_partite" ON public.partite;
DROP POLICY IF EXISTS "anon_insert_partite" ON public.partite;
DROP POLICY IF EXISTS "anon_update_partite" ON public.partite;
DROP POLICY IF EXISTS "anon_delete_partite" ON public.partite;
DROP POLICY IF EXISTS "auth_select_own" ON public.partite;
DROP POLICY IF EXISTS "auth_insert_own" ON public.partite;
DROP POLICY IF EXISTS "auth_update_own" ON public.partite;
DROP POLICY IF EXISTS "auth_delete_own" ON public.partite;

CREATE POLICY "auth_select_own" ON public.partite
  FOR SELECT TO authenticated
  USING (user_id::text = auth.uid()::text);

CREATE POLICY "auth_insert_own" ON public.partite
  FOR INSERT TO authenticated
  WITH CHECK (user_id::text = auth.uid()::text);

CREATE POLICY "auth_update_own" ON public.partite
  FOR UPDATE TO authenticated
  USING (user_id::text = auth.uid()::text)
  WITH CHECK (user_id::text = auth.uid()::text);

CREATE POLICY "auth_delete_own" ON public.partite
  FOR DELETE TO authenticated
  USING (user_id::text = auth.uid()::text);
