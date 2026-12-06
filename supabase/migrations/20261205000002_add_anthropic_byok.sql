-- Permite chave própria da Anthropic (Claude) no assistente.
ALTER TABLE public.ai_provider_credentials
  DROP CONSTRAINT IF EXISTS ai_provider_credentials_provider_check;
ALTER TABLE public.ai_provider_credentials
  ADD CONSTRAINT ai_provider_credentials_provider_check CHECK (provider IN
    ('openai','anthropic','gemini','groq','openrouter','deepseek','mistral'));

CREATE OR REPLACE FUNCTION public.upsert_ai_credential(p_provider TEXT, p_secret TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_secret TEXT := btrim(COALESCE(p_secret, ''));
  v_secret_id UUID;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.' USING ERRCODE = '42501';
  END IF;
  IF p_provider NOT IN ('openai','anthropic','gemini','groq','openrouter','deepseek','mistral')
     OR char_length(v_secret) NOT BETWEEN 16 AND 400 OR v_secret ~ '\s' THEN
    RAISE EXCEPTION 'Chave ou provedor inválido.' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.ai_provider_credentials WHERE user_id = v_user AND provider = p_provider;
  v_secret_id := vault.create_secret(v_secret, 'codit_ai_' || gen_random_uuid()::text);
  INSERT INTO public.ai_provider_credentials (user_id, provider, vault_secret_id, last4)
  VALUES (v_user, p_provider, v_secret_id, right(v_secret, 4));

  RETURN jsonb_build_object('provider', p_provider, 'last4', right(v_secret, 4));
END;
$$;
