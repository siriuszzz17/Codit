-- =============================================================================
-- Migration: 20261205000001_add_ai_gateway.sql
-- Objetivo: AI Gateway multi-provedor.
--   Avaliações de provedor (LGPD), catálogo de modelos, credenciais BYOK no
--   Vault, cotas, eventos de uso e auditoria de ações do assistente.
-- =============================================================================

-- 1. Avaliações de provedores (somente o founder aprova)
CREATE TABLE IF NOT EXISTS public.ai_provider_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL CHECK (provider IN
    ('openai','gemini','groq','openrouter','deepseek','mistral','cloudflare')),
  plan TEXT NOT NULL CHECK (plan IN ('free','paid')),
  training_use TEXT NOT NULL DEFAULT 'unconfirmed'
    CHECK (training_use IN ('yes','no','opt_out','unconfirmed')),
  retention TEXT NOT NULL DEFAULT '' CHECK (char_length(retention) <= 600),
  regions TEXT NOT NULL DEFAULT '' CHECK (char_length(regions) <= 300),
  intl_transfer TEXT NOT NULL DEFAULT '' CHECK (char_length(intl_transfer) <= 600),
  saas_terms TEXT NOT NULL DEFAULT '' CHECK (char_length(saas_terms) <= 600),
  sources JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(sources) = 'array'),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','approved','rejected')),
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  UNIQUE (provider, plan),
  CONSTRAINT chk_ai_assessment_approved_has_source CHECK (
    status <> 'approved' OR (jsonb_array_length(sources) > 0 AND reviewed_at IS NOT NULL)
  )
);

-- 2. Catálogo de modelos oferecidos pela plataforma
CREATE TABLE IF NOT EXISTS public.ai_model_catalog (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL,
  model_id TEXT NOT NULL CHECK (model_id ~ '^[A-Za-z0-9@._:/-]{1,120}$'),
  display_name TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 80),
  tier TEXT NOT NULL CHECK (tier IN ('codit_subsidized','provider_free')),
  categories TEXT[] NOT NULL DEFAULT ARRAY['general'] CHECK (
    categories <@ ARRAY['general','coding','fast','reasoning','agentic','vision']
  ),
  context_window INTEGER CHECK (context_window > 0),
  max_output_tokens INTEGER NOT NULL DEFAULT 1024 CHECK (max_output_tokens BETWEEN 64 AND 32000),
  supports_tools BOOLEAN NOT NULL DEFAULT FALSE,
  input_cost_per_million NUMERIC(10,4) NOT NULL DEFAULT 0 CHECK (input_cost_per_million >= 0),
  output_cost_per_million NUMERIC(10,4) NOT NULL DEFAULT 0 CHECK (output_cost_per_million >= 0),
  health TEXT NOT NULL DEFAULT 'unknown' CHECK (health IN ('ok','degraded','down','unknown')),
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  assessment_id UUID NOT NULL REFERENCES public.ai_provider_assessments(id) ON DELETE RESTRICT,
  UNIQUE (provider, model_id, tier)
);

-- Modelo só é habilitado com avaliação aprovada e compatível.
CREATE OR REPLACE FUNCTION public.enforce_ai_model_assessment()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_assessment public.ai_provider_assessments%ROWTYPE;
BEGIN
  IF NOT NEW.enabled THEN
    RETURN NEW;
  END IF;
  SELECT * INTO v_assessment FROM public.ai_provider_assessments WHERE id = NEW.assessment_id;
  IF v_assessment.status IS DISTINCT FROM 'approved'
     OR v_assessment.provider IS DISTINCT FROM NEW.provider THEN
    RAISE EXCEPTION 'Modelo exige avaliação aprovada do mesmo provedor.' USING ERRCODE = '23514';
  END IF;
  IF NEW.tier = 'provider_free' AND v_assessment.training_use NOT IN ('no','opt_out') THEN
    RAISE EXCEPTION 'Plano gratuito com treinamento não confirmado como desativável.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ai_model_assessment ON public.ai_model_catalog;
CREATE TRIGGER trg_ai_model_assessment
  BEFORE INSERT OR UPDATE ON public.ai_model_catalog
  FOR EACH ROW EXECUTE FUNCTION public.enforce_ai_model_assessment();

-- Revogar uma avaliação desliga os modelos que dependem dela.
CREATE OR REPLACE FUNCTION public.disable_models_of_unapproved_assessment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status <> 'approved' OR NEW.training_use NOT IN ('no','opt_out') THEN
    UPDATE public.ai_model_catalog SET enabled = FALSE
    WHERE assessment_id = NEW.id
      AND (NEW.status <> 'approved' OR tier = 'provider_free');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ai_assessment_revocation ON public.ai_provider_assessments;
CREATE TRIGGER trg_ai_assessment_revocation
  AFTER UPDATE ON public.ai_provider_assessments
  FOR EACH ROW EXECUTE FUNCTION public.disable_models_of_unapproved_assessment();

-- 3. Credenciais BYOK: o segredo vive no Vault; a tabela guarda só metadados
CREATE TABLE IF NOT EXISTS public.ai_provider_credentials (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN
    ('openai','gemini','groq','openrouter','deepseek','mistral')),
  vault_secret_id UUID NOT NULL,
  last4 TEXT NOT NULL CHECK (char_length(last4) = 4),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, provider)
);

CREATE OR REPLACE FUNCTION public.delete_ai_credential_secret()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM vault.secrets WHERE id = OLD.vault_secret_id;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_ai_credential_secret_cleanup ON public.ai_provider_credentials;
CREATE TRIGGER trg_ai_credential_secret_cleanup
  AFTER DELETE ON public.ai_provider_credentials
  FOR EACH ROW EXECUTE FUNCTION public.delete_ai_credential_secret();

-- 4. Cotas, uso e auditoria
CREATE TABLE IF NOT EXISTS public.ai_user_quotas (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  day DATE NOT NULL DEFAULT CURRENT_DATE,
  day_requests INTEGER NOT NULL DEFAULT 0,
  month DATE NOT NULL DEFAULT date_trunc('month', CURRENT_DATE)::date,
  month_requests INTEGER NOT NULL DEFAULT 0,
  window_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  window_requests INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.ai_usage_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  model_id TEXT NOT NULL,
  billing_source TEXT NOT NULL CHECK (billing_source IN ('codit_subsidized','provider_free','byok')),
  status TEXT NOT NULL CHECK (status IN ('ok','error','aborted')),
  error_code TEXT,
  input_tokens INTEGER NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens INTEGER NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  estimated_cost_usd NUMERIC(12,6) NOT NULL DEFAULT 0 CHECK (estimated_cost_usd >= 0),
  latency_ms INTEGER NOT NULL DEFAULT 0 CHECK (latency_ms >= 0),
  tool_calls INTEGER NOT NULL DEFAULT 0 CHECK (tool_calls >= 0),
  fallback_from TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ai_usage_user_created ON public.ai_usage_events (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_usage_created ON public.ai_usage_events (created_at DESC);

CREATE TABLE IF NOT EXISTS public.ai_action_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.sandbox_projects(id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK (action IN
    ('list_files','read_file','search_text','propose_patch','patch_applied','patch_rejected')),
  target TEXT CHECK (char_length(target) <= 200),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ai_audit_user_created ON public.ai_action_audit (user_id, created_at DESC);

-- 5. RLS
ALTER TABLE public.ai_provider_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_model_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_provider_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_user_quotas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_action_audit ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.ai_provider_assessments, public.ai_model_catalog, public.ai_provider_credentials,
  public.ai_user_quotas, public.ai_usage_events, public.ai_action_audit
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.ai_provider_assessments, public.ai_model_catalog, public.ai_usage_events TO authenticated;
GRANT SELECT (user_id, provider, last4, created_at) ON public.ai_provider_credentials TO authenticated;
GRANT ALL ON
  public.ai_provider_assessments, public.ai_model_catalog, public.ai_provider_credentials,
  public.ai_user_quotas, public.ai_usage_events, public.ai_action_audit
TO service_role;

DROP POLICY IF EXISTS ai_assessments_select ON public.ai_provider_assessments;
CREATE POLICY ai_assessments_select ON public.ai_provider_assessments
  FOR SELECT TO authenticated USING (status = 'approved' OR public.is_staff());

DROP POLICY IF EXISTS ai_catalog_select ON public.ai_model_catalog;
CREATE POLICY ai_catalog_select ON public.ai_model_catalog
  FOR SELECT TO authenticated USING (enabled OR public.is_staff());

DROP POLICY IF EXISTS ai_credentials_select_own ON public.ai_provider_credentials;
CREATE POLICY ai_credentials_select_own ON public.ai_provider_credentials
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS ai_usage_select_own ON public.ai_usage_events;
CREATE POLICY ai_usage_select_own ON public.ai_usage_events
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- 6. RPCs do usuário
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
  IF p_provider NOT IN ('openai','gemini','groq','openrouter','deepseek','mistral')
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

CREATE OR REPLACE FUNCTION public.revoke_ai_credential(p_provider TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.ai_provider_credentials WHERE user_id = auth.uid() AND provider = p_provider;
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_ai_patch_decision(
  p_project_id UUID, p_target TEXT, p_applied BOOLEAN
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.sandbox_projects p
    WHERE p.id = p_project_id
      AND (p.user_id = auth.uid() OR public.can_collaborate_on_project(p.id, auth.uid()))
  ) THEN
    RAISE EXCEPTION 'Acesso negado.' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.ai_action_audit (user_id, project_id, action, target)
  VALUES (auth.uid(), p_project_id,
          CASE WHEN p_applied THEN 'patch_applied' ELSE 'patch_rejected' END,
          left(p_target, 200));
END;
$$;

CREATE OR REPLACE FUNCTION public.export_my_ai_data()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'credentials', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'provider', provider, 'last4', last4, 'created_at', created_at))
      FROM public.ai_provider_credentials WHERE user_id = auth.uid()), '[]'::jsonb),
    'usage', COALESCE((SELECT jsonb_agg(to_jsonb(u) - 'user_id')
      FROM public.ai_usage_events u WHERE u.user_id = auth.uid()), '[]'::jsonb),
    'actions', COALESCE((SELECT jsonb_agg(to_jsonb(a) - 'user_id')
      FROM public.ai_action_audit a WHERE a.user_id = auth.uid()), '[]'::jsonb)
  );
$$;

-- 7. RPCs de governança
CREATE OR REPLACE FUNCTION public.review_ai_provider_assessment(
  p_id UUID, p_status TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_founder() THEN
    RAISE EXCEPTION 'Somente o founder avalia provedores.' USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('draft','approved','rejected') THEN
    RAISE EXCEPTION 'Status inválido.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.ai_provider_assessments
  SET status = p_status, reviewed_by = auth.uid(), reviewed_at = NOW()
  WHERE id = p_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_ai_usage_summary(p_days INTEGER DEFAULT 30)
RETURNS TABLE (
  provider TEXT, model_id TEXT, billing_source TEXT, requests BIGINT, errors BIGINT,
  users BIGINT, input_tokens BIGINT, output_tokens BIGINT,
  estimated_cost_usd NUMERIC, avg_latency_ms INTEGER, fallbacks BIGINT, tool_calls BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acesso restrito à equipe.' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT u.provider, u.model_id, u.billing_source,
         COUNT(*), COUNT(*) FILTER (WHERE u.status = 'error'),
         COUNT(DISTINCT u.user_id),
         COALESCE(SUM(u.input_tokens), 0)::BIGINT, COALESCE(SUM(u.output_tokens), 0)::BIGINT,
         COALESCE(SUM(u.estimated_cost_usd), 0), COALESCE(AVG(u.latency_ms), 0)::INTEGER,
         COUNT(*) FILTER (WHERE u.fallback_from IS NOT NULL),
         COALESCE(SUM(u.tool_calls), 0)::BIGINT
  FROM public.ai_usage_events u
  WHERE u.created_at >= NOW() - make_interval(days => LEAST(GREATEST(p_days, 1), 365))
  GROUP BY u.provider, u.model_id, u.billing_source
  ORDER BY COUNT(*) DESC;
END;
$$;

-- 8. RPCs exclusivas do gateway (service_role)
CREATE OR REPLACE FUNCTION public.get_ai_credential_secret(p_user_id UUID, p_provider TEXT)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.decrypted_secret
  FROM public.ai_provider_credentials c
  JOIN vault.decrypted_secrets s ON s.id = c.vault_secret_id
  WHERE c.user_id = p_user_id AND c.provider = p_provider;
$$;

-- Franquia do Codit (independente dos limites dos fornecedores). BYOK só passa
-- pelo limite por minuto, contra abuso.
CREATE OR REPLACE FUNCTION public.consume_ai_gateway_quota(
  p_user_id UUID,
  p_billing_source TEXT,
  p_per_minute INTEGER DEFAULT 10,
  p_per_day INTEGER DEFAULT 40,
  p_per_month INTEGER DEFAULT 600,
  p_global_daily_cost_cap NUMERIC DEFAULT 5
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.ai_user_quotas%ROWTYPE;
  v_now TIMESTAMPTZ := NOW();
  v_month DATE := date_trunc('month', CURRENT_DATE)::date;
  v_platform BOOLEAN := p_billing_source <> 'byok';
BEGIN
  IF p_billing_source = 'codit_subsidized' AND (
    SELECT COALESCE(SUM(estimated_cost_usd), 0) FROM public.ai_usage_events
    WHERE billing_source = 'codit_subsidized' AND created_at >= date_trunc('day', v_now)
  ) >= p_global_daily_cost_cap THEN
    RETURN jsonb_build_object('allowed', FALSE, 'reason', 'platform_budget');
  END IF;

  INSERT INTO public.ai_user_quotas (user_id) VALUES (p_user_id) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO v_row FROM public.ai_user_quotas WHERE user_id = p_user_id FOR UPDATE;

  IF v_row.day <> CURRENT_DATE THEN v_row.day := CURRENT_DATE; v_row.day_requests := 0; END IF;
  IF v_row.month <> v_month THEN v_row.month := v_month; v_row.month_requests := 0; END IF;
  IF v_now - v_row.window_started_at >= INTERVAL '60 seconds' THEN
    v_row.window_started_at := v_now; v_row.window_requests := 0;
  END IF;

  IF v_row.window_requests >= p_per_minute THEN
    RETURN jsonb_build_object('allowed', FALSE, 'reason', 'rate_limited');
  END IF;
  IF v_platform AND v_row.day_requests >= p_per_day THEN
    RETURN jsonb_build_object('allowed', FALSE, 'reason', 'daily_quota');
  END IF;
  IF v_platform AND v_row.month_requests >= p_per_month THEN
    RETURN jsonb_build_object('allowed', FALSE, 'reason', 'monthly_quota');
  END IF;

  UPDATE public.ai_user_quotas SET
    day = v_row.day,
    day_requests = v_row.day_requests + CASE WHEN v_platform THEN 1 ELSE 0 END,
    month = v_row.month,
    month_requests = v_row.month_requests + CASE WHEN v_platform THEN 1 ELSE 0 END,
    window_started_at = v_row.window_started_at,
    window_requests = v_row.window_requests + 1
  WHERE user_id = p_user_id;

  RETURN jsonb_build_object(
    'allowed', TRUE,
    'day_remaining', GREATEST(0, p_per_day - v_row.day_requests - CASE WHEN v_platform THEN 1 ELSE 0 END)
  );
END;
$$;

REVOKE ALL ON FUNCTION
  public.enforce_ai_model_assessment(),
  public.disable_models_of_unapproved_assessment(),
  public.delete_ai_credential_secret(),
  public.upsert_ai_credential(TEXT, TEXT),
  public.revoke_ai_credential(TEXT),
  public.record_ai_patch_decision(UUID, TEXT, BOOLEAN),
  public.export_my_ai_data(),
  public.review_ai_provider_assessment(UUID, TEXT),
  public.admin_ai_usage_summary(INTEGER),
  public.get_ai_credential_secret(UUID, TEXT),
  public.consume_ai_gateway_quota(UUID, TEXT, INTEGER, INTEGER, INTEGER, NUMERIC)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.upsert_ai_credential(TEXT, TEXT),
  public.revoke_ai_credential(TEXT),
  public.record_ai_patch_decision(UUID, TEXT, BOOLEAN),
  public.export_my_ai_data(),
  public.review_ai_provider_assessment(UUID, TEXT),
  public.admin_ai_usage_summary(INTEGER)
TO authenticated;

GRANT EXECUTE ON FUNCTION
  public.get_ai_credential_secret(UUID, TEXT),
  public.consume_ai_gateway_quota(UUID, TEXT, INTEGER, INTEGER, INTEGER, NUMERIC)
TO service_role;

-- 9. Rascunhos das avaliações (nada aprovado; ver docs/Plataforma-IA-Avaliacoes.md)
INSERT INTO public.ai_provider_assessments
  (provider, plan, training_use, retention, regions, intl_transfer, saas_terms, sources)
VALUES
  ('gemini','free','yes','Não confirmado','','','Não enviar dados pessoais; EEE/CH/UK exigem plano pago',
   '["https://ai.google.dev/gemini-api/terms-archive/terms_10_07_25"]'),
  ('gemini','paid','no','Logs por período limitado (abuso e exigência legal)','','','',
   '["https://ai.google.dev/gemini-api/terms-archive/terms_10_07_25"]'),
  ('groq','free','unconfirmed','Fontes divergem: sem retenção por padrão ou até 30 dias','','','Proibido contornar limites gratuitos',
   '["https://console.groq.com/docs/your-data","https://console.groq.com/docs/legal/services-agreement"]'),
  ('cloudflare','free','no','Sem armazenamento salvo recursos com estado escolhidos','','','',
   '["https://developers.cloudflare.com/workers-ai/privacy/"]'),
  ('mistral','free','yes','Não confirmado','','','Plano Experiment; há opção de opt-out, fontes divergem',
   '["https://help.mistral.ai/en/articles/450104-how-can-i-try-the-api-for-free-with-the-experiment-plan"]')
ON CONFLICT (provider, plan) DO NOTHING;

NOTIFY pgrst, 'reload schema';
