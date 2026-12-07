-- Corrige erro PostgreSQL 42804 (datatype_mismatch) em public.set_user_admin_role.
-- Em produção, profiles.full_name é TEXT, mas a função retorna VARCHAR. O RETURN QUERY
-- falhava após o UPDATE e desfazia a transação. Única mudança: cast nas colunas retornadas.

CREATE OR REPLACE FUNCTION public.set_user_admin_role(
  p_target_user_id UUID,
  p_is_admin BOOLEAN
)
RETURNS TABLE (
  id UUID,
  username VARCHAR(30),
  full_name VARCHAR(120),
  role VARCHAR(20)
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_target_role VARCHAR(20);
  v_target_email TEXT;
  v_next_role VARCHAR(20);
BEGIN
  IF NOT public.is_founder() THEN
    RAISE EXCEPTION 'Apenas o fundador pode conceder ou revogar o papel de administrador.'
      USING ERRCODE = '42501';
  END IF;

  IF p_target_user_id IS NULL THEN
    RAISE EXCEPTION 'Usuário alvo obrigatório.'
      USING ERRCODE = '22023';
  END IF;

  SELECT p.role, lower(p.email)
  INTO v_target_role, v_target_email
  FROM public.profiles p
  WHERE p.id = p_target_user_id;

  IF v_target_role IS NULL THEN
    RAISE EXCEPTION 'Usuário alvo não encontrado.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_target_role = 'founder' OR v_target_email = 'gustavo.mnf12@gmail.com' THEN
    RAISE EXCEPTION 'O papel founder é imutável e não pode ser alterado.'
      USING ERRCODE = '42501';
  END IF;

  v_next_role := CASE WHEN COALESCE(p_is_admin, FALSE) THEN 'admin' ELSE 'student' END;

  BEGIN
    PERFORM set_config('codit.founder_role_rpc', '1', true);

    UPDATE public.profiles
    SET role = v_next_role, updated_at = NOW()
    WHERE profiles.id = p_target_user_id;

    PERFORM set_config('codit.founder_role_rpc', '', true);
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('codit.founder_role_rpc', '', true);
    RAISE;
  END;

  RETURN QUERY
  SELECT p.id, p.username::VARCHAR, p.full_name::VARCHAR, p.role::VARCHAR
  FROM public.profiles p
  WHERE p.id = p_target_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.set_user_admin_role(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_user_admin_role(UUID, BOOLEAN) TO authenticated;
