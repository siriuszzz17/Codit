# GEMINI.md — Guia Rápido e Constituição do Projeto Codit

> **Estado atual (`v0.1.46`):** UI Remake (`Warm Technical Craft`) + Temas/Papéis de Parede (`src/modules/theme/`) + **Consentimento de Privacidade (`PrivacyConsentGate`, `20261204000001`) + Personalização Avançada de Perfil & Mídia com Crop e Fontes Locais (`20261204000002`, `public/fonts/`)** + **Internacionalização `pt-BR`/`en` (`src/modules/i18n/`, `20261203000009`) + Paleta de Comandos (`Ctrl+K`) & SW v3** + **Trilhas Práticas (`/trilhas`, `/trilhas/licao`: 16 lições JS/Python, Pyodide WASM isolado, Markdown sanitizado, Assistente IA Socrático do Octopy, Revisão Espaçada SM-2 + Desafio Diário `20261203000007`, `LearningAnalyticsDrawer` e Gamificação)** + **Estúdio Multi-Arquivo CodeMirror 6 (`/projetos`) para 15 linguagens com Prettier, diff/export `.zip`, colaboração tempo real Yjs (`20261203000006`), runners client-side Web/TypeScript (`sucrase`)/Python (`Pyodide`)/SQL (`sql.js` WASM) e Edge Function `code-runner` (`20261203000004`)** + **Comunidade Codit (`@username`, paginação por cursor, ranking semanal de amigos `20261203000002`, amizades, bloqueio e denúncias)** + **Mensagens Ricas (`/mensagens`: código, imagens, arquivos, respostas/edições/recibos `20261203000001`, mensagens de voz `20261203000008`, projetos, reações, busca, grupos e chamadas WebRTC com fila pré-presence, watchdog, TURN temporário e telemetria `getStats()`)** + **Notificações + Push Android FCM HTTP v1 (`RemoteInput`) + Web Push VAPID (`20261203000005`) e canais Realtime privados** + **Conformidade LGPD (`/privacidade`) + Hardening de auditoria + Refatoração modular Épico 8 + Suíte E2E Playwright & CI ampliado** — empacotados para Web/PWA, Tauri v2 (instalador único portátil Octopy `.exe` assinado) e Capacitor 8 Android (`Codit-mobile.apk`, `versionCode 42`).

## 1. Visão Geral e Stack Real
- **Produto:** **Codit** — plataforma SaaS educacional Web Responsiva Mobile-First + PWA instalável, Desktop Windows e Android, para ensinar programação, IA, Git/GitHub, boas práticas e carreira tech.
- **Mascote / Tutor:** **Octopy** — polvo roxo guia visual e Assistente IA Socrático via Edge Function autenticada `lesson-ai-tutor` (`Gemini`/`OpenAI`, máx. 3 interações/lição).
- **Stack:** Next.js `16.4.6` (App Router + `output: "export"`), React `19.3.1`, TypeScript `5.9.3` (`strict`), Tailwind CSS `4.3.5`, Zod `4.6.7`, Supabase (Auth PKCE, PostgreSQL + RLS, Realtime privado, Storage, Edge Function `send-push`), Tauri v2 e Capacitor 8.
- **Execução Isolada de Código:** HTML/CSS/JS em `<iframe sandbox="allow-scripts">` (sem `allow-same-origin`) e Python em **Pyodide WebAssembly Web Worker** (`public/workers/pyodide-runner.worker.js` + `src/modules/learning/pyodide-runner.ts`), zero execução no servidor principal.

## 2. Padrão de Nomenclatura e Idioma
- **Inglês:** código-fonte, identificadores, arquivos técnicos, rotas/APIs (`/api/v1/...`), tabelas e colunas (`snake_case`).
- **Português (`pt-BR`):** interface do usuário (UI), mensagens exibidas ao aluno, documentação e conteúdo didático (trilhas, lições, exercícios e dicas do Octopy).

## 3. Regras Críticas de Segurança e Isolamento
1. **Isolamento rigoroso por `user_id`:** Todo dado privado exige coluna `user_id`, guarda de sessão (`session-guard.ts`) e Row-Level Security (`auth.uid()`) no PostgreSQL, além de canais Realtime privados (`codit_realtime_messages_*`).
2. **Segredos somente no servidor:** Chaves de IA, Google OAuth, `DATABASE_URL` e Firebase Service Account ficam apenas em `.env` server-side ou Supabase Secrets — **nunca** em `NEXT_PUBLIC_*`, no client-side ou no Git.
3. **Zero execução arbitrária no servidor principal:** Código de alunos roda exclusivamente em `iframe` isolado ou Web Worker WASM (Pyodide).
4. **Padrão de produção:** Código estritamente tipado, validação Zod na borda, erros padronizados (RFC 9457 + toasts acessíveis), controle de concorrência otimista (`version`) e suítes Vitest (`npm run test` + `npm run test:rls`).

## 4. Comandos Básicos
- **Git / Worktrees (Orca):**
  - `git status -sb` · `git log -n 5 --oneline`
  - Worktree principal (`master`): `<repo-root>` — **nunca** execute `git checkout master` em worktrees secundários.
  - Commits no padrão **Conventional Commits** (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`).
- **Aplicação:** `npm run dev` · `npm run lint` · `npm run typecheck` · `npm run test` · `npm run test:rls` · `npm run build` · `npm run tauri:dev` · `npm run tauri:build` · `npm run android:sync` · `npm run android:open`.

## 5. Diretrizes Permanentes de UI & Design System
- **Estética Oficial ("Warm Technical Craft"):** consultar obrigatoriamente [docs/design-system.md](./docs/design-system.md) antes de criar ou alterar telas.
- **Regras de Composição:** cabeçalhos de página abertos, formulários longos em abas curtas, zero `eyebrows` ALL-CAPS, zero setas `→` em botões/links, foco/a11y em modais (`useDialogA11y`) e `pt-BR` direto.
- **Temas e Papéis de Parede Leves:** camadas CSS/SVG inline em `src/modules/theme/*` e 4 colunas curtas em `public.profiles`.

## 6. Índice da Documentação (`docs/` — Cérebro Obsidian)

| Documento | Conteúdo |
| :--- | :--- |
| [docs/INDEX.md](./docs/INDEX.md) | Roteador mestre da arquitetura, stack (`v0.1.46`), mapa de módulos e grafo `[[wikilinks]]` |
| [docs/STATE.md](./docs/STATE.md) | Estado real do build (`0.1.46`), entregas consolidadas, pendências externas e próximos passos |
| [docs/Arquitetura.md](./docs/Arquitetura.md) | Padrões client-first, árvore `RootLayout`, 4 runners isolados, matriz CSP (5 pontos), `.env` e `DEC-XXX` |
| [docs/Backend.md](./docs/Backend.md) | `/api/v1/health`, 6 Edge Functions (`send-push`, `lesson-ai-tutor`, `code-runner`, `turn-credentials`, `ai-gateway`, `storage-cleanup`), 3 buckets Storage, 5 canais Realtime privados e RPCs |
| [docs/Banco-Dados.md](./docs/Banco-Dados.md) | 65 migrações SQL, 50 tabelas PostgreSQL, GUC guards, triggers, RLS e RPCs |
| [docs/Frontend.md](./docs/Frontend.md) | 17 rotas + error boundaries, componentes modulares, IDE tela cheia, caches, a11y e armadilhas UI |
| [docs/Capacitor-Android.md](./docs/Capacitor-Android.md) | Capacitor 8 (`versionCode 42`), 9 classes Java, `window.CoditNative`, permissões e build APK |
| [docs/Auth-Seguranca.md](./docs/Auth-Seguranca.md) | OAuth PKCE Web/Tauri/Android, `NativeSessionStore` AES-GCM, `founder`/`admin`, RLS, LGPD e CSP |
| [docs/Fluxos-Criticos.md](./docs/Fluxos-Criticos.md) | 8 fluxos ponta a ponta (Auth, Trilhas/SM-2, IDE/Collab, Chat/Voz/Push, WebRTC, Perfil/Admin, LGPD, Erros) |
| [docs/DESIGN.md](./docs/DESIGN.md) | Tokens CSS semânticos, tipografia tripla + fontes de perfil, shell responsivo e regras Anti-AI Slop |
| [docs/design-system.md](./docs/design-system.md) | Padrão `Warm Technical Craft`, 3 zonas de peso, a11y (`useDialogA11y`), 6 temas, 8 wallpapers e 6 nameplates |
| [docs/call-diagnostics-report.md](./docs/call-diagnostics-report.md) | Arquitetura `voice-call/*`, telemetria WebRTC Zero-PII, queries SQL de 30d e matriz Go/No-Go SFU |

> **Sincronização obrigatória:** Sempre leia `docs/INDEX.md` antes de buscar no repositório e atualize o `.md` correspondente em `docs/` + `docs/STATE.md` a cada entrega.
