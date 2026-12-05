# Frontend — Codit (`TCC-Codit`)

## 1. Mapa Completo das 14 Rotas (`src/app/`)

| Rota | Arquivo | Função |
| :--- | :--- | :--- |
| `/` | `src/app/page.tsx` | Landing inicial + `HeroWorkbench` + atalhos para Trilhas, Projetos, Comunidade e Mensagens. |
| `/trilhas` | `src/app/trilhas/page.tsx` | Catálogo de trilhas JS/Python, progresso, XP/streak/badges, `FirstStepsCard`, fila "Revisar hoje", Desafio diário (`QuickPracticeModal` com runners JS/Pyodide), resumo analítico e botão *Ver funil por lição* (`TracksOverview` + `LearningAnalyticsDrawer` com taxa de retenção). |
| `/trilhas/licao` | `src/app/trilhas/licao/page.tsx` | Ambiente interativo de lição por `?slug=<lessonSlug>` (`LessonWorkbench` em `<Suspense>`), enunciado em Markdown sanitizado (`LessonMarkdownBlocks` + seções Objetivo/Assinatura/Regras), `LessonAiAssistant` (máx. 3 interações/lição), `failed_case_ids` e runner JS/Pyodide unificado (watchdog 5s). |
| `/projetos` | `src/app/projetos/page.tsx` | Estúdio Multi-Arquivo de 15 linguagens (`ProjectsWorkspace`, `ProjectStudioModal`, `SandboxCodeEditor` CodeMirror 6, abas `index.html`/`styles.css`/`script.js`, Prettier `Shift+Alt+F`, auto-save 1.5s, histórico de versões) com `SandboxPreview` (`iframe` com handshake `ping`/`ready` + Python em Pyodide Worker). |
| `/comunidade` | `src/app/comunidade/page.tsx` | Busca `@` e feed de projetos (`CommunityHub`). |
| `/comunidade/perfil` | `src/app/comunidade/perfil/page.tsx` | Perfil público por `?u=` ou `?id=` (`PublicProfileView` em `<Suspense>`), badges/XP e botão denunciar/bloquear (`ReportBlockModal`). |
| `/mensagens` | `src/app/mensagens/page.tsx` | Chat rico (`text`, `code`, `image`, `project_share`), reações, busca na conversa, grupos <=10 e palco WebRTC (`MessagesWorkspace` em `<Suspense>`). |
| `/conta` | `src/app/conta/page.tsx` | Perfil, customização, aparência, projetos, notificações e aba Privacidade & Dados LGPD (`PrivacyDataPanel`). |
| `/admin` | `src/app/admin/page.tsx` | Painel Administrador (`AdminWorkspace`): CRUD/atribuição de emblemas (`founder`/`admin`) e gestão de admins (somente `founder`), link no menu restrito a staff. |
| `/privacidade` | `src/app/privacidade/page.tsx` | Política de privacidade, retenção e direitos LGPD. |
| `/auth` | `src/app/auth/page.tsx` | Login/cadastro (com checkbox obrigatório de termos LGPD), Google OAuth e reenvio (`AuthScreen`). |
| `/auth/callback` | `src/app/auth/callback/page.tsx` | Callback PKCE e confirmação `token_hash` (`verifyOtp`). |
| `/auth/native-callback` | `src/app/auth/native-callback/page.tsx` | Ponte HTTPS Android → `intent://` / `com.codit.app://auth/callback`. |
| `/offline` & `404` | `src/app/offline/page.tsx`, `not-found.tsx` | Fallback offline PWA e página não encontrada. |

---

## 2. Componentes, Hooks & A11y

- **Navegação Primária (`src/lib/navigation.ts`, `TopNavbar`):** 6 itens (`Início`, `Trilhas`, `Projetos`, `Comunidade`, `Mensagens`, `Perfil`) + `CommandPalette` (`Ctrl+K`, busca `@`, projetos recentes e modal de atalhos `?`/`Ctrl+/`) + `FriendshipsDrawer`, `AppearanceNavbarControl` e `NotificationsNavbarControl`.
- **Acessibilidade de Modais (`src/hooks/use-dialog-a11y.ts`):** gerencia pilha global `activeDialogStack` (focus trap com `Tab`/`Shift+Tab`, restauração de foco e fechamento por `Escape` apenas no diálogo do topo).
- **UI & Feedback (`src/components/ui/`, `src/lib/app-toast.ts`):** `EmptyStateCard`, `SkeletonList` e sistema de toasts de erro/sucesso (`emitAppToast`, `emitProblemToast`) renderizados em `NotificationToastViewport`.
- **Chat Rico (`src/components/messaging/`):** `MessagesWorkspace` + `workspace/{conversation-list-sidebar,conversation-search-bar,message-thread-panel,message-composer,new-direct-modal,messages-formatters,use-conversation-realtime}`, `CodeMessageBlock`, `ChatImageAttachment`, `ChatFileAttachment`, `ChatAudioAttachment`, `VoiceNoteRecorder`, `CallStagePanel` e `GlobalCallOverlay`.
- **Estúdio & Providers Modularizados:** `ProjectStudioModal` dividido em `account/project-studio/{types,editor-settings-bar,versions-drawer,metadata-bar,editor-pane}`; `VoiceCallProvider`/`VoiceCallSessionManager` em `modules/messaging/voice-call/*`; `NotificationsProvider` em `modules/notifications/provider/*`; `social-service.ts` como fachada de `social-{types,profiles,friendships,projects,moderation}-service.ts`.
- **Observabilidade Global (`src/app/layout.tsx`):** `TelemetryErrorObserver` (`src/components/telemetry/telemetry-error-observer.tsx` → `src/lib/telemetry/error-reporter.ts` → `client_error_logs`, telemetria zero-PII + `ProblemDetails`, throttle 5/sessão, apenas autenticados) e `ObservabilityErrorObserver` (`src/components/observability/observability-error-observer.tsx` → `src/lib/error-observability.ts` → `error_events`, eventos estruturados com stack trace, dedup 10s, anônimos e autenticados).

---

## 3. Armadilhas de UI & Convenções

- **`output: "export"` + `useSearchParams()`:** `/trilhas/licao`, `/comunidade/perfil` e `/mensagens` exigem `<Suspense>`.
- **Canais Realtime Privados:** sempre instanciar `.channel(topic, { config: { private: true } })` para compatibilidade com as políticas em `realtime.messages`.
- **Safe-Area Android/Desktop:** preservar `calc(... + var(--codit-safe-*))` em barras, modais e drawers e respeitar as regras visuais de [[design-system]].

## 4. Navegação
[[INDEX]] · [[Backend]] · [[Auth-Seguranca]] · [[Capacitor-Android]] · [[Fluxos-Criticos]] · [[design-system]] · [[STATE]]


## 5. Redesign Completo
- Referência visual: [[DESIGN]]. Aplicar cores por tokens semânticos `var(--...)`, sem cores hardcoded nos componentes.
- Shell responsivo único: Sidebar fixa no desktop; Top Bar minimalista e Bottom Tab Bar com safe area no mobile/Capacitor.
- Refatorar `/`, `/projetos`, `/comunidade`, `/trilhas`, `/mensagens` e `/conta` conforme as diretrizes de cada módulo em `DESIGN.md`.
- **i18n (`src/modules/i18n/`, Etapa 1):** `I18nProvider` + `useI18n()` com dicionários tipados `pt-BR`/`en`, detecção do dispositivo (`system`), seletor em `AppearanceNavbarControl` e `AuthScreen`, cobrindo navegação, paleta de comandos, autenticação e UI de trilhas/lições.
- **Logout na aba Perfil (`AccountWorkspace`):** `AccountSignOutSection` no fim de `/conta` com confirmação curta inline, visível no mobile e desktop; em `< lg`, a barra superior (`AuthHeaderControls` `mobile-icon`) mantém apenas atalho para `/conta`.
- **Fallback de Avatar (`UserAvatar`):** mantém iniciais em caso de erro de imagem e reporta apenas a origem (`extractSafeAvatarOrigin`) via `reportClientError` sem PII.
- **Perfil (`ProfileHeroCard`, `PublicProfileView`):** banner isolado no topo (`h-32 sm:h-40`, `overflow-hidden`, `object-cover`, `border-b`); background contido apenas no corpo inferior com `blur-[2px]`, `backdrop-blur-[6px]` e scrim escuro/superfície para alto contraste em textos, chips, badges e barras de linguagens.
- **Nameplates & Emblemas (`UserNameplateCard`, `BadgeList`, `/admin`):** `UserNameplateCard` (`src/components/social/user-nameplate-card.tsx`) renderiza card horizontal compacto (avatar + status + nome + `BadgeList` sobre 6 presets Codit ou imagem customizada com gradiente lateral de leitura), configurável com preview em `/conta` (`ProfileStyleSections`) e aplicado em `/mensagens` (`ConversationListSidebar`) e `/comunidade` (Feed e diretório `Pessoas`); `/admin` (`AdminWorkspace`) gerencia emblemas (`founder`/`admin`) e admins (somente `founder`).
- **Status do perfil:** texto, emoji ou GIF pequeno do Octopy editáveis no perfil e cartão público; scrim do banner usa transição em gradiente.
- **Preferências do Editor (`SandboxCodeEditor`):** `fontSize` (12/13/14/16px) aplicado via `--codit-editor-font-size` + tema dinâmico sem `12.5px` fixo; `tabSize` (2/4) com `Prec.high` no CodeMirror e repassado ao Prettier (`formatCodeWithPrettier`).
- **Mensagens (`/mensagens`, D1–D3):** `MessageComposer` usa botão único `+` com menu acessível (`useDialogA11y`, abre acima da barra); `MessagesWorkspace` usa `.codit-messages-viewport` (`globals.css`) eliminando vão inferior em desktop/mobile/teclado; `MessageThreadPanel` exibe apenas Voz, Vídeo e menu `⋮` (Buscar, Silenciar, Perfil/Membros, Moderar) com alvos `min-h-11` (`44px`) e `z-20`.
- **Prontidão SaaS (`SandboxPreview`, `NotificationPreferencesPanel`, `HeroWorkbench`, `FirstStepsCard`):** execução remota diferencia `service_not_configured` de erros transitórios (com botão *Tentar novamente* e limpeza de resultado anterior); painel de notificações expõe `webPushConfigStatus` (`configured`/`missing_vapid`/`unsupported`) para não simular Web Push ativo sem chave VAPID; Home (`/`) reflete apenas recursos já disponíveis, `HeroWorkbench` implementa navegação por teclado (`ArrowLeft`/`ArrowRight`/`Home`/`End` + `tabpanel`) e `FirstStepsCard` oferece atalho direto à próxima lição.

- **Estúdio (ProjectFileExplorer):** criação/renomeação usa handlers explícitos, sem formulários aninhados; fronteiras error.tsx/global-error.tsx exibem falhas de renderização.
