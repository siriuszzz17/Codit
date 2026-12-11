-- ==============================================================================
-- Codit — Tipo da atividade na presença (jogo ou estudo)
-- ==============================================================================
-- A presença de estudo (opt-in no aparelho) publica a lição aberta pelo mesmo
-- RPC da atividade de jogo. O tipo separa os dois: o início lista só amigos
-- estudando, e apagar um tipo não apaga o outro. A validação do nome (até 64
-- caracteres, sem caracteres de controle) e a expiração continuam iguais.
-- ==============================================================================

ALTER TABLE public.profile_presence
  ADD COLUMN IF NOT EXISTS activity_kind TEXT;

ALTER TABLE public.profile_presence DROP CONSTRAINT IF EXISTS chk_profile_presence_activity_kind;
ALTER TABLE public.profile_presence ADD CONSTRAINT chk_profile_presence_activity_kind
  CHECK (activity_kind IS NULL OR activity_kind IN ('game', 'study'));

-- Linhas antigas com atividade eram sempre jogo.
UPDATE public.profile_presence
SET activity_kind = 'game'
WHERE activity_name IS NOT NULL AND activity_kind IS NULL;

CREATE OR REPLACE FUNCTION public.hide_activity_when_offline()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.presence = 'offline' THEN
    NEW.activity_name := NULL;
    NEW.activity_seen_at := NULL;
    NEW.activity_kind := NULL;
  END IF;
  RETURN NEW;
END;
$$;

-- Assinatura nova com p_kind; a antiga sai para não haver sobrecarga ambígua
-- no PostgREST. Chamadas antigas ({p_name}) caem no padrão 'game'.
DROP FUNCTION IF EXISTS public.set_profile_activity(TEXT);

CREATE OR REPLACE FUNCTION public.set_profile_activity(
  p_name TEXT DEFAULT NULL,
  p_kind TEXT DEFAULT 'game'
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_name TEXT := NULLIF(btrim(p_name), '');
  v_kind TEXT := COALESCE(NULLIF(btrim(p_kind), ''), 'game');
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.' USING ERRCODE = '42501';
  END IF;
  IF v_kind NOT IN ('game', 'study') THEN
    RAISE EXCEPTION 'Tipo de atividade inválido.' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_name) > 64 OR v_name ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'A atividade deve ter até 64 caracteres.' USING ERRCODE = '22023';
  END IF;

  IF v_name IS NOT NULL THEN
    -- Jogando ou estudando com o app em segundo plano, o usuário continua online.
    PERFORM public.refresh_profile_presence(v_actor, TRUE);
    UPDATE public.profile_presence
    SET activity_name = v_name,
        activity_kind = v_kind,
        activity_seen_at = now(),
        updated_at = now()
    WHERE user_id = v_actor;
  ELSE
    -- Só apaga a atividade do mesmo tipo: fechar a lição não apaga o jogo.
    UPDATE public.profile_presence
    SET activity_name = NULL,
        activity_kind = NULL,
        activity_seen_at = NULL,
        updated_at = now()
    WHERE user_id = v_actor
      AND COALESCE(activity_kind, 'game') = v_kind;
  END IF;
  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.set_profile_activity(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_profile_activity(TEXT, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
