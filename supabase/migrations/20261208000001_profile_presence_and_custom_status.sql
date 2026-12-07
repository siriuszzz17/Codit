-- ==============================================================================
-- Codit — Status personalizado e presença (Online, Ausente, Não perturbe, Invisível)
-- ==============================================================================
-- A preferência (inclusive "invisível") fica em public.profiles, visível só ao dono.
-- public.profile_presence guarda o que os outros podem ver: invisível vira
-- "offline", sem texto e sem horário de última atividade.
-- ==============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS presence_pref TEXT NOT NULL DEFAULT 'online',
  ADD COLUMN IF NOT EXISTS status_expires_at TIMESTAMPTZ;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS chk_profiles_presence_pref;
ALTER TABLE public.profiles ADD CONSTRAINT chk_profiles_presence_pref
  CHECK (presence_pref IN ('online', 'idle', 'dnd', 'invisible'));

-- Texto do status passa de 32 para 60 caracteres.
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS chk_profiles_octopy_status_text;
ALTER TABLE public.profiles ADD CONSTRAINT chk_profiles_octopy_status_text
  CHECK (octopy_status_text IS NULL OR char_length(octopy_status_text) <= 60);
ALTER TABLE public.public_profiles DROP CONSTRAINT IF EXISTS chk_public_profiles_octopy_status_text;
ALTER TABLE public.public_profiles ADD CONSTRAINT chk_public_profiles_octopy_status_text
  CHECK (octopy_status_text IS NULL OR char_length(octopy_status_text) <= 60);

CREATE TABLE IF NOT EXISTS public.profile_presence (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  presence TEXT NOT NULL DEFAULT 'offline'
    CONSTRAINT chk_profile_presence_presence CHECK (presence IN ('online', 'idle', 'dnd', 'offline')),
  status_emoji TEXT,
  status_text TEXT,
  expires_at TIMESTAMPTZ,
  last_seen_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.profile_presence ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS profile_presence_select_authenticated ON public.profile_presence;
CREATE POLICY profile_presence_select_authenticated
  ON public.profile_presence
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR NOT public.are_users_blocked(auth.uid(), user_id));

REVOKE ALL ON public.profile_presence FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.profile_presence TO authenticated;

-- Recalcula a linha pública a partir do perfil. p_touch registra atividade agora.
CREATE OR REPLACE FUNCTION public.refresh_profile_presence(p_user_id UUID, p_touch BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profile_presence AS pp (
    user_id, presence, status_emoji, status_text, expires_at, last_seen_at, updated_at
  )
  SELECT
    p.id,
    CASE WHEN p.presence_pref = 'invisible' THEN 'offline' ELSE p.presence_pref END,
    CASE WHEN p.presence_pref = 'invisible' OR p.status_expires_at <= now() THEN NULL ELSE p.octopy_status_emoji END,
    CASE WHEN p.presence_pref = 'invisible' OR p.status_expires_at <= now() THEN NULL ELSE p.octopy_status_text END,
    p.status_expires_at,
    CASE WHEN p.presence_pref = 'invisible' OR NOT p_touch THEN NULL ELSE now() END,
    now()
  FROM public.profiles p
  WHERE p.id = p_user_id
  ON CONFLICT (user_id) DO UPDATE SET
    presence = EXCLUDED.presence,
    status_emoji = EXCLUDED.status_emoji,
    status_text = EXCLUDED.status_text,
    expires_at = EXCLUDED.expires_at,
    last_seen_at = CASE
      WHEN EXCLUDED.presence = 'offline' THEN NULL
      ELSE COALESCE(EXCLUDED.last_seen_at, pp.last_seen_at)
    END,
    updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_profile_presence(UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.on_profile_status_changed()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.refresh_profile_presence(NEW.id, FALSE);
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.on_profile_status_changed() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_profiles_status_presence ON public.profiles;
CREATE TRIGGER trg_profiles_status_presence
  AFTER UPDATE OF octopy_status_text, octopy_status_emoji, presence_pref, status_expires_at
  ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.on_profile_status_changed();

CREATE OR REPLACE FUNCTION public.set_profile_presence(
  p_presence TEXT,
  p_status_text TEXT DEFAULT NULL,
  p_status_emoji TEXT DEFAULT NULL,
  p_expires_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_text TEXT := NULLIF(btrim(p_status_text), '');
  v_emoji TEXT := NULLIF(btrim(p_status_emoji), '');
  v_expires TIMESTAMPTZ := p_expires_at;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.' USING ERRCODE = '42501';
  END IF;
  IF p_presence IS NULL OR p_presence NOT IN ('online', 'idle', 'dnd', 'invisible') THEN
    RAISE EXCEPTION 'Presença inválida.' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_text) > 60 OR char_length(v_emoji) > 8 THEN
    RAISE EXCEPTION 'Status deve ter até 60 caracteres e emoji até 8.' USING ERRCODE = '22023';
  END IF;
  IF v_text IS NULL AND v_emoji IS NULL THEN
    v_expires := NULL;
  ELSIF v_expires IS NOT NULL AND (v_expires <= now() OR v_expires > now() + INTERVAL '8 days') THEN
    RAISE EXCEPTION 'Validade do status inválida.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.profiles
  SET presence_pref = p_presence,
      octopy_status_text = v_text,
      octopy_status_emoji = v_emoji,
      status_expires_at = v_expires,
      updated_at = now()
  WHERE id = v_actor;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Perfil não encontrado.' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.public_profiles
  SET octopy_status_text = v_text,
      octopy_status_emoji = v_emoji,
      updated_at = now()
  WHERE id = v_actor;

  PERFORM public.refresh_profile_presence(v_actor, TRUE);
  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.set_profile_presence(TEXT, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_profile_presence(TEXT, TEXT, TEXT, TIMESTAMPTZ) TO authenticated;

-- Sinal de atividade enviado pelo app aberto; também limpa status vencido.
CREATE OR REPLACE FUNCTION public.touch_profile_presence()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor UUID := auth.uid();
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.profiles
  SET octopy_status_text = NULL,
      octopy_status_emoji = NULL,
      status_expires_at = NULL
  WHERE id = v_actor AND status_expires_at <= now();

  IF FOUND THEN
    UPDATE public.public_profiles
    SET octopy_status_text = NULL, octopy_status_emoji = NULL
    WHERE id = v_actor;
  END IF;

  PERFORM public.refresh_profile_presence(v_actor, TRUE);
  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.touch_profile_presence() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.touch_profile_presence() TO authenticated;

-- Fluxo antigo (personalização com GIF) passa a aceitar 60 caracteres.
CREATE OR REPLACE FUNCTION public.update_profile_status(
  p_status_text TEXT DEFAULT NULL,
  p_status_emoji TEXT DEFAULT NULL,
  p_status_gif_url TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_text TEXT := NULLIF(btrim(p_status_text), '');
  v_emoji TEXT := NULLIF(btrim(p_status_emoji), '');
  v_gif TEXT := NULLIF(btrim(p_status_gif_url), '');
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_text) > 60 OR char_length(v_emoji) > 8 THEN
    RAISE EXCEPTION 'Status deve ter até 60 caracteres e emoji até 8.' USING ERRCODE = '22023';
  END IF;
  IF v_gif IS NOT NULL AND v_gif !~* '^https://[^[:space:]]+\.gif([?#].*)?$' THEN
    RAISE EXCEPTION 'O GIF deve usar URL HTTPS terminada em .gif.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.profiles
  SET octopy_status_text = v_text,
      octopy_status_emoji = v_emoji,
      octopy_status_gif_url = v_gif,
      updated_at = now()
  WHERE id = v_actor;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Perfil não encontrado.' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.public_profiles
  SET octopy_status_text = v_text,
      octopy_status_emoji = v_emoji,
      octopy_status_gif_url = v_gif,
      updated_at = now()
  WHERE id = v_actor;
  RETURN TRUE;
END;
$$;

-- Quem está invisível não pode vazar atividade pelo "visto por último" do chat.
CREATE OR REPLACE FUNCTION public.hide_last_seen_when_invisible()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.presence_pref = 'invisible' THEN
    NEW.last_seen_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_hide_last_seen ON public.profiles;
CREATE TRIGGER trg_profiles_hide_last_seen
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.hide_last_seen_when_invisible();

-- Linhas iniciais para quem já tem conta (ficam offline até o primeiro acesso).
INSERT INTO public.profile_presence (user_id, status_emoji, status_text)
SELECT p.id, p.octopy_status_emoji, p.octopy_status_text
FROM public.profiles p
ON CONFLICT (user_id) DO NOTHING;

-- Realtime: mudanças da tabela + tópico privado codit:presence:<próprio id>.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'profile_presence'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.profile_presence;
  END IF;

  IF to_regclass('realtime.messages') IS NOT NULL THEN
    DROP POLICY IF EXISTS codit_realtime_presence_select_own ON realtime.messages;
    CREATE POLICY codit_realtime_presence_select_own
      ON realtime.messages
      FOR SELECT
      TO authenticated
      USING (
        extension IN ('broadcast', 'presence')
        AND realtime.topic() = 'codit:presence:' || auth.uid()::TEXT
      );
  END IF;
END
$$;

NOTIFY pgrst, 'reload schema';
