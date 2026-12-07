-- ==============================================================================
-- Codit — Títulos desbloqueáveis por conquistas (inclui o seed dos 10 títulos)
-- ==============================================================================
-- Concessão é feita só no servidor (triggers + get_my_title_progress). O cliente
-- nunca grava em user_titles; equipar passa por equip_title().
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.titles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  rarity TEXT NOT NULL
    CONSTRAINT chk_titles_rarity CHECK (rarity IN ('common', 'rare', 'epic', 'legendary')),
  color TEXT NOT NULL
    CONSTRAINT chk_titles_color CHECK (color ~ '^#[0-9a-fA-F]{6}$'),
  icon TEXT NOT NULL,
  metric TEXT NOT NULL
    CONSTRAINT chk_titles_metric CHECK (metric IN (
      'projects_created', 'projects_published', 'lessons_completed',
      'tracks_completed', 'streak_days', 'friends_count'
    )),
  threshold INTEGER NOT NULL CONSTRAINT chk_titles_threshold CHECK (threshold > 0),
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.user_titles (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title_id TEXT NOT NULL REFERENCES public.titles(id) ON DELETE CASCADE,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, title_id)
);

ALTER TABLE public.titles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_titles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS titles_select_all ON public.titles;
CREATE POLICY titles_select_all ON public.titles
  FOR SELECT TO anon, authenticated USING (TRUE);

DROP POLICY IF EXISTS user_titles_select_own ON public.user_titles;
CREATE POLICY user_titles_select_own ON public.user_titles
  FOR SELECT TO authenticated USING (user_id = auth.uid());

REVOKE ALL ON public.titles, public.user_titles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.titles TO anon, authenticated;
GRANT SELECT ON public.user_titles TO authenticated;

INSERT INTO public.titles (id, name, description, rarity, color, icon, metric, threshold, sort_order)
VALUES
  ('first_project',  'Primeiro Commit',       'Crie seu primeiro projeto no Estúdio.',       'common',    '#94a3b8', '🌱', 'projects_created',   1, 10),
  ('first_lesson',   'Aprendiz Curioso',      'Conclua sua primeira lição.',                 'common',    '#94a3b8', '📘', 'lessons_completed',  1, 20),
  ('first_publish',  'Voz no Feed',           'Publique um projeto no seu portfólio.',       'common',    '#94a3b8', '📣', 'projects_published', 1, 30),
  ('first_friend',   'Bom de Equipe',         'Faça sua primeira amizade na comunidade.',    'common',    '#94a3b8', '🤝', 'friends_count',      1, 40),
  ('streak_7',       'Ritmo Constante',       'Estude por 7 dias seguidos.',                 'rare',      '#38bdf8', '🔥', 'streak_days',        7, 50),
  ('lessons_10',     'Maratonista',           'Conclua 10 lições.',                          'rare',      '#38bdf8', '🏃', 'lessons_completed', 10, 60),
  ('first_track',    'Trilheiro',             'Complete uma trilha inteira.',                'epic',      '#a855f7', '🧭', 'tracks_completed',   1, 70),
  ('projects_10',    'Arquiteto de Ideias',   'Crie 10 projetos.',                           'epic',      '#a855f7', '🏗️', 'projects_created',  10, 80),
  ('streak_30',      'Inabalável',            'Estude por 30 dias seguidos.',                'legendary', '#f59e0b', '💎', 'streak_days',       30, 90),
  ('tracks_3',       'Mestre Polivalente',    'Complete 3 trilhas.',                         'legendary', '#f59e0b', '👑', 'tracks_completed',   3, 100)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  rarity = EXCLUDED.rarity,
  color = EXCLUDED.color,
  icon = EXCLUDED.icon,
  metric = EXCLUDED.metric,
  threshold = EXCLUDED.threshold,
  sort_order = EXCLUDED.sort_order;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS active_title_id TEXT REFERENCES public.titles(id) ON DELETE SET NULL;
ALTER TABLE public.public_profiles
  ADD COLUMN IF NOT EXISTS active_title_id TEXT REFERENCES public.titles(id) ON DELETE SET NULL;

-- Mesmo com UPDATE direto no perfil, só dá para equipar título já desbloqueado.
CREATE OR REPLACE FUNCTION public.guard_active_title()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.active_title_id IS NOT NULL
     AND NEW.active_title_id IS DISTINCT FROM OLD.active_title_id
     AND NOT EXISTS (
       SELECT 1 FROM public.user_titles ut
       WHERE ut.user_id = NEW.id AND ut.title_id = NEW.active_title_id
     ) THEN
    RAISE EXCEPTION 'Título ainda não desbloqueado.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_active_title() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_profiles_guard_active_title ON public.profiles;
CREATE TRIGGER trg_profiles_guard_active_title
  BEFORE UPDATE OF active_title_id ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_active_title();

CREATE OR REPLACE FUNCTION public.get_title_metrics(p_user_id UUID)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'projects_created', (SELECT count(*) FROM public.sandbox_projects s WHERE s.user_id = p_user_id),
    'projects_published', (
      SELECT count(*) FROM public.sandbox_projects s
      WHERE s.user_id = p_user_id AND s.visibility = 'public_portfolio'
    ),
    'lessons_completed', (
      SELECT count(*) FROM public.user_lesson_progress lp
      WHERE lp.user_id = p_user_id AND lp.status = 'completed'
    ),
    'tracks_completed', (
      SELECT count(*) FROM public.tracks t
      WHERE t.is_published
        AND EXISTS (SELECT 1 FROM public.lessons l WHERE l.track_id = t.id AND l.is_published)
        AND NOT EXISTS (
          SELECT 1 FROM public.lessons l
          WHERE l.track_id = t.id AND l.is_published
            AND NOT EXISTS (
              SELECT 1 FROM public.user_lesson_progress lp
              WHERE lp.user_id = p_user_id AND lp.lesson_id = l.id AND lp.status = 'completed'
            )
        )
    ),
    'streak_days', COALESCE((SELECT p.current_streak FROM public.profiles p WHERE p.id = p_user_id), 0),
    'friends_count', (
      SELECT count(*) FROM public.friendships f
      WHERE f.status = 'accepted' AND p_user_id IN (f.requester_id, f.addressee_id)
    )
  );
$$;

REVOKE ALL ON FUNCTION public.get_title_metrics(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.evaluate_user_titles(p_user_id UUID, p_notify BOOLEAN DEFAULT TRUE)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_metrics JSONB;
  v_title RECORD;
BEGIN
  IF p_user_id IS NULL
     OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_user_id) THEN
    RETURN;
  END IF;

  v_metrics := public.get_title_metrics(p_user_id);

  FOR v_title IN
    WITH unlocked AS (
      INSERT INTO public.user_titles (user_id, title_id)
      SELECT p_user_id, t.id
      FROM public.titles t
      WHERE (v_metrics->>t.metric)::INTEGER >= t.threshold
      ON CONFLICT (user_id, title_id) DO NOTHING
      RETURNING title_id
    )
    SELECT t.id, t.name, t.description
    FROM unlocked u JOIN public.titles t ON t.id = u.title_id
    ORDER BY t.sort_order
  LOOP
    IF p_notify THEN
      PERFORM public.enqueue_user_notification(
        p_user_id,
        NULL,
        'achievement',
        'achievements',
        left('Você desbloqueou o título ' || v_title.name || '!', 140),
        v_title.description,
        '/conta',
        'title:' || v_title.id
      );
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.evaluate_user_titles(UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS chk_notifications_category;
ALTER TABLE public.notifications ADD CONSTRAINT chk_notifications_category CHECK (
  category IN (
    'message', 'voice_call', 'project_like', 'project_comment',
    'friend_request', 'friend_accepted', 'group_invite', 'classroom', 'achievement'
  )
);

-- Falha na avaliação nunca pode desfazer a ação do usuário que disparou o trigger.
-- TG_ARGV traz as colunas da linha com os donos a reavaliar.
CREATE OR REPLACE FUNCTION public.on_title_progress()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_column TEXT;
BEGIN
  FOREACH v_column IN ARRAY TG_ARGV LOOP
    BEGIN
      PERFORM public.evaluate_user_titles((to_jsonb(NEW)->>v_column)::UUID);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'Falha ao avaliar títulos: %', SQLERRM;
    END;
  END LOOP;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.on_title_progress() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_titles_projects ON public.sandbox_projects;
CREATE TRIGGER trg_titles_projects
  AFTER INSERT OR UPDATE OF visibility ON public.sandbox_projects
  FOR EACH ROW EXECUTE FUNCTION public.on_title_progress('user_id');

DROP TRIGGER IF EXISTS trg_titles_lessons ON public.user_lesson_progress;
CREATE TRIGGER trg_titles_lessons
  AFTER INSERT OR UPDATE OF status ON public.user_lesson_progress
  FOR EACH ROW WHEN (NEW.status = 'completed')
  EXECUTE FUNCTION public.on_title_progress('user_id');

DROP TRIGGER IF EXISTS trg_titles_friendships ON public.friendships;
CREATE TRIGGER trg_titles_friendships
  AFTER INSERT OR UPDATE OF status ON public.friendships
  FOR EACH ROW WHEN (NEW.status = 'accepted')
  EXECUTE FUNCTION public.on_title_progress('requester_id', 'addressee_id');

DROP TRIGGER IF EXISTS trg_titles_streak ON public.profiles;
CREATE TRIGGER trg_titles_streak
  AFTER UPDATE OF current_streak ON public.profiles
  FOR EACH ROW WHEN (NEW.current_streak IS DISTINCT FROM OLD.current_streak)
  EXECUTE FUNCTION public.on_title_progress('id');

CREATE OR REPLACE FUNCTION public.get_my_title_progress()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor UUID := auth.uid();
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.' USING ERRCODE = '42501';
  END IF;

  PERFORM public.evaluate_user_titles(v_actor);

  RETURN jsonb_build_object(
    'metrics', public.get_title_metrics(v_actor),
    'unlocked', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object('title_id', ut.title_id, 'unlocked_at', ut.unlocked_at)
        ORDER BY ut.unlocked_at DESC
      )
      FROM public.user_titles ut WHERE ut.user_id = v_actor
    ), '[]'::jsonb),
    'active_title_id', (SELECT p.active_title_id FROM public.profiles p WHERE p.id = v_actor)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_title_progress() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_title_progress() TO authenticated;

CREATE OR REPLACE FUNCTION public.equip_title(p_title_id TEXT DEFAULT NULL)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor UUID := auth.uid();
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.profiles
  SET active_title_id = p_title_id, updated_at = now()
  WHERE id = v_actor;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Perfil não encontrado.' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.public_profiles
  SET active_title_id = p_title_id, updated_at = now()
  WHERE id = v_actor;
  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.equip_title(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.equip_title(TEXT) TO authenticated;

-- Exportação LGPD passa a incluir os títulos, sem reescrever a função anterior.
DO $$
BEGIN
  IF to_regprocedure('public.export_my_account_data_before_titles()') IS NULL
     AND to_regprocedure('public.export_my_account_data()') IS NOT NULL THEN
    ALTER FUNCTION public.export_my_account_data() RENAME TO export_my_account_data_before_titles;
    REVOKE ALL ON FUNCTION public.export_my_account_data_before_titles() FROM PUBLIC, anon, authenticated;

    EXECUTE $fn$
      CREATE FUNCTION public.export_my_account_data()
      RETURNS JSONB
      LANGUAGE sql
      SECURITY DEFINER
      SET search_path = public, auth
      AS $body$
        SELECT public.export_my_account_data_before_titles() || jsonb_build_object(
          'titles', COALESCE((
            SELECT jsonb_agg(to_jsonb(ut) ORDER BY ut.unlocked_at)
            FROM public.user_titles ut WHERE ut.user_id = auth.uid()
          ), '[]'::jsonb)
        );
      $body$
    $fn$;

    REVOKE ALL ON FUNCTION public.export_my_account_data() FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.export_my_account_data() TO authenticated;
  END IF;
END
$$;

-- Quem já cumpriu as condições recebe os títulos sem uma enxurrada de avisos.
SELECT public.evaluate_user_titles(p.id, FALSE) FROM public.profiles p;

NOTIFY pgrst, 'reload schema';
