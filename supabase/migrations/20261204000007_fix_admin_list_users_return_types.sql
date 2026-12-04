-- Corrige erro PostgreSQL 42804 (datatype_mismatch) em public.admin_list_users
-- causado pelo CASE removendo typmod de VARCHAR(255) e divergências VARCHAR(N)/TEXT.

DROP FUNCTION IF EXISTS public.admin_list_users(TEXT, INT);

CREATE OR REPLACE FUNCTION public.admin_list_users(
  p_query TEXT DEFAULT '',
  p_limit INT DEFAULT 30
)
RETURNS TABLE (
  id UUID,
  username TEXT,
  full_name TEXT,
  email TEXT,
  avatar_url TEXT,
  avatar_path TEXT,
  role TEXT,
  discord_badges JSONB,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_is_founder BOOLEAN;
  v_clean TEXT := lower(btrim(COALESCE(p_query, '')));
  v_safe_limit INT := LEAST(GREATEST(COALESCE(p_limit, 30), 1), 100);
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acesso restrito a administradores.'
      USING ERRCODE = '42501';
  END IF;

  v_is_founder := public.is_founder();
  v_clean := regexp_replace(v_clean, '^@+', '');

  RETURN QUERY
  SELECT
    p.id,
    p.username::TEXT,
    p.full_name::TEXT,
    CASE WHEN v_is_founder THEN p.email::TEXT ELSE NULL::TEXT END AS email,
    p.avatar_url::TEXT,
    p.avatar_path::TEXT,
    p.role::TEXT,
    COALESCE(p.discord_badges, '[]'::jsonb) AS discord_badges,
    p.created_at
  FROM public.profiles p
  WHERE v_clean = ''
     OR lower(COALESCE(p.username, '')) LIKE '%' || v_clean || '%'
     OR lower(COALESCE(p.full_name, '')) LIKE '%' || v_clean || '%'
     OR (v_is_founder AND lower(COALESCE(p.email, '')) LIKE '%' || v_clean || '%')
  ORDER BY
    CASE p.role
      WHEN 'founder' THEN 0
      WHEN 'admin' THEN 1
      ELSE 2
    END ASC,
    p.created_at DESC
  LIMIT v_safe_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_users(TEXT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_users(TEXT, INT) TO authenticated;
