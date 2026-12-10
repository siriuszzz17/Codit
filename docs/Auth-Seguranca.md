# Autenticação, Segurança, RBAC & LGPD — Codit (`TCC-Codit`)

## 1. Autenticação PKCE Multiplataforma & Sessões

- **Cliente Supabase (`src/lib/supabase/client.ts`):** configurado com `flowType: "pkce"`, `persistSession: true`, `autoRefreshToken: true` e `storageKey: "codit-supabase-auth"`. Fragmentos implícitos `#access_token` nas rotas de callback são explicitamente rejeitados (`auth-service.ts` / `auth/callback`) para mitigar injeção de sessão/CSRF.
- **Fluxos de Login & Confirmação:**
  1. **E-mail/Senha + OTP Hash:** `signUpSchema` (`auth-schemas.ts`) valida senha forte e exige `acceptTerms === true`; `signUpWithEmail()` persiste metadados iniciais e aciona `record_privacy_consent`. Confirmação de e-mail usa `token_hash` via `verifyOtp`, com reenvio protegido por cooldown de `60s` e teto de `3` envios a cada `15 min`.
  2. **Google OAuth na Web:** redireciona para `${origin}/auth/callback` e executa `exchangeCodeForSession(code)`.
  3. **Google OAuth no Tauri Desktop (`src/lib/native-oauth.ts` + `src-tauri/src/oauth.rs`):** invoca `prepare_desktop_oauth` para abrir listener loopback exclusivo em `http://127.0.0.1:43823/auth/callback` (com estado/timeout controlado), abre o navegador do sistema via `open_desktop_oauth_url` e entrega o `code` de volta ao app desktop (`codit://oauth-callback` / evento IPC).
     - **Endurecimento (`20261218000001`):** o listener só aceita navegação de documento (`Sec-Fetch-Mode: navigate` / `Sec-Fetch-Dest: document` quando presentes) e continua ouvindo após um callback até o app chamar `cancel_desktop_oauth` (um callback forjado não derruba o login); `open_desktop_oauth_url` aceita só o host do projeto Supabase. Downloads do desktop recebem Mark-of-the-Web (`Zone.Identifier`, `ZoneId=3`).
  4. **Google OAuth no Android (`src/app/auth/native-callback/page.tsx`):** Supabase redireciona para `https://codit-omega.vercel.app/auth/native-callback` (onde o `AuthProvider` fica inativo para não consumir o `code`), que dispara App Link / `intent://auth/callback?...#Intent;scheme=com.codit.app;package=com.codit.app;end` diretamente para a `MainActivity`.
- **Sessão Cifrada Android para Background (`NativeSessionStore.java`):**
  - Necessária apenas para o `NotificationActionReceiver` enviar respostas rápidas (`RemoteInput`) quando o app está fechado e a WebView não existe.
  - Armazena `accessToken` e `refreshToken` em `SharedPreferences` (`codit_native_auth`, `MODE_PRIVATE`) **cifrados com AES-GCM (`AES/GCM/NoPadding`) usando chave gerada no hardware/sistema `AndroidKeyStore`**.
  - Aceita apenas URLs `https://*.supabase.co`, renova JWT expirado via `/auth/v1/token?grant_type=refresh_token` e é obrigatoriamente limpa (`clearNativeAuthSession()`) em todo `signOut` e `deleteMyAccount`.

---

## 2. Controle de Acesso (RBAC `founder` / `admin`) & Anti-IDOR

### 2.1 Defesa em Dupla Camada contra IDOR
1. **Cliente (`src/lib/supabase/session-guard.ts`):** `assertSessionMatchesUserId(expectedUserId)` verifica a sessão ativa antes de disparar mutações sensíveis em `*-service.ts`.
2. **Banco PostgreSQL (Fonte da Verdade):** RLS habilitada em **100% das 40 tabelas públicas**, combinada com `REVOKE ALL` padrão e `GRANT` restrito ao estritamente necessário (inclusive `GRANT SELECT` por coluna em `public.lessons` para esconder `solution_code` e `hints`).

### 2.2 Governança `founder` e `admin` (4 Travas Independentes)
Implementada em `20261204000006_founder_admin_badges_and_nameplates.sql` + `src/modules/auth/role-guards.ts`:
1. **`CHECK (role <> 'founder' OR lower(email) = <e-mail do fundador>)`** em `public.profiles`.
2. **Índice único parcial `uq_profiles_single_founder`** (`ON public.profiles ((1)) WHERE role = 'founder'`), garantindo matematicamente no máximo 1 fundador no banco.
3. **Triggers `enforce_founder_on_profile_insert` e `prevent_profile_role_escalation`:** atribuem `founder` automaticamente no cadastro desse e-mail verificado, proíbem remover/rebaixar `founder`, proíbem alterar o e-mail do `founder` e bloqueiam qualquer mudança de `role` fora da RPC `set_user_admin_role` (`codit.founder_role_rpc = '1'`).
4. **Função `public.is_founder()` (`SECURITY DEFINER`):** cruza `public.profiles` com `auth.users` exigindo `email_confirmed_at IS NOT NULL` e `lower(u.email) = <e-mail do fundador>`. Apenas `is_founder()` promove/rebaixa `admin`; `public.is_staff()` (`founder` ou `admin`) gerencia emblemas (`badges`, `user_badges`, bucket `badge-media`).

---

## 3. Isolamento de Sandboxes, Rede & Moderação

- **Sandbox HTML/CSS/JS/TS/React (`client_iframe`):** `<iframe sandbox="allow-scripts">` **sem** `allow-same-origin` (origem `null`), com `<meta http-equiv="Content-Security-Policy">` injetada no topo do `srcdoc` bloqueando `connect-src`/`fetch`/`XMLHttpRequest` externos, e watchdog de `4s`–`5s`.
- **Sandbox Python (`client_pyodide`) & SQL (`client_sql_wasm`):**
  - O Web Worker do Pyodide roda **dentro de um `<iframe sandbox="allow-scripts">`**, herdando origem opaca `null` (sem acesso a `localStorage`, cookies, `indexedDB` ou `caches` da origem principal do Codit).
  - Loops infinitos (`while True: pass`) são encerrados fisicamente via `worker.terminate()` após `5s` de execução.
- **Anti-SSRF & Allowlists de Mídia:**
  - `send-push/web-push.ts` valida que o `endpoint` Web Push pertence exclusivamente a domínios HTTPS oficiais de push (Google FCM, Mozilla Autopush, Apple, Windows WNS), bloqueando IPs privados/loopback.
  - `profile-service.ts`, `NotificationAvatarLoader.java` e constraints SQL restringem URLs de avatar/mídia a `/icons/*`, `*.supabase.co/storage/v1/object/public/{profile-media,badge-media}/`, `*.googleusercontent.com` e `avatars.githubusercontent.com`.
  - Upload de fotos de perfil passa por `profile-media-processor.ts` (re-encode em `<canvas>` WebP/JPEG que **remove 100% dos metadados EXIF/GPS** antes do upload).
- **Bloqueio Bilateral (`public.user_blocks`):**
  - Efeito cascata imediato: desfaz amizade (`friendships`), revoga colaboração no Estúdio (`sandbox_project_collaborators`), impede novas DMs/mensagens (`can_send_chat_message`), oculta projetos (`can_view_sandbox_project`), oculta mídias customizadas de perfil e filtra broadcasts/pushes (`on_chat_message_inserted`, `notify_incoming_call`, `send-push`).

---

## 4. Conformidade LGPD (Lei nº 13.709/2018) & Telemetria Zero-PII

- **Registro Imutável de Consentimento (`20261204000001`):**
  - `public.privacy_consents` guarda `(user_id, document_type, document_version, channel, app_version, accepted_at)` sem coletar IP ou fingerprint.
  - `PrivacyConsentGate` intercepta contas OAuth recém-criadas ou mudanças de `CURRENT_PRIVACY_VERSION` e grava o aceite via `record_privacy_consent()`, mantendo `/privacidade` e o fluxo de exclusão sempre acessíveis.
- **Portabilidade (`Art. 18, V`) & Eliminação (`Art. 18, VI`):**
  - `export_my_account_data()` gera JSON estruturado com perfil, histórico de consentimentos, progresso de trilhas, revisões SM-2, projetos, versões, amizades e mensagens próprias.
  - `deleteMyAccount(confirmUsername)` (`PrivacyDataPanel` → `auth-service.ts`):
    1. Remove arquivos do usuário nos buckets `profile-media` e `chat-attachments` via Storage API autenticada;
    2. Desregistra o dispositivo push (`unregister_push_device`) e limpa `NativeSessionStore`;
    3. Executa `delete_my_account(p_confirm_username)`, que valida `@username` exato e exclui a linha em `auth.users` com cascata total nas tabelas dependentes.
- **Sanitização de Logs (`src/lib/logger.ts`, `src/lib/telemetry/error-reporter.ts`, `call-telemetry.ts`):**
  - Regexes de redação mascaram JWTs (`Bearer ...`), e-mails, chaves `apikey`/`token` e URLs assinadas antes de qualquer envio para `client_error_logs` ou `error_events`.
- **Relatórios de erro só com opt-in (PRIV-02):** `reportClientError` e `captureErrorEvent` checam `isErrorTelemetryAllowed()`; a escolha (desmarcada por padrão) aparece no diálogo de aceite e no cadastro e é gravada com data e versão da política (`recordErrorTelemetryDecision`).
- **Versão `2026-12`:** `/privacidade` reescrita e `/termos` separada; `LEGAL_DOCS_VERSION` (`src/lib/legal.ts`) é a mesma `CURRENT_PRIVACY_VERSION`, então mudar o texto relevante pede novo aceite.

## CSP de fonte única e sandbox (auditoria v0.1.47)
- **`csp.config.mjs`** gera a CSP de web, Tauri, Android e do `serve-static-out`; `npm run csp:sync` regrava `vercel.json`, `tauri.conf.json` e `MainActivity.java`; `prebuild` roda `--check` e falha se divergir; `tests/unit/csp-sync.test.ts` cobre.
- **CSP estrita (SEC-02), ativa desde 2026-12-10:** o código dos alunos roda em `https://codit-sandbox.vercel.app` (projeto Vercel `codit-sandbox`, raiz `sandbox-host/`), padrão commitado em `DEFAULT_SANDBOX_ORIGIN` (`csp.config.mjs` e `src/modules/sandbox/sandbox-origin.ts`); `NEXT_PUBLIC_SANDBOX_ORIGIN=off` volta ao `srcdoc`. Na Vercel, `CODIT_STRICT_CSP=1` faz `scripts/csp-hash-inline.mjs` injetar hashes dos scripts inline no `postbuild`. O desktop (Tauri) usa o host mas mantém `dangerousDisableAssetCspModification: ["script-src", "style-src"]` (modo estrito não validado lá). Mudou a lista de `frame-ancestors`? Edite `sandbox-host/vercel.json` e rode `npx vercel deploy --prod` dentro de `sandbox-host/`.
- **GitHub (SEC-03):** `github-bridge` pede `public_repo read:user`; `repo` só com `?acesso=privado` (checkbox "Incluir repositórios privados").

---

## Assistente de IA e ponte local do desktop
- Provedores só são chamados pelo `ai-gateway`. Arquivos e resultados de ferramentas são dados não confiáveis; escrita só por patch aprovado.
- Ponte Tauri (`src-tauri/src/bridge.rs`): comandos apenas da janela `main`; pasta autorizada só pelo seletor nativo e só na execução atual; sidecar por stdio com token, sem porta de rede, ambiente filtrado.
- **Limite honesto:** o terminal é o shell do usuário e não é confinado à pasta. A aprovação de ações de agentes é feita na interface; comprometimento do WebView depois de autorizada uma pasta daria acesso ao shell.
- Codex roda em `read-only` + `untrusted`; a leitura do Codex não é restrita à pasta. Claude usa somente API key, sem ler configurações do disco, e nega caminhos fora do projeto.

---

## 5. Navegação
[[INDEX]] · [[Banco-Dados]] · [[Backend]] · [[Arquitetura]] · [[Capacitor-Android]] · [[Fluxos-Criticos]] · [[STATE]]

## Verificação em duas etapas (TOTP)

`src/modules/auth/mfa-service.ts` usa `supabase.auth.mfa` (`enroll`/`challengeAndVerify`/`unenroll`). `SecurityPanel` em `/conta` ativa e desativa; `MfaGate` (layout) bloqueia a UI com um modal de código quando a conta tem fator verificado e a sessão está em `aal1` (e-mail/senha e Google). Observação: o gate é de interface; as políticas RLS não exigem `aal2`. Requer MFA TOTP habilitado no projeto Supabase (Auth > Multi-Factor); sem isso o painel mostra erro amigável e o gate não bloqueia.
