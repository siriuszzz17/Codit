-- Sequência em dupla (W7.1).
--
-- Dois amigos aceitos combinam estudar todo dia. O dia é o mesmo da sequência
-- individual: data UTC gravada em `profiles.last_activity_date` por
-- `record_lesson_attempt` / `complete_daily_challenge` (lição nova aprovada ou
-- desafio diário). A dupla soma +1 quando os dois estudam no mesmo dia UTC; se
-- um dia passa sem os dois, a sequência volta a zero (gravado na próxima
-- atualização e já mostrado como zero na leitura).
--
-- Também cria a categoria de notificação `streak` (preferência `streaks`), usada
-- aqui ("Ana estudou hoje, falta você") e pelo lembrete de sequência por push.

-- ------------------------------------------------------------------------------
-- 1. Categoria de notificação `streak`
-- ------------------------------------------------------------------------------
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS chk_notifications_category;
ALTER TABLE public.notifications ADD CONSTRAINT chk_notifications_category CHECK (
  category IN (
    'message', 'voice_call', 'project_like', 'project_comment',
    'friend_request', 'friend_accepted', 'group_invite', 'classroom', 'achievement', 'duel',
    'streak'
  )
);

-- ------------------------------------------------------------------------------
-- 2. Tabela `streak_pairs`
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.streak_pairs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_a UUID NOT NULL
    CONSTRAINT fk_streak_pairs_user_a REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_b UUID NOT NULL
    CONSTRAINT fk_streak_pairs_user_b REFERENCES public.profiles(id) ON DELETE CASCADE,
  status VARCHAR(8) NOT NULL DEFAULT 'pending'
    CONSTRAINT chk_streak_pairs_status CHECK (status IN ('pending', 'active')),
  invited_by UUID NOT NULL
    CONSTRAINT fk_streak_pairs_invited_by REFERENCES public.profiles(id) ON DELETE CASCADE,
  current_streak INTEGER NOT NULL DEFAULT 0
    CONSTRAINT chk_streak_pairs_current CHECK (current_streak >= 0),
  best_streak INTEGER NOT NULL DEFAULT 0
    CONSTRAINT chk_streak_pairs_best CHECK (best_streak >= 0),
  last_both_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  accepted_at TIMESTAMPTZ,
  CONSTRAINT chk_streak_pairs_order CHECK (user_a < user_b),
  CONSTRAINT chk_streak_pairs_inviter CHECK (invited_by = user_a OR invited_by = user_b),
  CONSTRAINT uq_streak_pairs_pair UNIQUE (user_a, user_b)
);

CREATE INDEX IF NOT EXISTS idx_streak_pairs_user_b ON public.streak_pairs (user_b);

ALTER TABLE public.streak_pairs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.streak_pairs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.streak_pairs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.streak_pairs TO service_role;

DROP POLICY IF EXISTS streak_pairs_select_members ON public.streak_pairs;
CREATE POLICY streak_pairs_select_members
  ON public.streak_pairs
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_a OR auth.uid() = user_b);

-- ------------------------------------------------------------------------------
-- 3. RPCs do aluno
-- ------------------------------------------------------------------------------

-- Convida um amigo aceito. Se o amigo já tinha convidado você, aceita na hora.
CREATE OR REPLACE FUNCTION public.invite_streak_pair(p_friend_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_a UUID;
  v_b UUID;
  v_pair public.streak_pairs%ROWTYPE;
  v_count INTEGER;
  v_name TEXT;
  v_key TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.' USING ERRCODE = '42501';
  END IF;
  IF p_friend_id IS NULL OR p_friend_id = v_uid THEN
    RAISE EXCEPTION 'Escolha um amigo para a dupla.' USING ERRCODE = '22023';
  END IF;
  IF NOT public.are_users_friends(v_uid, p_friend_id)
     OR public.are_users_blocked(v_uid, p_friend_id) THEN
    RAISE EXCEPTION 'A sequência em dupla é só entre amigos.' USING ERRCODE = '42501';
  END IF;

  v_a := LEAST(v_uid, p_friend_id);
  v_b := GREATEST(v_uid, p_friend_id);

  SELECT * INTO v_pair FROM public.streak_pairs WHERE user_a = v_a AND user_b = v_b FOR UPDATE;
  IF FOUND THEN
    IF v_pair.status = 'pending' AND v_pair.invited_by <> v_uid THEN
      UPDATE public.streak_pairs
      SET status = 'active', accepted_at = NOW()
      WHERE id = v_pair.id
      RETURNING * INTO v_pair;
    END IF;
    RETURN jsonb_build_object('id', v_pair.id, 'status', v_pair.status);
  END IF;

  SELECT count(*) INTO v_count
  FROM public.streak_pairs
  WHERE user_a = v_uid OR user_b = v_uid;
  IF v_count >= 10 THEN
    RAISE EXCEPTION 'Você já tem 10 duplas. Saia de uma para convidar outra pessoa.'
      USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.streak_pairs (user_a, user_b, invited_by)
  VALUES (v_a, v_b, v_uid)
  RETURNING * INTO v_pair;

  SELECT COALESCE(NULLIF(btrim(pp.full_name), ''), pp.username)
  INTO v_name
  FROM public.public_profiles pp
  WHERE pp.id = v_uid;

  -- Chave estável por par (a dupla é apagada ao sair, o id muda) e uma por dia:
  -- convidar e sair em loop não vira spam de push.
  v_key := 'pair-invite:' || v_a::TEXT || ':' || v_b::TEXT;
  IF NOT EXISTS (
    SELECT 1 FROM public.notifications n
    WHERE n.recipient_id = p_friend_id
      AND n.entity_key = v_key
      AND n.created_at > NOW() - INTERVAL '1 day'
  ) THEN
    PERFORM public.enqueue_user_notification(
      p_friend_id,
      v_uid,
      'streak',
      'streaks',
      left(COALESCE(v_name, 'Um amigo') || ' chamou você para uma sequência em dupla', 140),
      'Estudem no mesmo dia para a sequência crescer.',
      '/trilhas?aba=progresso',
      v_key
    );
  END IF;

  RETURN jsonb_build_object('id', v_pair.id, 'status', v_pair.status);
END;
$$;

-- Aceita um convite recebido (só quem foi convidado).
CREATE OR REPLACE FUNCTION public.accept_streak_pair(p_pair_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_pair public.streak_pairs%ROWTYPE;
  v_partner UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_pair FROM public.streak_pairs WHERE id = p_pair_id FOR UPDATE;
  IF NOT FOUND OR (v_pair.user_a <> v_uid AND v_pair.user_b <> v_uid) THEN
    RAISE EXCEPTION 'Convite não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF v_pair.status = 'active' THEN
    RETURN jsonb_build_object('id', v_pair.id, 'status', v_pair.status);
  END IF;
  IF v_pair.invited_by = v_uid THEN
    RAISE EXCEPTION 'Quem aceita é a pessoa convidada.' USING ERRCODE = '42501';
  END IF;

  v_partner := CASE WHEN v_pair.user_a = v_uid THEN v_pair.user_b ELSE v_pair.user_a END;
  IF public.are_users_blocked(v_uid, v_partner) OR NOT public.are_users_friends(v_uid, v_partner) THEN
    DELETE FROM public.streak_pairs WHERE id = v_pair.id;
    RAISE EXCEPTION 'A sequência em dupla é só entre amigos.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.streak_pairs
  SET status = 'active', accepted_at = NOW()
  WHERE id = v_pair.id
  RETURNING * INTO v_pair;

  RETURN jsonb_build_object('id', v_pair.id, 'status', v_pair.status);
END;
$$;

-- Recusa um convite, cancela o seu ou sai de uma dupla ativa (apaga a linha).
CREATE OR REPLACE FUNCTION public.leave_streak_pair(p_pair_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.streak_pairs
  WHERE id = p_pair_id
    AND (user_a = v_uid OR user_b = v_uid);
END;
$$;

-- Lista as duplas do usuário com o perfil público do parceiro e o "hoje".
-- `current_streak` já sai zerado quando o último dia dos dois foi antes de ontem.
CREATE OR REPLACE FUNCTION public.list_my_streak_pairs()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_today DATE := (NOW() AT TIME ZONE 'UTC')::DATE;
  v_my_day DATE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.' USING ERRCODE = '42501';
  END IF;

  SELECT p.last_activity_date INTO v_my_day FROM public.profiles p WHERE p.id = v_uid;

  RETURN COALESCE((
    SELECT jsonb_agg(row_data ORDER BY sort_status, sort_streak DESC, sort_created)
    FROM (
      SELECT
        CASE sp.status WHEN 'pending' THEN 0 ELSE 1 END AS sort_status,
        sp.current_streak AS sort_streak,
        sp.created_at AS sort_created,
        jsonb_build_object(
          'id', sp.id,
          'status', sp.status,
          'invited_by_me', sp.invited_by = v_uid,
          'current_streak', CASE
            WHEN sp.last_both_date IS NOT NULL AND sp.last_both_date >= v_today - 1
              THEN sp.current_streak
            ELSE 0
          END,
          'best_streak', sp.best_streak,
          'last_both_date', sp.last_both_date,
          'me_today', v_my_day IS NOT NULL AND v_my_day >= v_today,
          'partner_today', partner.last_activity_date IS NOT NULL
            AND partner.last_activity_date >= v_today,
          'partner', jsonb_build_object(
            'id', pp.id,
            'username', pp.username,
            'full_name', pp.full_name,
            'avatar_url', pp.avatar_url
          )
        ) AS row_data
      FROM public.streak_pairs sp
      JOIN public.profiles partner
        ON partner.id = CASE WHEN sp.user_a = v_uid THEN sp.user_b ELSE sp.user_a END
      JOIN public.public_profiles pp ON pp.id = partner.id
      WHERE (sp.user_a = v_uid OR sp.user_b = v_uid)
        AND NOT public.are_users_blocked(v_uid, partner.id)
    ) rows_
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.invite_streak_pair(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.accept_streak_pair(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.leave_streak_pair(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_my_streak_pairs() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invite_streak_pair(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_streak_pair(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.leave_streak_pair(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_my_streak_pairs() TO authenticated;

-- ------------------------------------------------------------------------------
-- 4. Atualização no servidor quando o dia de estudo muda
-- ------------------------------------------------------------------------------
-- Espelhada em `src/modules/gamification/pair-streak.ts` (`advancePairStreak`).
CREATE OR REPLACE FUNCTION public._advance_streak_pairs(p_user_id UUID, p_day DATE)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_pair public.streak_pairs%ROWTYPE;
  v_partner UUID;
  v_partner_day DATE;
  v_next INTEGER;
  v_name TEXT;
BEGIN
  IF p_user_id IS NULL OR p_day IS NULL THEN
    RETURN;
  END IF;

  FOR v_pair IN
    SELECT * FROM public.streak_pairs
    WHERE status = 'active' AND (user_a = p_user_id OR user_b = p_user_id)
    FOR UPDATE
  LOOP
    v_partner := CASE WHEN v_pair.user_a = p_user_id THEN v_pair.user_b ELSE v_pair.user_a END;
    SELECT p.last_activity_date INTO v_partner_day FROM public.profiles p WHERE p.id = v_partner;

    IF v_partner_day = p_day THEN
      IF v_pair.last_both_date IS NULL OR v_pair.last_both_date < p_day THEN
        v_next := CASE
          WHEN v_pair.last_both_date = p_day - 1 THEN v_pair.current_streak + 1
          ELSE 1
        END;
        UPDATE public.streak_pairs
        SET current_streak = v_next,
            best_streak = GREATEST(best_streak, v_next),
            last_both_date = p_day
        WHERE id = v_pair.id;
      END IF;
    ELSE
      -- Um dia inteiro sem os dois: zera antes de esperar o parceiro.
      IF v_pair.current_streak > 0
         AND (v_pair.last_both_date IS NULL OR v_pair.last_both_date < p_day - 1) THEN
        UPDATE public.streak_pairs SET current_streak = 0 WHERE id = v_pair.id;
      END IF;

      IF NOT public.are_users_blocked(p_user_id, v_partner) THEN
        SELECT COALESCE(NULLIF(btrim(pp.full_name), ''), pp.username)
        INTO v_name
        FROM public.public_profiles pp
        WHERE pp.id = p_user_id;

        PERFORM public.enqueue_user_notification(
          v_partner,
          p_user_id,
          'streak',
          'streaks',
          left(COALESCE(v_name, 'Sua dupla') || ' estudou hoje, falta você', 140),
          'Uma lição hoje mantém a sequência em dupla.',
          '/trilhas?aba=progresso',
          'pair-day:' || v_pair.id::TEXT || ':' || p_day::TEXT
        );
      END IF;
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public._advance_streak_pairs(UUID, DATE) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.on_profile_activity_advance_pairs()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public._advance_streak_pairs(NEW.id, NEW.last_activity_date);
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.on_profile_activity_advance_pairs() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_profiles_advance_streak_pairs ON public.profiles;
CREATE TRIGGER trg_profiles_advance_streak_pairs
  AFTER UPDATE OF last_activity_date ON public.profiles
  FOR EACH ROW
  WHEN (
    NEW.last_activity_date IS NOT NULL
    AND NEW.last_activity_date IS DISTINCT FROM OLD.last_activity_date
  )
  EXECUTE FUNCTION public.on_profile_activity_advance_pairs();

-- Desfazer a amizade ou bloquear encerra a dupla.
CREATE OR REPLACE FUNCTION public.on_friendship_removed_drop_pairs()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' OR NEW.status IS DISTINCT FROM 'accepted' THEN
    DELETE FROM public.streak_pairs
    WHERE user_a = LEAST(OLD.requester_id, OLD.addressee_id)
      AND user_b = GREATEST(OLD.requester_id, OLD.addressee_id);
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.on_friendship_removed_drop_pairs() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_friendships_drop_streak_pairs ON public.friendships;
CREATE TRIGGER trg_friendships_drop_streak_pairs
  AFTER DELETE OR UPDATE OF status ON public.friendships
  FOR EACH ROW
  EXECUTE FUNCTION public.on_friendship_removed_drop_pairs();
