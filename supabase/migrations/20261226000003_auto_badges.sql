-- Emblemas automáticos (W7.3).
--
-- `badges.auto_rule` = {"kind": ..., "threshold": N}. Quem cumpre a regra ganha
-- o emblema (user_badges, assigned_by NULL) logo depois da lição, desafio
-- diário, duelo, prova ou sequência que fez a regra passar a valer. O
-- `discord_badges` do perfil continua sincronizado pelos triggers de
-- `user_badges` que já existem. Tudo roda no servidor; o cliente nunca atribui.

ALTER TABLE public.badges ADD COLUMN IF NOT EXISTS auto_rule JSONB;

ALTER TABLE public.badges DROP CONSTRAINT IF EXISTS chk_badges_auto_rule;
ALTER TABLE public.badges ADD CONSTRAINT chk_badges_auto_rule CHECK (
  auto_rule IS NULL
  OR (
    jsonb_typeof(auto_rule) = 'object'
    AND (auto_rule - 'kind' - 'threshold') = '{}'::jsonb
    AND auto_rule ? 'kind'
    AND auto_rule ? 'threshold'
    AND jsonb_typeof(auto_rule -> 'kind') = 'string'
    AND auto_rule ->> 'kind' IN (
      'lessons_passed', 'streak', 'tracks_completed', 'duels_won', 'daily_challenges', 'exams_passed'
    )
    AND jsonb_typeof(auto_rule -> 'threshold') = 'number'
    AND (auto_rule ->> 'threshold') ~ '^[0-9]{1,6}$'
    AND (auto_rule ->> 'threshold')::INTEGER BETWEEN 1 AND 100000
  )
);

-- Emblema exclusivo do fundador nunca é automático.
ALTER TABLE public.badges DROP CONSTRAINT IF EXISTS chk_badges_auto_rule_not_founder;
ALTER TABLE public.badges ADD CONSTRAINT chk_badges_auto_rule_not_founder CHECK (
  auto_rule IS NULL OR is_founder_exclusive = FALSE
);

-- Quem cumpre a regra (todos, ou só p_user).
CREATE OR REPLACE FUNCTION public._users_meeting_badge_rule(
  p_kind TEXT,
  p_threshold INTEGER,
  p_user UUID DEFAULT NULL
)
RETURNS SETOF UUID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_kind = 'lessons_passed' THEN
    RETURN QUERY
      SELECT lp.user_id FROM public.user_lesson_progress lp
      WHERE lp.status = 'completed' AND (p_user IS NULL OR lp.user_id = p_user)
      GROUP BY lp.user_id HAVING COUNT(*) >= p_threshold;
  ELSIF p_kind = 'streak' THEN
    RETURN QUERY
      SELECT p.id FROM public.profiles p
      WHERE p.current_streak >= p_threshold AND (p_user IS NULL OR p.id = p_user);
  ELSIF p_kind = 'tracks_completed' THEN
    RETURN QUERY
      SELECT done.user_id FROM (
        SELECT lp.user_id, t.id AS track_id
        FROM public.user_lesson_progress lp
        JOIN public.lessons l ON l.id = lp.lesson_id AND l.is_published
        JOIN public.tracks t ON t.id = l.track_id AND t.is_published
        WHERE lp.status = 'completed' AND (p_user IS NULL OR lp.user_id = p_user)
        GROUP BY lp.user_id, t.id
        HAVING COUNT(*) = (
          SELECT COUNT(*) FROM public.lessons l2 WHERE l2.track_id = t.id AND l2.is_published
        )
      ) done
      GROUP BY done.user_id HAVING COUNT(*) >= p_threshold;
  ELSIF p_kind = 'duels_won' THEN
    RETURN QUERY
      SELECT d.winner_id FROM public.code_duels d
      WHERE d.status = 'finished' AND d.winner_id IS NOT NULL
        AND (p_user IS NULL OR d.winner_id = p_user)
      GROUP BY d.winner_id HAVING COUNT(*) >= p_threshold;
  ELSIF p_kind = 'daily_challenges' THEN
    RETURN QUERY
      SELECT c.user_id FROM public.daily_challenge_completions c
      WHERE (p_user IS NULL OR c.user_id = p_user)
      GROUP BY c.user_id HAVING COUNT(*) >= p_threshold;
  ELSIF p_kind = 'exams_passed' THEN
    RETURN QUERY
      SELECT a.user_id FROM public.track_exam_attempts a
      WHERE a.passed AND (p_user IS NULL OR a.user_id = p_user)
      GROUP BY a.user_id HAVING COUNT(DISTINCT a.track_id) >= p_threshold;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public._users_meeting_badge_rule(TEXT, INTEGER, UUID) FROM PUBLIC, anon, authenticated;

-- Idempotente: só insere o que falta. Devolve quantos emblemas foram dados.
CREATE OR REPLACE FUNCTION public.award_auto_badges(p_user UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_badge RECORD;
  v_inserted INTEGER;
  v_total INTEGER := 0;
BEGIN
  IF p_user IS NULL THEN
    RETURN 0;
  END IF;

  FOR v_badge IN
    SELECT b.id, b.auto_rule FROM public.badges b
    WHERE b.auto_rule IS NOT NULL AND b.is_founder_exclusive = FALSE
  LOOP
    INSERT INTO public.user_badges (user_id, badge_id, assigned_by)
    SELECT p_user, v_badge.id, NULL
    WHERE EXISTS (
      SELECT 1 FROM public._users_meeting_badge_rule(
        v_badge.auto_rule ->> 'kind',
        (v_badge.auto_rule ->> 'threshold')::INTEGER,
        p_user
      )
    )
    ON CONFLICT (user_id, badge_id) DO NOTHING;
    GET DIAGNOSTICS v_inserted = ROW_COUNT;
    v_total := v_total + v_inserted;
  END LOOP;

  RETURN v_total;
END;
$$;

REVOKE ALL ON FUNCTION public.award_auto_badges(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.award_auto_badges(UUID) TO service_role;

-- Gatilhos: depois do evento que pode fazer a regra passar a valer.
CREATE OR REPLACE FUNCTION public.on_progress_event_award_badges()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user UUID;
BEGIN
  -- IF separado: num CASE único o plpgsql resolve `NEW.winner_id` mesmo em
  -- tabelas que não têm o campo e a trigger falha.
  IF TG_TABLE_NAME = 'profiles' THEN
    v_user := NEW.id;
  ELSIF TG_TABLE_NAME = 'code_duels' THEN
    v_user := NEW.winner_id;
  ELSE
    v_user := NEW.user_id;
  END IF;
  PERFORM public.award_auto_badges(v_user);
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- Emblema é bônus: um erro aqui nunca pode desfazer a lição, o desafio ou o duelo.
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.on_progress_event_award_badges() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_lesson_progress_award_badges ON public.user_lesson_progress;
CREATE TRIGGER trg_lesson_progress_award_badges
  AFTER INSERT OR UPDATE OF status ON public.user_lesson_progress
  FOR EACH ROW WHEN (NEW.status = 'completed')
  EXECUTE FUNCTION public.on_progress_event_award_badges();

DROP TRIGGER IF EXISTS trg_daily_challenge_award_badges ON public.daily_challenge_completions;
CREATE TRIGGER trg_daily_challenge_award_badges
  AFTER INSERT ON public.daily_challenge_completions
  FOR EACH ROW
  EXECUTE FUNCTION public.on_progress_event_award_badges();

DROP TRIGGER IF EXISTS trg_code_duels_award_badges ON public.code_duels;
CREATE TRIGGER trg_code_duels_award_badges
  AFTER INSERT OR UPDATE OF status, winner_id ON public.code_duels
  FOR EACH ROW WHEN (NEW.status = 'finished' AND NEW.winner_id IS NOT NULL)
  EXECUTE FUNCTION public.on_progress_event_award_badges();

DROP TRIGGER IF EXISTS trg_exam_attempts_award_badges ON public.track_exam_attempts;
CREATE TRIGGER trg_exam_attempts_award_badges
  AFTER INSERT ON public.track_exam_attempts
  FOR EACH ROW WHEN (NEW.passed)
  EXECUTE FUNCTION public.on_progress_event_award_badges();

DROP TRIGGER IF EXISTS trg_profiles_streak_award_badges ON public.profiles;
CREATE TRIGGER trg_profiles_streak_award_badges
  AFTER UPDATE OF current_streak ON public.profiles
  FOR EACH ROW WHEN (NEW.current_streak > OLD.current_streak)
  EXECUTE FUNCTION public.on_progress_event_award_badges();

-- Admin: define a regra de um emblema (NULL remove).
CREATE OR REPLACE FUNCTION public.admin_set_badge_rule(p_badge_id UUID, p_rule JSONB)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acesso restrito à equipe.' USING ERRCODE = '42501';
  END IF;
  UPDATE public.badges SET auto_rule = p_rule WHERE id = p_badge_id AND is_founder_exclusive = FALSE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Emblema não encontrado ou sem regra automática.' USING ERRCODE = 'P0001';
  END IF;
END;
$$;

-- Admin: quantas pessoas cumprem uma regra hoje.
CREATE OR REPLACE FUNCTION public.admin_preview_badge_rule(p_kind TEXT, p_threshold INTEGER)
RETURNS INTEGER
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acesso restrito à equipe.' USING ERRCODE = '42501';
  END IF;
  IF p_kind NOT IN ('lessons_passed', 'streak', 'tracks_completed', 'duels_won', 'daily_challenges', 'exams_passed')
     OR p_threshold IS NULL OR p_threshold NOT BETWEEN 1 AND 100000 THEN
    RAISE EXCEPTION 'Regra inválida.' USING ERRCODE = '22023';
  END IF;
  RETURN (SELECT COUNT(*)::INTEGER FROM public._users_meeting_badge_rule(p_kind, p_threshold, NULL));
END;
$$;

-- Admin: aplica a regra salva do emblema a todos; devolve quantos ganharam agora.
CREATE OR REPLACE FUNCTION public.admin_apply_badge_rule(p_badge_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rule JSONB;
  v_inserted INTEGER;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acesso restrito à equipe.' USING ERRCODE = '42501';
  END IF;
  SELECT b.auto_rule INTO v_rule FROM public.badges b
  WHERE b.id = p_badge_id AND b.is_founder_exclusive = FALSE;
  IF v_rule IS NULL THEN
    RAISE EXCEPTION 'Este emblema não tem regra automática.' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.user_badges (user_id, badge_id, assigned_by)
  SELECT m, p_badge_id, auth.uid()
  FROM public._users_meeting_badge_rule(v_rule ->> 'kind', (v_rule ->> 'threshold')::INTEGER, NULL) AS m
  ON CONFLICT (user_id, badge_id) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_badge_rule(UUID, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_preview_badge_rule(TEXT, INTEGER) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_apply_badge_rule(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_badge_rule(UUID, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_preview_badge_rule(TEXT, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_apply_badge_rule(UUID) TO authenticated;
