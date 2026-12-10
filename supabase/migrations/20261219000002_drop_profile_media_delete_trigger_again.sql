-- Reaplica 20261204000005. Em produção o histórico marcava essa migração como
-- aplicada, mas o trigger seguia ativo em auth.users. O Supabase bloqueia
-- DELETE direto em storage.objects (storage.protect_delete), então o trigger
-- abortava toda exclusão de usuário, inclusive delete_my_account (direito de
-- eliminação da LGPD). A mídia órfã de profile-media continua sendo apagada
-- pela Edge Function storage-cleanup (list_orphan_profile_media).
DROP TRIGGER IF EXISTS trg_cleanup_profile_media_for_deleted_user ON auth.users;
DROP FUNCTION IF EXISTS public.cleanup_profile_media_for_deleted_user();
