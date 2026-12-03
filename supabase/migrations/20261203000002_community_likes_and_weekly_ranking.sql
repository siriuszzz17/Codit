-- ==============================================================================
-- Codit (TCC-Codit) — C1 (Paginação/Ordenação Comunidade) e C2 (Ranking Semanal Amigos)
-- ==============================================================================
-- C1: Coluna denormalizada likes_count em sandbox_projects + trigger de sincronia + índices de cursor.
-- C2: RPC SECURITY DEFINER get_friends_weekly_xp_ranking() restrita a amigos aceitos,
--     excluindo bloqueios bilaterais e sem expor e-mail ou dados privados.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- C1. likes_count em public.sandbox_projects + trigger em public.project_likes
-- ------------------------------------------------------------------------------
ALTER TABLE public.sandbox_projects
  ADD COLUMN IF NOT EXISTS likes_count INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_sandbox_projects_likes_count_non_negative'
      AND conrelid = 'public.sandbox_projects'::regclass
  ) THEN
    ALTER TABLE public.sandbox_projects
      ADD CONSTRAINT chk_sandbox_projects_likes_count_non_negative
      CHECK (likes_count >= 0);
  END IF;
END
$$;

-- Backfill inicial de curtidas existentes
UPDATE public.sandbox_projects sp
SET likes_count = COALESCE(counts.cnt, 0)
FROM (
  SELECT project_id, COUNT(*)::INTEGER AS cnt
  FROM public.project_likes
  GROUP BY project_id
) counts
WHERE sp.id = counts.project_id;

UPDATE public.sandbox_projects
SET likes_count = 0
WHERE likes_count IS NULL;

CREATE OR REPLACE FUNCTION public.sync_sandbox_project_likes_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.sandbox_projects
    SET likes_count = likes_count + 1
    WHERE id = NEW.project_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.sandbox_projects
    SET likes_count = GREATEST(0, likes_count - 1)
    WHERE id = OLD.project_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_project_likes_sync_count ON public.project_likes;
CREATE TRIGGER trg_project_likes_sync_count
  AFTER INSERT OR DELETE ON public.project_likes
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_sandbox_project_likes_count();

CREATE INDEX IF NOT EXISTS idx_sandbox_projects_feed_recent
  ON public.sandbox_projects (updated_at DESC, id DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_sandbox_projects_feed_likes
  ON public.sandbox_projects (likes_count DESC, updated_at DESC, id DESC)
  WHERE deleted_at IS NULL;

-- ------------------------------------------------------------------------------
-- C2. Ranking semanal de XP entre amigos (nunca global, sem PII, respeita bloqueios)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_friends_weekly_xp_ranking()
RETURNS TABLE (
  rank_position INTEGER,
  user_id UUID,
  username VARCHAR(32),
  full_name VARCHAR(120),
  avatar_url TEXT,
  weekly_xp INTEGER,
  xp_total INTEGER,
  current_streak INTEGER,
  is_self BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_week_start TIMESTAMPTZ := NOW() - INTERVAL '7 days';
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH friend_circle AS (
    SELECT v_uid AS member_id
    UNION
    SELECT CASE
      WHEN f.requester_id = v_uid THEN f.addressee_id
      ELSE f.requester_id
    END AS member_id
    FROM public.friendships f
    WHERE f.status = 'accepted'
      AND (f.requester_id = v_uid OR f.addressee_id = v_uid)
  ),
  allowed_members AS (
    SELECT fc.member_id
    FROM friend_circle fc
    WHERE fc.member_id = v_uid
       OR NOT public.are_users_blocked(v_uid, fc.member_id)
  ),
  weekly_xp_totals AS (
    SELECT
      es.user_id AS member_id,
      COALESCE(SUM(es.xp_earned), 0)::INTEGER AS xp_7d
    FROM public.exercise_submissions es
    INNER JOIN allowed_members am ON am.member_id = es.user_id
    WHERE es.created_at >= v_week_start
      AND es.xp_earned > 0
    GROUP BY es.user_id
  ),
  ranked AS (
    SELECT
      pp.id AS member_id,
      pp.username::VARCHAR(32) AS username,
      pp.full_name::VARCHAR(120) AS full_name,
      pp.avatar_url AS avatar_url,
      COALESCE(wx.xp_7d, 0)::INTEGER AS weekly_xp,
      COALESCE(pp.xp_total, 0)::INTEGER AS xp_total,
      COALESCE(pp.current_streak, 0)::INTEGER AS current_streak,
      (pp.id = v_uid) AS is_self
    FROM allowed_members am
    INNER JOIN public.public_profiles pp ON pp.id = am.member_id
    LEFT JOIN weekly_xp_totals wx ON wx.member_id = am.member_id
  )
  SELECT
    ROW_NUMBER() OVER (
      ORDER BY r.weekly_xp DESC, r.xp_total DESC, r.username ASC
    )::INTEGER AS rank_position,
    r.member_id AS user_id,
    r.username,
    r.full_name,
    r.avatar_url,
    r.weekly_xp,
    r.xp_total,
    r.current_streak,
    r.is_self
  FROM ranked r
  ORDER BY r.weekly_xp DESC, r.xp_total DESC, r.username ASC
  LIMIT 50;
END;
$$;

REVOKE ALL ON FUNCTION public.get_friends_weekly_xp_ranking() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_friends_weekly_xp_ranking() TO authenticated;

NOTIFY pgrst, 'reload schema';
