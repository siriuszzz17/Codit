-- =============================================================================
-- Codit — Preferências de compartilhamento + mapa de calor de estudo (W5)
-- =============================================================================
-- 1. `profile_sharing_prefs`: uma linha por pessoa (sem linha = padrão).
--    `friend_feed_enabled` (feed de conquistas para amigos) começa DESLIGADO;
--    `heatmap_visibility` ('private' | 'friends' | 'public') começa em 'private';
--    `league_enabled` (participar das ligas semanais) começa LIGADO.
--    Escrita só pela RPC `set_profile_sharing_prefs`.
-- 2. `get_study_heatmap(p_user_id, p_days, p_tz_offset_minutes)`: lições
--    aprovadas por dia (contagem, sem horário). O próprio sempre vê; bloqueio em
--    qualquer direção devolve vazio; os demais seguem `heatmap_visibility`.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.profile_sharing_prefs (
  user_id UUID PRIMARY KEY
    CONSTRAINT fk_profile_sharing_prefs_user REFERENCES public.profiles(id) ON DELETE CASCADE,
  friend_feed_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  heatmap_visibility VARCHAR(10) NOT NULL DEFAULT 'private'
    CONSTRAINT chk_profile_sharing_prefs_heatmap CHECK (heatmap_visibility IN ('private', 'friends', 'public')),
  league_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.profile_sharing_prefs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS profile_sharing_prefs_select_own ON public.profile_sharing_prefs;
CREATE POLICY profile_sharing_prefs_select_own ON public.profile_sharing_prefs
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

REVOKE ALL ON TABLE public.profile_sharing_prefs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.profile_sharing_prefs TO authenticated;

CREATE OR REPLACE FUNCTION public.set_profile_sharing_prefs(
  p_friend_feed_enabled BOOLEAN DEFAULT NULL,
  p_heatmap_visibility TEXT DEFAULT NULL,
  p_league_enabled BOOLEAN DEFAULT NULL
)
RETURNS public.profile_sharing_prefs
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_row public.profile_sharing_prefs;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta para mudar esta preferência.' USING ERRCODE = '42501';
  END IF;
  IF p_heatmap_visibility IS NOT NULL
     AND p_heatmap_visibility NOT IN ('private', 'friends', 'public') THEN
    RAISE EXCEPTION 'Visibilidade inválida.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.profile_sharing_prefs AS p (user_id, friend_feed_enabled, heatmap_visibility, league_enabled, updated_at)
  VALUES (
    v_uid,
    COALESCE(p_friend_feed_enabled, FALSE),
    COALESCE(p_heatmap_visibility, 'private'),
    COALESCE(p_league_enabled, TRUE),
    NOW()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    friend_feed_enabled = COALESCE(p_friend_feed_enabled, p.friend_feed_enabled),
    heatmap_visibility = COALESCE(p_heatmap_visibility, p.heatmap_visibility),
    league_enabled = COALESCE(p_league_enabled, p.league_enabled),
    updated_at = NOW()
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.set_profile_sharing_prefs(BOOLEAN, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_profile_sharing_prefs(BOOLEAN, TEXT, BOOLEAN) TO authenticated;

-- Quem pode ver o mapa de estudo de `p_owner`. Interna (sem EXECUTE para clientes).
CREATE OR REPLACE FUNCTION public._can_view_study_heatmap(p_owner UUID, p_viewer UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN p_owner IS NULL
      OR NOT EXISTS (SELECT 1 FROM public.profiles pr WHERE pr.id = p_owner) THEN FALSE
    WHEN p_viewer IS NOT NULL AND p_viewer = p_owner THEN TRUE
    WHEN p_viewer IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.user_blocks b
      WHERE (b.blocker_id = p_owner AND b.blocked_id = p_viewer)
         OR (b.blocker_id = p_viewer AND b.blocked_id = p_owner)
    ) THEN FALSE
    ELSE (
      SELECT CASE COALESCE(sp.heatmap_visibility, 'private')
        WHEN 'public' THEN TRUE
        WHEN 'friends' THEN p_viewer IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.friendships f
          WHERE f.status = 'accepted'
            AND LEAST(f.requester_id, f.addressee_id) = LEAST(p_owner, p_viewer)
            AND GREATEST(f.requester_id, f.addressee_id) = GREATEST(p_owner, p_viewer)
        )
        ELSE FALSE
      END
      FROM (SELECT 1) AS one
      LEFT JOIN public.profile_sharing_prefs sp ON sp.user_id = p_owner
    )
  END;
$$;

REVOKE ALL ON FUNCTION public._can_view_study_heatmap(UUID, UUID) FROM PUBLIC, anon, authenticated;

CREATE INDEX IF NOT EXISTS idx_exercise_submissions_user_created
  ON public.exercise_submissions (user_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.get_study_heatmap(
  p_user_id UUID,
  p_days INTEGER DEFAULT 182,
  p_tz_offset_minutes INTEGER DEFAULT 0
)
RETURNS TABLE (activity_date DATE, lessons_count INTEGER)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_days INTEGER := LEAST(GREATEST(COALESCE(p_days, 182), 1), 371);
  v_offset INTERVAL := make_interval(mins => LEAST(GREATEST(COALESCE(p_tz_offset_minutes, 0), -840), 840));
  v_today DATE := ((NOW() AT TIME ZONE 'UTC') + make_interval(mins => LEAST(GREATEST(COALESCE(p_tz_offset_minutes, 0), -840), 840)))::DATE;
BEGIN
  IF NOT public._can_view_study_heatmap(p_user_id, auth.uid()) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT d.local_day, COUNT(DISTINCT d.lesson_id)::INTEGER
  FROM (
    SELECT ((s.created_at AT TIME ZONE 'UTC') + v_offset)::DATE AS local_day, s.lesson_id
    FROM public.exercise_submissions s
    WHERE s.user_id = p_user_id
      AND s.passed
      AND s.created_at >= NOW() - make_interval(days => v_days + 2)
  ) AS d
  WHERE d.local_day > v_today - v_days
    AND d.local_day <= v_today
  GROUP BY d.local_day
  ORDER BY d.local_day;
END;
$$;

REVOKE ALL ON FUNCTION public.get_study_heatmap(UUID, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_study_heatmap(UUID, INTEGER, INTEGER) TO anon, authenticated;
