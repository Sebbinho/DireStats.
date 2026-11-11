-- Token individuali per la sincronizzazione Google Apps Script.
-- I token in chiaro non vengono mai salvati: l'Edge Function usa SHA-256.

CREATE TABLE IF NOT EXISTS public.automazione_tokens (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.automazione_tokens ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.automazione_tokens FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.automazione_tokens TO service_role;
