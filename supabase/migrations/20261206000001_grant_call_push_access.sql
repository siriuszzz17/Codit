-- ==============================================================================
-- Codit — Permissões que a Edge Function `send-push` precisa
-- ==============================================================================
-- Sem estes privilégios, `are_users_friends` falhava para `service_role` e todo
-- aviso de chamada em conversa direta terminava em erro; `call_sessions` não era
-- gravada; o filtro de bloqueados era ignorado; e a resposta rápida pela
-- notificação não conseguia inserir a mensagem.
-- ==============================================================================

GRANT EXECUTE ON FUNCTION public.are_users_friends(UUID, UUID) TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.call_sessions TO service_role;
GRANT SELECT ON TABLE public.user_blocks TO service_role;
GRANT SELECT, INSERT ON TABLE public.chat_messages TO service_role;

NOTIFY pgrst, 'reload schema';
