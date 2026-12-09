-- =============================================================================
-- Integridade das conclusões de lição (auditoria v0.1.47, item F1)
-- =============================================================================
-- A correção das lições roda no navegador, então `record_lesson_attempt`
-- recebe `p_passed` do cliente. Sem execução no servidor não dá para provar
-- que o código passa; esta migração encarece a fraude:
--   1. recusa conclusão cujo código é o próprio código inicial da lição
--      (só em lições com casos de teste);
--   2. limita conclusões novas (com XP) a 8 a cada 10 minutos por usuário,
--      o que impede concluir trilhas inteiras por script em segundos.
-- O trigger fica em `exercise_submissions`, então vale para qualquer caminho
-- que registre tentativa (lição, revisão, desafio diário).
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_exercise_submissions_user_passed_recent
  ON public.exercise_submissions (user_id, created_at DESC)
  WHERE passed AND xp_earned > 0;

CREATE OR REPLACE FUNCTION public.guard_exercise_submission_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_starter TEXT;
  v_test_count INTEGER := 0;
  v_recent INTEGER;
BEGIN
  IF NOT COALESCE(NEW.passed, FALSE) THEN
    RETURN NEW;
  END IF;

  SELECT starter_code,
         CASE WHEN jsonb_typeof(test_cases) = 'array' THEN jsonb_array_length(test_cases) ELSE 0 END
  INTO v_starter, v_test_count
  FROM public.lessons
  WHERE id = NEW.lesson_id;

  -- Lições sem testes (só "rode e veja") começam com o código pronto; nelas o
  -- código inicial é uma conclusão legítima.
  IF v_test_count > 0
     AND v_starter IS NOT NULL
     AND regexp_replace(COALESCE(NEW.code, ''), '\s+', '', 'g')
       = regexp_replace(v_starter, '\s+', '', 'g') THEN
    RAISE EXCEPTION 'Submissão inconsistente para conclusão da lição.'
      USING ERRCODE = 'P0001';
  END IF;

  IF COALESCE(NEW.xp_earned, 0) > 0 THEN
    SELECT count(*) INTO v_recent
    FROM public.exercise_submissions
    WHERE user_id = NEW.user_id
      AND passed
      AND xp_earned > 0
      AND created_at > NOW() - INTERVAL '10 minutes';

    IF v_recent >= 8 THEN
      RAISE EXCEPTION 'Muitas lições concluídas em pouco tempo. Espere alguns minutos e envie de novo.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_exercise_submission_integrity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_exercise_submission_integrity ON public.exercise_submissions;
CREATE TRIGGER trg_guard_exercise_submission_integrity
  BEFORE INSERT ON public.exercise_submissions
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_exercise_submission_integrity();
