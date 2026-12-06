-- ==============================================================================
-- Codit — Turmas (professor/alunos), trilhas atribuídas e progresso agregado
-- ==============================================================================
-- Qualquer usuário pode criar até 5 turmas e é o "professor" delas. Alunos entram
-- por código de convite e o dono vê apenas @usuário, nome e progresso nas trilhas
-- atribuídas (nunca e-mail). Escritas só por RPC `SECURITY DEFINER`.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.classrooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL
    CONSTRAINT fk_classrooms_owner_id REFERENCES public.profiles(id) ON DELETE CASCADE,
  name VARCHAR(80) NOT NULL
    CONSTRAINT chk_classrooms_name CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
  invite_code VARCHAR(10) NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_classrooms_owner ON public.classrooms (owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.classroom_members (
  classroom_id UUID NOT NULL
    CONSTRAINT fk_classroom_members_classroom REFERENCES public.classrooms(id) ON DELETE CASCADE,
  user_id UUID NOT NULL
    CONSTRAINT fk_classroom_members_user REFERENCES public.profiles(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (classroom_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_classroom_members_user ON public.classroom_members (user_id);

CREATE TABLE IF NOT EXISTS public.classroom_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  classroom_id UUID NOT NULL
    CONSTRAINT fk_classroom_assignments_classroom REFERENCES public.classrooms(id) ON DELETE CASCADE,
  track_id UUID NOT NULL
    CONSTRAINT fk_classroom_assignments_track REFERENCES public.tracks(id) ON DELETE CASCADE,
  due_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_classroom_assignments UNIQUE (classroom_id, track_id)
);

DROP TRIGGER IF EXISTS trg_classrooms_set_updated_at ON public.classrooms;
CREATE TRIGGER trg_classrooms_set_updated_at
  BEFORE UPDATE ON public.classrooms
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.is_classroom_owner(p_classroom_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.classrooms c WHERE c.id = p_classroom_id AND c.owner_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_classroom_member(p_classroom_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.classroom_members m
    WHERE m.classroom_id = p_classroom_id AND m.user_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION public.is_classroom_owner(UUID), public.is_classroom_member(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_classroom_owner(UUID), public.is_classroom_member(UUID) TO authenticated;

ALTER TABLE public.classrooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classroom_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classroom_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS classrooms_select_related ON public.classrooms;
CREATE POLICY classrooms_select_related ON public.classrooms
  FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.is_classroom_member(id));

DROP POLICY IF EXISTS classroom_members_select_related ON public.classroom_members;
CREATE POLICY classroom_members_select_related ON public.classroom_members
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_classroom_owner(classroom_id));

DROP POLICY IF EXISTS classroom_assignments_select_related ON public.classroom_assignments;
CREATE POLICY classroom_assignments_select_related ON public.classroom_assignments
  FOR SELECT TO authenticated
  USING (public.is_classroom_owner(classroom_id) OR public.is_classroom_member(classroom_id));

REVOKE ALL ON TABLE public.classrooms, public.classroom_members, public.classroom_assignments
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.classrooms, public.classroom_members, public.classroom_assignments
  TO authenticated;

-- ------------------------------------------------------------------------------
-- RPCs
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_classroom(p_name TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_name TEXT := btrim(COALESCE(p_name, ''));
  v_code TEXT;
  v_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta para criar uma turma.' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_name) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'O nome da turma deve ter entre 2 e 80 caracteres.' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.classrooms WHERE owner_id = v_uid) >= 5 THEN
    RAISE EXCEPTION 'Limite de 5 turmas por professor atingido.' USING ERRCODE = '22023';
  END IF;

  LOOP
    v_code := upper(substr(md5(gen_random_uuid()::TEXT), 1, 8));
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.classrooms WHERE invite_code = v_code);
  END LOOP;

  INSERT INTO public.classrooms (owner_id, name, invite_code)
  VALUES (v_uid, v_name, v_code)
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.join_classroom(p_code TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_classroom public.classrooms%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta para entrar em uma turma.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_classroom FROM public.classrooms
  WHERE invite_code = upper(btrim(COALESCE(p_code, '')));

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Código de turma inválido.' USING ERRCODE = 'P0002';
  END IF;
  IF v_classroom.owner_id = v_uid THEN
    RAISE EXCEPTION 'Você já é o professor desta turma.' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.classroom_members WHERE classroom_id = v_classroom.id) >= 100 THEN
    RAISE EXCEPTION 'Esta turma atingiu o limite de 100 alunos.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.classroom_members (classroom_id, user_id)
  VALUES (v_classroom.id, v_uid)
  ON CONFLICT DO NOTHING;

  RETURN v_classroom.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.leave_classroom(p_classroom_id UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM public.classroom_members
  WHERE classroom_id = p_classroom_id AND user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.remove_classroom_member(p_classroom_id UUID, p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_classroom_owner(p_classroom_id) THEN
    RAISE EXCEPTION 'Somente o professor pode remover alunos.' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.classroom_members
  WHERE classroom_id = p_classroom_id AND user_id = p_user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_classroom(p_classroom_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_classroom_owner(p_classroom_id) THEN
    RAISE EXCEPTION 'Somente o professor pode excluir a turma.' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.classrooms WHERE id = p_classroom_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.assign_track_to_classroom(
  p_classroom_id UUID,
  p_track_id UUID,
  p_due_date DATE DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_classroom_owner(p_classroom_id) THEN
    RAISE EXCEPTION 'Somente o professor pode atribuir trilhas.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tracks WHERE id = p_track_id AND is_published) THEN
    RAISE EXCEPTION 'Trilha não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.classroom_assignments (classroom_id, track_id, due_date)
  VALUES (p_classroom_id, p_track_id, p_due_date)
  ON CONFLICT (classroom_id, track_id) DO UPDATE SET due_date = EXCLUDED.due_date;
END;
$$;

CREATE OR REPLACE FUNCTION public.unassign_track_from_classroom(p_classroom_id UUID, p_track_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_classroom_owner(p_classroom_id) THEN
    RAISE EXCEPTION 'Somente o professor pode remover atribuições.' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.classroom_assignments
  WHERE classroom_id = p_classroom_id AND track_id = p_track_id;
END;
$$;

DROP FUNCTION IF EXISTS public.list_my_classrooms();

CREATE OR REPLACE FUNCTION public.list_my_classrooms()
RETURNS TABLE (
  id UUID,
  name TEXT,
  role TEXT,
  invite_code TEXT,
  owner_username TEXT,
  member_count BIGINT,
  created_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    c.id,
    c.name::TEXT,
    CASE WHEN c.owner_id = auth.uid() THEN 'owner' ELSE 'member' END,
    CASE WHEN c.owner_id = auth.uid() THEN c.invite_code::TEXT ELSE NULL END,
    p.username::TEXT,
    (SELECT count(*) FROM public.classroom_members m WHERE m.classroom_id = c.id),
    c.created_at
  FROM public.classrooms c
  JOIN public.profiles p ON p.id = c.owner_id
  WHERE auth.uid() IS NOT NULL
    AND (c.owner_id = auth.uid() OR public.is_classroom_member(c.id))
  ORDER BY c.created_at DESC;
$$;

DROP FUNCTION IF EXISTS public.get_classroom_progress(UUID);

CREATE OR REPLACE FUNCTION public.get_classroom_progress(p_classroom_id UUID)
RETURNS TABLE (
  user_id UUID,
  username TEXT,
  full_name TEXT,
  completed_lessons BIGINT,
  total_lessons BIGINT,
  last_activity TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_classroom_owner(p_classroom_id) THEN
    RAISE EXCEPTION 'Somente o professor pode ver o progresso da turma.' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH assigned_lessons AS (
    SELECT l.id
    FROM public.classroom_assignments a
    JOIN public.lessons l ON l.track_id = a.track_id AND l.is_published
    WHERE a.classroom_id = p_classroom_id
  )
  SELECT
    m.user_id,
    pr.username::TEXT,
    pr.full_name::TEXT,
    (SELECT count(*) FROM public.user_lesson_progress up
       WHERE up.user_id = m.user_id AND up.status = 'completed'
         AND up.lesson_id IN (SELECT id FROM assigned_lessons)),
    (SELECT count(*) FROM assigned_lessons),
    (SELECT max(up.last_attempt_at) FROM public.user_lesson_progress up
       WHERE up.user_id = m.user_id AND up.lesson_id IN (SELECT id FROM assigned_lessons))
  FROM public.classroom_members m
  JOIN public.profiles pr ON pr.id = m.user_id
  WHERE m.classroom_id = p_classroom_id
  ORDER BY pr.username;
END;
$$;

REVOKE ALL ON FUNCTION
  public.create_classroom(TEXT), public.join_classroom(TEXT), public.leave_classroom(UUID),
  public.remove_classroom_member(UUID, UUID), public.delete_classroom(UUID),
  public.assign_track_to_classroom(UUID, UUID, DATE), public.unassign_track_from_classroom(UUID, UUID),
  public.list_my_classrooms(), public.get_classroom_progress(UUID)
FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION
  public.create_classroom(TEXT), public.join_classroom(TEXT), public.leave_classroom(UUID),
  public.remove_classroom_member(UUID, UUID), public.delete_classroom(UUID),
  public.assign_track_to_classroom(UUID, UUID, DATE), public.unassign_track_from_classroom(UUID, UUID),
  public.list_my_classrooms(), public.get_classroom_progress(UUID)
TO authenticated;

NOTIFY pgrst, 'reload schema';
