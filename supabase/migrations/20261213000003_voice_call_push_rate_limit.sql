-- =============================================================================
-- Limite persistente de toques de chamada (auditoria v0.1.47, item S4)
-- =============================================================================
-- O `send-push` limitava toques com um Map em memória. Cada instância da Edge
-- Function tinha o próprio Map, então o limite não valia entre instâncias e
-- dava para tocar o celular de alguém sem parar. Esta tabela guarda o último
-- toque por (quem chama, conversa) e o RPC decide de forma atômica:
--   - 10 s entre toques na mesma conversa;
--   - no máximo 20 conversas diferentes tocadas por hora.
-- Só o service role (Edge Function) chama o RPC.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.voice_call_push_rate_limits (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES public.chat_conversations(id) ON DELETE CASCADE,
  last_sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, conversation_id)
);

CREATE INDEX IF NOT EXISTS idx_voice_call_push_rate_limits_user_recent
  ON public.voice_call_push_rate_limits (user_id, last_sent_at DESC);

ALTER TABLE public.voice_call_push_rate_limits ENABLE ROW LEVEL SECURITY;
-- Sem políticas: nenhum papel de cliente lê ou grava esta tabela.
REVOKE ALL ON public.voice_call_push_rate_limits FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.consume_voice_call_push_slot(
  p_user_id UUID,
  p_conversation_id UUID,
  p_cooldown_seconds INTEGER DEFAULT 10,
  p_max_conversations_per_hour INTEGER DEFAULT 20
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_last TIMESTAMPTZ;
  v_recent INTEGER;
BEGIN
  IF p_user_id IS NULL OR p_conversation_id IS NULL THEN
    RETURN FALSE;
  END IF;

  -- Serializa as chamadas do mesmo usuário para a contagem ficar exata.
  PERFORM pg_advisory_xact_lock(hashtextextended('voice_call_push:' || p_user_id::TEXT, 0));

  SELECT last_sent_at INTO v_last
  FROM public.voice_call_push_rate_limits
  WHERE user_id = p_user_id AND conversation_id = p_conversation_id;

  IF v_last IS NOT NULL AND v_now - v_last < make_interval(secs => p_cooldown_seconds) THEN
    RETURN FALSE;
  END IF;

  SELECT count(*) INTO v_recent
  FROM public.voice_call_push_rate_limits
  WHERE user_id = p_user_id
    AND conversation_id <> p_conversation_id
    AND last_sent_at > v_now - INTERVAL '1 hour';

  IF v_recent >= p_max_conversations_per_hour THEN
    RETURN FALSE;
  END IF;

  INSERT INTO public.voice_call_push_rate_limits (user_id, conversation_id, last_sent_at)
  VALUES (p_user_id, p_conversation_id, v_now)
  ON CONFLICT (user_id, conversation_id) DO UPDATE SET last_sent_at = EXCLUDED.last_sent_at;

  DELETE FROM public.voice_call_push_rate_limits
  WHERE user_id = p_user_id AND last_sent_at < v_now - INTERVAL '1 day';

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_voice_call_push_slot(UUID, UUID, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_voice_call_push_slot(UUID, UUID, INTEGER, INTEGER) TO service_role;

NOTIFY pgrst, 'reload schema';
