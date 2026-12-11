-- ==============================================================================
-- Codit — Quiz ao vivo (estilo Kahoot)
-- ==============================================================================
-- Qualquer usuário logado apresenta um quiz com as questões das mini provas
-- (track_exam_questions), sorteadas das trilhas públicas que escolher. Jogadores
-- entram por código de 6 caracteres (sem 0/O/1/I/L). O gabarito fica só no
-- servidor: `answer_live_quiz` corrige e pontua (1000 × fator de rapidez em 20 s)
-- e só devolve "aceito"; o acerto e a distribuição aparecem depois de
-- `reveal_live_quiz`. Canal privado `codit:quiz:<id>`: o apresentador transmite
-- avisos de estado; os jogadores só leem e relêem o estado pela RPC.
-- Nenhuma tabela aceita escrita direta; tudo passa pelas RPCs SECURITY DEFINER.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.live_quizzes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  host_id UUID NOT NULL
    CONSTRAINT fk_live_quizzes_host REFERENCES public.profiles(id) ON DELETE CASCADE,
  classroom_id UUID
    CONSTRAINT fk_live_quizzes_classroom REFERENCES public.classrooms(id) ON DELETE SET NULL,
  join_code VARCHAR(6) NOT NULL
    CONSTRAINT chk_live_quizzes_join_code CHECK (join_code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$'),
  title VARCHAR(80) NOT NULL
    CONSTRAINT chk_live_quizzes_title CHECK (char_length(btrim(title)) BETWEEN 2 AND 80),
  status TEXT NOT NULL DEFAULT 'lobby'
    CONSTRAINT chk_live_quizzes_status CHECK (status IN ('lobby', 'question', 'reveal', 'finished')),
  current_index SMALLINT NOT NULL DEFAULT -1,
  question_ids UUID[] NOT NULL
    CONSTRAINT chk_live_quizzes_question_ids CHECK (cardinality(question_ids) BETWEEN 1 AND 20),
  question_started_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  CONSTRAINT chk_live_quizzes_current_index CHECK (
    current_index >= -1 AND current_index < cardinality(question_ids)
  )
);

-- Código único só entre quizzes ainda abertos (os encerrados liberam o código).
CREATE UNIQUE INDEX IF NOT EXISTS uq_live_quizzes_open_code
  ON public.live_quizzes (join_code) WHERE status <> 'finished';
CREATE INDEX IF NOT EXISTS idx_live_quizzes_host ON public.live_quizzes (host_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.live_quiz_players (
  quiz_id UUID NOT NULL
    CONSTRAINT fk_live_quiz_players_quiz REFERENCES public.live_quizzes(id) ON DELETE CASCADE,
  user_id UUID NOT NULL
    CONSTRAINT fk_live_quiz_players_user REFERENCES public.profiles(id) ON DELETE CASCADE,
  display_name VARCHAR(80) NOT NULL,
  score INTEGER NOT NULL DEFAULT 0 CONSTRAINT chk_live_quiz_players_score CHECK (score >= 0),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (quiz_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_live_quiz_players_user ON public.live_quiz_players (user_id);

CREATE TABLE IF NOT EXISTS public.live_quiz_answers (
  quiz_id UUID NOT NULL
    CONSTRAINT fk_live_quiz_answers_quiz REFERENCES public.live_quizzes(id) ON DELETE CASCADE,
  question_index SMALLINT NOT NULL CONSTRAINT chk_live_quiz_answers_index CHECK (question_index >= 0),
  user_id UUID NOT NULL
    CONSTRAINT fk_live_quiz_answers_user REFERENCES public.profiles(id) ON DELETE CASCADE,
  choice SMALLINT NOT NULL CONSTRAINT chk_live_quiz_answers_choice CHECK (choice BETWEEN 0 AND 4),
  correct BOOLEAN NOT NULL,
  points INTEGER NOT NULL CONSTRAINT chk_live_quiz_answers_points CHECK (points BETWEEN 0 AND 1000),
  answered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (quiz_id, question_index, user_id)
);

CREATE INDEX IF NOT EXISTS idx_live_quiz_answers_user ON public.live_quiz_answers (user_id);

-- Falhas de código (anti força bruta), no mesmo esquema interno de join_classroom.
CREATE SCHEMA IF NOT EXISTS codit_internal;
REVOKE ALL ON SCHEMA codit_internal FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS codit_internal.live_quiz_join_failures (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_live_quiz_join_failures_user_time
  ON codit_internal.live_quiz_join_failures (user_id, attempted_at DESC);
REVOKE ALL ON codit_internal.live_quiz_join_failures FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- Autorização
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_live_quiz_host(p_quiz_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.live_quizzes q WHERE q.id = p_quiz_id AND q.host_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_live_quiz_participant(p_quiz_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.live_quizzes q WHERE q.id = p_quiz_id AND q.host_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.live_quiz_players p WHERE p.quiz_id = p_quiz_id AND p.user_id = auth.uid()
    )
  );
$$;

REVOKE ALL ON FUNCTION public.is_live_quiz_host(UUID), public.is_live_quiz_participant(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_live_quiz_host(UUID), public.is_live_quiz_participant(UUID) TO authenticated;

ALTER TABLE public.live_quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_quiz_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_quiz_answers ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.live_quizzes, public.live_quiz_players, public.live_quiz_answers
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.live_quizzes, public.live_quiz_players TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.live_quizzes, public.live_quiz_players, public.live_quiz_answers TO service_role;

DROP POLICY IF EXISTS live_quizzes_select_participant ON public.live_quizzes;
CREATE POLICY live_quizzes_select_participant ON public.live_quizzes
  FOR SELECT TO authenticated
  USING (public.is_live_quiz_participant(id));

-- O jogador vê só a própria linha; o apresentador vê todas as do quiz.
DROP POLICY IF EXISTS live_quiz_players_select_self_or_host ON public.live_quiz_players;
CREATE POLICY live_quiz_players_select_self_or_host ON public.live_quiz_players
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_live_quiz_host(quiz_id));

-- live_quiz_answers: sem política. A coluna `correct` revelaria o gabarito antes da hora.

-- ------------------------------------------------------------------------------
-- Funções puras (espelhadas em src/modules/live-quiz/live-quiz-logic.ts)
-- ------------------------------------------------------------------------------

-- Pontos: 1000 × (1 − t/40), t limitado a [0, 20] s. Resposta certa vale de 500 a 1000.
CREATE OR REPLACE FUNCTION public.live_quiz_points(p_correct BOOLEAN, p_elapsed_seconds NUMERIC)
RETURNS INTEGER
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN NOT COALESCE(p_correct, FALSE) THEN 0
    ELSE round(1000 * (1 - LEAST(GREATEST(COALESCE(p_elapsed_seconds, 0), 0), 20) / 40.0))::INTEGER
  END;
$$;

REVOKE ALL ON FUNCTION public.live_quiz_points(BOOLEAN, NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.live_quiz_points(BOOLEAN, NUMERIC) TO authenticated;

CREATE OR REPLACE FUNCTION public._live_quiz_new_code()
RETURNS TEXT
LANGUAGE plpgsql
VOLATILE
SET search_path = ''
AS $$
DECLARE
  v_alphabet CONSTANT TEXT := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code TEXT;
  v_try INTEGER := 0;
BEGIN
  LOOP
    v_code := '';
    FOR i IN 1..6 LOOP
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::INTEGER, 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.live_quizzes q WHERE q.join_code = v_code AND q.status <> 'finished'
    );
    v_try := v_try + 1;
    IF v_try > 20 THEN
      RAISE EXCEPTION 'Não foi possível gerar um código. Tente de novo.' USING ERRCODE = 'P0001';
    END IF;
  END LOOP;
  RETURN v_code;
END;
$$;

REVOKE ALL ON FUNCTION public._live_quiz_new_code() FROM PUBLIC, anon, authenticated;

-- Quizzes abertos há mais de 4 h são encerrados (o apresentador fechou a aba).
CREATE OR REPLACE FUNCTION public._live_quiz_expire_stale()
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  UPDATE public.live_quizzes
  SET status = 'finished', ended_at = now()
  WHERE status <> 'finished' AND created_at < now() - INTERVAL '4 hours';
$$;

REVOKE ALL ON FUNCTION public._live_quiz_expire_stale() FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- RPCs do apresentador
-- ------------------------------------------------------------------------------

-- Trilhas públicas com questões de mini prova (só a contagem, nunca o conteúdo).
CREATE OR REPLACE FUNCTION public.list_live_quiz_tracks()
RETURNS TABLE (track_id UUID, slug TEXT, title TEXT, question_count INTEGER)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta para criar um quiz.' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT t.id, t.slug::TEXT, t.title::TEXT, count(q.id)::INTEGER
  FROM public.tracks t
  JOIN public.track_exam_questions q ON q.track_id = t.id AND q.is_published
  WHERE t.is_published AND t.classroom_id IS NULL
  GROUP BY t.id, t.slug, t.title, t.order_index
  ORDER BY t.order_index, t.title;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_live_quiz(
  p_title TEXT,
  p_track_ids UUID[],
  p_question_count INTEGER DEFAULT 10,
  p_classroom_id UUID DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_title TEXT := btrim(COALESCE(p_title, ''));
  v_ids UUID[];
  v_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta para criar um quiz.' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_title) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'O nome do quiz precisa ter de 2 a 80 caracteres.' USING ERRCODE = '22023';
  END IF;
  IF p_track_ids IS NULL OR cardinality(p_track_ids) NOT BETWEEN 1 AND 10 THEN
    RAISE EXCEPTION 'Escolha de 1 a 10 trilhas.' USING ERRCODE = '22023';
  END IF;
  IF p_question_count IS NULL OR p_question_count NOT BETWEEN 3 AND 20 THEN
    RAISE EXCEPTION 'O quiz tem de 3 a 20 perguntas.' USING ERRCODE = '22023';
  END IF;
  IF p_classroom_id IS NOT NULL AND NOT public.is_classroom_owner(p_classroom_id) THEN
    RAISE EXCEPTION 'Só o professor da turma pode criar um quiz para ela.' USING ERRCODE = '42501';
  END IF;

  PERFORM public._live_quiz_expire_stale();

  IF (SELECT count(*) FROM public.live_quizzes q WHERE q.host_id = v_uid AND q.status <> 'finished') >= 3 THEN
    RAISE EXCEPTION 'Você já tem 3 quizzes abertos. Encerre um antes de criar outro.' USING ERRCODE = '22023';
  END IF;

  SELECT array_agg(pick.id) INTO v_ids
  FROM (
    SELECT q.id
    FROM public.track_exam_questions q
    JOIN public.tracks t ON t.id = q.track_id
    WHERE q.track_id = ANY (p_track_ids)
      AND q.is_published
      AND t.is_published
      AND t.classroom_id IS NULL
    ORDER BY random()
    LIMIT p_question_count
  ) AS pick;

  IF v_ids IS NULL OR cardinality(v_ids) = 0 THEN
    RAISE EXCEPTION 'Essas trilhas ainda não têm perguntas de mini prova.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.live_quizzes (host_id, classroom_id, join_code, title, question_ids)
  VALUES (v_uid, p_classroom_id, public._live_quiz_new_code(), v_title, v_ids)
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.start_live_quiz(p_quiz_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_quiz public.live_quizzes%ROWTYPE;
BEGIN
  SELECT * INTO v_quiz FROM public.live_quizzes q WHERE q.id = p_quiz_id FOR UPDATE;
  IF NOT FOUND OR v_quiz.host_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Só quem apresenta pode controlar o quiz.' USING ERRCODE = '42501';
  END IF;
  IF v_quiz.status <> 'lobby' THEN
    RAISE EXCEPTION 'O quiz já começou.' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.live_quiz_players p WHERE p.quiz_id = p_quiz_id) THEN
    RAISE EXCEPTION 'Espere ao menos uma pessoa entrar.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.live_quizzes
  SET status = 'question', current_index = 0, question_started_at = now()
  WHERE id = p_quiz_id;
  RETURN 'question';
END;
$$;

CREATE OR REPLACE FUNCTION public.next_live_quiz_question(p_quiz_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_quiz public.live_quizzes%ROWTYPE;
BEGIN
  SELECT * INTO v_quiz FROM public.live_quizzes q WHERE q.id = p_quiz_id FOR UPDATE;
  IF NOT FOUND OR v_quiz.host_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Só quem apresenta pode controlar o quiz.' USING ERRCODE = '42501';
  END IF;
  IF v_quiz.status <> 'reveal' THEN
    RAISE EXCEPTION 'Mostre a resposta antes de avançar.' USING ERRCODE = '22023';
  END IF;

  IF v_quiz.current_index + 1 >= cardinality(v_quiz.question_ids) THEN
    UPDATE public.live_quizzes SET status = 'finished', ended_at = now() WHERE id = p_quiz_id;
    RETURN 'finished';
  END IF;

  UPDATE public.live_quizzes
  SET status = 'question', current_index = current_index + 1, question_started_at = now()
  WHERE id = p_quiz_id;
  RETURN 'question';
END;
$$;

-- Distribuição das respostas da pergunta atual (contagem por alternativa).
CREATE OR REPLACE FUNCTION public._live_quiz_distribution(p_quiz_id UUID, p_index INTEGER, p_option_count INTEGER)
RETURNS INTEGER[]
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT COALESCE(array_agg(COALESCE(c.total, 0)::INTEGER ORDER BY o.idx), '{}'::INTEGER[])
  FROM generate_series(0, GREATEST(p_option_count, 0) - 1) AS o(idx)
  LEFT JOIN (
    SELECT a.choice, count(*) AS total
    FROM public.live_quiz_answers a
    WHERE a.quiz_id = p_quiz_id AND a.question_index = p_index
    GROUP BY a.choice
  ) AS c ON c.choice = o.idx;
$$;

REVOKE ALL ON FUNCTION public._live_quiz_distribution(UUID, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.reveal_live_quiz(p_quiz_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_quiz public.live_quizzes%ROWTYPE;
  v_question public.track_exam_questions%ROWTYPE;
BEGIN
  SELECT * INTO v_quiz FROM public.live_quizzes q WHERE q.id = p_quiz_id FOR UPDATE;
  IF NOT FOUND OR v_quiz.host_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Só quem apresenta pode controlar o quiz.' USING ERRCODE = '42501';
  END IF;
  IF v_quiz.status NOT IN ('question', 'reveal') THEN
    RAISE EXCEPTION 'Não há pergunta aberta para revelar.' USING ERRCODE = '22023';
  END IF;

  IF v_quiz.status = 'question' THEN
    UPDATE public.live_quizzes SET status = 'reveal' WHERE id = p_quiz_id;
  END IF;

  SELECT * INTO v_question FROM public.track_exam_questions eq
  WHERE eq.id = v_quiz.question_ids[v_quiz.current_index + 1];

  RETURN jsonb_build_object(
    'question_index', v_quiz.current_index,
    'correct_index', v_question.correct_index,
    'explanation', COALESCE(v_question.explanation, ''),
    'distribution', to_jsonb(public._live_quiz_distribution(
      p_quiz_id, v_quiz.current_index, COALESCE(jsonb_array_length(v_question.options), 0)
    ))
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.end_live_quiz(p_quiz_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.live_quizzes
  SET status = 'finished', ended_at = COALESCE(ended_at, now())
  WHERE id = p_quiz_id AND host_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Só quem apresenta pode controlar o quiz.' USING ERRCODE = '42501';
  END IF;
  RETURN 'finished';
END;
$$;

-- ------------------------------------------------------------------------------
-- RPCs dos jogadores
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.join_live_quiz(p_code TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_quiz public.live_quizzes%ROWTYPE;
  v_name TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta para jogar.' USING ERRCODE = '42501';
  END IF;

  IF (
    SELECT count(*) FROM codit_internal.live_quiz_join_failures f
    WHERE f.user_id = v_uid AND f.attempted_at > now() - INTERVAL '1 hour'
  ) >= 10 THEN
    RAISE EXCEPTION 'Muitas tentativas com código inválido. Tente de novo em 1 hora.' USING ERRCODE = '42501';
  END IF;

  PERFORM public._live_quiz_expire_stale();

  SELECT * INTO v_quiz FROM public.live_quizzes q
  WHERE q.join_code = upper(btrim(COALESCE(p_code, ''))) AND q.status <> 'finished';

  IF NOT FOUND THEN
    -- NULL em vez de erro para a falha ficar registrada (um RAISE desfaria o INSERT).
    INSERT INTO codit_internal.live_quiz_join_failures (user_id) VALUES (v_uid);
    DELETE FROM codit_internal.live_quiz_join_failures f
    WHERE f.user_id = v_uid AND f.attempted_at < now() - INTERVAL '1 day';
    RETURN NULL;
  END IF;

  IF v_quiz.host_id = v_uid THEN
    RAISE EXCEPTION 'Você apresenta este quiz. Abra a tela do apresentador.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.live_quiz_players p WHERE p.quiz_id = v_quiz.id AND p.user_id = v_uid) THEN
    RETURN v_quiz.id;
  END IF;
  IF public.are_users_blocked(v_uid, v_quiz.host_id) THEN
    RAISE EXCEPTION 'Não foi possível entrar neste quiz.' USING ERRCODE = '42501';
  END IF;
  IF v_quiz.classroom_id IS NOT NULL AND NOT public.is_classroom_member(v_quiz.classroom_id) THEN
    RAISE EXCEPTION 'Este quiz é só para alunos da turma.' USING ERRCODE = '42501';
  END IF;
  IF (SELECT count(*) FROM public.live_quiz_players p WHERE p.quiz_id = v_quiz.id) >= 200 THEN
    RAISE EXCEPTION 'Este quiz atingiu o limite de 200 pessoas.' USING ERRCODE = '22023';
  END IF;

  SELECT '@' || pp.username INTO v_name FROM public.public_profiles pp WHERE pp.id = v_uid;
  IF v_name IS NULL THEN
    SELECT '@' || pr.username INTO v_name FROM public.profiles pr WHERE pr.id = v_uid;
  END IF;

  INSERT INTO public.live_quiz_players (quiz_id, user_id, display_name)
  VALUES (v_quiz.id, v_uid, left(COALESCE(v_name, '@aluno'), 80))
  ON CONFLICT DO NOTHING;

  RETURN v_quiz.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.answer_live_quiz(p_quiz_id UUID, p_question_index INTEGER, p_choice INTEGER)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_quiz public.live_quizzes%ROWTYPE;
  v_question public.track_exam_questions%ROWTYPE;
  v_elapsed NUMERIC;
  v_correct BOOLEAN;
  v_points INTEGER;
  v_rows INTEGER;
BEGIN
  IF v_uid IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.live_quiz_players p WHERE p.quiz_id = p_quiz_id AND p.user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'Entre no quiz para responder.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_quiz FROM public.live_quizzes q WHERE q.id = p_quiz_id;
  IF v_quiz.status <> 'question' OR v_quiz.current_index <> p_question_index THEN
    RAISE EXCEPTION 'Esta pergunta já foi encerrada.' USING ERRCODE = '22023';
  END IF;

  -- 1 s de tolerância para a latência da rede; a pontuação continua limitada a 20 s.
  v_elapsed := EXTRACT(EPOCH FROM (now() - v_quiz.question_started_at));
  IF v_elapsed > 21 THEN
    RAISE EXCEPTION 'Tempo esgotado.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_question FROM public.track_exam_questions eq
  WHERE eq.id = v_quiz.question_ids[v_quiz.current_index + 1];
  IF p_choice IS NULL OR p_choice < 0 OR p_choice >= jsonb_array_length(v_question.options) THEN
    RAISE EXCEPTION 'Alternativa inválida.' USING ERRCODE = '22023';
  END IF;

  v_correct := p_choice = v_question.correct_index;
  v_points := public.live_quiz_points(v_correct, v_elapsed);

  INSERT INTO public.live_quiz_answers (quiz_id, question_index, user_id, choice, correct, points)
  VALUES (p_quiz_id, p_question_index, v_uid, p_choice, v_correct, v_points)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN
    RAISE EXCEPTION 'Você já respondeu esta pergunta.' USING ERRCODE = '22023';
  END IF;

  IF v_points > 0 THEN
    UPDATE public.live_quiz_players SET score = score + v_points
    WHERE quiz_id = p_quiz_id AND user_id = v_uid;
  END IF;

  -- Nada de acerto ou pontos aqui: o resultado só aparece depois da revelação.
  RETURN jsonb_build_object('accepted', TRUE, 'question_index', p_question_index, 'choice', p_choice);
END;
$$;

-- Estado completo para a tela (apresentador ou jogador). O gabarito só entra em `reveal`.
CREATE OR REPLACE FUNCTION public.get_live_quiz_state(p_quiz_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_quiz public.live_quizzes%ROWTYPE;
  v_is_host BOOLEAN;
  v_question public.track_exam_questions%ROWTYPE;
  v_question_json JSONB := NULL;
  v_reveal JSONB := NULL;
  v_my_answer JSONB := NULL;
  v_answer public.live_quiz_answers%ROWTYPE;
  v_me public.live_quiz_players%ROWTYPE;
  v_rank INTEGER := NULL;
  v_players JSONB := NULL;
  v_player_count INTEGER;
  v_answered INTEGER := 0;
BEGIN
  SELECT * INTO v_quiz FROM public.live_quizzes q WHERE q.id = p_quiz_id;
  IF NOT FOUND OR v_uid IS NULL THEN
    RAISE EXCEPTION 'Quiz não encontrado.' USING ERRCODE = '42501';
  END IF;
  v_is_host := v_quiz.host_id = v_uid;
  IF NOT v_is_host THEN
    SELECT * INTO v_me FROM public.live_quiz_players p WHERE p.quiz_id = p_quiz_id AND p.user_id = v_uid;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Quiz não encontrado.' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT count(*)::INTEGER INTO v_player_count FROM public.live_quiz_players p WHERE p.quiz_id = p_quiz_id;

  IF v_quiz.status IN ('question', 'reveal') THEN
    SELECT * INTO v_question FROM public.track_exam_questions eq
    WHERE eq.id = v_quiz.question_ids[v_quiz.current_index + 1];
    v_question_json := jsonb_build_object(
      'prompt', v_question.prompt,
      'code', v_question.code,
      'code_language', v_question.code_language,
      'options', COALESCE(v_question.options, '[]'::jsonb)
    );
    SELECT count(*)::INTEGER INTO v_answered FROM public.live_quiz_answers a
    WHERE a.quiz_id = p_quiz_id AND a.question_index = v_quiz.current_index;

    IF NOT v_is_host THEN
      SELECT * INTO v_answer FROM public.live_quiz_answers a
      WHERE a.quiz_id = p_quiz_id AND a.question_index = v_quiz.current_index AND a.user_id = v_uid;
      IF FOUND THEN
        v_my_answer := CASE WHEN v_quiz.status = 'reveal'
          THEN jsonb_build_object('choice', v_answer.choice, 'correct', v_answer.correct, 'points', v_answer.points)
          ELSE jsonb_build_object('choice', v_answer.choice)
        END;
      END IF;
    END IF;

    IF v_quiz.status = 'reveal' THEN
      v_reveal := jsonb_build_object(
        'correct_index', v_question.correct_index,
        'explanation', COALESCE(v_question.explanation, ''),
        'distribution', to_jsonb(public._live_quiz_distribution(
          p_quiz_id, v_quiz.current_index, COALESCE(jsonb_array_length(v_question.options), 0)
        ))
      );
    END IF;
  END IF;

  IF NOT v_is_host THEN
    SELECT 1 + count(*)::INTEGER INTO v_rank FROM public.live_quiz_players p
    WHERE p.quiz_id = p_quiz_id AND p.score > v_me.score;
  ELSIF v_quiz.status = 'lobby' THEN
    SELECT COALESCE(jsonb_agg(p.display_name ORDER BY p.joined_at), '[]'::jsonb) INTO v_players
    FROM public.live_quiz_players p WHERE p.quiz_id = p_quiz_id;
  END IF;

  RETURN jsonb_build_object(
    'id', v_quiz.id,
    'title', v_quiz.title,
    'status', v_quiz.status,
    'is_host', v_is_host,
    'join_code', v_quiz.join_code,
    'classroom_id', v_quiz.classroom_id,
    'current_index', v_quiz.current_index,
    'question_count', cardinality(v_quiz.question_ids),
    'question_started_at', v_quiz.question_started_at,
    'server_now', now(),
    'time_limit_seconds', 20,
    'player_count', v_player_count,
    'answered_count', v_answered,
    'question', v_question_json,
    'reveal', v_reveal,
    'my_answer', v_my_answer,
    'my_score', CASE WHEN v_is_host THEN NULL ELSE v_me.score END,
    'my_rank', v_rank,
    'players', v_players
  );
END;
$$;

-- Placar (top N). Para jogadores, some quem tem bloqueio com quem pergunta; a posição não muda.
CREATE OR REPLACE FUNCTION public.get_live_quiz_scoreboard(p_quiz_id UUID, p_limit INTEGER DEFAULT 10)
RETURNS TABLE (rank INTEGER, display_name TEXT, score INTEGER, is_me BOOLEAN)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_is_host BOOLEAN;
BEGIN
  IF NOT public.is_live_quiz_participant(p_quiz_id) THEN
    RAISE EXCEPTION 'Quiz não encontrado.' USING ERRCODE = '42501';
  END IF;
  v_is_host := public.is_live_quiz_host(p_quiz_id);

  RETURN QUERY
  WITH ranked AS (
    SELECT
      (rank() OVER (ORDER BY p.score DESC))::INTEGER AS position,
      p.user_id,
      p.display_name::TEXT AS name,
      p.score,
      p.joined_at
    FROM public.live_quiz_players p
    WHERE p.quiz_id = p_quiz_id
  )
  SELECT r.position, r.name, r.score, r.user_id = v_uid
  FROM ranked r
  WHERE v_is_host OR r.user_id = v_uid OR NOT public.are_users_blocked(v_uid, r.user_id)
  ORDER BY r.position, r.joined_at
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 10), 1), 50);
END;
$$;

REVOKE ALL ON FUNCTION
  public.list_live_quiz_tracks(),
  public.create_live_quiz(TEXT, UUID[], INTEGER, UUID),
  public.start_live_quiz(UUID),
  public.next_live_quiz_question(UUID),
  public.reveal_live_quiz(UUID),
  public.end_live_quiz(UUID),
  public.join_live_quiz(TEXT),
  public.answer_live_quiz(UUID, INTEGER, INTEGER),
  public.get_live_quiz_state(UUID),
  public.get_live_quiz_scoreboard(UUID, INTEGER)
FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION
  public.list_live_quiz_tracks(),
  public.create_live_quiz(TEXT, UUID[], INTEGER, UUID),
  public.start_live_quiz(UUID),
  public.next_live_quiz_question(UUID),
  public.reveal_live_quiz(UUID),
  public.end_live_quiz(UUID),
  public.join_live_quiz(TEXT),
  public.answer_live_quiz(UUID, INTEGER, INTEGER),
  public.get_live_quiz_state(UUID),
  public.get_live_quiz_scoreboard(UUID, INTEGER)
TO authenticated;

-- ------------------------------------------------------------------------------
-- Realtime: `codit:quiz:<quizId>` (privado). Apresentador e jogadores leem;
-- só o apresentador transmite. As respostas nunca passam pelo canal.
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('realtime.messages') IS NOT NULL THEN
    DROP POLICY IF EXISTS codit_realtime_quiz_select ON realtime.messages;
    CREATE POLICY codit_realtime_quiz_select
      ON realtime.messages
      FOR SELECT
      TO authenticated
      USING (
        extension IN ('broadcast', 'presence')
        AND split_part(realtime.topic(), ':', 1) = 'codit'
        AND split_part(realtime.topic(), ':', 2) = 'quiz'
        AND split_part(realtime.topic(), ':', 4) = ''
        AND public.is_live_quiz_participant(public.try_parse_uuid(split_part(realtime.topic(), ':', 3)))
      );

    DROP POLICY IF EXISTS codit_realtime_quiz_insert_host ON realtime.messages;
    CREATE POLICY codit_realtime_quiz_insert_host
      ON realtime.messages
      FOR INSERT
      TO authenticated
      WITH CHECK (
        extension = 'broadcast'
        AND split_part(realtime.topic(), ':', 1) = 'codit'
        AND split_part(realtime.topic(), ':', 2) = 'quiz'
        AND split_part(realtime.topic(), ':', 4) = ''
        AND public.is_live_quiz_host(public.try_parse_uuid(split_part(realtime.topic(), ':', 3)))
      );
  END IF;
END
$$;

-- Retenção: quizzes (e respostas, em cascata) somem 30 dias depois de criados.
CREATE OR REPLACE FUNCTION public.purge_old_live_quizzes()
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  DELETE FROM public.live_quizzes WHERE created_at < now() - INTERVAL '30 days';
  DELETE FROM codit_internal.live_quiz_join_failures WHERE attempted_at < now() - INTERVAL '1 day';
$$;

REVOKE ALL ON FUNCTION public.purge_old_live_quizzes() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'codit-purge-live-quizzes';
    PERFORM cron.schedule(
      'codit-purge-live-quizzes',
      '55 6 * * *',
      'SELECT public.purge_old_live_quizzes()'
    );
  END IF;
END
$$;

NOTIFY pgrst, 'reload schema';
