-- Run once in Supabase SQL Editor.
-- The SECURITY DEFINER RPC still restricts deletes to the authenticated user.

CREATE TABLE IF NOT EXISTS public.partite_sync_state (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  clear_generation bigint NOT NULL DEFAULT 0
);

ALTER TABLE public.partite_sync_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.partite_sync_state FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_partite_clear_generation()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  current_user_id uuid := auth.uid();
  current_generation bigint;
BEGIN
  IF current_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  INSERT INTO public.partite_sync_state (user_id)
  VALUES (current_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT clear_generation
  INTO current_generation
  FROM public.partite_sync_state
  WHERE user_id = current_user_id;

  RETURN current_generation;
END;
$$;

CREATE OR REPLACE FUNCTION public.elimina_tutte_mie_partite()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  current_user_id uuid := auth.uid();
  deleted_count integer;
  deleted_impegni_count integer;
  new_generation bigint;
BEGIN
  IF current_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  INSERT INTO public.partite_sync_state (user_id, clear_generation)
  VALUES (current_user_id, 1)
  ON CONFLICT (user_id)
  DO UPDATE SET clear_generation = public.partite_sync_state.clear_generation + 1
  RETURNING clear_generation INTO new_generation;

  DELETE FROM public.partite
  WHERE user_id::text = current_user_id::text;
  GET DIAGNOSTICS deleted_count = ROW_COUNT;

  DELETE FROM public.impegni
  WHERE user_id::text = current_user_id::text;
  GET DIAGNOSTICS deleted_impegni_count = ROW_COUNT;

  RETURN jsonb_build_object(
    'eliminati', deleted_count + deleted_impegni_count,
    'generazione', new_generation
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_partite_clear_generation() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.elimina_tutte_mie_partite() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_partite_clear_generation() TO authenticated;
GRANT EXECUTE ON FUNCTION public.elimina_tutte_mie_partite() TO authenticated;
