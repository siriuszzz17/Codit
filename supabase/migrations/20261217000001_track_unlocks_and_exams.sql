-- =============================================================================
-- Tutorial obrigatório, trilhas liberadas por nível e mini prova por trilha
-- =============================================================================
-- Regras (calculadas em public._track_unlock_states):
--   1. A trilha tutorial (tracks.category = 'tutorial') fica sempre aberta.
--   2. Trilhas iniciantes abrem depois que o aluno conclui o tutorial.
--   3. Trilhas intermediárias de uma linguagem abrem quando o aluno conclui uma
--      trilha iniciante da MESMA linguagem; as avançadas, quando conclui uma
--      intermediária da mesma linguagem. Outra linguagem não conta.
--   4. "Concluir" = todas as lições publicadas feitas + mini prova aprovada
--      (se a trilha tiver prova publicada).
--   5. Continuam abertas: trilha em que o aluno já tem progresso (ninguém perde
--      acesso ao que começou antes desta migração), trilha de turma, trilha
--      atribuída a uma turma do aluno e qualquer trilha para staff.
--   6. Sem tutorial publicado (banco ainda sem o seed), a regra 2 não trava.
--   7. Linguagem sem trilha no nível anterior: a avançada pede uma iniciante;
--      sem nenhum nível abaixo, só o tutorial.
-- A trava vale no servidor: o trigger em exercise_submissions recusa tentativa
-- em trilha bloqueada (lição, revisão e desafio diário passam por ele).
-- A mini prova tem 5 questões de múltipla escolha. O gabarito
-- (correct_index/explanation) nunca é lido pelo cliente: só as RPCs
-- get_track_exam/submit_track_exam acessam a tabela.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.track_exam_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  track_id UUID NOT NULL
    CONSTRAINT fk_track_exam_questions_track REFERENCES public.tracks(id) ON DELETE CASCADE,
  position SMALLINT NOT NULL
    CONSTRAINT chk_track_exam_questions_position CHECK (position BETWEEN 1 AND 10),
  prompt TEXT NOT NULL
    CONSTRAINT chk_track_exam_questions_prompt CHECK (char_length(prompt) BETWEEN 1 AND 600),
  code TEXT
    CONSTRAINT chk_track_exam_questions_code CHECK (code IS NULL OR char_length(code) <= 1500),
  code_language VARCHAR(20),
  options JSONB NOT NULL
    CONSTRAINT chk_track_exam_questions_options CHECK (
      jsonb_typeof(options) = 'array' AND jsonb_array_length(options) BETWEEN 2 AND 5
    ),
  correct_index SMALLINT NOT NULL,
  explanation TEXT NOT NULL DEFAULT ''
    CONSTRAINT chk_track_exam_questions_explanation CHECK (char_length(explanation) <= 800),
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_track_exam_questions_track_position UNIQUE (track_id, position),
  CONSTRAINT chk_track_exam_questions_correct CHECK (
    correct_index >= 0 AND correct_index < jsonb_array_length(options)
  )
);

ALTER TABLE public.track_exam_questions ENABLE ROW LEVEL SECURITY;
-- Sem política: clientes não leem nem escrevem; o seed usa a service role.
REVOKE ALL ON TABLE public.track_exam_questions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.track_exam_questions TO service_role;

CREATE TABLE IF NOT EXISTS public.track_exam_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL
    CONSTRAINT fk_track_exam_attempts_user REFERENCES public.profiles(id) ON DELETE CASCADE,
  track_id UUID NOT NULL
    CONSTRAINT fk_track_exam_attempts_track REFERENCES public.tracks(id) ON DELETE CASCADE,
  score SMALLINT NOT NULL CONSTRAINT chk_track_exam_attempts_score CHECK (score >= 0),
  total SMALLINT NOT NULL CONSTRAINT chk_track_exam_attempts_total CHECK (total > 0 AND score <= total),
  passed BOOLEAN NOT NULL,
  answers JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_track_exam_attempts_user_track
  ON public.track_exam_attempts (user_id, track_id, created_at DESC);

ALTER TABLE public.track_exam_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS track_exam_attempts_select_own ON public.track_exam_attempts;
CREATE POLICY track_exam_attempts_select_own ON public.track_exam_attempts
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

REVOKE ALL ON TABLE public.track_exam_attempts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.track_exam_attempts TO authenticated;

-- -----------------------------------------------------------------------------
-- Estado de cada trilha visível para um usuário
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._track_unlock_states(p_user_id UUID)
RETURNS TABLE (
  track_id UUID,
  is_unlocked BOOLEAN,
  lock_reason TEXT,
  lessons_total INTEGER,
  lessons_completed INTEGER,
  exam_question_count INTEGER,
  exam_passed BOOLEAN,
  exam_best_score INTEGER,
  is_completed BOOLEAN
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH visible AS (
    SELECT t.id AS tid, t.language AS lang, t.difficulty AS diff,
           COALESCE(t.category, '') AS cat, t.classroom_id AS room
    FROM public.tracks t
    WHERE t.is_published
      AND (
        t.classroom_id IS NULL
        OR EXISTS (
          SELECT 1 FROM public.classroom_members m
          WHERE m.classroom_id = t.classroom_id AND m.user_id = p_user_id
        )
        OR EXISTS (
          SELECT 1 FROM public.classrooms c
          WHERE c.id = t.classroom_id AND c.owner_id = p_user_id
        )
      )
  ),
  lesson_stats AS (
    SELECT l.track_id AS tid,
           COUNT(*)::INTEGER AS total,
           (COUNT(*) FILTER (WHERE ulp.status = 'completed'))::INTEGER AS done,
           COUNT(ulp.lesson_id)::INTEGER AS touched
    FROM public.lessons l
    LEFT JOIN public.user_lesson_progress ulp
      ON ulp.lesson_id = l.id AND ulp.user_id = p_user_id
    WHERE l.is_published
    GROUP BY l.track_id
  ),
  exam_stats AS (
    SELECT q.track_id AS tid, COUNT(*)::INTEGER AS questions
    FROM public.track_exam_questions q
    WHERE q.is_published
    GROUP BY q.track_id
  ),
  attempt_stats AS (
    SELECT a.track_id AS tid, BOOL_OR(a.passed) AS passed, MAX(a.score)::INTEGER AS best
    FROM public.track_exam_attempts a
    WHERE a.user_id = p_user_id
    GROUP BY a.track_id
  ),
  base AS (
    SELECT v.tid, v.lang, v.diff, v.cat, v.room,
           COALESCE(ls.total, 0) AS total,
           COALESCE(ls.done, 0) AS done,
           COALESCE(ls.touched, 0) AS touched,
           COALESCE(es.questions, 0) AS questions,
           COALESCE(ats.passed, FALSE) AS passed,
           ats.best AS best,
           (
             COALESCE(ls.total, 0) > 0
             AND COALESCE(ls.done, 0) = COALESCE(ls.total, 0)
             AND (COALESCE(es.questions, 0) = 0 OR COALESCE(ats.passed, FALSE))
           ) AS completed,
           EXISTS (
             SELECT 1
             FROM public.classroom_assignments ca
             JOIN public.classroom_members m
               ON m.classroom_id = ca.classroom_id AND m.user_id = p_user_id
             WHERE ca.track_id = v.tid
           ) AS assigned
    FROM visible v
    LEFT JOIN lesson_stats ls ON ls.tid = v.tid
    LEFT JOIN exam_stats es ON es.tid = v.tid
    LEFT JOIN attempt_stats ats ON ats.tid = v.tid
  ),
  flags AS (
    SELECT
      (p_user_id IS NOT NULL AND p_user_id = auth.uid() AND public.is_staff()) AS staff,
      (
        NOT EXISTS (SELECT 1 FROM base b WHERE b.cat = 'tutorial' AND b.total > 0)
        OR EXISTS (SELECT 1 FROM base b WHERE b.cat = 'tutorial' AND b.completed)
      ) AS tutorial_done
  ),
  -- Por linguagem e nível: existe trilha (fora tutorial/turma)? O aluno concluiu alguma?
  levels AS (
    SELECT b.lang, b.diff, BOOL_OR(b.total > 0) AS available, BOOL_OR(b.completed) AS done
    FROM base b
    WHERE b.cat <> 'tutorial' AND b.room IS NULL
    GROUP BY b.lang, b.diff
  ),
  decided AS (
    SELECT b.*,
      CASE
        WHEN f.staff OR b.cat = 'tutorial' OR b.room IS NOT NULL OR b.assigned OR b.touched > 0
          THEN NULL
        WHEN b.diff = 'beginner'
          THEN CASE WHEN f.tutorial_done THEN NULL ELSE 'tutorial' END
        WHEN b.diff IN ('intermediate', 'advanced') THEN
          CASE
            WHEN COALESCE(prev.available, FALSE) THEN
              CASE WHEN prev.done THEN NULL ELSE 'previous_level' END
            -- Linguagem sem trilha no nível anterior: vale o nível antes dele...
            WHEN b.diff = 'advanced' AND COALESCE(beg.available, FALSE) THEN
              CASE WHEN beg.done THEN NULL ELSE 'previous_level' END
            -- ...e, sem nenhum nível abaixo, basta o tutorial.
            WHEN f.tutorial_done THEN NULL
            ELSE 'tutorial'
          END
        ELSE NULL
      END AS reason
    FROM base b
    CROSS JOIN flags f
    LEFT JOIN levels prev
      ON prev.lang = b.lang
     AND prev.diff = CASE WHEN b.diff = 'advanced' THEN 'intermediate' ELSE 'beginner' END
    LEFT JOIN levels beg
      ON beg.lang = b.lang AND beg.diff = 'beginner'
  )
  SELECT d.tid, d.reason IS NULL, d.reason, d.total, d.done, d.questions, d.passed, d.best, d.completed
  FROM decided d;
$$;

REVOKE ALL ON FUNCTION public._track_unlock_states(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_track_unlock_states()
RETURNS TABLE (
  track_id UUID,
  is_unlocked BOOLEAN,
  lock_reason TEXT,
  lessons_total INTEGER,
  lessons_completed INTEGER,
  exam_question_count INTEGER,
  exam_passed BOOLEAN,
  exam_best_score INTEGER,
  is_completed BOOLEAN
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.*
  FROM public._track_unlock_states(auth.uid()) s
  WHERE auth.uid() IS NOT NULL;
$$;

REVOKE ALL ON FUNCTION public.get_track_unlock_states() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_track_unlock_states() TO authenticated;

-- -----------------------------------------------------------------------------
-- Trava no servidor: tentativa em trilha bloqueada é recusada
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_exercise_submission_track_unlock()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_track_id UUID;
  v_unlocked BOOLEAN;
BEGIN
  SELECT l.track_id INTO v_track_id FROM public.lessons l WHERE l.id = NEW.lesson_id;
  IF v_track_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- Duelo aberto nessa lição: os dois jogadores precisam conseguir enviar.
  IF EXISTS (
    SELECT 1 FROM public.code_duels d
    WHERE d.lesson_id = NEW.lesson_id
      AND NEW.user_id IN (d.challenger_id, d.opponent_id)
      AND d.status IN ('pending', 'active')
  ) THEN
    RETURN NEW;
  END IF;

  SELECT s.is_unlocked INTO v_unlocked
  FROM public._track_unlock_states(NEW.user_id) s
  WHERE s.track_id = v_track_id;

  IF v_unlocked IS FALSE THEN
    RAISE EXCEPTION 'Esta trilha ainda está bloqueada. Conclua a etapa anterior para liberar.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_exercise_submission_track_unlock() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_exercise_submission_track_unlock ON public.exercise_submissions;
CREATE TRIGGER trg_guard_exercise_submission_track_unlock
  BEFORE INSERT ON public.exercise_submissions
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_exercise_submission_track_unlock();

-- -----------------------------------------------------------------------------
-- Desafio diário: só sorteia lição de trilha liberada para o aluno
-- (corpo igual ao de 20261210000001, com o filtro de desbloqueio)
-- -----------------------------------------------------------------------------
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
  JOIN public._track_unlock_states(p_user_id) s ON s.track_id = t.id AND s.is_unlocked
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
    JOIN public._track_unlock_states(p_user_id) s ON s.track_id = t.id AND s.is_unlocked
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

-- -----------------------------------------------------------------------------
-- Mini prova
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_track_exam(p_track_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_state RECORD;
  v_last RECORD;
  v_attempts INTEGER := 0;
  v_ready BOOLEAN := FALSE;
  v_questions JSONB := '[]'::jsonb;
  v_retry_after TIMESTAMPTZ;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta para fazer a mini prova.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_state
  FROM public._track_unlock_states(v_uid) s
  WHERE s.track_id = p_track_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trilha não encontrada.' USING ERRCODE = 'P0002';
  END IF;

  SELECT a.created_at, a.passed INTO v_last
  FROM public.track_exam_attempts a
  WHERE a.user_id = v_uid AND a.track_id = p_track_id
  ORDER BY a.created_at DESC
  LIMIT 1;

  SELECT COUNT(*)::INTEGER INTO v_attempts
  FROM public.track_exam_attempts a
  WHERE a.user_id = v_uid AND a.track_id = p_track_id;

  IF v_last.created_at IS NOT NULL
     AND NOT v_last.passed
     AND v_last.created_at > NOW() - INTERVAL '60 seconds' THEN
    v_retry_after := v_last.created_at + INTERVAL '60 seconds';
  END IF;

  v_ready := v_state.is_unlocked
    AND v_state.lessons_total > 0
    AND v_state.lessons_completed >= v_state.lessons_total
    AND v_state.exam_question_count > 0;

  IF v_ready THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'position', q.position,
      'prompt', q.prompt,
      'code', q.code,
      'code_language', q.code_language,
      'options', q.options
    ) ORDER BY q.position), '[]'::jsonb)
    INTO v_questions
    FROM public.track_exam_questions q
    WHERE q.track_id = p_track_id AND q.is_published;
  END IF;

  RETURN jsonb_build_object(
    'track_id', p_track_id,
    'is_unlocked', v_state.is_unlocked,
    'lessons_total', v_state.lessons_total,
    'lessons_completed', v_state.lessons_completed,
    'question_count', v_state.exam_question_count,
    'pass_score', CEIL(v_state.exam_question_count * 0.8)::INTEGER,
    'passed', v_state.exam_passed,
    'best_score', v_state.exam_best_score,
    'attempts', v_attempts,
    'retry_after', v_retry_after,
    'questions', v_questions
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_track_exam(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_track_exam(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_track_exam(p_track_id UUID, p_answers INTEGER[])
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_state RECORD;
  v_last RECORD;
  v_total INTEGER := 0;
  v_score INTEGER := 0;
  v_pass_score INTEGER := 0;
  v_passed BOOLEAN := FALSE;
  v_invalid INTEGER := 0;
  v_before UUID[];
  v_review JSONB := '[]'::jsonb;
  v_unlocked JSONB := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta para fazer a mini prova.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_state
  FROM public._track_unlock_states(v_uid) s
  WHERE s.track_id = p_track_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trilha não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT v_state.is_unlocked THEN
    RAISE EXCEPTION 'Esta trilha ainda está bloqueada.' USING ERRCODE = '42501';
  END IF;
  IF v_state.lessons_total = 0 OR v_state.lessons_completed < v_state.lessons_total THEN
    RAISE EXCEPTION 'Conclua todas as lições da trilha antes da mini prova.' USING ERRCODE = 'P0001';
  END IF;

  v_total := v_state.exam_question_count;
  IF v_total = 0 THEN
    RAISE EXCEPTION 'Esta trilha ainda não tem mini prova.' USING ERRCODE = 'P0002';
  END IF;

  SELECT a.created_at, a.passed INTO v_last
  FROM public.track_exam_attempts a
  WHERE a.user_id = v_uid AND a.track_id = p_track_id
  ORDER BY a.created_at DESC
  LIMIT 1;

  IF v_last.created_at IS NOT NULL
     AND NOT v_last.passed
     AND v_last.created_at > NOW() - INTERVAL '60 seconds' THEN
    RAISE EXCEPTION 'Revise as lições e tente de novo em 1 minuto.' USING ERRCODE = 'P0001';
  END IF;

  IF p_answers IS NULL OR COALESCE(array_length(p_answers, 1), 0) <> v_total THEN
    RAISE EXCEPTION 'Responda todas as questões antes de enviar.' USING ERRCODE = '22023';
  END IF;

  WITH ordered AS (
    SELECT q.position, q.options, q.correct_index, q.explanation,
           ROW_NUMBER() OVER (ORDER BY q.position)::INTEGER AS ord
    FROM public.track_exam_questions q
    WHERE q.track_id = p_track_id AND q.is_published
  )
  SELECT
    COUNT(*) FILTER (
      WHERE p_answers[o.ord] IS NULL
         OR p_answers[o.ord] < 0
         OR p_answers[o.ord] >= jsonb_array_length(o.options)
    )::INTEGER,
    COUNT(*) FILTER (WHERE p_answers[o.ord] = o.correct_index)::INTEGER
  INTO v_invalid, v_score
  FROM ordered o;

  IF v_invalid > 0 THEN
    RAISE EXCEPTION 'Responda todas as questões antes de enviar.' USING ERRCODE = '22023';
  END IF;

  v_pass_score := CEIL(v_total * 0.8)::INTEGER;
  v_passed := v_score >= v_pass_score;

  SELECT COALESCE(array_agg(s.track_id), ARRAY[]::UUID[]) INTO v_before
  FROM public._track_unlock_states(v_uid) s
  WHERE s.is_unlocked;

  INSERT INTO public.track_exam_attempts (user_id, track_id, score, total, passed, answers)
  VALUES (v_uid, p_track_id, v_score, v_total, v_passed, to_jsonb(p_answers));

  -- Aprovado vê gabarito e explicações; reprovado só sabe quais errou.
  WITH ordered AS (
    SELECT q.position, q.correct_index, q.explanation,
           ROW_NUMBER() OVER (ORDER BY q.position)::INTEGER AS ord
    FROM public.track_exam_questions q
    WHERE q.track_id = p_track_id AND q.is_published
  )
  SELECT COALESCE(jsonb_agg(
    CASE WHEN v_passed THEN jsonb_build_object(
      'position', o.position,
      'chosen', p_answers[o.ord],
      'correct', p_answers[o.ord] = o.correct_index,
      'correct_index', o.correct_index,
      'explanation', o.explanation
    ) ELSE jsonb_build_object(
      'position', o.position,
      'chosen', p_answers[o.ord],
      'correct', p_answers[o.ord] = o.correct_index
    ) END
    ORDER BY o.position
  ), '[]'::jsonb)
  INTO v_review
  FROM ordered o;

  IF v_passed THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', t.id, 'slug', t.slug, 'title', t.title, 'difficulty', t.difficulty
    ) ORDER BY t.order_index), '[]'::jsonb)
    INTO v_unlocked
    FROM public._track_unlock_states(v_uid) s
    JOIN public.tracks t ON t.id = s.track_id
    WHERE s.is_unlocked AND NOT (s.track_id = ANY (v_before));
  END IF;

  RETURN jsonb_build_object(
    'score', v_score,
    'total', v_total,
    'pass_score', v_pass_score,
    'passed', v_passed,
    'review', v_review,
    'unlocked_tracks', v_unlocked,
    'retry_after', CASE WHEN v_passed THEN NULL ELSE NOW() + INTERVAL '60 seconds' END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_track_exam(UUID, INTEGER[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_track_exam(UUID, INTEGER[]) TO authenticated;

-- -----------------------------------------------------------------------------
-- Exportação LGPD inclui as tentativas de prova (sem reescrever a anterior)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regprocedure('public.export_my_account_data_before_track_exams()') IS NULL
     AND to_regprocedure('public.export_my_account_data()') IS NOT NULL THEN
    ALTER FUNCTION public.export_my_account_data() RENAME TO export_my_account_data_before_track_exams;
    REVOKE ALL ON FUNCTION public.export_my_account_data_before_track_exams() FROM PUBLIC, anon, authenticated;

    EXECUTE $fn$
      CREATE FUNCTION public.export_my_account_data()
      RETURNS JSONB
      LANGUAGE sql
      SECURITY DEFINER
      SET search_path = public, auth
      AS $body$
        SELECT public.export_my_account_data_before_track_exams() || jsonb_build_object(
          'track_exam_attempts', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'track_id', a.track_id, 'score', a.score, 'total', a.total,
              'passed', a.passed, 'answers', a.answers, 'created_at', a.created_at
            ) ORDER BY a.created_at)
            FROM public.track_exam_attempts a WHERE a.user_id = auth.uid()
          ), '[]'::jsonb)
        );
      $body$
    $fn$;

    REVOKE ALL ON FUNCTION public.export_my_account_data() FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.export_my_account_data() TO authenticated;
  END IF;
END
$$;
