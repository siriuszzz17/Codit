-- ==============================================================================
-- Codit (TCC-Codit) — Web Push Notifications (VAPID / RFC 8291)
-- ==============================================================================
-- Estende `public.push_devices` para suportar inscrições Web Push (`platform = 'web'`)
-- com chaves `p256dh` e `auth_secret` (endpoint HTTPS armazenado em `token`),
-- preservando RLS estrita por `user_id`, poda de 10 dispositivos e limpeza via
-- `unregister_push_device` / `delete_my_account`.
-- ==============================================================================

ALTER TABLE public.push_devices
  ADD COLUMN IF NOT EXISTS p256dh TEXT NULL,
  ADD COLUMN IF NOT EXISTS auth_secret TEXT NULL;

ALTER TABLE public.push_devices
  DROP CONSTRAINT IF EXISTS chk_push_devices_platform;

ALTER TABLE public.push_devices
  ADD CONSTRAINT chk_push_devices_platform
  CHECK (platform IN ('android', 'web'));

ALTER TABLE public.push_devices
  DROP CONSTRAINT IF EXISTS chk_push_devices_web_keys;

ALTER TABLE public.push_devices
  ADD CONSTRAINT chk_push_devices_web_keys
  CHECK (
    (
      platform = 'android'
      AND p256dh IS NULL
      AND auth_secret IS NULL
    )
    OR (
      platform = 'web'
      AND token LIKE 'https://%'
      AND p256dh IS NOT NULL
      AND char_length(btrim(p256dh)) BETWEEN 40 AND 200
      AND auth_secret IS NOT NULL
      AND char_length(btrim(auth_secret)) BETWEEN 16 AND 100
    )
  );

CREATE OR REPLACE FUNCTION public.register_web_push_device(
  p_endpoint TEXT,
  p_p256dh TEXT,
  p_auth TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_clean_endpoint TEXT;
  v_clean_p256dh TEXT;
  v_clean_auth TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória para registrar notificações Web Push.'
      USING ERRCODE = '42501';
  END IF;

  v_clean_endpoint := NULLIF(btrim(COALESCE(p_endpoint, '')), '');
  v_clean_p256dh := NULLIF(btrim(COALESCE(p_p256dh, '')), '');
  v_clean_auth := NULLIF(btrim(COALESCE(p_auth, '')), '');

  IF v_clean_endpoint IS NULL
     OR v_clean_endpoint NOT LIKE 'https://%'
     OR char_length(v_clean_endpoint) < 20
     OR char_length(v_clean_endpoint) > 4096 THEN
    RAISE EXCEPTION 'Endpoint de inscrição Web Push inválido.'
      USING ERRCODE = '22023';
  END IF;

  IF v_clean_p256dh IS NULL
     OR char_length(v_clean_p256dh) < 40
     OR char_length(v_clean_p256dh) > 200
     OR v_clean_p256dh !~ '^[A-Za-z0-9+/_=-]+$' THEN
    RAISE EXCEPTION 'Chave p256dh de inscrição Web Push inválida.'
      USING ERRCODE = '22023';
  END IF;

  IF v_clean_auth IS NULL
     OR char_length(v_clean_auth) < 16
     OR char_length(v_clean_auth) > 100
     OR v_clean_auth !~ '^[A-Za-z0-9+/_=-]+$' THEN
    RAISE EXCEPTION 'Segredo auth de inscrição Web Push inválido.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.push_devices (
    user_id,
    platform,
    token,
    p256dh,
    auth_secret,
    updated_at,
    last_seen_at
  )
  VALUES (
    v_user_id,
    'web',
    v_clean_endpoint,
    v_clean_p256dh,
    v_clean_auth,
    NOW(),
    NOW()
  )
  ON CONFLICT (token)
  DO UPDATE SET
    user_id = EXCLUDED.user_id,
    platform = 'web',
    p256dh = EXCLUDED.p256dh,
    auth_secret = EXCLUDED.auth_secret,
    updated_at = NOW(),
    last_seen_at = NOW();

  UPDATE public.profiles
  SET notification_prefs = jsonb_set(
    COALESCE(notification_prefs, '{}'::jsonb),
    '{browser_push_enabled}',
    'true'::jsonb,
    true
  )
  WHERE id = v_user_id
    AND COALESCE((notification_prefs->>'browser_push_enabled')::boolean, false) = false;

  DELETE FROM public.push_devices
  WHERE id IN (
    SELECT pd.id
    FROM public.push_devices pd
    WHERE pd.user_id = v_user_id
    ORDER BY pd.last_seen_at DESC, pd.id DESC
    OFFSET 10
  );
END;
$$;

REVOKE ALL ON FUNCTION public.register_web_push_device(TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_web_push_device(TEXT, TEXT, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
