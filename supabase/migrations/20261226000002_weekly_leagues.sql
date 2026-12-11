-- Ligas semanais (W7.2).
--
-- Semana: segunda 00:00 UTC a domingo. Cada pessoa cai num grupo de até 20 da
-- sua liga (Bronze, Prata, Ouro, Safira, Diamante). O ranking é a soma de
-- `exercise_submissions.xp_earned` da semana. Promoção e rebaixamento são
-- preguiçosos: acontecem na primeira chamada de `get_my_league()` da semana
-- nova, pela posição na semana anterior (top 5 sobe, últimos 5 descem; grupo
-- menor usa um quarto do grupo; sem XP não sobe). Regra espelhada em
-- `src/modules/gamification/league.ts`. Desempate: XP desc, depois user_id.
-- Quem desliga `profile_sharing_prefs.league_enabled` sai do grupo da semana e
-- não aparece no ranking de ninguém; quem bloqueou (ou foi bloqueado) some do
-- ranking visto pela outra pessoa, sem mudar as posições.
-- Limites da semana sempre em UTC (nunca no fuso da sessão).

CREATE TABLE IF NOT EXISTS public.league_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tier TEXT NOT NULL,
  week_start DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_league_groups_tier CHECK (tier IN ('bronze', 'silver', 'gold', 'sapphire', 'diamond')),
  CONSTRAINT chk_league_groups_monday CHECK (EXTRACT(ISODOW FROM week_start) = 1)
);

CREATE INDEX IF NOT EXISTS idx_league_groups_tier_week ON public.league_groups (week_start, tier, created_at);

CREATE TABLE IF NOT EXISTS public.league_members (
  group_id UUID NOT NULL REFERENCES public.league_groups(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  week_start DATE NOT NULL,
  tier TEXT NOT NULL,
  entry_outcome TEXT NOT NULL DEFAULT 'new',
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (group_id, user_id),
  CONSTRAINT uq_league_members_week_user UNIQUE (week_start, user_id),
  CONSTRAINT chk_league_members_tier CHECK (tier IN ('bronze', 'silver', 'gold', 'sapphire', 'diamond')),
  CONSTRAINT chk_league_members_outcome CHECK (entry_outcome IN ('new', 'promoted', 'demoted', 'stayed'))
);

CREATE INDEX IF NOT EXISTS idx_league_members_user ON public.league_members (user_id, week_start DESC);

ALTER TABLE public.league_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.league_members ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.league_groups, public.league_members FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.league_members TO authenticated;
GRANT SELECT ON public.league_groups TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.league_groups, public.league_members TO service_role;

DROP POLICY IF EXISTS league_members_select_own ON public.league_members;
CREATE POLICY league_members_select_own
  ON public.league_members FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS league_groups_select_member ON public.league_groups;
CREATE POLICY league_groups_select_member
  ON public.league_groups FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.league_members m
    WHERE m.group_id = league_groups.id AND m.user_id = auth.uid()
  ));

-- Ranking da semana de um grupo: posição, XP e dono.
CREATE OR REPLACE FUNCTION public._league_ranking(p_group_id UUID, p_week_start DATE)
RETURNS TABLE (user_id UUID, xp BIGINT, rank BIGINT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT m.user_id,
         COALESCE(SUM(s.xp_earned), 0)::BIGINT AS xp,
         ROW_NUMBER() OVER (ORDER BY COALESCE(SUM(s.xp_earned), 0) DESC, m.user_id ASC) AS rank
  FROM public.league_members m
  LEFT JOIN public.exercise_submissions s
    ON s.user_id = m.user_id
   AND s.created_at >= (p_week_start::TIMESTAMP AT TIME ZONE 'UTC')
   AND s.created_at < ((p_week_start + 7)::TIMESTAMP AT TIME ZONE 'UTC')
  WHERE m.group_id = p_group_id
    AND COALESCE((SELECT sp.league_enabled FROM public.profile_sharing_prefs sp WHERE sp.user_id = m.user_id), TRUE)
  GROUP BY m.user_id;
$$;

REVOKE ALL ON FUNCTION public._league_ranking(UUID, DATE) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_my_league()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_week DATE := date_trunc('week', NOW() AT TIME ZONE 'UTC')::DATE;
  v_tiers TEXT[] := ARRAY['bronze', 'silver', 'gold', 'sapphire', 'diamond'];
  v_member public.league_members%ROWTYPE;
  v_prev public.league_members%ROWTYPE;
  v_tier TEXT := 'bronze';
  v_outcome TEXT := 'new';
  v_idx INTEGER;
  v_rank BIGINT;
  v_xp BIGINT;
  v_size INTEGER;
  v_zone INTEGER;
  v_group UUID;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.' USING ERRCODE = '42501';
  END IF;

  -- Opt-out: sai do grupo da semana e não entra em nenhum outro.
  IF NOT COALESCE((SELECT sp.league_enabled FROM public.profile_sharing_prefs sp WHERE sp.user_id = v_uid), TRUE) THEN
    DELETE FROM public.league_members WHERE user_id = v_uid AND week_start = v_week;
    RETURN jsonb_build_object(
      'enabled', FALSE,
      'tier', NULL,
      'week_start', v_week,
      'week_ends_at', ((v_week + 7)::TIMESTAMP AT TIME ZONE 'UTC'),
      'entry_outcome', NULL,
      'members', '[]'::JSONB
    );
  END IF;

  SELECT * INTO v_member FROM public.league_members WHERE user_id = v_uid AND week_start = v_week;

  IF NOT FOUND THEN
    PERFORM pg_advisory_xact_lock(hashtext('codit:league-allocation'));

    SELECT * INTO v_member FROM public.league_members WHERE user_id = v_uid AND week_start = v_week;
    IF NOT FOUND THEN
      SELECT * INTO v_prev
      FROM public.league_members
      WHERE user_id = v_uid AND week_start < v_week
      ORDER BY week_start DESC
      LIMIT 1;

      IF FOUND THEN
        v_tier := v_prev.tier;
        v_outcome := 'stayed';
        -- Só a semana imediatamente anterior promove ou rebaixa.
        IF v_prev.week_start = v_week - 7 THEN
          SELECT r.rank, r.xp INTO v_rank, v_xp
          FROM public._league_ranking(v_prev.group_id, v_prev.week_start) r
          WHERE r.user_id = v_uid;
          SELECT COUNT(*) INTO v_size FROM public._league_ranking(v_prev.group_id, v_prev.week_start);
          v_zone := GREATEST(0, LEAST(5, v_size / 4));
          v_idx := array_position(v_tiers, v_prev.tier);
          IF v_zone > 0 THEN
            IF v_rank <= v_zone AND v_idx < 5 AND COALESCE(v_xp, 0) > 0 THEN
              v_tier := v_tiers[v_idx + 1];
              v_outcome := 'promoted';
            ELSIF v_rank > v_size - v_zone AND v_idx > 1 THEN
              v_tier := v_tiers[v_idx - 1];
              v_outcome := 'demoted';
            END IF;
          END IF;
        END IF;
      END IF;

      SELECT g.id INTO v_group
      FROM public.league_groups g
      WHERE g.week_start = v_week AND g.tier = v_tier
        AND (SELECT COUNT(*) FROM public.league_members m WHERE m.group_id = g.id) < 20
      ORDER BY g.created_at
      LIMIT 1;

      IF v_group IS NULL THEN
        INSERT INTO public.league_groups (tier, week_start) VALUES (v_tier, v_week) RETURNING id INTO v_group;
      END IF;

      INSERT INTO public.league_members (group_id, user_id, week_start, tier, entry_outcome)
      VALUES (v_group, v_uid, v_week, v_tier, v_outcome)
      RETURNING * INTO v_member;
    END IF;
  END IF;

  SELECT jsonb_build_object(
    'enabled', TRUE,
    'tier', v_member.tier,
    'week_start', v_week,
    'week_ends_at', ((v_week + 7)::TIMESTAMP AT TIME ZONE 'UTC'),
    'entry_outcome', v_member.entry_outcome,
    'members', COALESCE(jsonb_agg(jsonb_build_object(
      'user_id', r.user_id,
      'username', pp.username,
      'full_name', pp.full_name,
      'avatar_url', pp.avatar_url,
      'xp', r.xp,
      'rank', r.rank,
      'is_me', r.user_id = v_uid
    ) ORDER BY r.rank), '[]'::JSONB)
  ) INTO v_result
  FROM public._league_ranking(v_member.group_id, v_week) r
  JOIN public.public_profiles pp ON pp.id = r.user_id
  WHERE r.user_id = v_uid OR NOT public.are_users_blocked(v_uid, r.user_id);

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_league() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_league() TO authenticated;
