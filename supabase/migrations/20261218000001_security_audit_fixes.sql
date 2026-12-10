-- =============================================================================
-- Correções da auditoria de segurança (2026-12-10)
--
-- 1. `github_oauth_states`: a conexão do GitHub fica pendente até o app do
--    próprio usuário concluir com o JWT (`connect_finish`). Impede que um link
--    de autorização criado por outra conta prenda o GitHub de quem clicou.
-- 2. Limite de conclusões de lição em sequência (freia conclusão forjada em massa).
-- 3. Certificado exige a mini prova aprovada quando a trilha tem prova.
-- 4. Mini prova: reprovado não vê quais questões acertou, a espera cresce a
--    cada reprovação seguida e envios simultâneos são serializados.
-- 5. Links internos não aceitam `//` nem `/\` (o navegador trata como outro host).
-- 6. `avatar_url` só aceita o Storage do próprio projeto Supabase.
-- 7. `profile-media`: a listagem fica restrita à pasta da própria pessoa
--    (as URLs públicas continuam funcionando, o bucket segue público).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Conexão do GitHub pendente
-- -----------------------------------------------------------------------------
ALTER TABLE public.github_oauth_states
  ADD COLUMN IF NOT EXISTS finish_token_hash TEXT,
  ADD COLUMN IF NOT EXISTS pending_token_ciphertext TEXT,
  ADD COLUMN IF NOT EXISTS pending_token_iv TEXT,
  ADD COLUMN IF NOT EXISTS pending_scopes TEXT,
  ADD COLUMN IF NOT EXISTS pending_github_user_id BIGINT,
  ADD COLUMN IF NOT EXISTS pending_github_login TEXT,
  ADD COLUMN IF NOT EXISTS authorized_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS uq_github_oauth_states_finish_token
  ON public.github_oauth_states (finish_token_hash)
  WHERE finish_token_hash IS NOT NULL;

-- 10 min para autorizar no GitHub + 10 min para o app concluir.
CREATE OR REPLACE FUNCTION public.purge_expired_github_oauth_states()
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM public.github_oauth_states
  WHERE created_at < NOW() - INTERVAL '20 minutes';
$$;

REVOKE ALL ON FUNCTION public.purge_expired_github_oauth_states() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_expired_github_oauth_states() TO service_role;

-- -----------------------------------------------------------------------------
-- 2. Limite de conclusões de lição em sequência
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_lesson_completion_rate()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_recent INTEGER;
BEGIN
  IF NOT COALESCE(NEW.passed, FALSE) THEN
    RETURN NEW;
  END IF;

  -- Repetir uma lição já concluída não conta.
  IF EXISTS (
    SELECT 1 FROM public.user_lesson_progress p
    WHERE p.user_id = NEW.user_id
      AND p.lesson_id = NEW.lesson_id
      AND p.status = 'completed'
  ) THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_recent
  FROM public.user_lesson_progress p
  WHERE p.user_id = NEW.user_id
    AND p.status = 'completed'
    AND p.completed_at > NOW() - INTERVAL '10 minutes';

  IF v_recent >= 20 THEN
    RAISE EXCEPTION 'Muitas lições concluídas em pouco tempo. Respire um pouco e tente de novo em alguns minutos.'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_lesson_completion_rate() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_exercise_submissions_completion_rate ON public.exercise_submissions;
CREATE TRIGGER trg_exercise_submissions_completion_rate
  BEFORE INSERT ON public.exercise_submissions
  FOR EACH ROW EXECUTE FUNCTION public.guard_lesson_completion_rate();

-- -----------------------------------------------------------------------------
-- 3. Certificado exige a mini prova aprovada
-- -----------------------------------------------------------------------------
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

  -- A prova é corrigida no servidor: é ela que dá valor ao certificado.
  IF EXISTS (
    SELECT 1 FROM public.track_exam_questions q
    WHERE q.track_id = p_track_id AND q.is_published
  ) AND NOT EXISTS (
    SELECT 1 FROM public.track_exam_attempts a
    WHERE a.user_id = v_uid AND a.track_id = p_track_id AND a.passed
  ) THEN
    RAISE EXCEPTION 'Passe na mini prova da trilha para emitir o certificado.' USING ERRCODE = '22023';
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

REVOKE ALL ON FUNCTION public.issue_track_certificate(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.issue_track_certificate(UUID) TO authenticated;

-- -----------------------------------------------------------------------------
-- 4. Mini prova: espera progressiva e revisão sem gabarito para reprovado
-- -----------------------------------------------------------------------------
-- Espera após reprovações seguidas nas últimas 24 h: 1, 2, 4, 8... min (até 60).
CREATE OR REPLACE FUNCTION public._track_exam_retry_after(p_user_id UUID, p_track_id UUID)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row RECORD;
  v_fails INTEGER := 0;
  v_last TIMESTAMPTZ;
  v_until TIMESTAMPTZ;
BEGIN
  FOR v_row IN
    SELECT a.created_at, a.passed
    FROM public.track_exam_attempts a
    WHERE a.user_id = p_user_id
      AND a.track_id = p_track_id
      AND a.created_at > NOW() - INTERVAL '24 hours'
    ORDER BY a.created_at DESC
    LIMIT 8
  LOOP
    EXIT WHEN v_row.passed;
    v_fails := v_fails + 1;
    IF v_last IS NULL THEN
      v_last := v_row.created_at;
    END IF;
  END LOOP;

  IF v_fails = 0 THEN
    RETURN NULL;
  END IF;

  v_until := v_last + make_interval(secs => LEAST(60 * power(2, v_fails - 1), 3600));
  RETURN CASE WHEN v_until > NOW() THEN v_until ELSE NULL END;
END;
$$;

REVOKE ALL ON FUNCTION public._track_exam_retry_after(UUID, UUID) FROM PUBLIC, anon, authenticated;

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
  v_attempts INTEGER := 0;
  v_ready BOOLEAN := FALSE;
  v_questions JSONB := '[]'::jsonb;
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

  SELECT COUNT(*)::INTEGER INTO v_attempts
  FROM public.track_exam_attempts a
  WHERE a.user_id = v_uid AND a.track_id = p_track_id;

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
    'retry_after', public._track_exam_retry_after(v_uid, p_track_id),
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

  -- Um envio por vez por aluno e trilha: dois envios simultâneos não furam a espera.
  PERFORM pg_advisory_xact_lock(hashtextextended(v_uid::TEXT || ':' || p_track_id::TEXT, 0));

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

  IF public._track_exam_retry_after(v_uid, p_track_id) IS NOT NULL THEN
    RAISE EXCEPTION 'Revise as lições e tente de novo quando a espera acabar.' USING ERRCODE = 'P0001';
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

  -- Aprovado vê gabarito e explicações; reprovado só vê a nota e as próprias
  -- respostas (saber quais acertou permitiria descobrir o gabarito por tentativa).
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
      'chosen', p_answers[o.ord]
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
    'retry_after', CASE WHEN v_passed THEN NULL ELSE public._track_exam_retry_after(v_uid, p_track_id) END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_track_exam(UUID, INTEGER[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_track_exam(UUID, INTEGER[]) TO authenticated;

-- -----------------------------------------------------------------------------
-- 5. Links internos sem `//` nem `/\`
-- -----------------------------------------------------------------------------
-- `guard_notification_update` só deixa mudar o estado de leitura, exceto com a flag interna.
SELECT set_config('codit.internal_notify_write', 'on', true);
UPDATE public.notifications
SET link_href = '/'
WHERE link_href ~ '^/[/\\]' OR position(E'\\' IN link_href) > 0;
SELECT set_config('codit.internal_notify_write', 'off', true);

ALTER TABLE public.notifications
  DROP CONSTRAINT IF EXISTS chk_notifications_link_href_same_origin;
ALTER TABLE public.notifications
  ADD CONSTRAINT chk_notifications_link_href_same_origin CHECK (
    link_href IS NULL
    OR (link_href !~ '^/[/\\]' AND position(E'\\' IN link_href) = 0)
  );

UPDATE public.app_announcements
SET link_href = NULL
WHERE link_href ~ '^/[/\\]' OR position(E'\\' IN link_href) > 0;

ALTER TABLE public.app_announcements
  DROP CONSTRAINT IF EXISTS chk_app_announcements_link_same_origin;
ALTER TABLE public.app_announcements
  ADD CONSTRAINT chk_app_announcements_link_same_origin CHECK (
    link_href IS NULL
    OR (link_href !~ '^/[/\\]' AND position(E'\\' IN link_href) = 0)
  );

-- -----------------------------------------------------------------------------
-- 6. `avatar_url` só no Storage do próprio projeto
-- -----------------------------------------------------------------------------
UPDATE public.profiles
SET avatar_url = NULL
WHERE avatar_url ~ '^https://[a-z0-9-]+\.supabase\.co/'
  AND avatar_url !~ '^https://yirtthdqdttxufoxvvml\.supabase\.co/';

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS chk_profiles_avatar_url_trusted;
ALTER TABLE public.profiles
  ADD CONSTRAINT chk_profiles_avatar_url_trusted
  CHECK (
    avatar_url IS NULL
    OR avatar_url ~ '^/icons/octopy-[a-z0-9-]+\.(png|svg|webp)$'
    OR avatar_url ~ '^https://(yirtthdqdttxufoxvvml\.supabase\.co|lh3\.googleusercontent\.com|avatars\.githubusercontent\.com)/'
  );

-- -----------------------------------------------------------------------------
-- 7. `profile-media`: listagem só da própria pasta
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'storage'
      AND table_name = 'objects'
  ) THEN
    EXECUTE 'DROP POLICY IF EXISTS profile_media_select_public ON storage.objects';
    EXECUTE 'DROP POLICY IF EXISTS profile_media_select_own ON storage.objects';
    EXECUTE $pol$
      CREATE POLICY profile_media_select_own
        ON storage.objects
        FOR SELECT
        TO authenticated
        USING (
          bucket_id = 'profile-media'
          AND array_length(storage.foldername(name), 1) = 1
          AND (storage.foldername(name))[1] = auth.uid()::text
        )
    $pol$;
  END IF;
END;
$$;
