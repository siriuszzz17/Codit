CREATE OR REPLACE FUNCTION public.cleanup_profile_media_for_deleted_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, storage
AS $$
BEGIN
  DELETE FROM storage.objects
  WHERE bucket_id = 'profile-media'
    AND name LIKE OLD.id::text || '/%';
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_cleanup_profile_media_for_deleted_user ON auth.users;
CREATE TRIGGER trg_cleanup_profile_media_for_deleted_user
  AFTER DELETE ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.cleanup_profile_media_for_deleted_user();
