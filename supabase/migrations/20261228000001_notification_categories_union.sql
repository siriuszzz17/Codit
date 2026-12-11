-- Integração da revisão criativa: união das categorias de notificação.
--
-- 20261224000002 (aplauso) e 20261226000001 (sequência) redefinem o mesmo CHECK
-- com listas diferentes; a última aplicada apagaria a outra. Esta migração roda
-- depois das duas e deixa todos os tipos válidos.

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS chk_notifications_category;
ALTER TABLE public.notifications ADD CONSTRAINT chk_notifications_category CHECK (
  category IN (
    'message', 'voice_call', 'project_like', 'project_comment',
    'friend_request', 'friend_accepted', 'group_invite', 'classroom', 'achievement', 'duel',
    'applause', 'streak'
  )
);
