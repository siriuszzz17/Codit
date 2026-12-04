# Banco de Dados — Codit (`TCC-Codit`)

## 1. Migrações Versionadas (`supabase/migrations/` — 37 arquivos)

1. `20261122000001_init_profiles_and_sandbox_projects.sql` — `profiles`, `sandbox_projects`, RLS base.
2. `20261123000001_enhance_profiles_and_projects.sql` — customização de perfil e 15 linguagens em `sandbox_projects`.
3. `20261123000002_add_social_network.sql` — `public_profiles`, `friendships`, `project_likes`, `project_comments`.
4. `20261123000003_fix_grants_rls_and_username_cooldown.sql` — `GRANT`s mínimos, cooldown de 30d em `username` e anti-impersonação.
5. `20261124000001_sync_public_profile_customization.sql` — espelhamento visual em `public_profiles`.
6. `20261124000002_add_embedded_messaging.sql` — `chat_conversations`, `chat_conversation_members`, `chat_messages` e RPCs.
7. `20261124000003_add_app_appearance_preferences.sql` — 4 colunas de tema/wallpaper em `profiles`.
8. `20261124000004_add_notifications_system.sql` — `notifications` (poda 60) e `profiles.notification_prefs`.
9. `20261125000001_add_android_push_notifications.sql` — `push_devices` (poda 10) e triggers `pg_net` → `send-push`.
10. `20261125000002_add_call_sessions_and_push_reply.sql` — `call_sessions` (`ringing` 60s).
11. `20261126000001_harden_rls_and_soft_deleted_messages.sql` — anti-enumeração em helpers e redação física de mensagens excluídas.
12. `20261126000002_harden_realtime_rls_and_security_definers.sql` — políticas em `realtime.messages` para canais privados, `notify_incoming_call`, revogação de `UPDATE` direto em `chat_conversation_members` e fan-out `realtime.send`.
13. `20261126000004_add_python_track_and_telemetry.sql` — trilha Python (`python-fundamentos`), `client_error_logs`, `learning_lesson_attempts` e `get_learning_retention_analytics`.
14. `20261126000005_add_learning_mvp_and_gamification.sql` — gamificação (`xp_total`, `current_streak`, `badges`, `onboarding_completed_at`), `user_lesson_progress`, `exercise_submissions`, `record_lesson_attempt`, trilha JS (5 lições) e enriquecimento das 3 lições Python.
15. `20261126000006_add_rich_chat_moderation_and_lgpd.sql` — `user_blocks`, `moderation_reports`, chat rico (`metadata_json`, `code`/`image`/`project_share`), `chat_message_reactions`, `search_conversation_messages`, bucket `chat-attachments` e RPCs LGPD (`accept_privacy_terms`, `export_my_account_data`, `delete_my_account`).
16. `20261126000007_add_observability_and_learning_analytics.sql` — `error_events` e `get_learning_analytics_summary()`.
17. `20261127000001_add_sandbox_multifile_and_versions.sql` — coluna `files` JSONB em `sandbox_projects` e tabela `sandbox_project_versions` com RLS restrito ao dono.
18. `20261127000002_add_failed_case_ids_to_lesson_attempts.sql` — coluna `failed_case_ids` em `exercise_submissions` e `record_lesson_attempt` com 8º parâmetro opcional `p_failed_case_ids` + badge `python_fundamentals_complete`.
19. `20261127000003_fix_lesson_markdown_and_precision.sql` — normaliza quebras de linha `\n` reais nos enunciados `content_md` e corrige precisão numérica IEEE 754 na lição `funcoes-e-calculos`.
20. `20261128000001_security_audit_hardening.sql` — trigger `prevent_profile_role_escalation` (bloqueia forja de XP/streak/badges/email/LGPD), `GRANT SELECT` por coluna em `lessons` (oculta `solution_code`/`hints`), filtro `user_blocks` em `public_portfolio`/`notify_incoming_call` e tabela/RPC `ai_tutor_rate_limits` (`consume_ai_tutor_rate_limit`).
21. `20261128000002_restore_google_profile_avatars.sql` — permite avatares HTTPS do Google e restaura URLs preservadas em `public_profiles`.
22. `20261203000001_chat_replies_edits_receipts_files.sql` — respostas, edições, recibos de leitura e anexos de arquivo no chat.
23. `20261203000002_community_likes_and_weekly_ranking.sql` — `likes_count`, paginação por cursor e ranking semanal de XP entre amigos (`get_friends_weekly_xp_ranking`).
24. `20261203000003_seed_more_tracks_and_lessons.sql` — ampliação do catálogo para 16 lições JS/Python com `level`.
25. `20261203000004_add_code_runner_rate_limits.sql` — `runtime_target` com `client_sql_wasm`, tabela `code_runner_rate_limits` e RPC `consume_code_runner_rate_limit`.
26. `20261203000005_add_web_push_devices.sql` — `push_devices` (`platform = 'web'`, `p256dh`, `auth_secret`) e RPC `register_web_push_device`.
27. `20261203000006_add_project_collaboration.sql` — `sandbox_project_collaborators`, RPCs de convite/remoção e Realtime `codit:collab:<projectId>`.
28. `20261203000007_add_spaced_repetition_and_daily_challenge.sql` — `lesson_reviews`, `daily_challenge_completions`, SM-2 e desafio diário.
29. `20261203000008_add_chat_voice_messages.sql` — mensagens de voz (`message_type = 'audio'`) e políticas de áudio em `chat-attachments`.
30. `20261203000009_add_profile_preferred_locale.sql` — `profiles.preferred_locale` (`system`, `pt-BR`, `en`).
31. `20261204000001_add_privacy_consents.sql` — histórico imutável `privacy_consents` e RPC `record_privacy_consent`.
32. `20261204000002_add_profile_media_and_customization.sql` — bucket `profile-media`, colunas de mídia/fonte e RPC `update_profile_customization`.
33. `20261204000003_add_custom_profile_status.sql` — status público do Octopy com texto, emoji e GIF HTTPS.
34. `20261204000004_cleanup_profile_media_on_account_delete.sql` — tentativa inicial de limpeza SQL do Storage, revertida pela migração seguinte.
35. `20261204000005_remove_unsupported_storage_delete_trigger.sql` — remove trigger incompatível; exclusão de mídia usa Storage API antes da RPC de conta.
36. `20261204000006_founder_admin_badges_and_nameplates.sql` — `founder`/`admin`, `badges`, `user_badges`, bucket `badge-media` e nameplates.
37. `20261204000007_fix_admin_list_users_return_types.sql` — cast `TEXT` nas colunas de retorno de `admin_list_users` (fix PG `42804`).

---

## 2. Catálogo Completo das 21 Tabelas (`public.*`) + Tipagem (`database.types.ts`)

- **Identidade & LGPD:**
  - `profiles`: PK `id`, PII privada (`email`, `notification_prefs`, `terms_accepted_at`, `privacy_version`, `last_activity_date`, `onboarding_completed_at`), gamificação (`xp_total`, `current_streak`, `badges`), `last_seen_at`, `username` (cooldown 30d), customização e aparência.
  - `public_profiles`: espelho público sem PII sincronizado por `sync_public_profile()` (inclui `xp_total`, `current_streak`, `badges`, `last_seen_at`).
- **Currículo, Progresso & Analytics:**
  - `tracks`: catálogo publicado (`slug` único, `difficulty`, `category`, `level`, `language`, `estimated_minutes`, `order_index`).
  - `lessons`: lições (`track_id`, `slug`, `summary`, `content_md`, `starter_code`, `solution_code`, `language`, `xp_reward`, `hints`, `test_cases`, `assertions_json`).
  - `user_lesson_progress`: PK composta `(user_id, lesson_id)`, progresso monotônico (`not_started` → `in_progress` → `completed`), `best_code`, `xp_awarded`.
  - `exercise_submissions`: histórico imutável de submissões por tentativa (`passed_cases`, `total_cases`, `execution_ms`, `xp_earned`).
  - `learning_lesson_attempts`: telemetria detalhada de tentativas e asserções falhas para `get_learning_retention_analytics`.
- **Estúdio & Comunidade:**
  - `sandbox_projects`: `user_id`, 15 linguagens, `files` JSONB (`index.html`/`styles.css`/`script.js`), `visibility`, lock otimista `version`, `deleted_at` (respeita `user_blocks` em `can_view_sandbox_project`).
  - `sandbox_project_versions`: histórico de snapshots de versão por projeto (`project_id`, `user_id`, `version`, `source_code`, `files`, `summary`) com RLS estrito ao dono.
  - `friendships` · `project_likes` · `project_comments` · `user_blocks` (bloqueio bilateral com trigger `on_user_block_inserted` que desfaz amizade) · `moderation_reports` (`user|project|message`).
- **Mensagens, Chamadas & Alertas:**
  - `chat_conversations` · `chat_conversation_members` (máx. 10 ativos; escrita apenas via RPC) · `chat_messages` (`text|system|code|image|project_share`, `metadata_json`, redação `[Mensagem removida]` no soft delete) · `chat_message_reactions` (`👍 ❤️ 🔥 🚀 👏 👀`) · `call_sessions` (`ringing` 60s).
  - `notifications` (poda 60, `entity_key` único) · `push_devices` (poda 10/usuário).
- **Observabilidade & Rate-Limit:**
  - `client_error_logs` (erros sanitizados `window_error`/`unhandled_rejection`/`problem_details`/`pyodide_worker`) · `error_events` (eventos front/API/worker) · `ai_tutor_rate_limits` (controle persistente de taxa da Edge Function `lesson-ai-tutor`).

---

## 3. Políticas Realtime & Storage
- **`realtime.messages`:** `codit_realtime_messages_select_authenticated` e `codit_realtime_messages_insert_authenticated` validam `codit:conv:<uuid>`/`codit:call:<uuid>` via `is_active_chat_member()` e `codit:user-inbox:<uuid>`/`codit:notifications:<uuid>` via `auth.uid()`.
- **`storage.objects` (`bucket_id = 'chat-attachments'`):** leitura/upload restritos a membros ativos da conversa correspondente ao 1º segmento do path.

## 4. Navegação
- **`20261203000004_add_code_runner_rate_limits.sql`:** amplia `runtime_target` com `'client_sql_wasm'` e cria `public.code_runner_rate_limits` (RLS estrito sem acesso público/autenticado) + RPC `SECURITY DEFINER` `consume_code_runner_rate_limit` (exclusiva `service_role`).
- **`20261203000006_add_project_collaboration.sql`:** cria `public.sandbox_project_collaborators` (somente `SELECT` direto; mutações via `invite_project_collaborator`, `respond_project_collaborator_invite`, `remove_project_collaborator`), `can_collaborate_on_project()`, trigger de revogação em `user_blocks`, `SELECT` em `sandbox_projects` para colaboradores aceitos e autorização em `realtime.messages` para `codit:collab:<projectId>`.
- **`20261203000007_add_spaced_repetition_and_daily_challenge.sql`:** cria `public.lesson_reviews` e `public.daily_challenge_completions` (RLS estrita ao dono, escrita apenas via RPC `SECURITY DEFINER`), RPCs `schedule_lesson_review`, `get_daily_challenge`, `complete_daily_challenge`, integra agendamento SM-2 em `record_lesson_attempt` e adiciona `retention_rate` / `due_reviews_count` em `get_learning_retention_analytics`.

- **`20261203000009_add_profile_preferred_locale.sql`:** adiciona `profiles.preferred_locale TEXT NOT NULL DEFAULT 'system'` com `CHECK (preferred_locale IN ('system', 'pt-BR', 'en'))`, protegido pela RLS existente de `public.profiles`.
- **`20261204000001_add_privacy_consents.sql`:** cria `public.privacy_consents` (histórico imutável, RLS `SELECT` próprio, `UNIQUE (user_id, document_type, document_version)`), RPC `record_privacy_consent` (`codit.profile_rpc`), backfill legado, atualização de `handle_new_user`, `export_my_account_data` e `delete_my_account`.

- **Épico 2 (`20261204000002_add_profile_media_and_customization.sql`):** bucket público-leitura `profile-media` (PNG/JPEG/WebP, máx. 2 MB avatar / 3 MB banner e fundo, escrita restrita à pasta `<auth.uid()>/`), colunas `avatar_path`, `banner_path`, `background_path`, `background_preset`, `background_opacity` (`0..1`) e `profile_font` (10 fontes) em `profiles` + `public_profiles` protegidas em `prevent_profile_role_escalation`, RPC `SECURITY DEFINER` `update_profile_customization`, sincronização em `sync_public_profile()`, inclusão em `export_my_account_data()` e limpeza de arquivos em `delete_my_account()`.

[[INDEX]] · [[Backend]] · [[Auth-Seguranca]] · [[Capacitor-Android]] · [[Fluxos-Criticos]] · [[STATE]]
