DROP TRIGGER IF EXISTS trg_cleanup_profile_media_for_deleted_user ON auth.users;
DROP FUNCTION IF EXISTS public.cleanup_profile_media_for_deleted_user();
