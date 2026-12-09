# CLAUDE.md — Protocolo de Precisão Cirúrgica & Economia de Tokens (`TCC-Codit`)

Você está operando no repositório **Codit (`v0.1.49`)**: plataforma educacional client-first (Next.js `16.4.6` App Router `output: "export"` + React `19.3.1` + TypeScript `5.9.3` `strict` + Tailwind `4.3.5` + Zod `4.6.7` + Supabase PostgreSQL/RLS/Realtime/Storage/6 Edge Functions + Tauri v2 + Capacitor 8 Android).

> **Diretriz Central:** Cada token deve gerar código correto na primeira tentativa. É **proibido** explorar o repositório às cegas, ler arquivos gigantes inteiros ou despejar logs brutos na janela de contexto.

---

## 1. Fluxo Obrigatório Antes de Qualquer Código (0 Tokens Desperdiçados)

1. **Passo 0 Inegociável — Leia `docs/INDEX.md` primeiro:**
   - Antes de usar `Glob`, `Grep`, `Bash` ou disparar subagentes `Task`/`Explore`, execute `Read("docs/INDEX.md")`.
   - `docs/INDEX.md` já mapeia os domínios de `src/modules/`, as pastas de `src/components/`, as rotas, as Edge Functions, as tabelas e as suítes. Contagens atuais: `npm run docs:stats` (as notas não fixam números).
2. **Navegação Guiada pelo Grafo `docs/`:**
   - A partir da tabela roteadora de `docs/INDEX.md`, abra **apenas** as 1 ou 2 notas relevantes (`docs/STATE.md`, `docs/Arquitetura.md`, `docs/Backend.md`, `docs/Banco-Dados.md`, `docs/Frontend.md`, `docs/Auth-Seguranca.md`, `docs/Capacitor-Android.md`, `docs/Fluxos-Criticos.md`, `docs/DESIGN.md`, `docs/design-system.md`, `docs/call-diagnostics-report.md`).
3. **Leitura Fatiada de Código (`offset` + `limit`):**
   - Para arquivos grandes (`src/lib/supabase/database.types.ts` tem >2.300 linhas; `supabase/functions/send-push/index.ts` tem >1.100 linhas; migrações têm >1.500 linhas), localize primeiro o símbolo com `Grep` pontual no arquivo exato e leia **apenas** a janela necessária (`Read` com `offset` e `limit <= 150`).
   - **Nunca** leia `package-lock.json`, `out/`, `.next/`, `coverage/`, `node_modules/` (exceto `node_modules/next/dist/docs/` quando houver dúvida sobre breaking changes do Next 16) ou migrações SQL antigas inteiras (consulte `docs/Banco-Dados.md`).
4. **Execução Paralela:** Agrupe leituras e edições independentes em um **único turno** de tool calls paralelas para evitar reenvios desnecessários do histórico da conversa.

---

## 2. Uso Obrigatório do `context-mode` (Se Instalado) & Higiene de Terminal

Verifique suas ferramentas MCP disponíveis no início da sessão:

- **SE `mcp__context-mode__*` estiver disponível (`ctx_execute`, `ctx_batch_execute`, `ctx_execute_file`, `ctx_search`, `ctx_index`):**
  - **Obrigatório** rodar `typecheck`, `lint`, `vitest`, `next build`, `playwright`, `git diff` grande e inspeções de arquivos extensos via `ctx_execute` / `ctx_batch_execute` / `ctx_execute_file`, mantendo o stdout bruto isolado no sandbox e retornando ao contexto apenas o resumo/linhas de erro.
  - Use `ctx_batch_execute` para agrupar múltiplos comandos de diagnóstico/validação em uma única chamada.
- **FALLBACK (se `context-mode` NÃO estiver instalado):**
  - Nunca rode a suíte inteira durante iteração: valide apenas o arquivo afetado (`npx vitest run tests/unit/<alvo>.test.ts --reporter=dot`).
  - Filtre saídas longas na própria linha de comando (`npx tsc --noEmit`, `git status -sb`, `git diff --stat`, `git log -n 5 --oneline`). Nunca jogue mais de 40 linhas de log bruto no contexto.

---

## 3. Regras de Edição Cirúrgica & Resposta Enxuta

- **Sempre `Edit`, nunca `Write` para arquivos existentes:** altere somente o bloco exato. Não reformate código vizinho, não adicione comentários óbvios e não crie abstrações especulativas.
- **Zero repetição no chat:** não cole blocos de código que o usuário já vê no diff da ferramenta, não faça introduções prolixas e não explique conceitos básicos. Responda direto com: **causa/decisão**, **arquivos alterados (`caminho:linha`)** e **resultado da validação**.
- **Sincronização do Cérebro (`docs/`):** se criar arquivos novos, mudar rotas, alterar contratos de RPC/Edge Function ou criar migração SQL, atualize de forma concisa apenas a nota correspondente em `docs/` + `docs/STATE.md`.

---

## 4. Invariantes Críticas do Codit (Acertar de Primeira, Sem Retrabalho)

1. **Next.js `16.4.6` Static Export (`output: "export"` → `out/`):**
   - Qualquer componente que use `useSearchParams()` **exige** `<Suspense>` na rota.
   - Em dúvidas sobre APIs do Next 16, consulte `node_modules/next/dist/docs/` antes de codificar.
2. **Sincronização Obrigatória de CSP em 5 Pontos:**
   - Qualquer alteração em diretivas CSP (`script-src`, `worker-src`, `img-src`, `media-src`, `connect-src`) **deve** ser replicada nos 5 arquivos: `next.config.ts`, `vercel.json`, `src-tauri/tauri.conf.json` (preservando `"dangerousDisableAssetCspModification": ["script-src", "style-src"]`), `android/app/src/main/java/com/codit/app/MainActivity.java` e `scripts/serve-static-out.mjs`.
3. **Banco, RLS & GUC Guards (`docs/Banco-Dados.md`):**
   - 100% das tabelas usam RLS + guarda client-side `assertSessionMatchesUserId()` (`src/lib/supabase/session-guard.ts`).
   - **Proibido `UPDATE` direto** em colunas protegidas de `public.profiles` (`role`, `email`, `xp_total`, `current_streak`, `badges`, `discord_badges`, `terms_accepted_at`, `privacy_version`, `avatar_path`, `banner_path`, `background_*`, `profile_font`, `nameplate_*`) — o trigger `prevent_profile_role_escalation` bloqueia; use exclusivamente as RPCs `SECURITY DEFINER` (`codit.profile_rpc = '1'`).
   - **Proibido `UPDATE` direto** em `public.chat_conversation_members` (`codit.chat_rpc = '1'`).
   - Papel `founder` é único e imutável (garantido no banco; o cliente só lê `profiles.role`, sem e-mail no bundle).
   - Migrações em `supabase/migrations/` são append-only; qualquer nova coluna/RPC exige atualizar `src/lib/supabase/database.types.ts`.
4. **Canais Realtime Sempre Privados:**
   - Toda instância `.channel(topic, { config: { private: true } })` exige `private: true` (`codit:conv:*`, `codit:call:*`, `codit:user-inbox:*`, `codit:notifications:*`, `codit:collab:*`).
5. **Segurança & Execução Isolada:**
   - Segredos (`SUPABASE_SERVICE_ROLE_KEY`, chaves IA, Firebase, VAPID privada, TURN, Judge0/Piston) ficam **somente** em Supabase Secrets — **jamais** em `NEXT_PUBLIC_*`.
   - Código de alunos roda exclusivamente em `<iframe sandbox="allow-scripts">` (sem `allow-same-origin`), Pyodide Worker em `iframe` opaco, `sql.js` WASM Worker ou Edge Function `code-runner`.
6. **UI `Warm Technical Craft`, A11y & i18n (`docs/DESIGN.md`, `docs/design-system.md`):**
   - Zero cores hardcoded (`bg-zinc-*`, `text-purple-*`) — use sempre tokens CSS `var(--bg-canvas|surface|elevated|code)`, `var(--text-primary|secondary|muted)`, `var(--border-subtle|strong)`, `var(--accent-primary)`.
   - Zero `<form>` aninhado (use handlers explícitos de teclado/clique); zero `eyebrows` ALL-CAPS; zero setas `→` em botões; máx. 2 CTAs por seção; todo modal/drawer/menu usa `useDialogA11y`.
   - Se adicionar chave em `src/modules/i18n/dictionaries/pt-br.ts`, adicione também em `en.ts`.
   - Código/identificadores/SQL em **inglês**; copy de UI/erros ao usuário e documentação em **português (`pt-BR`)**.
7. **Git & Worktrees:** Nunca execute `git checkout master` em worktrees secundários; use **Conventional Commits** (`feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`).

---

## 5. Modos Rápidos (Prefixos de Prompt & Slash Commands em `.claude/commands/`)

- **`/plan`**: Leia `docs/INDEX.md` + notas afetadas e responda **apenas** com diagnóstico/causa raiz + lista exata de arquivos + checklist curto. **Zero código.**
- **`/surgical`**: Edite estritamente as linhas necessárias para resolver o pedido. Zero refatoração lateral.
- **`/fix`**: Inspecione o erro (via `context-mode` se disponível), declare a causa raiz em 1 frase e aplique o menor patch definitivo.
- **`/verify`**: Rode `typecheck` + apenas a suíte de teste do módulo alterado (via `context-mode` se disponível) e retorne `PASS` ou as linhas exatas da falha.
- **`/simplify`**: Remova código morto, imports inúteis e duplicação apenas no trecho recém-tocado, preservando 100% do comportamento.
- **`/sync`**: Atualize `docs/STATE.md` e a nota correspondente em `docs/` em no máximo 5 linhas objetivas.
- **`/handoff`**: Resuma em bullets curtos: entregas concluídas, arquivos modificados, validações rodadas e próximo passo exato para nova sessão limpa (`/clear`).
- **`/grill-me`**: Aponte falhas lógicas, brechas de RLS/CSP ou casos de borda e faça perguntas diretas antes de escrever qualquer código.
