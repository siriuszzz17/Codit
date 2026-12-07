-- ==============================================================================
-- Codit — Diferenciais de aprendizagem
-- ==============================================================================
-- 1. Conceitos por lição e domínio por conceito (`get_concept_mastery`).
-- 2. Linha do tempo das tentativas (replay), com consentimento do aluno por turma.
-- 3. Aula ao vivo: sessão da turma e status dos alunos via `postgres_changes`.
-- 4. Trilha privada da turma para exercícios criados pelo professor.
-- 5. Duelos de código entre amigos.
-- 6. Certificados de trilha verificáveis por código público.
-- 7. Exportação LGPD, retenção de 90 dias e políticas Realtime dos novos tópicos.
-- Escritas somente por RPC `SECURITY DEFINER`; leitura direta limitada por RLS.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Conceitos por lição
-- ------------------------------------------------------------------------------

ALTER TABLE public.lessons ADD COLUMN IF NOT EXISTS concepts TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE public.lessons DROP CONSTRAINT IF EXISTS chk_lessons_concepts;
ALTER TABLE public.lessons ADD CONSTRAINT chk_lessons_concepts CHECK (cardinality(concepts) <= 6);
CREATE INDEX IF NOT EXISTS idx_lessons_concepts ON public.lessons USING GIN (concepts);

-- public.lessons usa GRANT SELECT por coluna (solution_code e hints ficam ocultos).
GRANT SELECT (concepts) ON public.lessons TO anon, authenticated;

-- Classificação inicial por palavras-chave do enunciado e da solução de referência.
UPDATE public.lessons l
SET concepts = ARRAY(
  SELECT v.concept
  FROM (
    SELECT lower(COALESCE(l.title, '') || ' ' || COALESCE(l.content_md, '') || ' '
      || COALESCE(l.solution_code, '') || ' ' || COALESCE(l.starter_code, '')) AS body
  ) src
  CROSS JOIN LATERAL (
    VALUES
      ('condicionais', src.body ~ '\m(if|elif|else|switch)\M|condicion'),
      ('lacos', src.body ~ '\m(for|while)\M|laço|laco|loop|percorr|itera'),
      ('strings', src.body ~ 'string|texto|palavra|caracter|\.split|\.join|upper|lower|\.trim'),
      ('listas', src.body ~ 'array|lista|\.map\(|\.filter\(|\.reduce\(|append\(|\.push\('),
      ('objetos', src.body ~ 'objeto|dicion|\mdict\M|chave|propriedade'),
      ('recursao', src.body ~ 'recurs'),
      ('matematica', src.body ~ 'soma|média|media|fatorial|primo|\mpar\M|ímpar|impar|math\.|potên|poten'),
      ('consultas-sql', l.language = 'sql'),
      ('html-css', l.language = 'html'),
      ('tipagem', l.language = 'typescript')
  ) AS v(concept, hit)
  WHERE v.hit
  ORDER BY v.concept
  LIMIT 6
)
WHERE cardinality(l.concepts) = 0;

-- ------------------------------------------------------------------------------
-- 4a. Trilha privada da turma (precisa existir antes das funções que a filtram)
-- ------------------------------------------------------------------------------

ALTER TABLE public.tracks
  ADD COLUMN IF NOT EXISTS classroom_id UUID
    CONSTRAINT fk_tracks_classroom_id REFERENCES public.classrooms(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX IF NOT EXISTS uq_tracks_classroom ON public.tracks (classroom_id)
  WHERE classroom_id IS NOT NULL;

DROP POLICY IF EXISTS tracks_select_published ON public.tracks;
CREATE POLICY tracks_select_published
  ON public.tracks
  FOR SELECT
  TO anon, authenticated
  USING (is_published = TRUE AND classroom_id IS NULL);

DROP POLICY IF EXISTS tracks_select_classroom ON public.tracks;
CREATE POLICY tracks_select_classroom
  ON public.tracks
  FOR SELECT
  TO authenticated
  USING (
    is_published = TRUE
    AND classroom_id IS NOT NULL
    AND (public.is_classroom_owner(classroom_id) OR public.is_classroom_member(classroom_id))
  );
-- lessons_select_published consulta public.tracks sob RLS: lições de trilha privada
-- ficam visíveis só para professor e alunos da turma.

CREATE OR REPLACE FUNCTION public.can_access_track(p_track_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.tracks t
    WHERE t.id = p_track_id
      AND t.is_published
      AND (
        t.classroom_id IS NULL
        OR public.is_classroom_owner(t.classroom_id)
        OR public.is_classroom_member(t.classroom_id)
      )
  );
$$;

REVOKE ALL ON FUNCTION public.can_access_track(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_track(UUID) TO authenticated;

-- O desafio diário nunca sorteia exercício privado de turma.
CREATE OR REPLACE FUNCTION public._pick_daily_challenge_lesson_id(
  p_user_id UUID,
  p_date DATE
)
RETURNS TABLE (
  lesson_id UUID,
  user_level VARCHAR(20)
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_completed_count INTEGER := 0;
  v_level VARCHAR(20) := 'beginner';
  v_pool UUID[];
  v_pool_size INTEGER := 0;
  v_index INTEGER := 1;
BEGIN
  SELECT COUNT(*)::INTEGER
  INTO v_completed_count
  FROM public.user_lesson_progress ulp
  WHERE ulp.user_id = p_user_id
    AND ulp.status = 'completed';

  IF v_completed_count >= 4 THEN
    v_level := 'intermediate';
  ELSE
    v_level := 'beginner';
  END IF;

  SELECT array_agg(l.id ORDER BY t.order_index ASC, l.order_index ASC, l.id ASC)
  INTO v_pool
  FROM public.lessons l
  JOIN public.tracks t ON t.id = l.track_id
  WHERE l.is_published = TRUE
    AND t.is_published = TRUE
    AND t.classroom_id IS NULL
    AND (
      (v_level = 'beginner' AND COALESCE(l.difficulty, 'beginner') = 'beginner')
      OR (v_level = 'intermediate' AND COALESCE(l.difficulty, 'beginner') IN ('intermediate', 'advanced'))
    );

  IF v_pool IS NULL OR cardinality(v_pool) = 0 THEN
    SELECT array_agg(l.id ORDER BY t.order_index ASC, l.order_index ASC, l.id ASC)
    INTO v_pool
    FROM public.lessons l
    JOIN public.tracks t ON t.id = l.track_id
    WHERE l.is_published = TRUE
      AND t.is_published = TRUE
      AND t.classroom_id IS NULL;
  END IF;

  v_pool_size := COALESCE(cardinality(v_pool), 0);
  IF v_pool_size = 0 THEN
    RETURN;
  END IF;

  v_index := (ABS(hashtext(p_date::TEXT || ':' || v_level)) % v_pool_size) + 1;

  lesson_id := v_pool[v_index];
  user_level := v_level;
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public._pick_daily_challenge_lesson_id(UUID, DATE) FROM PUBLIC, anon, authenticated;

-- A trilha privada de uma turma não pode ser atribuída a outra turma.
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
  IF NOT EXISTS (
    SELECT 1 FROM public.tracks
    WHERE id = p_track_id
      AND is_published
      AND (classroom_id IS NULL OR classroom_id = p_classroom_id)
  ) THEN
    RAISE EXCEPTION 'Trilha não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.classroom_assignments (classroom_id, track_id, due_date)
  VALUES (p_classroom_id, p_track_id, p_due_date)
  ON CONFLICT (classroom_id, track_id) DO UPDATE SET due_date = EXCLUDED.due_date;
END;
$$;

-- ------------------------------------------------------------------------------
-- 1b. Domínio por conceito (contagens brutas; a nota é calculada no cliente)
-- ------------------------------------------------------------------------------

DROP FUNCTION IF EXISTS public.get_concept_mastery();

CREATE OR REPLACE FUNCTION public.get_concept_mastery()
RETURNS TABLE (
  concept TEXT,
  lessons_total INTEGER,
  lessons_completed INTEGER,
  submissions INTEGER,
  failed_submissions INTEGER,
  reviews_total INTEGER,
  reviews_passed INTEGER,
  reviews_due INTEGER,
  next_lesson_slug TEXT,
  next_lesson_title TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH visible AS (
    SELECT l.id, l.slug, l.title, l.order_index AS lesson_order, t.order_index AS track_order,
           unnest(l.concepts) AS concept
    FROM public.lessons l
    JOIN public.tracks t ON t.id = l.track_id
    WHERE auth.uid() IS NOT NULL
      AND l.is_published
      AND t.is_published
      AND (
        t.classroom_id IS NULL
        OR public.is_classroom_owner(t.classroom_id)
        OR public.is_classroom_member(t.classroom_id)
      )
  ),
  subs AS (
    SELECT s.lesson_id,
           count(*)::INTEGER AS total,
           (count(*) FILTER (WHERE NOT s.passed))::INTEGER AS failed
    FROM public.exercise_submissions s
    WHERE s.user_id = auth.uid()
    GROUP BY s.lesson_id
  ),
  per_lesson AS (
    SELECT v.*, p.status,
           COALESCE(sb.total, 0) AS sub_total,
           COALESCE(sb.failed, 0) AS sub_failed,
           COALESCE(r.reviews_total, 0) AS rev_total,
           COALESCE(r.reviews_passed, 0) AS rev_passed,
           r.next_review_at
    FROM visible v
    LEFT JOIN public.user_lesson_progress p ON p.lesson_id = v.id AND p.user_id = auth.uid()
    LEFT JOIN subs sb ON sb.lesson_id = v.id
    LEFT JOIN public.lesson_reviews r ON r.lesson_id = v.id AND r.user_id = auth.uid()
  )
  SELECT
    pl.concept,
    count(*)::INTEGER,
    (count(*) FILTER (WHERE pl.status = 'completed'))::INTEGER,
    sum(pl.sub_total)::INTEGER,
    sum(pl.sub_failed)::INTEGER,
    sum(pl.rev_total)::INTEGER,
    sum(pl.rev_passed)::INTEGER,
    (count(*) FILTER (WHERE pl.next_review_at IS NOT NULL AND pl.next_review_at <= NOW()))::INTEGER,
    (array_agg(pl.slug ORDER BY pl.track_order, pl.lesson_order)
       FILTER (WHERE pl.status IS DISTINCT FROM 'completed'))[1],
    (array_agg(pl.title ORDER BY pl.track_order, pl.lesson_order)
       FILTER (WHERE pl.status IS DISTINCT FROM 'completed'))[1]
  FROM per_lesson pl
  GROUP BY pl.concept
  ORDER BY pl.concept;
$$;

-- ------------------------------------------------------------------------------
-- 2. Linha do tempo das tentativas (replay)
-- ------------------------------------------------------------------------------

ALTER TABLE public.classroom_members
  ADD COLUMN IF NOT EXISTS replay_consent BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS public.lesson_attempt_timelines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL
    CONSTRAINT fk_attempt_timelines_user REFERENCES public.profiles(id) ON DELETE CASCADE,
  lesson_id UUID NOT NULL
    CONSTRAINT fk_attempt_timelines_lesson REFERENCES public.lessons(id) ON DELETE CASCADE,
  events JSONB NOT NULL,
  duration_ms INTEGER NOT NULL
    CONSTRAINT chk_attempt_timelines_duration CHECK (duration_ms BETWEEN 0 AND 14400000),
  event_count INTEGER NOT NULL
    CONSTRAINT chk_attempt_timelines_event_count CHECK (event_count BETWEEN 1 AND 5000),
  run_count INTEGER NOT NULL DEFAULT 0
    CONSTRAINT chk_attempt_timelines_run_count CHECK (run_count BETWEEN 0 AND 500),
  pasted_chars INTEGER NOT NULL DEFAULT 0
    CONSTRAINT chk_attempt_timelines_pasted CHECK (pasted_chars >= 0),
  passed BOOLEAN NOT NULL DEFAULT FALSE,
  final_passed_cases INTEGER NOT NULL DEFAULT 0,
  total_cases INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_attempt_timelines_events CHECK (
    jsonb_typeof(events) = 'array' AND octet_length(events::TEXT) <= 262144
  )
);

CREATE INDEX IF NOT EXISTS idx_attempt_timelines_user_lesson
  ON public.lesson_attempt_timelines (user_id, lesson_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_attempt_timelines_created
  ON public.lesson_attempt_timelines (created_at);

ALTER TABLE public.lesson_attempt_timelines ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS attempt_timelines_select_own ON public.lesson_attempt_timelines;
CREATE POLICY attempt_timelines_select_own ON public.lesson_attempt_timelines
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

REVOKE ALL ON TABLE public.lesson_attempt_timelines FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.lesson_attempt_timelines TO authenticated;

-- Dono da tentativa ou professor de uma turma em que o aluno consentiu e cuja
-- trilha atribuída contém a lição.
CREATE OR REPLACE FUNCTION public.can_view_attempt_timelines(p_student_id UUID, p_lesson_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    auth.uid() = p_student_id
    OR EXISTS (
      SELECT 1
      FROM public.classrooms c
      JOIN public.classroom_members m
        ON m.classroom_id = c.id AND m.user_id = p_student_id AND m.replay_consent
      JOIN public.classroom_assignments a ON a.classroom_id = c.id
      JOIN public.lessons l ON l.track_id = a.track_id AND l.id = p_lesson_id
      WHERE c.owner_id = auth.uid()
    )
  );
$$;

REVOKE ALL ON FUNCTION public.can_view_attempt_timelines(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_view_attempt_timelines(UUID, UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.save_lesson_attempt_timeline(
  p_lesson_id UUID,
  p_events JSONB,
  p_duration_ms INTEGER,
  p_run_count INTEGER,
  p_pasted_chars INTEGER,
  p_passed BOOLEAN,
  p_passed_cases INTEGER,
  p_total_cases INTEGER
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_id UUID;
  v_count INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta para salvar a tentativa.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.lessons l
    WHERE l.id = p_lesson_id AND l.is_published AND public.can_access_track(l.track_id)
  ) THEN
    RAISE EXCEPTION 'Lição não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  IF jsonb_typeof(p_events) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Linha do tempo inválida.' USING ERRCODE = '22023';
  END IF;
  v_count := jsonb_array_length(p_events);
  IF v_count NOT BETWEEN 1 AND 5000 OR octet_length(p_events::TEXT) > 262144 THEN
    RAISE EXCEPTION 'Linha do tempo excede o limite de tamanho.' USING ERRCODE = '22023';
  END IF;
  IF (
    SELECT count(*) FROM public.lesson_attempt_timelines
    WHERE user_id = v_uid AND created_at > NOW() - INTERVAL '10 minutes'
  ) >= 30 THEN
    RAISE EXCEPTION 'Muitas tentativas salvas em pouco tempo.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.lesson_attempt_timelines (
    user_id, lesson_id, events, duration_ms, event_count, run_count, pasted_chars,
    passed, final_passed_cases, total_cases
  ) VALUES (
    v_uid, p_lesson_id, p_events,
    LEAST(GREATEST(COALESCE(p_duration_ms, 0), 0), 14400000),
    v_count,
    LEAST(GREATEST(COALESCE(p_run_count, 0), 0), 500),
    GREATEST(COALESCE(p_pasted_chars, 0), 0),
    COALESCE(p_passed, FALSE),
    GREATEST(COALESCE(p_passed_cases, 0), 0),
    GREATEST(COALESCE(p_total_cases, 0), 0)
  )
  RETURNING id INTO v_id;

  -- Guarda só as 20 tentativas mais recentes por lição.
  DELETE FROM public.lesson_attempt_timelines
  WHERE id IN (
    SELECT id FROM public.lesson_attempt_timelines
    WHERE user_id = v_uid AND lesson_id = p_lesson_id
    ORDER BY created_at DESC
    OFFSET 20
  );

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_classroom_replay_consent(p_classroom_id UUID, p_consent BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.classroom_members
  SET replay_consent = COALESCE(p_consent, FALSE)
  WHERE classroom_id = p_classroom_id AND user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Você não participa desta turma.' USING ERRCODE = '42501';
  END IF;
END;
$$;

DROP FUNCTION IF EXISTS public.list_attempt_timelines(UUID, UUID);

CREATE OR REPLACE FUNCTION public.list_attempt_timelines(p_user_id UUID, p_lesson_id UUID DEFAULT NULL)
RETURNS TABLE (
  id UUID,
  lesson_id UUID,
  lesson_slug TEXT,
  lesson_title TEXT,
  duration_ms INTEGER,
  event_count INTEGER,
  run_count INTEGER,
  pasted_chars INTEGER,
  passed BOOLEAN,
  final_passed_cases INTEGER,
  total_cases INTEGER,
  created_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT t.id, t.lesson_id, l.slug::TEXT, l.title::TEXT, t.duration_ms, t.event_count, t.run_count,
         t.pasted_chars, t.passed, t.final_passed_cases, t.total_cases, t.created_at
  FROM public.lesson_attempt_timelines t
  JOIN public.lessons l ON l.id = t.lesson_id
  WHERE t.user_id = p_user_id
    AND (p_lesson_id IS NULL OR t.lesson_id = p_lesson_id)
    AND public.can_view_attempt_timelines(t.user_id, t.lesson_id)
  ORDER BY t.created_at DESC
  LIMIT 60;
$$;

CREATE OR REPLACE FUNCTION public.get_attempt_timeline(p_timeline_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.lesson_attempt_timelines%ROWTYPE;
BEGIN
  SELECT * INTO v_row FROM public.lesson_attempt_timelines WHERE id = p_timeline_id;
  IF NOT FOUND OR NOT public.can_view_attempt_timelines(v_row.user_id, v_row.lesson_id) THEN
    RAISE EXCEPTION 'Tentativa não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  RETURN jsonb_build_object(
    'id', v_row.id,
    'user_id', v_row.user_id,
    'lesson_id', v_row.lesson_id,
    'events', v_row.events,
    'duration_ms', v_row.duration_ms,
    'run_count', v_row.run_count,
    'pasted_chars', v_row.pasted_chars,
    'passed', v_row.passed,
    'final_passed_cases', v_row.final_passed_cases,
    'total_cases', v_row.total_cases,
    'created_at', v_row.created_at
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 3. Aula ao vivo
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.classroom_live_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  classroom_id UUID NOT NULL
    CONSTRAINT fk_live_sessions_classroom REFERENCES public.classrooms(id) ON DELETE CASCADE,
  lesson_id UUID
    CONSTRAINT fk_live_sessions_lesson REFERENCES public.lessons(id) ON DELETE SET NULL,
  started_by UUID NOT NULL
    CONSTRAINT fk_live_sessions_started_by REFERENCES public.profiles(id) ON DELETE CASCADE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_live_sessions_active
  ON public.classroom_live_sessions (classroom_id) WHERE ended_at IS NULL;

CREATE TABLE IF NOT EXISTS public.classroom_live_status (
  session_id UUID NOT NULL
    CONSTRAINT fk_live_status_session REFERENCES public.classroom_live_sessions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL
    CONSTRAINT fk_live_status_user REFERENCES public.profiles(id) ON DELETE CASCADE,
  classroom_id UUID NOT NULL
    CONSTRAINT fk_live_status_classroom REFERENCES public.classrooms(id) ON DELETE CASCADE,
  lesson_id UUID
    CONSTRAINT fk_live_status_lesson REFERENCES public.lessons(id) ON DELETE SET NULL,
  activity VARCHAR(12) NOT NULL DEFAULT 'idle'
    CONSTRAINT chk_live_status_activity CHECK (activity IN ('idle', 'typing', 'running', 'passed', 'failing')),
  passed_cases INTEGER NOT NULL DEFAULT 0,
  total_cases INTEGER NOT NULL DEFAULT 0,
  code_snapshot TEXT
    CONSTRAINT chk_live_status_code CHECK (code_snapshot IS NULL OR char_length(code_snapshot) <= 20000),
  help_requested BOOLEAN NOT NULL DEFAULT FALSE,
  help_message VARCHAR(200),
  teacher_note VARCHAR(400),
  teacher_note_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (session_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_live_status_classroom ON public.classroom_live_status (classroom_id);

ALTER TABLE public.classroom_live_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classroom_live_status ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS live_sessions_select_related ON public.classroom_live_sessions;
CREATE POLICY live_sessions_select_related ON public.classroom_live_sessions
  FOR SELECT TO authenticated
  USING (public.is_classroom_owner(classroom_id) OR public.is_classroom_member(classroom_id));

DROP POLICY IF EXISTS live_status_select_related ON public.classroom_live_status;
CREATE POLICY live_status_select_related ON public.classroom_live_status
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_classroom_owner(classroom_id));

REVOKE ALL ON TABLE public.classroom_live_sessions, public.classroom_live_status
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.classroom_live_sessions, public.classroom_live_status TO authenticated;

CREATE OR REPLACE FUNCTION public.start_classroom_live_session(
  p_classroom_id UUID,
  p_lesson_id UUID DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_id UUID;
  v_name TEXT;
  v_lesson_slug TEXT;
  v_lesson_title TEXT;
  v_member UUID;
BEGIN
  IF NOT public.is_classroom_owner(p_classroom_id) THEN
    RAISE EXCEPTION 'Somente o professor pode iniciar a aula ao vivo.' USING ERRCODE = '42501';
  END IF;

  IF p_lesson_id IS NOT NULL THEN
    SELECT l.slug, l.title INTO v_lesson_slug, v_lesson_title
    FROM public.lessons l
    JOIN public.classroom_assignments a ON a.track_id = l.track_id AND a.classroom_id = p_classroom_id
    WHERE l.id = p_lesson_id AND l.is_published;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Escolha uma lição de uma trilha atribuída à turma.' USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.classroom_live_sessions
  SET ended_at = NOW()
  WHERE classroom_id = p_classroom_id AND ended_at IS NULL;

  INSERT INTO public.classroom_live_sessions (classroom_id, lesson_id, started_by)
  VALUES (p_classroom_id, p_lesson_id, v_uid)
  RETURNING id INTO v_id;

  SELECT c.name INTO v_name FROM public.classrooms c WHERE c.id = p_classroom_id;

  FOR v_member IN
    SELECT m.user_id FROM public.classroom_members m
    WHERE m.classroom_id = p_classroom_id AND m.user_id <> v_uid
  LOOP
    PERFORM public.enqueue_user_notification(
      v_member,
      v_uid,
      'classroom',
      'classrooms',
      left('Aula ao vivo em "' || left(COALESCE(v_name, 'Turma'), 60) || '"', 140),
      CASE WHEN v_lesson_title IS NOT NULL
        THEN left('Lição: ' || v_lesson_title, 240)
        ELSE 'Abra a lição indicada pelo professor.'
      END,
      CASE WHEN v_lesson_slug IS NOT NULL
        THEN left('/trilhas/licao?slug=' || v_lesson_slug, 200)
        ELSE '/turmas'
      END,
      'cls_live:' || v_id::TEXT
    );
  END LOOP;

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.end_classroom_live_session(p_session_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_classroom UUID;
BEGIN
  SELECT classroom_id INTO v_classroom FROM public.classroom_live_sessions WHERE id = p_session_id;
  IF v_classroom IS NULL OR NOT public.is_classroom_owner(v_classroom) THEN
    RAISE EXCEPTION 'Somente o professor pode encerrar a aula.' USING ERRCODE = '42501';
  END IF;
  UPDATE public.classroom_live_sessions SET ended_at = NOW()
  WHERE id = p_session_id AND ended_at IS NULL;
END;
$$;

DROP FUNCTION IF EXISTS public.get_my_active_live_sessions();

CREATE OR REPLACE FUNCTION public.get_my_active_live_sessions()
RETURNS TABLE (
  session_id UUID,
  classroom_id UUID,
  classroom_name TEXT,
  role TEXT,
  lesson_id UUID,
  lesson_slug TEXT,
  lesson_title TEXT,
  started_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.id, s.classroom_id, c.name::TEXT,
         CASE WHEN c.owner_id = auth.uid() THEN 'owner' ELSE 'member' END,
         s.lesson_id, l.slug::TEXT, l.title::TEXT, s.started_at
  FROM public.classroom_live_sessions s
  JOIN public.classrooms c ON c.id = s.classroom_id
  LEFT JOIN public.lessons l ON l.id = s.lesson_id
  WHERE auth.uid() IS NOT NULL
    AND s.ended_at IS NULL
    AND s.started_at > NOW() - INTERVAL '6 hours'
    AND (c.owner_id = auth.uid() OR public.is_classroom_member(c.id))
  ORDER BY s.started_at DESC;
$$;

CREATE OR REPLACE FUNCTION public.report_classroom_live_status(
  p_session_id UUID,
  p_lesson_id UUID,
  p_activity TEXT,
  p_passed_cases INTEGER,
  p_total_cases INTEGER,
  p_code_snapshot TEXT,
  p_help_requested BOOLEAN,
  p_help_message TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_classroom UUID;
BEGIN
  SELECT s.classroom_id INTO v_classroom
  FROM public.classroom_live_sessions s
  WHERE s.id = p_session_id AND s.ended_at IS NULL;
  IF v_classroom IS NULL THEN
    RAISE EXCEPTION 'A aula ao vivo já terminou.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.classroom_members m
    WHERE m.classroom_id = v_classroom AND m.user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'Você não participa desta turma.' USING ERRCODE = '42501';
  END IF;
  IF p_activity NOT IN ('idle', 'typing', 'running', 'passed', 'failing') THEN
    RAISE EXCEPTION 'Status inválido.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.classroom_live_status AS st (
    session_id, user_id, classroom_id, lesson_id, activity, passed_cases, total_cases,
    code_snapshot, help_requested, help_message, updated_at
  ) VALUES (
    p_session_id, v_uid, v_classroom, p_lesson_id, p_activity,
    GREATEST(COALESCE(p_passed_cases, 0), 0), GREATEST(COALESCE(p_total_cases, 0), 0),
    left(p_code_snapshot, 20000), COALESCE(p_help_requested, FALSE),
    NULLIF(left(btrim(COALESCE(p_help_message, '')), 200), ''), NOW()
  )
  ON CONFLICT (session_id, user_id) DO UPDATE SET
    lesson_id = EXCLUDED.lesson_id,
    activity = EXCLUDED.activity,
    passed_cases = EXCLUDED.passed_cases,
    total_cases = EXCLUDED.total_cases,
    code_snapshot = EXCLUDED.code_snapshot,
    help_requested = EXCLUDED.help_requested,
    help_message = EXCLUDED.help_message,
    updated_at = NOW();
END;
$$;

CREATE OR REPLACE FUNCTION public.send_classroom_live_note(
  p_session_id UUID,
  p_user_id UUID,
  p_note TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_classroom UUID;
  v_note TEXT := btrim(COALESCE(p_note, ''));
BEGIN
  SELECT classroom_id INTO v_classroom
  FROM public.classroom_live_sessions WHERE id = p_session_id AND ended_at IS NULL;
  IF v_classroom IS NULL OR NOT public.is_classroom_owner(v_classroom) THEN
    RAISE EXCEPTION 'Somente o professor pode responder durante a aula.' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_note) NOT BETWEEN 1 AND 400 THEN
    RAISE EXCEPTION 'A orientação deve ter entre 1 e 400 caracteres.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.classroom_live_status
  SET teacher_note = v_note, teacher_note_at = NOW(), help_requested = FALSE, updated_at = NOW()
  WHERE session_id = p_session_id AND user_id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Aluno não está na aula ao vivo.' USING ERRCODE = 'P0002';
  END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 4b. Exercícios do professor na trilha privada da turma
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.upsert_classroom_lesson(
  p_classroom_id UUID,
  p_lesson_id UUID,
  p_title TEXT,
  p_summary TEXT,
  p_content_md TEXT,
  p_language TEXT,
  p_starter_code TEXT,
  p_solution_code TEXT,
  p_test_cases JSONB,
  p_hints JSONB,
  p_concepts TEXT[],
  p_difficulty TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_title TEXT := btrim(COALESCE(p_title, ''));
  v_name TEXT;
  v_track_id UUID;
  v_lesson_id UUID;
  v_slug TEXT;
  v_order INTEGER;
  v_case JSONB;
  v_member UUID;
  v_concepts TEXT[];
BEGIN
  IF NOT public.is_classroom_owner(p_classroom_id) THEN
    RAISE EXCEPTION 'Somente o professor pode criar exercícios da turma.' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_title) NOT BETWEEN 3 AND 120 THEN
    RAISE EXCEPTION 'O título deve ter entre 3 e 120 caracteres.' USING ERRCODE = '22023';
  END IF;
  IF p_language NOT IN ('javascript', 'python') THEN
    RAISE EXCEPTION 'Exercícios da turma aceitam JavaScript ou Python.' USING ERRCODE = '22023';
  END IF;
  IF COALESCE(p_difficulty, 'beginner') NOT IN ('beginner', 'intermediate', 'advanced') THEN
    RAISE EXCEPTION 'Dificuldade inválida.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_test_cases) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_test_cases) NOT BETWEEN 1 AND 12 THEN
    RAISE EXCEPTION 'Inclua de 1 a 12 casos de teste.' USING ERRCODE = '22023';
  END IF;
  FOR v_case IN SELECT * FROM jsonb_array_elements(p_test_cases) LOOP
    IF jsonb_typeof(v_case) <> 'object'
       OR char_length(COALESCE(v_case->>'id', '')) NOT BETWEEN 1 AND 40
       OR char_length(COALESCE(v_case->>'label', '')) NOT BETWEEN 1 AND 140
       OR char_length(COALESCE(v_case->>'expression', '')) NOT BETWEEN 1 AND 4000
       OR NOT (v_case ? 'expected') THEN
      RAISE EXCEPTION 'Caso de teste inválido: informe id, rótulo, expressão e valor esperado.' USING ERRCODE = '22023';
    END IF;
  END LOOP;
  IF jsonb_typeof(COALESCE(p_hints, '[]'::JSONB)) <> 'array'
     OR jsonb_array_length(COALESCE(p_hints, '[]'::JSONB)) > 3 THEN
    RAISE EXCEPTION 'Use no máximo 3 dicas.' USING ERRCODE = '22023';
  END IF;
  IF char_length(COALESCE(p_content_md, '')) > 12000
     OR char_length(COALESCE(p_starter_code, '')) > 8000
     OR char_length(COALESCE(p_solution_code, '')) > 8000
     OR char_length(COALESCE(p_summary, '')) > 300 THEN
    RAISE EXCEPTION 'Algum campo excede o tamanho máximo permitido.' USING ERRCODE = '22023';
  END IF;

  SELECT ARRAY(
    SELECT DISTINCT lower(btrim(c)) FROM unnest(COALESCE(p_concepts, '{}')) c
    WHERE lower(btrim(c)) ~ '^[a-z0-9-]{2,24}$'
    LIMIT 6
  ) INTO v_concepts;

  SELECT c.name INTO v_name FROM public.classrooms c WHERE c.id = p_classroom_id;

  SELECT id INTO v_track_id FROM public.tracks WHERE classroom_id = p_classroom_id;
  IF v_track_id IS NULL THEN
    INSERT INTO public.tracks (
      slug, title, description, difficulty, language, estimated_minutes, order_index,
      is_published, classroom_id
    ) VALUES (
      'turma-' || replace(p_classroom_id::TEXT, '-', ''),
      left('Exercícios · ' || COALESCE(v_name, 'Turma'), 120),
      'Exercícios criados pelo professor para esta turma.',
      'beginner', p_language, 15, 1000, TRUE, p_classroom_id
    )
    RETURNING id INTO v_track_id;

    INSERT INTO public.classroom_assignments (classroom_id, track_id)
    VALUES (p_classroom_id, v_track_id)
    ON CONFLICT (classroom_id, track_id) DO NOTHING;
  END IF;

  IF p_lesson_id IS NULL THEN
    IF (SELECT count(*) FROM public.lessons WHERE track_id = v_track_id AND is_published) >= 30 THEN
      RAISE EXCEPTION 'Limite de 30 exercícios por turma atingido.' USING ERRCODE = '22023';
    END IF;
    SELECT COALESCE(max(order_index), 0) + 1 INTO v_order FROM public.lessons WHERE track_id = v_track_id;
    v_slug := 'turma-' || substr(replace(p_classroom_id::TEXT, '-', ''), 1, 8) || '-'
      || substr(md5(gen_random_uuid()::TEXT), 1, 8);

    INSERT INTO public.lessons (
      track_id, slug, title, summary, content_md, starter_code, solution_code, language,
      difficulty, order_index, xp_reward, estimated_minutes, hints, test_cases,
      assertions_json, concepts, is_published
    ) VALUES (
      v_track_id, v_slug, v_title, COALESCE(p_summary, ''), COALESCE(p_content_md, ''),
      COALESCE(p_starter_code, ''), COALESCE(p_solution_code, ''), p_language,
      COALESCE(p_difficulty, 'beginner'), v_order, 5, 10, COALESCE(p_hints, '[]'::JSONB),
      p_test_cases, '[]'::JSONB, v_concepts, TRUE
    )
    RETURNING id INTO v_lesson_id;

    FOR v_member IN
      SELECT m.user_id FROM public.classroom_members m WHERE m.classroom_id = p_classroom_id
    LOOP
      PERFORM public.enqueue_user_notification(
        v_member,
        v_uid,
        'classroom',
        'classrooms',
        left('Novo exercício em "' || left(COALESCE(v_name, 'Turma'), 60) || '"', 140),
        left(v_title, 240),
        left('/trilhas/licao?slug=' || v_slug, 200),
        'cls_lesson:' || v_lesson_id::TEXT
      );
    END LOOP;
  ELSE
    UPDATE public.lessons SET
      title = v_title,
      summary = COALESCE(p_summary, ''),
      content_md = COALESCE(p_content_md, ''),
      starter_code = COALESCE(p_starter_code, ''),
      solution_code = COALESCE(p_solution_code, ''),
      language = p_language,
      difficulty = COALESCE(p_difficulty, 'beginner'),
      hints = COALESCE(p_hints, '[]'::JSONB),
      test_cases = p_test_cases,
      concepts = v_concepts,
      updated_at = NOW()
    WHERE id = p_lesson_id AND track_id = v_track_id
    RETURNING id, slug INTO v_lesson_id, v_slug;
    IF v_lesson_id IS NULL THEN
      RAISE EXCEPTION 'Exercício não encontrado nesta turma.' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  RETURN jsonb_build_object('lesson_id', v_lesson_id, 'slug', v_slug, 'track_id', v_track_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.archive_classroom_lesson(p_lesson_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_classroom UUID;
BEGIN
  SELECT t.classroom_id INTO v_classroom
  FROM public.lessons l JOIN public.tracks t ON t.id = l.track_id
  WHERE l.id = p_lesson_id;
  IF v_classroom IS NULL OR NOT public.is_classroom_owner(v_classroom) THEN
    RAISE EXCEPTION 'Somente o professor pode arquivar exercícios da turma.' USING ERRCODE = '42501';
  END IF;
  UPDATE public.lessons SET is_published = FALSE, updated_at = NOW() WHERE id = p_lesson_id;
END;
$$;

DROP FUNCTION IF EXISTS public.list_classroom_lessons(UUID);

CREATE OR REPLACE FUNCTION public.list_classroom_lessons(p_classroom_id UUID)
RETURNS TABLE (
  id UUID,
  slug TEXT,
  title TEXT,
  summary TEXT,
  content_md TEXT,
  language TEXT,
  difficulty TEXT,
  starter_code TEXT,
  solution_code TEXT,
  test_cases JSONB,
  hints JSONB,
  concepts TEXT[],
  order_index INTEGER,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_classroom_owner(p_classroom_id) THEN
    RAISE EXCEPTION 'Somente o professor pode editar os exercícios da turma.' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT l.id, l.slug::TEXT, l.title::TEXT, l.summary::TEXT, l.content_md::TEXT, l.language::TEXT,
         COALESCE(l.difficulty, 'beginner')::TEXT, l.starter_code::TEXT, l.solution_code::TEXT,
         l.test_cases, l.hints, l.concepts, l.order_index, l.created_at
  FROM public.lessons l
  JOIN public.tracks t ON t.id = l.track_id
  WHERE t.classroom_id = p_classroom_id AND l.is_published
  ORDER BY l.order_index;
END;
$$;

-- ------------------------------------------------------------------------------
-- 5. Duelos de código
-- ------------------------------------------------------------------------------

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS chk_notifications_category;
ALTER TABLE public.notifications ADD CONSTRAINT chk_notifications_category CHECK (
  category IN (
    'message', 'voice_call', 'project_like', 'project_comment',
    'friend_request', 'friend_accepted', 'group_invite', 'classroom', 'achievement', 'duel'
  )
);

CREATE TABLE IF NOT EXISTS public.code_duels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  challenger_id UUID NOT NULL
    CONSTRAINT fk_code_duels_challenger REFERENCES public.profiles(id) ON DELETE CASCADE,
  opponent_id UUID NOT NULL
    CONSTRAINT fk_code_duels_opponent REFERENCES public.profiles(id) ON DELETE CASCADE,
  lesson_id UUID NOT NULL
    CONSTRAINT fk_code_duels_lesson REFERENCES public.lessons(id) ON DELETE CASCADE,
  status VARCHAR(12) NOT NULL DEFAULT 'pending'
    CONSTRAINT chk_code_duels_status CHECK (
      status IN ('pending', 'active', 'finished', 'declined', 'expired', 'cancelled')
    ),
  total_cases INTEGER NOT NULL DEFAULT 0,
  challenger_passed INTEGER NOT NULL DEFAULT 0,
  opponent_passed INTEGER NOT NULL DEFAULT 0,
  challenger_finished_ms INTEGER,
  opponent_finished_ms INTEGER,
  winner_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  CONSTRAINT chk_code_duels_distinct CHECK (challenger_id <> opponent_id)
);

CREATE INDEX IF NOT EXISTS idx_code_duels_challenger ON public.code_duels (challenger_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_code_duels_opponent ON public.code_duels (opponent_id, created_at DESC);

ALTER TABLE public.code_duels ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS code_duels_select_participant ON public.code_duels;
CREATE POLICY code_duels_select_participant ON public.code_duels
  FOR SELECT TO authenticated
  USING (auth.uid() IN (challenger_id, opponent_id));

REVOKE ALL ON TABLE public.code_duels FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.code_duels TO authenticated;

CREATE OR REPLACE FUNCTION public.is_code_duel_participant(p_duel_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.code_duels d
    WHERE d.id = p_duel_id AND auth.uid() IN (d.challenger_id, d.opponent_id)
  );
$$;

REVOKE ALL ON FUNCTION public.is_code_duel_participant(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_code_duel_participant(UUID) TO authenticated;

-- Pendente vence em 24h; em andamento, em 30 min.
CREATE OR REPLACE FUNCTION public._expire_code_duels(p_user_id UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.code_duels
  SET status = 'expired', ended_at = NOW()
  WHERE p_user_id IN (challenger_id, opponent_id)
    AND (
      (status = 'pending' AND created_at < NOW() - INTERVAL '24 hours')
      OR (status = 'active' AND started_at < NOW() - INTERVAL '30 minutes')
    );
$$;

REVOKE ALL ON FUNCTION public._expire_code_duels(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.create_code_duel(p_opponent_id UUID, p_lesson_id UUID DEFAULT NULL)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_lesson UUID := p_lesson_id;
  v_total INTEGER;
  v_id UUID;
  v_username TEXT;
  v_title TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta para desafiar um amigo.' USING ERRCODE = '42501';
  END IF;
  IF NOT public.is_friend_with_current_user(p_opponent_id) THEN
    RAISE EXCEPTION 'Você só pode desafiar amigos.' USING ERRCODE = '42501';
  END IF;

  PERFORM public._expire_code_duels(v_uid);

  IF EXISTS (
    SELECT 1 FROM public.code_duels
    WHERE status IN ('pending', 'active')
      AND LEAST(challenger_id, opponent_id) = LEAST(v_uid, p_opponent_id)
      AND GREATEST(challenger_id, opponent_id) = GREATEST(v_uid, p_opponent_id)
  ) THEN
    RAISE EXCEPTION 'Já existe um duelo aberto com este amigo.' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.code_duels WHERE challenger_id = v_uid AND status = 'pending') >= 5 THEN
    RAISE EXCEPTION 'Limite de 5 desafios pendentes.' USING ERRCODE = '22023';
  END IF;

  IF v_lesson IS NULL THEN
    SELECT l.id INTO v_lesson
    FROM public.lessons l
    JOIN public.tracks t ON t.id = l.track_id
    WHERE l.is_published AND t.is_published AND t.classroom_id IS NULL
      AND l.language IN ('javascript', 'python', 'typescript')
      AND jsonb_array_length(l.test_cases) > 0
    ORDER BY random()
    LIMIT 1;
  ELSIF NOT EXISTS (
    SELECT 1 FROM public.lessons l JOIN public.tracks t ON t.id = l.track_id
    WHERE l.id = v_lesson AND l.is_published AND t.is_published AND t.classroom_id IS NULL
  ) THEN
    RAISE EXCEPTION 'Escolha uma lição pública para o duelo.' USING ERRCODE = '22023';
  END IF;
  IF v_lesson IS NULL THEN
    RAISE EXCEPTION 'Nenhuma lição disponível para duelo.' USING ERRCODE = 'P0002';
  END IF;

  SELECT jsonb_array_length(test_cases), title INTO v_total, v_title
  FROM public.lessons WHERE id = v_lesson;

  INSERT INTO public.code_duels (challenger_id, opponent_id, lesson_id, total_cases)
  VALUES (v_uid, p_opponent_id, v_lesson, COALESCE(v_total, 0))
  RETURNING id INTO v_id;

  SELECT username INTO v_username FROM public.profiles WHERE id = v_uid;

  PERFORM public.enqueue_user_notification(
    p_opponent_id,
    v_uid,
    'duel',
    'duels',
    left('@' || COALESCE(v_username, 'amigo') || ' desafiou você para um duelo', 140),
    left('Lição: ' || COALESCE(v_title, 'surpresa'), 240),
    '/trilhas?duelo=' || v_id::TEXT,
    'duel:' || v_id::TEXT
  );

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_code_duel(p_duel_id UUID, p_accept BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_duel public.code_duels%ROWTYPE;
  v_username TEXT;
BEGIN
  PERFORM public._expire_code_duels(v_uid);
  SELECT * INTO v_duel FROM public.code_duels WHERE id = p_duel_id FOR UPDATE;
  IF NOT FOUND OR v_duel.opponent_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Duelo não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF v_duel.status <> 'pending' THEN
    RAISE EXCEPTION 'Este duelo não está mais aguardando resposta.' USING ERRCODE = '22023';
  END IF;

  IF COALESCE(p_accept, FALSE) THEN
    UPDATE public.code_duels SET status = 'active', started_at = NOW() WHERE id = p_duel_id;
  ELSE
    UPDATE public.code_duels SET status = 'declined', ended_at = NOW() WHERE id = p_duel_id;
  END IF;

  SELECT username INTO v_username FROM public.profiles WHERE id = v_uid;
  PERFORM public.enqueue_user_notification(
    v_duel.challenger_id,
    v_uid,
    'duel',
    'duels',
    CASE WHEN COALESCE(p_accept, FALSE)
      THEN left('@' || COALESCE(v_username, 'amigo') || ' aceitou o duelo. Valendo!', 140)
      ELSE left('@' || COALESCE(v_username, 'amigo') || ' recusou o duelo', 140)
    END,
    NULL,
    '/trilhas?duelo=' || p_duel_id::TEXT,
    'duel_reply:' || p_duel_id::TEXT
  );
END;
$$;

-- O aluno informa o progresso; a vitória só vale com submissão aprovada registrada
-- por record_lesson_attempt depois do início do duelo.
CREATE OR REPLACE FUNCTION public.report_code_duel_progress(p_duel_id UUID, p_passed_cases INTEGER)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_duel public.code_duels%ROWTYPE;
  v_is_challenger BOOLEAN;
  v_passed INTEGER := GREATEST(COALESCE(p_passed_cases, 0), 0);
  v_elapsed INTEGER;
  v_verified BOOLEAN := FALSE;
BEGIN
  PERFORM public._expire_code_duels(v_uid);
  SELECT * INTO v_duel FROM public.code_duels WHERE id = p_duel_id FOR UPDATE;
  IF NOT FOUND OR v_uid IS NULL OR v_uid NOT IN (v_duel.challenger_id, v_duel.opponent_id) THEN
    RAISE EXCEPTION 'Duelo não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF v_duel.status <> 'active' THEN
    RETURN jsonb_build_object('status', v_duel.status, 'winner_id', v_duel.winner_id);
  END IF;

  v_is_challenger := v_uid = v_duel.challenger_id;
  v_passed := LEAST(v_passed, v_duel.total_cases);

  IF v_passed >= v_duel.total_cases AND v_duel.total_cases > 0 THEN
    v_verified := EXISTS (
      SELECT 1 FROM public.exercise_submissions s
      WHERE s.user_id = v_uid AND s.lesson_id = v_duel.lesson_id
        AND s.passed AND s.created_at >= v_duel.started_at
    );
    IF NOT v_verified THEN
      v_passed := v_duel.total_cases - 1;
    END IF;
  END IF;

  IF v_is_challenger THEN
    UPDATE public.code_duels SET challenger_passed = GREATEST(challenger_passed, v_passed) WHERE id = p_duel_id;
  ELSE
    UPDATE public.code_duels SET opponent_passed = GREATEST(opponent_passed, v_passed) WHERE id = p_duel_id;
  END IF;

  IF v_verified THEN
    v_elapsed := LEAST(EXTRACT(EPOCH FROM (NOW() - v_duel.started_at)) * 1000, 2147483647)::INTEGER;
    UPDATE public.code_duels SET
      status = 'finished',
      ended_at = NOW(),
      winner_id = v_uid,
      challenger_finished_ms = CASE WHEN v_is_challenger THEN v_elapsed ELSE challenger_finished_ms END,
      opponent_finished_ms = CASE WHEN v_is_challenger THEN opponent_finished_ms ELSE v_elapsed END
    WHERE id = p_duel_id;

    PERFORM public.enqueue_user_notification(
      CASE WHEN v_is_challenger THEN v_duel.opponent_id ELSE v_duel.challenger_id END,
      v_uid,
      'duel',
      'duels',
      'Duelo encerrado: seu amigo resolveu primeiro',
      'Abra o duelo para ver o tempo final.',
      '/trilhas?duelo=' || p_duel_id::TEXT,
      'duel_end:' || p_duel_id::TEXT
    );
    RETURN jsonb_build_object('status', 'finished', 'winner_id', v_uid, 'elapsed_ms', v_elapsed);
  END IF;

  RETURN jsonb_build_object('status', 'active', 'winner_id', NULL);
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_code_duel(p_duel_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_duel public.code_duels%ROWTYPE;
BEGIN
  SELECT * INTO v_duel FROM public.code_duels WHERE id = p_duel_id FOR UPDATE;
  IF NOT FOUND OR v_uid IS NULL OR v_uid NOT IN (v_duel.challenger_id, v_duel.opponent_id) THEN
    RAISE EXCEPTION 'Duelo não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF v_duel.status = 'pending' AND v_uid = v_duel.challenger_id THEN
    UPDATE public.code_duels SET status = 'cancelled', ended_at = NOW() WHERE id = p_duel_id;
  ELSIF v_duel.status = 'active' THEN
    -- Desistência: o outro participante vence.
    UPDATE public.code_duels SET
      status = 'finished',
      ended_at = NOW(),
      winner_id = CASE WHEN v_uid = v_duel.challenger_id THEN v_duel.opponent_id ELSE v_duel.challenger_id END
    WHERE id = p_duel_id;
  ELSE
    RAISE EXCEPTION 'Este duelo não pode ser cancelado.' USING ERRCODE = '22023';
  END IF;
END;
$$;

DROP FUNCTION IF EXISTS public.list_my_code_duels();

CREATE OR REPLACE FUNCTION public.list_my_code_duels()
RETURNS TABLE (
  id UUID,
  role TEXT,
  status TEXT,
  other_user_id UUID,
  other_username TEXT,
  other_full_name TEXT,
  lesson_id UUID,
  lesson_slug TEXT,
  lesson_title TEXT,
  total_cases INTEGER,
  my_passed INTEGER,
  other_passed INTEGER,
  my_finished_ms INTEGER,
  other_finished_ms INTEGER,
  winner_id UUID,
  created_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;
  PERFORM public._expire_code_duels(auth.uid());

  RETURN QUERY
  SELECT d.id,
         CASE WHEN d.challenger_id = auth.uid() THEN 'challenger' ELSE 'opponent' END,
         d.status::TEXT,
         o.id, o.username::TEXT, o.full_name::TEXT,
         d.lesson_id, l.slug::TEXT, l.title::TEXT, d.total_cases,
         CASE WHEN d.challenger_id = auth.uid() THEN d.challenger_passed ELSE d.opponent_passed END,
         CASE WHEN d.challenger_id = auth.uid() THEN d.opponent_passed ELSE d.challenger_passed END,
         CASE WHEN d.challenger_id = auth.uid() THEN d.challenger_finished_ms ELSE d.opponent_finished_ms END,
         CASE WHEN d.challenger_id = auth.uid() THEN d.opponent_finished_ms ELSE d.challenger_finished_ms END,
         d.winner_id, d.created_at, d.started_at, d.ended_at
  FROM public.code_duels d
  JOIN public.profiles o
    ON o.id = CASE WHEN d.challenger_id = auth.uid() THEN d.opponent_id ELSE d.challenger_id END
  JOIN public.lessons l ON l.id = d.lesson_id
  WHERE auth.uid() IN (d.challenger_id, d.opponent_id)
  ORDER BY (d.status IN ('pending', 'active')) DESC, d.created_at DESC
  LIMIT 30;
END;
$$;

-- ------------------------------------------------------------------------------
-- 6. Certificados de trilha
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.track_certificates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL
    CONSTRAINT fk_track_certificates_user REFERENCES public.profiles(id) ON DELETE CASCADE,
  track_id UUID NOT NULL
    CONSTRAINT fk_track_certificates_track REFERENCES public.tracks(id) ON DELETE CASCADE,
  code VARCHAR(20) NOT NULL UNIQUE
    CONSTRAINT chk_track_certificates_code CHECK (code ~ '^CDT-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$'),
  lessons_completed INTEGER NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_track_certificates_user_track UNIQUE (user_id, track_id)
);

ALTER TABLE public.track_certificates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS track_certificates_select_own ON public.track_certificates;
CREATE POLICY track_certificates_select_own ON public.track_certificates
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

REVOKE ALL ON TABLE public.track_certificates FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.track_certificates TO authenticated;

CREATE OR REPLACE FUNCTION public.issue_track_certificate(p_track_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_total INTEGER;
  v_done INTEGER;
  v_code TEXT;
  v_hex TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta para emitir o certificado.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.tracks WHERE id = p_track_id AND is_published AND classroom_id IS NULL
  ) THEN
    RAISE EXCEPTION 'Trilha não encontrada.' USING ERRCODE = 'P0002';
  END IF;

  SELECT code INTO v_code FROM public.track_certificates WHERE user_id = v_uid AND track_id = p_track_id;
  IF v_code IS NOT NULL THEN
    RETURN v_code;
  END IF;

  SELECT count(*),
         count(*) FILTER (WHERE EXISTS (
           SELECT 1 FROM public.user_lesson_progress p
           WHERE p.lesson_id = l.id AND p.user_id = v_uid AND p.status = 'completed'
         ))
  INTO v_total, v_done
  FROM public.lessons l
  WHERE l.track_id = p_track_id AND l.is_published;

  IF v_total = 0 OR v_done < v_total THEN
    RAISE EXCEPTION 'Conclua todas as lições da trilha para emitir o certificado.' USING ERRCODE = '22023';
  END IF;

  LOOP
    v_hex := upper(substr(md5(gen_random_uuid()::TEXT || clock_timestamp()::TEXT), 1, 12));
    v_code := 'CDT-' || substr(v_hex, 1, 4) || '-' || substr(v_hex, 5, 4) || '-' || substr(v_hex, 9, 4);
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.track_certificates WHERE code = v_code);
  END LOOP;

  INSERT INTO public.track_certificates (user_id, track_id, code, lessons_completed)
  VALUES (v_uid, p_track_id, v_code, v_done);

  RETURN v_code;
END;
$$;

DROP FUNCTION IF EXISTS public.verify_track_certificate(TEXT);

-- Pública (anon): quem recebe o código confere a autenticidade.
CREATE OR REPLACE FUNCTION public.verify_track_certificate(p_code TEXT)
RETURNS TABLE (
  code TEXT,
  issued_at TIMESTAMPTZ,
  lessons_completed INTEGER,
  track_title TEXT,
  track_language TEXT,
  track_estimated_minutes INTEGER,
  holder_username TEXT,
  holder_full_name TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.code::TEXT, c.issued_at, c.lessons_completed, t.title::TEXT, t.language::TEXT,
         t.estimated_minutes, p.username::TEXT, p.full_name::TEXT
  FROM public.track_certificates c
  JOIN public.tracks t ON t.id = c.track_id
  JOIN public.profiles p ON p.id = c.user_id
  WHERE c.code = upper(btrim(COALESCE(p_code, '')))
  LIMIT 1;
$$;

DROP FUNCTION IF EXISTS public.list_user_certificates(UUID);

CREATE OR REPLACE FUNCTION public.list_user_certificates(p_user_id UUID)
RETURNS TABLE (
  code TEXT,
  issued_at TIMESTAMPTZ,
  lessons_completed INTEGER,
  track_id UUID,
  track_title TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.code::TEXT, c.issued_at, c.lessons_completed, t.id, t.title::TEXT
  FROM public.track_certificates c
  JOIN public.tracks t ON t.id = c.track_id
  WHERE c.user_id = p_user_id
    AND auth.uid() IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.user_blocks b
      WHERE (b.blocker_id = auth.uid() AND b.blocked_id = p_user_id)
         OR (b.blocker_id = p_user_id AND b.blocked_id = auth.uid())
    )
  ORDER BY c.issued_at DESC;
$$;

-- ------------------------------------------------------------------------------
-- 7. Realtime, retenção, exportação LGPD e permissões
-- ------------------------------------------------------------------------------

DO $$
DECLARE
  v_table TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_table IN ARRAY ARRAY['classroom_live_status', 'classroom_live_sessions', 'code_duels'] LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = v_table
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
      END IF;
    END LOOP;
  END IF;

  -- Os tópicos só transportam postgres_changes (filtrados por RLS); sem INSERT de broadcast.
  IF to_regclass('realtime.messages') IS NOT NULL THEN
    DROP POLICY IF EXISTS codit_realtime_classlive_select ON realtime.messages;
    CREATE POLICY codit_realtime_classlive_select
      ON realtime.messages
      FOR SELECT
      TO authenticated
      USING (
        extension IN ('broadcast', 'presence')
        AND split_part(realtime.topic(), ':', 1) = 'codit'
        AND split_part(realtime.topic(), ':', 2) = 'classlive'
        AND split_part(realtime.topic(), ':', 4) = ''
        AND (
          public.is_classroom_owner(public.try_parse_uuid(split_part(realtime.topic(), ':', 3)))
          OR public.is_classroom_member(public.try_parse_uuid(split_part(realtime.topic(), ':', 3)))
        )
      );

    DROP POLICY IF EXISTS codit_realtime_duel_select ON realtime.messages;
    CREATE POLICY codit_realtime_duel_select
      ON realtime.messages
      FOR SELECT
      TO authenticated
      USING (
        extension IN ('broadcast', 'presence')
        AND split_part(realtime.topic(), ':', 1) = 'codit'
        AND split_part(realtime.topic(), ':', 2) = 'duel'
        AND split_part(realtime.topic(), ':', 4) = ''
        AND public.is_code_duel_participant(public.try_parse_uuid(split_part(realtime.topic(), ':', 3)))
      );
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.purge_expired_learning_data()
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM public.lesson_attempt_timelines WHERE created_at < NOW() - INTERVAL '90 days';
  DELETE FROM public.classroom_live_status s
  USING public.classroom_live_sessions ls
  WHERE ls.id = s.session_id AND ls.started_at < NOW() - INTERVAL '30 days';
  UPDATE public.classroom_live_sessions SET ended_at = NOW()
  WHERE ended_at IS NULL AND started_at < NOW() - INTERVAL '6 hours';
$$;

REVOKE ALL ON FUNCTION public.purge_expired_learning_data() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'codit-purge-learning-data';
    PERFORM cron.schedule(
      'codit-purge-learning-data',
      '45 6 * * *',
      'SELECT public.purge_expired_learning_data()'
    );
  END IF;
END
$$;

-- Exportação LGPD passa a incluir os novos dados, sem reescrever a função anterior.
DO $$
BEGIN
  IF to_regprocedure('public.export_my_account_data_before_learning_v2()') IS NULL
     AND to_regprocedure('public.export_my_account_data()') IS NOT NULL THEN
    ALTER FUNCTION public.export_my_account_data() RENAME TO export_my_account_data_before_learning_v2;
    REVOKE ALL ON FUNCTION public.export_my_account_data_before_learning_v2() FROM PUBLIC, anon, authenticated;

    EXECUTE $fn$
      CREATE FUNCTION public.export_my_account_data()
      RETURNS JSONB
      LANGUAGE sql
      SECURITY DEFINER
      SET search_path = public, auth
      AS $body$
        SELECT public.export_my_account_data_before_learning_v2() || jsonb_build_object(
          'lesson_attempt_timelines', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'id', t.id, 'lesson_id', t.lesson_id, 'duration_ms', t.duration_ms,
              'event_count', t.event_count, 'run_count', t.run_count,
              'pasted_chars', t.pasted_chars, 'passed', t.passed, 'created_at', t.created_at
            ) ORDER BY t.created_at)
            FROM public.lesson_attempt_timelines t WHERE t.user_id = auth.uid()
          ), '[]'::jsonb),
          'code_duels', COALESCE((
            SELECT jsonb_agg(to_jsonb(d) ORDER BY d.created_at)
            FROM public.code_duels d WHERE auth.uid() IN (d.challenger_id, d.opponent_id)
          ), '[]'::jsonb),
          'track_certificates', COALESCE((
            SELECT jsonb_agg(to_jsonb(c) ORDER BY c.issued_at)
            FROM public.track_certificates c WHERE c.user_id = auth.uid()
          ), '[]'::jsonb),
          'classroom_live_status', COALESCE((
            SELECT jsonb_agg(to_jsonb(s) ORDER BY s.updated_at)
            FROM public.classroom_live_status s WHERE s.user_id = auth.uid()
          ), '[]'::jsonb)
        );
      $body$
    $fn$;

    REVOKE ALL ON FUNCTION public.export_my_account_data() FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.export_my_account_data() TO authenticated;
  END IF;
END
$$;

REVOKE ALL ON FUNCTION
  public.get_concept_mastery(),
  public.save_lesson_attempt_timeline(UUID, JSONB, INTEGER, INTEGER, INTEGER, BOOLEAN, INTEGER, INTEGER),
  public.set_classroom_replay_consent(UUID, BOOLEAN),
  public.list_attempt_timelines(UUID, UUID),
  public.get_attempt_timeline(UUID),
  public.start_classroom_live_session(UUID, UUID),
  public.end_classroom_live_session(UUID),
  public.get_my_active_live_sessions(),
  public.report_classroom_live_status(UUID, UUID, TEXT, INTEGER, INTEGER, TEXT, BOOLEAN, TEXT),
  public.send_classroom_live_note(UUID, UUID, TEXT),
  public.upsert_classroom_lesson(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, JSONB, TEXT[], TEXT),
  public.archive_classroom_lesson(UUID),
  public.list_classroom_lessons(UUID),
  public.create_code_duel(UUID, UUID),
  public.respond_code_duel(UUID, BOOLEAN),
  public.report_code_duel_progress(UUID, INTEGER),
  public.cancel_code_duel(UUID),
  public.list_my_code_duels(),
  public.issue_track_certificate(UUID),
  public.list_user_certificates(UUID),
  public.verify_track_certificate(TEXT)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.get_concept_mastery(),
  public.save_lesson_attempt_timeline(UUID, JSONB, INTEGER, INTEGER, INTEGER, BOOLEAN, INTEGER, INTEGER),
  public.set_classroom_replay_consent(UUID, BOOLEAN),
  public.list_attempt_timelines(UUID, UUID),
  public.get_attempt_timeline(UUID),
  public.start_classroom_live_session(UUID, UUID),
  public.end_classroom_live_session(UUID),
  public.get_my_active_live_sessions(),
  public.report_classroom_live_status(UUID, UUID, TEXT, INTEGER, INTEGER, TEXT, BOOLEAN, TEXT),
  public.send_classroom_live_note(UUID, UUID, TEXT),
  public.upsert_classroom_lesson(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, JSONB, TEXT[], TEXT),
  public.archive_classroom_lesson(UUID),
  public.list_classroom_lessons(UUID),
  public.create_code_duel(UUID, UUID),
  public.respond_code_duel(UUID, BOOLEAN),
  public.report_code_duel_progress(UUID, INTEGER),
  public.cancel_code_duel(UUID),
  public.list_my_code_duels(),
  public.issue_track_certificate(UUID),
  public.list_user_certificates(UUID),
  public.verify_track_certificate(TEXT)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.verify_track_certificate(TEXT) TO anon;

NOTIFY pgrst, 'reload schema';
