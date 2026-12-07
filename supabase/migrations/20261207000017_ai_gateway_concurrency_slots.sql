-- Limite de execuções simultâneas por usuário no ai-gateway.
--
-- O limite ficava num Map em memória da Edge Function, que vale só dentro de
-- uma instância: com várias instâncias, a mesma conta abria mais streams do
-- que o permitido. Agora cada execução reserva uma vaga com prazo (lease); a
-- vaga é liberada ao fim do stream ou expira sozinha se a instância morrer.

CREATE TABLE IF NOT EXISTS public.ai_gateway_inflight (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_gateway_inflight_user
  ON public.ai_gateway_inflight (user_id, expires_at);

ALTER TABLE public.ai_gateway_inflight ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ai_gateway_inflight FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.ai_gateway_inflight TO service_role;

CREATE OR REPLACE FUNCTION public.acquire_ai_gateway_slot(
  p_user_id UUID,
  p_max_concurrent INTEGER DEFAULT 2,
  p_ttl_seconds INTEGER DEFAULT 180
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_active INTEGER;
  v_slot UUID;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN NULL;
  END IF;

  -- Serializa reservas da mesma conta para a contagem não correr.
  PERFORM pg_advisory_xact_lock(hashtextextended('ai_gateway_slot:' || p_user_id::text, 0));

  DELETE FROM public.ai_gateway_inflight
  WHERE user_id = p_user_id AND expires_at <= NOW();

  SELECT COUNT(*) INTO v_active
  FROM public.ai_gateway_inflight
  WHERE user_id = p_user_id;

  IF v_active >= GREATEST(p_max_concurrent, 1) THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.ai_gateway_inflight (user_id, expires_at)
  VALUES (
    p_user_id,
    NOW() + make_interval(secs => LEAST(GREATEST(p_ttl_seconds, 30), 900))
  )
  RETURNING id INTO v_slot;

  RETURN v_slot;
END;
$$;

CREATE OR REPLACE FUNCTION public.release_ai_gateway_slot(p_slot_id UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM public.ai_gateway_inflight WHERE id = p_slot_id;
$$;

REVOKE ALL ON FUNCTION
  public.acquire_ai_gateway_slot(UUID, INTEGER, INTEGER),
  public.release_ai_gateway_slot(UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.acquire_ai_gateway_slot(UUID, INTEGER, INTEGER),
  public.release_ai_gateway_slot(UUID)
TO service_role;
