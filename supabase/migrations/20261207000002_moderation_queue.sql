-- ==============================================================================
-- Codit — Fila de moderação para staff
-- ==============================================================================
-- Denúncias já existem (`moderation_reports`). Esta migração adiciona o registro
-- da decisão e RPCs `SECURITY DEFINER` restritas a `is_staff()`. O denunciante
-- continua vendo apenas as próprias denúncias (política existente).
-- ==============================================================================

ALTER TABLE public.moderation_reports
  ADD COLUMN IF NOT EXISTS resolved_by UUID
    CONSTRAINT fk_moderation_reports_resolved_by REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS resolution_note TEXT;

ALTER TABLE public.moderation_reports
  DROP CONSTRAINT IF EXISTS chk_moderation_reports_resolution_note;
ALTER TABLE public.moderation_reports
  ADD CONSTRAINT chk_moderation_reports_resolution_note
  CHECK (resolution_note IS NULL OR char_length(btrim(resolution_note)) <= 500);

CREATE INDEX IF NOT EXISTS idx_moderation_reports_status_created
  ON public.moderation_reports (status, created_at DESC);

DROP FUNCTION IF EXISTS public.admin_list_moderation_reports(TEXT, INT);

CREATE OR REPLACE FUNCTION public.admin_list_moderation_reports(
  p_status TEXT DEFAULT NULL,
  p_limit INT DEFAULT 50
)
RETURNS TABLE (
  id UUID,
  reporter_id UUID,
  reporter_username TEXT,
  target_type TEXT,
  target_id UUID,
  reason TEXT,
  details TEXT,
  status TEXT,
  created_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  resolved_by_username TEXT,
  resolution_note TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status TEXT := NULLIF(btrim(COALESCE(p_status, '')), '');
  v_limit INT := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acesso restrito a administradores.' USING ERRCODE = '42501';
  END IF;

  IF v_status IS NOT NULL AND v_status NOT IN ('open', 'reviewing', 'resolved', 'dismissed') THEN
    RAISE EXCEPTION 'Status de denúncia inválido.' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT
    r.id,
    r.reporter_id,
    rp.username::TEXT,
    r.target_type::TEXT,
    r.target_id,
    r.reason::TEXT,
    r.details,
    r.status::TEXT,
    r.created_at,
    r.resolved_at,
    ap.username::TEXT,
    r.resolution_note
  FROM public.moderation_reports r
  LEFT JOIN public.profiles rp ON rp.id = r.reporter_id
  LEFT JOIN public.profiles ap ON ap.id = r.resolved_by
  WHERE v_status IS NULL OR r.status = v_status
  ORDER BY
    CASE r.status WHEN 'open' THEN 0 WHEN 'reviewing' THEN 1 ELSE 2 END,
    r.created_at DESC
  LIMIT v_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_moderation_reports(TEXT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_moderation_reports(TEXT, INT) TO authenticated;

DROP FUNCTION IF EXISTS public.admin_resolve_moderation_report(UUID, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.admin_resolve_moderation_report(
  p_report_id UUID,
  p_status TEXT,
  p_note TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_note TEXT := NULLIF(btrim(COALESCE(p_note, '')), '');
  v_updated INT;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acesso restrito a administradores.' USING ERRCODE = '42501';
  END IF;

  IF p_status NOT IN ('reviewing', 'resolved', 'dismissed') THEN
    RAISE EXCEPTION 'Status de decisão inválido.' USING ERRCODE = '22023';
  END IF;

  IF v_note IS NOT NULL AND char_length(v_note) > 500 THEN
    RAISE EXCEPTION 'A nota deve ter no máximo 500 caracteres.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.moderation_reports
  SET
    status = p_status,
    resolution_note = v_note,
    resolved_by = CASE WHEN p_status = 'reviewing' THEN NULL ELSE auth.uid() END,
    resolved_at = CASE WHEN p_status = 'reviewing' THEN NULL ELSE NOW() END
  WHERE id = p_report_id;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_resolve_moderation_report(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_resolve_moderation_report(UUID, TEXT, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
