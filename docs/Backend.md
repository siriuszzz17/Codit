# Backend, Storage & Edge Functions — Codit (`TCC-Codit`)

## 1. Estrutura & Camadas de Backend

1. **Rota Next.js Estática:** `GET /api/v1/health` (`src/app/api/v1/health/route.ts`, `force-static`) → retorna `{ status: "ok", service: "codit", version: "0.1.30", timestamp }`.
2. **PostgREST + RLS + RPCs `SECURITY DEFINER`:** toda lógica transacional (trilhas/XP, chat rico, chamadas, moderação, LGPD e analytics) roda no PostgreSQL via RPCs autenticadas chamadas por `src/modules/*/*-service.ts`.
3. **Supabase Storage (`chat-attachments`):** bucket privado (`file_size_limit = 5242880`, MIME `image/png|jpeg|webp|gif`), caminho `<conversation_id>/<sender_id>/<uuid>.<ext>`, protegido pelas políticas `chat_attachments_select_member` e `chat_attachments_insert_member`.
4. **Edge Function Deno (`supabase/functions/send-push/{index.ts,helpers.ts}`):** despacho FCM HTTP v1 `data-only` (OAuth2 RS256), coordenação de estado/timeout `60s` de `call_sessions`, resposta rápida `RemoteInput`, filtro de `user_blocks`, CORS restrito a origens oficiais e erros `500` sanitizados.
5. **Edge Function Deno (`supabase/functions/lesson-ai-tutor/{index.ts,helpers.ts}`):** proxy autenticado do Assistente IA socrático (`Gemini` / `OpenAI`, failover sequencial multi-chave via `AI_PROVIDER_API_KEYS` / `AI_PROVIDER_API_KEY_1..10` com cooldown automático em `429`/`401`/`403`, timeout `12s`, rate-limit persistente via RPC `consume_ai_tutor_rate_limit` `6 req/min` + cooldown `4s` por `userId`, CORS restrito e payload máx. `32 KB`).
6. **Helpers RFC 9457 (`src/lib/problem-details.ts`, `src/lib/problem-response.ts`):** padronização de erros com observador global conectado à telemetria (`setProblemDetailsObserver`).

---

## 2. Contratos da Edge Function `POST /functions/v1/send-push`

- **Modo Webhook (`x-codit-webhook-secret`, SHA-256 timing-safe):** acionado por `pg_net` (`trg_notifications_push_edge` e `trg_chat_messages_push_edge`). Consulta `notification_prefs` e `push_devices`, envia FCM `HIGH` `data-only` e remove tokens inválidos (`UNREGISTERED` / `INVALID_ARGUMENT`).
- **Modo Autenticado (`Authorization: Bearer <jwt>`):**
  - `kind: "voice_call"`: rate limit `10s`, valida membro/amizade, grava `call_sessions` (`ringing`, 60s), agenda timer `CallRingingRegistry` (`EdgeRuntime.waitUntil`) para marcar `missed` + emitir `call:timeout` + FCM `voice_call_cancel`.
  - `kind: "voice_call_answer"` / `"voice_call_cancel"`: atualiza `call_sessions` (`active`/`cancelled`) e notifica membros ativos.
  - `kind: "reply"` / `"notification_reply"`: valida `1..2000` chars + membro ativo + `are_users_friends` em DM e insere em `chat_messages` (o trigger `on_chat_message_inserted` atualiza `last_read_at` e publica `message:notify` via `realtime.send` privado).

---

## 3. Principais RPCs de Negócio no Servidor PostgreSQL

- **Educação & Analytics:** `record_lesson_attempt` (calcula XP monotônico, penalidade de dica nível 3 = 50% XP, streak UTC e desbloqueio de badges `first_lesson`, `streak_3`, `xp_250`, `track_finisher`), `get_learning_retention_analytics(p_track_slug)`, `get_learning_analytics_summary()`.
- **Mensagens & Chamadas:** `get_or_create_direct_conversation`, `create_group_conversation`, `add_group_conversation_members`, `remove_or_leave_group_member`, `rename_group_conversation`, `mark_conversation_read`, `notify_incoming_call`, `search_conversation_messages`.
- **Moderação & LGPD:** `are_users_blocked`, `touch_last_seen`, `accept_privacy_terms`, `export_my_account_data` (exporta JSON completo do titular), `delete_my_account(p_confirm_username)` (remove dados + linha em `auth.users`).

## 4. Navegação
[[INDEX]] · [[Banco-Dados]] · [[Auth-Seguranca]] · [[Frontend]] · [[Capacitor-Android]] · [[Fluxos-Criticos]] · [[STATE]]

Avatares OAuth do Google s�o URLs HTTPS externas; "20261128000002_restore_google_profile_avatars.sql" permite "googleusercontent.com" e restaura URLs preservadas em "public_profiles". Avatares n�o usam bucket Storage.


- **Edge Function `code-runner` (`supabase/functions/code-runner/`):** proxy autenticado (JWT via `/auth/v1/user`) para Judge0 CE / Piston (secrets `SANDBOX_API_URL`, `SANDBOX_API_KEY`, `SANDBOX_PROVIDER` — pendente configurar no ambiente externo), allowlist de 7 linguagens (`nodejs`, `java`, `csharp`, `cpp`, `go`, `rust`, `php`), limites (payload 48 KB, código 32 KB, stdin 4 KB, CPU 5s, RAM 128 MB, saída 16 KB, timeout 15s) e rate limit persistente via `consume_code_runner_rate_limit` (`10 req/min`, cooldown `3s`, timeout RPC `3s`). Em falha transitória do RPC, aplica fallback local degradado (`3 req/min`, cooldown `10s`) para mitigar contorno em instâncias distribuídas preservando disponibilidade. Retorna códigos estruturados (`service_not_configured`, `service_unavailable`, `rate_limited`, `timeout`) sem expor nomes de variáveis internas.
- **Fallback de rate limit em `lesson-ai-tutor`:** quando `consume_ai_tutor_rate_limit` (timeout `3s`) falha, aplica fallback local degradado (`2 req/min`, cooldown `10s`) em vez do limite global cheio (`6 req/min`).
- **Edge Function `turn-credentials` (`supabase/functions/turn-credentials/index.ts`):** gera credenciais TURN/STUN temporárias (Cloudflare, TTL 4h) para usuários autenticados (`CLOUDFLARE_TURN_KEY_ID`, `CLOUDFLARE_TURN_KEY_API_TOKEN`), com timeouts de `5s` (auth) e `8s` (provedor) e filtro de porta `53`.
- **Web Push em `send-push` (`supabase/functions/send-push/web-push.ts`, `20261203000005`):** estende `push_devices` (`platform IN ('android', 'web')`, `p256dh`, `auth_secret`) e RPC `register_web_push_device`, despachando VAPID ES256 + RFC 8291 `aes128gcm` (secrets `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` + `NEXT_PUBLIC_VAPID_PUBLIC_KEY` no frontend — pendente configurar no ambiente externo) com allowlist anti-SSRF, remoção em `404`/`410`, filtro `user_blocks` e redação `hide_push_preview`.
- **Mensagens de voz (`20261203000008`):** `chat_messages.message_type = 'audio'`, preview `[Áudio]` em `on_chat_message_inserted()`, bucket privado `chat-attachments` (5 MB) expandido para `audio/webm`, `audio/mp4`, `audio/ogg`, `audio/mpeg`, `audio/wav` e política `chat_attachments_delete_own` em `storage.objects` para remoção ao apagar mensagem.
- **Admin, Emblemas & Nameplates (`20261204000006`):** tabelas `public.badges` e `public.user_badges` (sincronizadas no cache `discord_badges` em `profiles`/`public_profiles`), bucket `badge-media`, helpers/RPCs `is_founder()`, `is_staff()`, gestão de emblemas e papéis (`admin` restrito ao `founder`), slot `nameplate` em `profile-media` (até 2 MB) e extensão de `update_profile_customization()` com `p_nameplate_*`.
