# Autenticação, Segurança & LGPD — Codit (`TCC-Codit`)

## 1. Autenticação, Sessão & OAuth Multiplataforma

- **Sessão PKCE (`src/lib/supabase/client.ts`):** `flowType: "pkce"`, `persistSession: true`, `autoRefreshToken: true`, `storageKey: "codit-supabase-auth"`.
- **Sessão Nativa Background (`NativeSessionStore.java`):** `SharedPreferences` (`codit_native_auth`, `MODE_PRIVATE`) cifrada com AES-GCM no `AndroidKeyStore`, sincronizada por `AuthProvider` apenas para `*.supabase.co`, com refresh automático em `/auth/v1/token?grant_type=refresh_token` para `RemoteInput` Android.
- **Fluxos de Entrada:**
  - E-mail/senha (`signUpSchema` exige aceite explícito dos termos LGPD → grava `terms_accepted_at` + `privacy_version`), confirmação `token_hash` (`verifyOtp`) e reenvio com cooldown `60s` (`3` tentativas / `15min`).
  - Google OAuth PKCE: Web (`/auth/callback`), Tauri loopback (`127.0.0.1:43823` → `codit://oauth-callback`) e Android (`/auth/native-callback` → `intent://` com `package=com.codit.app` + App Links `autoVerify`), com bloqueio de fragmentos implícitos `#access_token` e exigência de fluxo OAuth iniciado localmente.

---

## 2. Isolamento, Realtime Privado, Moderação & LGPD

- **RLS + Anti-Enumeração (`20261126000001`, `20261126000002`):** todas as tabelas usam RLS; `are_users_friends()` e `is_active_chat_member()` negam consultas de terceiros não participantes; `chat_conversation_members` bloqueia `UPDATE` direto de tabelas (permitido apenas via RPCs `SECURITY DEFINER` com `SET search_path = public`).
- **Hierarquia `founder` / `admin` & Emblemas (`20261204000006`):** papel `founder` único e imutável travado por `CHECK` + índice parcial `uq_profiles_single_founder` + triggers exclusivamente para `gustavo.mnf12@gmail.com`; helpers `is_founder()` e `is_staff()` governam RLS de `badges`, `user_badges` e `badge-media`, permitindo promoção/rebaixamento de `admin` apenas ao `founder` e protegendo o emblema de sistema `founder`.
- **Canais Realtime Privados:** `realtime.messages` exige autenticação e participação verificada (`codit_realtime_messages_*`); clientes conectam exclusivamente com `{ config: { private: true } }`.
- **Moderação & Bloqueio Bilateral (`20261126000006`):** `public.user_blocks` desfaz amizade imediatamente e bloqueia novas solicitações, DMs, mensagens, broadcasts e visualização de projetos em ambos os sentidos; `public.moderation_reports` registra denúncias de usuários, projetos e mensagens.
- **Conformidade LGPD (`/privacidade`, `PrivacyConsentGate`, `PrivacyDataPanel`):**
  - `public.privacy_consents` (imutável, sem IP/PII extra) + RPC `record_privacy_consent(p_version, p_channel, p_document_type, p_app_version)` registram consentimentos versionados e atualizam `profiles` via `codit.profile_rpc`.
  - `PrivacyConsentGate` exige aceite único na entrada (Google OAuth, nativo ou nova versão) sem bloquear `/privacidade` nem `delete_my_account`.
  - `export_my_account_data()` inclui `privacy_consents` no JSON portável; `delete_my_account(p_confirm_username)` remove conta, dados e `privacy_consents` em cascata (Art. 18, VI).

---

## 3. Sandbox, Pyodide Worker & CSP

- **Execução Web (`iframe`):** `sandbox="allow-scripts"` sem `allow-same-origin` + CSP meta `default-src 'none'` + watchdog `4s`.
- **Execução Python (`Pyodide WASM`):** Web Worker isolado (`worker.terminate()` imediato em timeout), sem acesso ao DOM ou `localStorage`.
- **CSP (`vercel.json`, `next.config.ts`, `src-tauri/tauri.conf.json`, `MainActivity.java`):** restringe scripts/conexões externas a `*.supabase.co`, `cdn.jsdelivr.net` (Pyodide) e GitHub Releases (OTA), libera `https://*.googleusercontent.com` em `img-src` (e nas allowlists de avatar `profile-service.ts` e `NotificationAvatarLoader.java`), libera `blob:` em `script-src`/`worker-src` para `sql.js` WASM e desabilita a injeção automática de nonce/hash do Tauri em `script-src`/`style-src` (`dangerousDisableAssetCspModification`) para não invalidar `'unsafe-inline'` nos `<iframe sandbox="allow-scripts" srcdoc>`.
- **Telemetria Zero-PII:** `error-reporter.ts` e `logger.ts` mascaram tokens, e-mails e chaves antes de persistir em `client_error_logs` / `error_events`.

## 4. Navegação
[[INDEX]] · [[Capacitor-Android]] · [[Backend]] · [[Banco-Dados]] · [[Fluxos-Criticos]] · [[STATE]]
