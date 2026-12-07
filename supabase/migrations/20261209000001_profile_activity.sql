-- ==============================================================================
-- Codit — Atividade (jogo atual) junto da presença
-- ==============================================================================
-- O jogo fica na própria linha pública de presença. Quem está invisível/offline
-- nunca expõe atividade. A atividade tem horário próprio: sem reenvio do
-- aparelho que está jogando, ela vence junto com a janela de presença.
-- ==============================================================================

ALTER TABLE public.profile_presence
  ADD COLUMN IF NOT EXISTS activity_name TEXT,
  ADD COLUMN IF NOT EXISTS activity_seen_at TIMESTAMPTZ;

ALTER TABLE public.profile_presence DROP CONSTRAINT IF EXISTS chk_profile_presence_activity_name;
ALTER TABLE public.profile_presence ADD CONSTRAINT chk_profile_presence_activity_name
  CHECK (activity_name IS NULL OR (char_length(activity_name) <= 64 AND activity_name !~ '[[:cntrl:]]'));

CREATE OR REPLACE FUNCTION public.hide_activity_when_offline()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.presence = 'offline' THEN
    NEW.activity_name := NULL;
    NEW.activity_seen_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profile_presence_hide_activity ON public.profile_presence;
CREATE TRIGGER trg_profile_presence_hide_activity
  BEFORE INSERT OR UPDATE ON public.profile_presence
  FOR EACH ROW
  EXECUTE FUNCTION public.hide_activity_when_offline();

CREATE OR REPLACE FUNCTION public.set_profile_activity(p_name TEXT DEFAULT NULL)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_name TEXT := NULLIF(btrim(p_name), '');
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_name) > 64 OR v_name ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Nome do jogo deve ter até 64 caracteres.' USING ERRCODE = '22023';
  END IF;

  -- Jogando com o app minimizado, o usuário continua online.
  IF v_name IS NOT NULL THEN
    PERFORM public.refresh_profile_presence(v_actor, TRUE);
  END IF;

  UPDATE public.profile_presence
  SET activity_name = v_name,
      activity_seen_at = CASE WHEN v_name IS NULL THEN NULL ELSE now() END,
      updated_at = now()
  WHERE user_id = v_actor;
  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.set_profile_activity(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_profile_activity(TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
