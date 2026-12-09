# Auditoria Codit v0.1.47 — Backlog de Correções

> Gerado em 2026-12-08 na branch `fix/audit-v0.1.47`, com o trabalho do GitHub/portfólio ainda sem commit.
> **Uso:** reenviar este arquivo pedindo "corrija os itens da auditoria". Cada item tem ID, severidade, evidência e critério de aceite. Corrigir na ordem da seção 0, salvo pedido diferente.
>
> **Severidade:** **P0** quebra o uso ou expõe dados. **P1** atrito grave ou risco real. **P2** qualidade e consistência. **P3** acabamento.

---

## 0. Ordem recomendada de execução

1. **UX-01** (editor invisível), **UX-02** (recuperar senha) e **UX-03** (instruções de SQL mostradas ao usuário). São P0 de uso real.
2. **SEC-01** (ponte do desktop), **SEC-02** (`unsafe-inline`) e **SEC-03** (permissão do GitHub).
3. **GIT-01** (commitar o trabalho pendente numa branch de feature).
4. **UX-04** a **UX-12** (P1 de UX), **A11Y-01** (contraste do botão principal) e **I18N-01**.
5. **TEST-01** (`learning-service`) e **CONT-01** (conteúdo).
6. Os demais P2 e P3.

---

## 1. Notas

### 1.1 Auditoria técnica (1ª passada, pelo código)

| Categoria | Nota |
|---|---|
| Privacidade / LGPD | 80 |
| Banco de dados & backend | 78 |
| Segurança | 72 |
| Multiplataforma & distribuição | 70 |
| Acessibilidade | 68 → **revisada para 55** após o axe na 2ª passada |
| Processo, CI & Git | 64 |
| UX/UI | 63 → **revisada para 42** após o uso real |
| Testes | 62 |
| Arquitetura | 60 |
| Performance | 58 → **revisada para 50** (cerca de 1,4 MB de JS em toda rota) |
| Documentação | 55 |
| Conteúdo educacional | 50 → **revisada para 45** (61 lições publicadas visíveis) |
| Foco de produto | 45 |
| Internacionalização | 35 |
| **Geral** | **61 → 56 após o uso real** |

Linha de base verificada: `tsc` sem erros, ESLint sem avisos, 623/623 testes Vitest passando, `npm audit` sem vulnerabilidades.

### 1.2 Avaliação de uso real (2ª passada, app rodando)

**Método:**
- `npm run build` recente, servido com `scripts/serve-static-out.mjs`, apontando para o Supabase de produção.
- Playwright em desktop (1440×900) e celular (390×844), axe-core 4 em cada tela e o detector Impeccable sobre `src/`.
- Telas avaliadas: `/`, `/auth`, `/trilhas` (abas Caminho, Praticar e Progresso), `/trilhas/licao`, `/projetos`, `/comunidade`, `/privacidade`, `/certificado`, `/offline` e 404.
- Testes de interação: paleta `Ctrl+K`, atalhos `?`, executar os testes da lição.
- Problemas confirmados também em **produção** (`codit-omega.vercel.app`): UX-01.

> ⚠️ **Passada parcial.** Sem login: não deu para avaliar o estúdio logado, mensagens/chamadas, conta/configurações, comunidade logada, turmas, admin, perfil público e o tutor Octopy em uso. Ver a seção 7.
> ⚠️ **Contexto único:** a avaliação de design e as evidências automáticas foram feitas na mesma sessão, sem sub-agentes isolados.

**Heurísticas de Nielsen (0 a 4):**

| # | Heurística | Nota | Motivo principal |
|---|---|---|---|
| 1 | Visibilidade do estado do sistema | 2 | O resultado dos testes ("Esperado/Recebido") é bom, mas o editor aparece vazio e há poucos estados de carregamento |
| 2 | Correspondência com o mundo real | 1 | Jargão em todo lugar: "Sandbox isolado", "Pyodide WASM", "stdout", "RLS", "amizades bilaterais", rotas como `/conta#security` |
| 3 | Controle e liberdade do usuário | 2 | Há "Restaurar inicial" e Esc, mas **não existe recuperação de senha** |
| 4 | Consistência e padrões | 1 | Nomes diferentes no desktop e no celular; fonte mono em botões; 3 caminhos para criar conta |
| 5 | Prevenção de erros | 2 | Telas que exigem login não avisam antes do clique |
| 6 | Reconhecer em vez de lembrar | 2 | A paleta não encontra trilhas nem lições; nomes de trilhas cortados |
| 7 | Flexibilidade e eficiência | 3 | Paleta e atalhos bem feitos |
| 8 | Estética e minimalismo | 2 | Landing com lista de features, roadmap todo concluído e caixas pretas vazias |
| 9 | Recuperação de erros | 1 | Instruções de SQL para o desenvolvedor aparecem para o usuário; erro em dobro |
| 10 | Ajuda e documentação | 2 | O tutor exige login; a ajuda de atalhos é boa |
| | **Total** | **18/40** | **Fraco** |

**Pessoas que abandonariam:**
- **Iniciante de 15 anos, no celular, sistema no modo claro.** Landing → "Abrir estúdio" → parede de login. Volta, entra em Trilhas → Lição 1 → **o editor aparece como uma caixa preta vazia**. Clica em "Executar testes" → 3 testes falham com `Recebido: ""`. Desiste.
- **Professor que avalia o Codit para a turma.** A landing não fala de turmas. Em `/trilhas` há um link solto, "Turmas", no canto. Na Comunidade aparece "Execute o arquivo supabase/migrations/... no SQL Editor". Conclui que o produto não está pronto.
- **Usuário avançado.** `Ctrl+K` e digita "python": "Nenhum resultado". A paleta só navega por rotas.
- **Pessoa com baixa visão.** O botão principal (laranja com texto branco) e as legendas de 11px da barra inferior falham em contraste AA.
- **Quem escolhe English (beta).** A landing e boa parte das telas continuam em português.

---

## 2. Backlog de UX (uso real)

### UX-01 · P0 · O editor de código fica invisível no tema claro (também em produção)
- **Evidência:**
  - `src/components/learning/lesson-workbench.tsx:827-840`: o `<textarea>` usa `text-[var(--text-primary)]` sobre uma área `bg-[var(--bg-code)]`.
  - No tema claro, `--text-primary` vale `rgb(20,21,24)`, quase preto, e `--bg-code` também é escuro (`globals.css:9`).
  - O código inicial **existe** no DOM (`function saudar(nome) {…`), mas não aparece.
  - A mesma causa apaga o hero da landing (`src/components/home/hero-workbench.tsx:148-159`), a "Assinatura da função" da lição e a miniatura "Estúdio & Sandbox" da landing.
- **Causa:** `globals.css:682` define a classe `.codit-code-surface`, que redefine `--text-*` para cores claras, mas cerca de **20 componentes** usam `bg-code` sem essa classe:
  - `sandbox-preview.tsx` (10 ocorrências);
  - `lesson-workbench.tsx`, `hero-workbench.tsx`, `project-studio-editor-pane.tsx`, `sandbox-code-editor.tsx` (3 cada);
  - `trace-stepper.tsx`, `global-call-overlay.tsx`, `auth-header-controls.tsx`, `projects-showcase-panel.tsx` (2 cada);
  - `quick-practice-modal.tsx`, `attempt-replay-dialog.tsx`, `lesson-markdown.tsx`, `classroom-live-board.tsx`, `community-hub.tsx`, `project-viewer-modal.tsx`, `public-profile-view.tsx`, `linked-text.tsx`, `call-stage-panel.tsx`, `terminal-view.tsx`, `project-studio-versions-drawer.tsx`, `octopy-badge.tsx` (1 cada).
- **Correção:**
  1. Criar a utilidade `codit-code-surface` (ou um token `--text-on-code`) e aplicá-la a **toda** superfície `bg-code`.
  2. Criar a regra: "`bg-code` sem `codit-code-surface` é proibido". Pode ser um teste unitário que percorre `src/components`, no mesmo estilo de `messaging-ui-layout.test.ts`.
  3. Conferir nos 6 temas (`data-ui-theme`), claro e escuro.
- **Aceite:** em tema claro e escuro, o código inicial da Lição 1 e o hero da landing ficam legíveis, com contraste ≥ 4.5:1 confirmado pelo axe.

### UX-02 · P0 · Não existe fluxo de "Esqueci minha senha"
- **Evidência:** a chave `auth.forgotPassword` existe em `pt-br.ts:143` e `en.ts:145`, mas **nenhuma** chamada a `resetPasswordForEmail` existe em `src/`. A tela `/auth` não tem o link.
- **Correção:**
  1. Link "Esqueci minha senha" abaixo do campo de senha.
  2. Tela para pedir o e-mail, chamando `supabase.auth.resetPasswordForEmail` com `redirectTo` para uma rota de redefinição. Lembrar do `<Suspense>` se a rota usar `useSearchParams`.
  3. Tela de nova senha com `updateUser({ password })`.
  4. Tratar o `type=recovery`, que já aparece em `native-oauth.ts:104`, também no Android e no Tauri.
- **Aceite:** um teste E2E cobre pedir o link → abrir a rota → definir a nova senha → entrar.

### UX-03 · P0 · Instruções de SQL para desenvolvedor aparecem para o usuário
- **Evidência:**
  - Em `/comunidade`, para visitante, aparece: *"Permissão de acesso às tabelas pendente no Supabase (código 42501). Execute o arquivo `supabase/migrations/20261123000003_…sql` no SQL Editor…"*.
  - O mesmo padrão está em `community-hub.tsx:707,736`, `friendships-drawer.tsx:446,464`, `public-profile-view.tsx:439,463`, `messages-workspace.tsx:1100` e `tracks-overview.tsx:467`.
  - No celular, o nome longo do arquivo **estoura a largura** (screenshot com 558px numa tela de 390px). Também aparece **um toast e um aviso inline ao mesmo tempo** ("Não foi possível concluir a operação"), e o toast cobre o cabeçalho.
- **Causa:** o visitante não tem permissão de leitura nas tabelas sociais (42501), e a interface trata isso como "migração pendente".
- **Correção:**
  1. Para visitante, em vez de consultar e falhar, mostrar um estado próprio: "Entre para ver a Comunidade" com uma prévia. Outra opção é liberar leitura pública dos projetos públicos via RLS/`GRANT` para `anon`; decidir com o produto.
  2. Remover das telas **todas** as instruções de migração. Mandar o detalhe para o `logger` e mostrar ao usuário uma mensagem humana com um código curto.
  3. Mostrar uma fonte de erro só (toast **ou** inline).
- **Aceite:** nenhuma string com "SQL Editor", "migrations/" ou "código 42501" chega ao DOM. Na Comunidade, o visitante vê uma tela útil.

### UX-04 · P1 · A landing manda o visitante para uma parede de login
- **Evidência:** o CTA principal "Abrir estúdio" (`src/app/page.tsx:~90`) leva a `/projetos`, que exige conta. O secundário, "Explorar trilhas", leva ao que **funciona sem conta**.
- **Correção:** inverter. CTA principal: "Começar a primeira lição", indo direto para a Lição 1, sem cadastro. Secundário: "Criar conta grátis". O estúdio vira terceiro nível.
- **Aceite:** do primeiro clique na landing até escrever código, sem login, são no máximo 2 cliques.

### UX-05 · P1 · O texto da landing é jargão e lista de features; a página não diz para quem é
- **Evidência:**
  - Hero: "Estúdio multi-arquivo com Sandbox isolado… comunidade por `@usuário` e salas de voz em grupo".
  - `@usuário` aparece 4 vezes; há metadados como "Pyodide WASM", "stdout", "15 linguagens".
  - A seção "Evolução da plataforma" tem 3 itens, todos "Disponível". Roadmap sem nada por fazer não informa nada.
  - O título do site é "Programação, IA e **Carreira Tech**", outro posicionamento. O rodapé diz "rede de estudos e mensagens em grupo".
  - Não há público-alvo, prova social, captura do produto real, explicação do tutor socrático nem seção para professores.
- **Correção:** reescrever em torno de **uma** promessa (ver PROD-01):
  1. Hero com um benefício e o público ("Aprenda a programar resolvendo desafios reais, com um tutor que te faz pensar").
  2. Demonstração funcionando: um mini-desafio real e jogável, já que o hero hoje é um editor vazio.
  3. Bloco "Como funciona" em 3 passos.
  4. Bloco para professores (Turmas).
  5. Remover o roadmap.
  6. Alinhar o `<title>` e o rodapé.
- **Aceite:** um leigo explica o que é o Codit depois de 5 segundos olhando a primeira dobra.

### UX-06 · P1 · O editor da lição é um `<textarea>` simples
- **Evidência:** `lesson-workbench.tsx:827`. Não tem realce de sintaxe, números de linha, indentação automática nem fechamento de `()`/`{}`. **Tab tira o foco** em vez de indentar. O CodeMirror já está no projeto (`sandbox-code-editor.tsx`), mas a lição não usa.
- **Correção:** usar na lição o mesmo editor do estúdio, numa versão leve e com lazy load. No celular, adicionar uma barra de símbolos acima do teclado (`{ } ( ) ; = " ' <`).
- **Aceite:** Tab indenta, há realce e números de linha, e o editor funciona com o teclado virtual.

### UX-07 · P1 · Ordem da lição no celular
- **Evidência:** no celular a ordem é Objetivo → Assinatura → Regras → 3 casos de teste → tutor → **editor no fim**, com cerca de 1.200px de rolagem até o código. Depois de "Executar testes", o resultado aparece **acima**, fora da tela.
- **Correção:** no celular, separar "Enunciado | Código | Testes" em abas ou num segmentado fixo. Depois de executar, rolar até o resultado ou mostrar um resumo fixo ("1/3 passaram").
- **Aceite:** no celular, o código fica a no máximo 1 toque e o resultado aparece sem rolagem manual.

### UX-08 · P1 · A paleta `Ctrl+K` não encontra conteúdo
- **Evidência:** digitar "python" dá "Nenhum resultado". A paleta só lista rotas e mostra caminhos técnicos (`/conta#security`, `/trilhas`) como dica. "Configurações" aparece para visitante.
- **Correção:** indexar trilhas, lições (título + slug) e projetos do usuário. Trocar os caminhos por ícones ou atalhos. Esconder do visitante as ações que exigem login.
- **Aceite:** "python" mostra as trilhas de Python e as lições correspondentes.

### UX-09 · P1 · Os nomes da navegação mudam entre desktop e celular
- **Evidência:** desktop: Projetos / Comunidade / Mensagens. Celular: **Estúdio / Feed / Chat** (`src/lib/navigation.ts:67,120,130`; `pt-br.ts:33,36`).
- **Correção:** usar o mesmo nome em todo lugar ("Projetos", "Comunidade", "Mensagens"). Se o rótulo curto for necessário, que seja uma abreviação do mesmo nome.
- **Aceite:** cada destino tem um único nome em todas as superfícies.

### UX-10 · P1 · Visitante vê áreas que não pode usar
- **Evidência:** a barra lateral do visitante mostra Mensagens e Amigos. A paleta mostra Configurações e Abrir amizades. Comunidade tem "Publicar projeto" e um vazio com "Abrir meus projetos". As abas Praticar e Progresso aparecem **vazias**, só com o banner.
- **Correção:** para visitante, ou esconder, ou mostrar uma prévia com cadeado e o motivo ("Entre para conversar com colegas"). Praticar e Progresso devem mostrar um exemplo do que existe.
- **Aceite:** nenhuma tela de visitante fica vazia ou termina em erro.

### UX-11 · P1 · O "Caminho" das trilhas não comunica progressão
- **Evidência:**
  - O zigue-zague estilo Duolingo ocupa 2.240px para 12 lições, todas marcadas "Disponível", ou seja, sem bloqueio nem sequência visível.
  - O mesmo ícone `<>` serve para todas as lições.
  - "Iniciar trilha" aparece duas vezes (botão do banner e balão no nó).
  - Os chips de trilha cortam os nomes ("Fundamentos de JavaSc…", "Python na Prática com Py…").
  - Existem duas trilhas de Python: "Fundamentos de Python" com **4** lições e "Python na Prática" com 12. A divisão confunde.
  - "Turmas" é um link solto no canto superior direito.
- **Correção:**
  1. Lista compacta com estado (feita / atual / próxima / bloqueada) e o desenho só para o trecho atual. Outra opção é manter o zigue-zague com o espaçamento cortado pela metade.
  2. Ícones por tipo de exercício.
  3. Um CTA só.
  4. Seletor de trilha com o nome completo (lista ou select no celular).
  5. Juntar ou explicar as trilhas de Python.
  6. Levar "Turmas" para a navegação principal, com contexto.
- **Aceite:** a trilha inteira cabe em até cerca de 1,5 tela no desktop, e o estado de cada lição é claro sem ler texto.

### UX-12 · P1 · Tela de login poluída
- **Evidência:** o seletor de idioma ("Automático / Português / English (beta)") fica dentro do cartão de login. Há **3** caminhos para criar conta (segmentado, link no rodapé e botão na lateral), e o cabeçalho mobile mostra "Entrar" na própria tela de login. A coluna de venda fala de chat e "amizades bilaterais", não de aprender. "Que bom ter você de volta" é genérico para quem chega pela primeira vez.
- **Correção:** idioma vai para o rodapé ou para o menu de aparência. Um único caminho para criar conta (o segmentado). Esconder "Entrar" e "Criar conta" do cabeçalho e da lateral quando a rota é `/auth`. Texto de venda focado no aprendizado. Título diferente para cada modo.
- **Aceite:** em `/auth` há no máximo 2 CTAs de mesma hierarquia visíveis.

### UX-13 · P2 · Fonte monoespaçada usada como enfeite
- **Evidência:** botões e controles em mono: "Buscar @", "Atualizar", "Todos / Somente amigos", os selects da Comunidade, "Próxima lição", "Restaurar inicial", "Executar testes", "Aguardando". Também os metadados da landing.
- **Correção:** mono só para código, identificadores e números tabulares. Botões e rótulos na fonte da interface. Trocar "Buscar @" por "Buscar".

### UX-14 · P2 · Política de privacidade incompleta para a LGPD e cheia de jargão
- **Evidência (`/privacidade`):**
  - O título promete "Termos de Uso", mas não há termos.
  - A seção "Assistente de IA" não tem número, entre a 2 e a 3.
  - Cita "Row-Level Security (RLS)" para leigos.
  - O botão diz "Gerenciar meus dados em /conta", mostrando a rota.
  - O título da aba repete "· Codit | Codit".
- **Falta:**
  - identificação do controlador e do encarregado, com contato;
  - bases legais por finalidade;
  - prazos de retenção;
  - lista de operadores (Supabase, Vercel, Google/Firebase, Giphy/Tenor, provedores de IA) e transferência internacional;
  - armazenamento local (`localStorage`, cache do service worker);
  - **tratamento de dados de crianças e adolescentes (LGPD art. 14)**, essencial para uma plataforma educacional;
  - canal para exercer direitos sem login.
- **Correção:** separar Privacidade e Termos e completar os itens acima. Revisão jurídica recomendada.

### UX-15 · P2 · Página 404 e títulos
- **Evidência:** o texto da 404 diz "…ou ainda não foi publicado **nesta etapa do Codit**", que soa como produto inacabado. O `<title>` da 404 é o título geral do site. Não há links úteis (Trilhas, busca).
- **Correção:** texto direto, `title` "Página não encontrada | Codit" e 2 a 3 destinos úteis.

### UX-16 · P2 · Página de verificar certificado vazia demais
- **Evidência:** `/certificado` tem só o campo de código. Não diz onde o aluno encontra o código nem mostra exemplo de resultado.
- **Correção:** texto curto de ajuda, aceitar o código pela URL (`?codigo=`, link compartilhável) e mostrar uma prévia do certificado verificado.

### UX-17 · P2 · Estados de carregamento e vazio
- **Evidência (código):** só 8 componentes têm skeleton e 6 têm tela de vazio, num total de 141. O vazio da Comunidade só sugere "Abrir meus projetos".
- **Correção:** criar os componentes `<EmptyState>` e `<Skeleton>` e aplicá-los em Comunidade, Projetos, Mensagens, Turmas e Progresso.

### UX-18 · P3 · Achados do detector Impeccable
- `src/app/globals.css:1159` e `:1199`: easing com quique ou elástico. Trocar por ease-out exponencial.
- `src/app/globals.css:495`: fundo decorativo de grade em linhas. Remover ou restringir a superfícies de canvas.
- `src/modules/profiles/profile-themes.ts:259`: gradiente roxo/ciano, típico de interface gerada. Revisar o tema.

### UX-19 · P3 · O servidor local de E2E não serve os prefetches RSC
- **Evidência:** em toda página local há 404 em `/<rota>/__next.<rota>.__PAGE__.txt`. Em produção a Vercel serve (200). O arquivo existe como `out/<rota>/__next.<rota>/__PAGE__.txt`.
- **Correção:** em `scripts/serve-static-out.mjs`, mapear `__next.<segmentos>.__PAGE__.txt` → `__next.<segmentos>/__PAGE__.txt`, para o E2E reproduzir a produção.

---

## 3. Acessibilidade (axe-core, telas públicas)

### A11Y-01 · P1 · Contraste do botão principal e do texto secundário
- **Evidência:** `color-contrast` grave em **todas** as telas: de 4 a 30 nós por tela, 28 em `/trilhas` e 30 no `/trilhas` mobile. Principais:
  - texto branco sobre `--accent-primary` laranja (botões principais);
  - placeholder e `kbd` da busca na lateral (`bg-elevated/60`);
  - legendas de 11px da barra inferior no celular;
  - código inline no Markdown da lição.
- **Correção:**
  1. Escurecer `--accent-primary` no tema claro, ou usar texto escuro no botão, até chegar a ≥ 4.5:1.
  2. Subir as legendas da barra inferior para 12px ou mais, com contraste adequado.
  3. Revisar `--text-muted` sobre `bg-elevated`.
- **Aceite:** zero `color-contrast` no axe nas rotas públicas, nos 6 temas.

### A11Y-02 · P2 · Outros achados do axe
- `label-content-name-mismatch` no botão de busca da lateral: o `aria-label` não contém o texto visível "Buscar… Ctrl+K".
- `heading-order` na Comunidade: há `h3` sem `h2` antes.
- `scrollable-region-focusable` no `<pre>` do hero mobile: falta `tabIndex=0` e um rótulo.
- Alvos de toque menores que 24px em `/auth` e `/privacidade`.
- 9 `<div>`/`<span>` com `onClick` no código (levantado na 1ª passada).
- **Correção:** corrigir cada item e adicionar `axe-core` (já instalado em `node_modules`) às 6 suítes Playwright, falhando o teste com violações graves ou críticas.

---

## 4. Segurança, privacidade e backend (1ª passada)

### SEC-01 · P0 · No desktop, a janela que mostra conteúdo de terceiros também controla terminal e agentes
- **Evidência:**
  - `src-tauri/src/bridge.rs:314` (`bridge_terminal_open/_write`) e `:536` (`bridge_agent_send`) são expostos pelo `generate_handler!` em `src-tauri/src/lib.rs:56`.
  - `capabilities/default.json` não restringe comandos próprios.
  - A janela `main` mostra chat, comunidade e perfis de outras pessoas, com `script-src 'unsafe-inline'`.
  - A pasta autorizada e a exigência de janela principal (`ensure_main`) ajudam, mas não bastam: um XSS depois que a pessoa autorizou uma pasta vira execução de código local.
- **Correção:** usar `tauri_build::Attributes::app_manifest` para declarar os comandos. Criar uma capability própria para eles, presa a uma janela de ferramentas que nunca mostra conteúdo de terceiros. Avaliar o Isolation Pattern do Tauri.

### SEC-02 · P1 · `script-src 'unsafe-inline'` no app principal
- **Evidência:** `next.config.ts:8`, `vercel.json`, `src-tauri/tauri.conf.json:27` (e Android e `serve-static-out.mjs`). O motivo é que o `srcdoc` do sandbox herda a CSP da página.
- **Correção:** servir o sandbox em outra origem (por exemplo `sandbox.<domínio>`) e tirar `'unsafe-inline'` do app. Remover `cdn.jsdelivr.net/pyodide`, que sobrou depois do commit `2f0237b`, ou mantê-lo só no build não-web, conforme `copy-pyodide.mjs`. Gerar a CSP a partir de uma fonte única (ver PLAT-01).

### SEC-03 · P1 · Permissão do GitHub excessiva
- **Evidência:** `supabase/functions/github-bridge/index.ts:26`, `OAUTH_SCOPES = "repo read:user"`, que dá leitura e escrita em **todos** os repositórios privados.
- **Correção:** trocar por um GitHub App com instalação por repositório (permissão Contents: read/write) ou, no mínimo, `public_repo`, com opção explícita para repositórios privados.

### PRIV-01 · P2 · Detecção de jogo pela lista de processos
- **Evidência:** `src-tauri/src/activity.rs:59` (`tasklist`). É opcional (`activity.ts:36`), mas difícil de justificar num app educacional.
- **Correção:** remover ou deixar só o preenchimento manual.

### PRIV-02 · P2 · Telemetria de erros ligada por padrão
- **Correção:** perguntar antes de ligar e registrar a decisão no consentimento.

### DB-01 · P2 · `database.types.ts` mantido à mão
- **Correção:** `supabase gen types typescript` num script, com o CI falhando se o arquivo divergir.

### DB-02 · P2 · Conteúdo das lições dentro das migrações
- **Evidência:** `20261207000009_seed_sql_track.sql`, `20261211000001_seed_content_expansion.sql` e outros.
- **Correção:** lições em arquivos versionados (JSON/MD) em `content/`, mais um script idempotente de seed ou upsert. As migrações ficam só para schema.

---

## 5. Arquitetura, testes, processo e docs (1ª passada)

### ARQ-01 · P2 · Arquivos gigantes
- **Evidência:** 10 arquivos com mais de 1.000 linhas:
  - `project-studio-modal.tsx`: 1.828;
  - `messages-workspace.tsx`: 1.550;
  - `message-thread-panel.tsx`: 1.528;
  - `voice-call-manager.ts`: 1.453;
  - `sandbox-preview.tsx`: 1.333;
  - `auth-screen.tsx`: 1.191;
  - `community-hub.tsx`: 1.166;
  - `projects-workspace.tsx`: 1.105;
  - `public-profile-view.tsx`: 1.059;
  - `sandbox-project-service.ts`: 1.028.
- **Correção:** ESLint `max-lines: 400` (aviso). Quebrar o estúdio e as mensagens primeiro.

### ARQ-02 · P2 · `exhaustive-deps` desligado em 4 lugares
- `classrooms-workspace.tsx:164`, `global-call-overlay.tsx:85`, `voice-note-recorder.tsx:153`, `use-project-collaboration.ts:212`. Revisar cada um e corrigir as dependências.

### TEST-01 · P1 · Cobertura baixa justamente no núcleo
- **Evidência:**
  - `learning-service.ts`: **28%**;
  - `use-notification-prefs.ts`: 0%;
  - `webrtc-media.ts`: 38%;
  - `messaging-service.ts`: 42%;
  - `voice-call-manager.ts`: 50%;
  - total: 54% das linhas e 48% dos branches, com limite mínimo de 52/44 (`vitest.config.ts:18`).
  - `src/components` fica fora da medição.
- **Correção:** `learning-service` acima de 85%. Incluir `src/components` com Testing Library nos fluxos críticos (lição, auth, composer). Subir o limite em 5 pontos por versão. Adicionar E2E de recuperação de senha (UX-02) e do editor visível (UX-01).

### GIT-01 · P1 · Trabalho sem commit numa branch de correção
- **Evidência:** 40 arquivos sem commit em `fix/audit-v0.1.47`. São uma feature inteira: GitHub, portfólio, wallpaper, 2 migrações e a Edge Function `github-bridge`.
- **Correção:** criar `feat/github-integration` com esse trabalho e commits atômicos. Adicionar `.gitattributes` (`* text=auto eol=lf`) e uma `LICENSE`. Limpar a raiz (`codit-voz-correcoes.patch`, `tmp/`, `output/`).

### DOC-01 · P2 · Contagens divergentes entre documentos

| Fonte | Tabelas | Edge Functions | Suítes | Migrações | Rotas | Lições |
|---|---|---|---|---|---|---|
| CLAUDE.md | 58 | 6 | 109 | — | 17 | — |
| INDEX.md | 62 | 7 | 110 | 75 | 16 | — |
| STATE.md | — | — | 109 | 73 | — | **16** |
| Real | — | 7 | 112 | 75 | 17 `page.tsx` | 61 visíveis em `/trilhas` |

- **Correção:** tirar as contagens fixas ou gerá-las por script. Criar `docs/ONBOARDING.md` para pessoas.

### PLAT-01 · P2 · CSP copiada à mão em 5 arquivos
- **Correção:** criar `csp.config.mjs` como fonte única, gerar os 5 arquivos a partir dele e ter um teste que falhe se divergirem.

### PERF-01 · P2 · Muito JavaScript em toda rota
- **Evidência (medida):** cerca de **1,39 a 1,49 MB** de JS carregados em toda rota, inclusive na 404 e em `/privacidade`. A lição carrega **1,94 MB**. Os números vêm do servidor local, sem compressão. O build tem 7 chunks acima de 200 KB.
- **Correção:** `npm run analyze`, carregar com `dynamic()` CodeMirror, Yjs, WebRTC, chamadas e as camadas globais (overlay de chamadas, inbox realtime) só para quem está logado. Meta: menos de 300 KB comprimidos na landing e na 404.

### I18N-01 · P1 · Inglês pela metade
- **Evidência:** só 41 de 141 componentes usam i18n. A landing (`src/app/page.tsx`) está toda em português fixo, assim como `projects-workspace`, `admin-lessons-tab`, `community-hub`, `notifications-bell-menu`, `call-stage-panel` e outros. As mensagens das Edge Functions estão em português (`code-runner/index.ts:208`).
- **Correção:** completar o inglês, com uma regra de lint contra texto literal em JSX, ou esconder o "English (beta)" até terminar. As Edge Functions devolvem só códigos de erro e o cliente traduz.

### CONT-01 · P1 · Pouco conteúdo
- **Evidência (`/trilhas`):** 7 trilhas com 61 lições visíveis: JS 12, Python 4 + 12, TS 9, SQL 9, HTML/CSS 7, Algoritmos 8. `STATE.md` ainda diz "16 lições".
- **Correção:** congelar features novas e chegar a pelo menos 30 lições por trilha principal, com projeto de fim de módulo. Escrever o objetivo pedagógico de cada lição e medir a taxa de erro por caso de teste.

### PROD-01 · P1 · Foco do produto
- Escolher **uma** tese, por exemplo: "aprendizado prático com tutor socrático e revisão espaçada". Esconder atrás de flags o que não serve a ela: presença de jogo, nameplates, wallpapers de chat, sidecar de agentes e terminal. A landing (UX-05), a navegação e o roadmap passam a refletir essa tese.

---

## 6. O que está bom (preservar)

- O resultado dos testes na lição é claro ("Esperado / Recebido", aprovado ou falhou por caso, "Ver passo a passo").
- Paleta `Ctrl+K` e ajuda de atalhos `?` bem feitas, fechando com Esc, com foco correto e fundo desfocado.
- As páginas offline e 404 são consistentes e usam o mascote com moderação.
- O banner "Entre para salvar XP" deixa claro que dá para usar sem conta.
- O mascote Octopy é uma identidade própria e reconhecível.
- Não há rolagem horizontal nas telas medidas, com exceção do erro de SQL (UX-03).
- Base técnica: TypeScript `strict` limpo, RLS em tudo, teste de RLS contra Postgres real, CI com actions fixadas por SHA.

---

## 7. Pendente: 3ª passada logada

Não avaliado por falta de sessão: estúdio de projetos (criar, editar, executar, versões, GitHub), mensagens/chamadas/notas de voz, `/conta` e configurações (voz, acessibilidade, privacidade, portfólio), comunidade logada e perfil público, turmas, admin, tutor Octopy e o fluxo de cadastro e consentimento.

**Como completar:**
1. `npm run build` e `E2E_PORT=3000 node scripts/serve-static-out.mjs`.
2. Fazer login em `http://127.0.0.1:3000/auth` numa janela controlada pelo Playwright. O script usado nesta passada salva o `storageState`.
3. Capturar as rotas logadas em 1440×900 e 390×844 com axe e acrescentar os achados aqui como `UX-2x`.
