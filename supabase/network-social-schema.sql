-- 4. SCHEMA SUPABASE PER IL NETWORK SOCIAL (Modello "Strava per Arbitri")
-- Questo script crea le tabelle necessarie per supportare la community di arbitri
-- con vincoli ON DELETE CASCADE per la conformità GDPR

-- ============================================
-- TABELLA PROFILES (Collegata all'auth)
-- ============================================
-- Nota: Nessun campo per la password di Sinfonia (Zero-Trust Locale)
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    sezione TEXT,
    regione TEXT,
    organo_tecnico TEXT,
    km_totali_pubblici INTEGER DEFAULT 0,
    gare_totali_pubbliche INTEGER DEFAULT 0,
    bio TEXT,
    avatar_url TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Trigger per aggiornare updated_at automaticamente
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER set_profiles_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

-- ============================================
-- TABELLA SEGUI (Follower/Following)
-- ============================================
CREATE TABLE IF NOT EXISTS public.segui (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    follower_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    following_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    
    -- Vincolo per evitare auto-follow e duplicati
    UNIQUE(follower_id, following_id),
    CHECK (follower_id != following_id)
);

-- Index per query veloci sui follower
CREATE INDEX IF NOT EXISTS segui_follower_idx ON public.segui(follower_id);
CREATE INDEX IF NOT EXISTS segui_following_idx ON public.segui(following_id);

-- ============================================
-- TABELLA BADGE_SBLOCCATI (Gamification)
-- ============================================
CREATE TABLE IF NOT EXISTS public.badge_sbloccati (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    badge_codice TEXT NOT NULL,
    badge_nome TEXT NOT NULL,
    badge_descrizione TEXT,
    badge_icona TEXT,
    sbloccato_il TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    
    UNIQUE(user_id, badge_codice)
);

-- Index per query veloci sui badge dell'utente
CREATE INDEX IF NOT EXISTS badge_user_idx ON public.badge_sbloccati(user_id);

-- ============================================
-- MODIFICHE ALLA TABELLA GARE (Kudos e Commenti)
-- ============================================
-- Prima aggiungiamo le colonne per i Kudos e i commenti alla tabella partite esistente
ALTER TABLE public.partite
ADD COLUMN IF NOT EXISTS kudos_count INTEGER DEFAULT 0,
ADD COLUMN IF NOT EXISTS condivisa_pubblicamente BOOLEAN DEFAULT false;

-- ============================================
-- TABELLA KUDOS (Applausi alle gare)
-- ============================================
CREATE TABLE IF NOT EXISTS public.kudos (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    partita_id BIGINT REFERENCES public.partite(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    creato_il TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    
    -- Vincolo per evitare doppi kudos dallo stesso utente sulla stessa partita
    UNIQUE(partita_id, user_id)
);

-- Index per query veloci sui kudos
CREATE INDEX IF NOT EXISTS kudos_partita_idx ON public.kudos(partita_id);
CREATE INDEX IF NOT EXISTS kudos_user_idx ON public.kudos(user_id);

-- Trigger per aggiornare il contatore kudos_count sulla tabella partite
CREATE OR REPLACE FUNCTION public.update_kudos_count()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        UPDATE public.partite SET kudos_count = kudos_count + 1 WHERE id = NEW.partita_id;
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        UPDATE public.partite SET kudos_count = kudos_count - 1 WHERE id = OLD.partita_id;
        RETURN OLD;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_kudos_count
    AFTER INSERT OR DELETE ON public.kudos
    FOR EACH ROW
    EXECUTE FUNCTION public.update_kudos_count();

-- ============================================
-- TABELLA COMMENTI (Commenti alle gare condivise)
-- ============================================
CREATE TABLE IF NOT EXISTS public.commenti (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    partita_id BIGINT REFERENCES public.partite(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    contenuto TEXT NOT NULL,
    creato_il TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    aggiornato_il TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Index per query veloci sui commenti
CREATE INDEX IF NOT EXISTS commenti_partita_idx ON public.commenti(partita_id);
CREATE INDEX IF NOT EXISTS commenti_user_idx ON public.commenti(user_id);

-- Trigger per aggiornare updated_at automaticamente
CREATE TRIGGER set_commenti_updated_at
    BEFORE UPDATE ON public.commenti
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

-- ============================================
-- TABELLA FEED (Feed sociale per la home)
-- ============================================
CREATE TABLE IF NOT EXISTS public.feed (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    tipo TEXT NOT NULL, -- 'nuova_gara', 'badge_sbloccato', 'nuovo_follower'
    partita_id BIGINT REFERENCES public.partite(id) ON DELETE CASCADE,
    badge_id UUID REFERENCES public.badge_sbloccati(id) ON DELETE CASCADE,
    creato_il TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    
    CHECK (tipo IN ('nuova_gara', 'badge_sbloccato', 'nuovo_follower'))
);

-- Index per query veloci sul feed
CREATE INDEX IF NOT EXISTS feed_user_idx ON public.feed(user_id);
CREATE INDEX IF NOT EXISTS feed_creato_il_idx ON public.feed(creato_il DESC);

-- ============================================
-- ROW LEVEL SECURITY (RLS) - SICUREZZA
-- ============================================

-- Abilita RLS su tutte le tabelle
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.segui ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.badge_sbloccati ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kudos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commenti ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feed ENABLE ROW LEVEL SECURITY;

-- Policy per profiles: tutti possono leggere, solo il proprietario può modificare
CREATE POLICY "Profiles sono leggibili da tutti"
    ON public.profiles FOR SELECT
    USING (true);

CREATE POLICY "Solo il proprietario può modificare il proprio profile"
    ON public.profiles FOR ALL
    USING (auth.uid() = id);

-- Policy per segui: tutti possono vedere le relazioni, solo il proprietario può gestire
CREATE POLICY "Segui sono leggibili da tutti"
    ON public.segui FOR SELECT
    USING (true);

CREATE POLICY "Solo il follower può gestire le proprie relazioni"
    ON public.segui FOR ALL
    USING (auth.uid() = follower_id);

-- Policy per badge_sbloccati: tutti possono leggere, solo il proprietario può gestire
CREATE POLICY "Badge sono leggibili da tutti"
    ON public.badge_sbloccati FOR SELECT
    USING (true);

CREATE POLICY "Solo il proprietario può gestire i propri badge"
    ON public.badge_sbloccati FOR ALL
    USING (auth.uid() = user_id);

-- Policy per kudos: tutti possono leggere, solo l'autore può gestire
CREATE POLICY "Kudos sono leggibili da tutti"
    ON public.kudos FOR SELECT
    USING (true);

CREATE POLICY "Solo l'autore può gestire i propri kudos"
    ON public.kudos FOR ALL
    USING (auth.uid() = user_id);

-- Policy per commenti: tutti possono leggere, solo l'autore può modificare/eliminare
CREATE POLICY "Commenti sono leggibili da tutti"
    ON public.commenti FOR SELECT
    USING (true);

CREATE POLICY "Solo l'autore può gestire i propri commenti"
    ON public.commenti FOR ALL
    USING (auth.uid() = user_id);

-- Policy per feed: tutti possono leggere, solo il sistema può scrivere
CREATE POLICY "Feed è leggibile da tutti"
    ON public.feed FOR SELECT
    USING (true);

CREATE POLICY "Solo il sistema può scrivere nel feed"
    ON public.feed FOR INSERT
    WITH CHECK (false); -- Disabilitato, gestito via trigger o funzioni server-side

-- ============================================
-- TRIGGER PER CREAZIONE AUTOMATICA PROFILE
-- ============================================
-- Crea automaticamente un profile quando un utente si registra
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.profiles (id, username)
    VALUES (NEW.id, NEW.raw_user_meta_data->>'username')
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_user();

-- ============================================
-- FUNZIONI UTILITÀ
-- ============================================

-- Funzione per ottenere i follower di un utente
CREATE OR REPLACE FUNCTION public.get_followers(user_uuid UUID)
RETURNS TABLE (
    follower_id UUID,
    username TEXT,
    follower_da TIMESTAMP WITH TIME ZONE
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        s.follower_id,
        p.username,
        s.created_at as follower_da
    FROM public.segui s
    JOIN public.profiles p ON s.follower_id = p.id
    WHERE s.following_id = user_uuid
    ORDER BY s.created_at DESC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Funzione per ottenere gli utenti seguiti da un utente
CREATE OR REPLACE FUNCTION public.get_following(user_uuid UUID)
RETURNS TABLE (
    following_id UUID,
    username TEXT,
    following_da TIMESTAMP WITH TIME ZONE
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        s.following_id,
        p.username,
        s.created_at as following_da
    FROM public.segui s
    JOIN public.profiles p ON s.following_id = p.id
    WHERE s.follower_id = user_uuid
    ORDER BY s.created_at DESC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Funzione per ottenere il feed sociale di un utente
CREATE OR REPLACE FUNCTION public.get_user_feed(user_uuid UUID, limit_count INTEGER DEFAULT 20)
RETURNS TABLE (
    id UUID,
    tipo TEXT,
    username TEXT,
    avatar_url TEXT,
    partita_id BIGINT,
    badge_nome TEXT,
    creato_il TIMESTAMP WITH TIME ZONE
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        f.id,
        f.tipo,
        p.username,
        p.avatar_url,
        f.partita_id,
        b.badge_nome,
        f.creato_il
    FROM public.feed f
    JOIN public.profiles p ON f.user_id = p.id
    LEFT JOIN public.badge_sbloccati b ON f.badge_id = b.id
    WHERE f.user_id IN (
        SELECT following_id FROM public.segui WHERE follower_id = user_uuid
        UNION
        SELECT user_uuid
    )
    ORDER BY f.creato_il DESC
    LIMIT limit_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================
-- NOTE IMPORTANTI
-- ============================================
-- 1. Tutte le tabelle hanno vincoli ON DELETE CASCADE per garantire
--    la conformità GDPR quando un utente elimina il proprio account
-- 2. Le credenziali di Sinfonia4You NON vengono mai salvate in Supabase
--    (Zero-Trust Locale - salvate solo in Android Keystore)
-- 3. Il sistema RLS garantisce che gli utenti possano accedere solo
--    ai propri dati e a quelli pubblici della community
-- 4. I trigger automatici gestiscono la creazione dei profili e
--    l'aggiornamento dei contatori (kudos, timestamps)
