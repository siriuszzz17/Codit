-- Corrige a leitura pública de app_announcements (regressão do v0.1.45).
-- A policy anterior valia para anon e chamava public.is_staff(); anon não tem
-- EXECUTE nessa função, então toda leitura deslogada falhava com 42501 e o app
-- mostrava um erro logo na primeira abertura.

DROP POLICY IF EXISTS app_announcements_select_live ON public.app_announcements;
DROP POLICY IF EXISTS app_announcements_select_live_anon ON public.app_announcements;
DROP POLICY IF EXISTS app_announcements_select_authenticated ON public.app_announcements;

-- Visitante: só o que está no ar, sem chamar funções restritas.
CREATE POLICY app_announcements_select_live_anon ON public.app_announcements
  FOR SELECT TO anon
  USING (is_active AND starts_at <= NOW() AND (ends_at IS NULL OR ends_at > NOW()));

-- Logado: o que está no ar; a equipe vê também rascunhos, agendados e expirados.
CREATE POLICY app_announcements_select_authenticated ON public.app_announcements
  FOR SELECT TO authenticated
  USING (
    (is_active AND starts_at <= NOW() AND (ends_at IS NULL OR ends_at > NOW()))
    OR public.is_staff()
  );
