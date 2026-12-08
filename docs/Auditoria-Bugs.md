# Codit — Auditoria de Bugs (`v0.1.45`, 2026-12-08)

Levantamento feito depois do release `v0.1.45`. As correções estão na seção "Status das correções", no fim do documento.
Fontes: relato do fundador (com captura do Android), varredura automática de estouro horizontal em 360 e 390 px (Playwright), capturas das páginas públicas, consultas só de leitura no banco de produção e leitura do código.

Limite: as telas que exigem login (chat, admin, discussão da lição) não foram abertas no navegador. Os itens dessas telas vêm do código e da captura enviada.

## Prioridade 1: quebra para todo mundo

### B1. Toast de erro `42501` para qualquer visitante deslogado
- **Sintoma:** em todas as páginas, quem não está logado vê "Não foi possível concluir a operação. Permissão de tabela ausente no banco (código 42501)…".
- **Causa (confirmada no banco):** a policy `app_announcements_select_live` (migração `20261211000002`) vale para `anon` e chama `public.is_staff()`. O papel `anon` não tem `EXECUTE` em `is_staff()` (`has_function_privilege` = `false`), então a consulta inteira falha.
- **Agravante:** `toServiceError` em `src/modules/roadmap/roadmap-service.ts` cai em `mapSupabaseDatabaseError`, que dispara toast. Uma busca em segundo plano (a faixa de avisos) não deveria mostrar erro.
- **É o pop-up que aparece logo depois de baixar e abrir o app** (relato do fundador). Quem acabou de instalar ainda não fez login, então cai exatamente nesse caso. O texto do toast fala em migração porque o mapeamento genérico do erro `42501` sugere "Execute a migração `20261123000003_fix_grants_rls_and_username_cooldown.sql` no SQL Editor", o que confunde o usuário final.
- **Origem:** regressão do `v0.1.45` (não existia antes da migração `20261211000002`).
- **Correção extra:** o texto genérico de `42501` em `src/lib/supabase/errors.ts` não deve mandar o usuário final rodar SQL. Mostrar isso só em dev ou para staff; para o resto, "Não foi possível carregar este conteúdo agora".
- **Correção proposta:** nova migração separando as policies: `anon` só com a condição "no ar", sem `is_staff()`; `authenticated` com "no ar OR is_staff()". No cliente, `listLiveAnnouncements` deve falhar em silêncio (sem toast).

### B2. Barra inferior "some e volta" ao trocar de aba (Android/mobile)
- **Sintoma:** tocar em Feed, Chat etc. faz a barra de baixo piscar, como se recarregasse.
- **Causa provável (código):** a transição de página adicionada em `src/components/layout/top-navbar.tsx` (`<ViewTransition key={pathname} enter="codit-page-in" exit="codit-page-out">`). Durante uma View Transition, o conteúdo da página vira um grupo próprio, desenhado acima da captura da raiz. A barra inferior (`fixed`, `z-40`) faz parte da raiz, então as imagens da página velha e da nova (que ocupam a altura toda, inclusive atrás da barra) cobrem a barra por cerca de 120–280 ms (`globals.css`, `::view-transition-old(.codit-page-out)` e `::view-transition-new(.codit-page-in)` com atraso de 60 ms). O `z-index` não vale dentro da camada de transição.
- **Provavelmente afeta também** o cabeçalho fixo do mobile.
- **Correção proposta:** dar `view-transition-name` próprio à barra inferior e ao cabeçalho mobile (por exemplo `codit-bottom-nav` e `codit-top-bar`), com `animation: none` nos grupos. Assim eles são capturados à parte, ficam por cima do conteúdo e não se movem. Testar no Android (WebView) antes de publicar.

## Prioridade 2: painel administrador no celular

### B3. Abas do painel quebram em duas linhas
- **Sintoma (captura):** Emblemas, Administradores, Denúncias, Moderação, Avisos, Lições, IA e Saúde aparecem em duas linhas desalinhadas.
- **Causa:** `src/components/admin/admin-workspace.tsx`. No `v0.1.45` a `<nav>` ganhou `flex-wrap` para caber as 8 abas.
- **Correção proposta:** uma linha só com rolagem horizontal (`flex-nowrap overflow-x-auto`, `whitespace-nowrap` nos botões, `scroll-snap`, sem barra visível), e rolar a aba ativa para a área visível ao trocar.

### B4. Filtro de denúncias estoura a caixa ("Todas" fica para fora)
- **Sintoma (captura):** "Todas" passa da borda do cartão e "Em análise" quebra em duas linhas.
- **Causa:** `src/components/admin/admin-reports-tab.tsx:139`, grupo `inline-flex` sem limite de largura nem rolagem.
- **Correção proposta:** `max-w-full overflow-x-auto` no grupo e `whitespace-nowrap` nos botões, ou um `<select>` abaixo de 400 px.

### B5. Outros problemas do painel vistos na captura
- O alvo da denúncia aparece como UUID cru (`alvo 12eadab3-…`). Mostrar o @usuário, o projeto ou um trecho da mensagem, com link.
- O selo de status ("Aberta") usa fonte mono, diferente dos outros selos.
- O subtítulo ainda diz "Gerencie emblemas da comunidade e permissões de administradores": não cita moderação, avisos, lições, IA e saúde.
- Os três botões da denúncia têm larguras diferentes e quebram mal em telas estreitas. Usar `grid-cols-3` ou empilhar abaixo de 400 px.
- Título duplicado: o cabeçalho do app mostra "Admin Panel" e a página mostra "Painel Administrador" logo abaixo.

## Prioridade 3: alinhamento, idioma e toque

### B6. Idioma misturado
- O app está em inglês no aparelho do fundador (o cabeçalho "Admin Panel" e a barra "Home/Tracks/Studio/Feed/Chat" vêm de `en.ts`), mas o conteúdo do painel e de todas as telas novas do `v0.1.45` está fixo em pt-BR. Afeta o admin, a discussão da lição, mensagens salvas, a faixa de avisos, "O que há de novo", sons e vibração, e "Onde você travou".
- **Correção proposta:** mover os textos para `pt-br.ts` e `en.ts`, ou, se o inglês não for prioridade, deixar isso claro na interface de idioma.

### B7. Ações da mensagem pequenas demais e escondidas no toque
- `message-thread-panel.tsx`: a linha de ações (Responder, Fixar, Reagir, Salvar, Encaminhar, Editar, Apagar/Denunciar) usa texto de 10 px. Com "Salvar", são 7 itens que quebram em duas linhas, com alvo de toque muito abaixo de 44 px.
- Em mensagens seguidas do mesmo remetente, a linha fica `opacity-0` e só aparece com `group-hover`, que não existe de forma confiável no toque.
- **Correção proposta:** no mobile, toque longo (ou botão "…") abre uma folha de ações com alvos de 44 px; no desktop, manter a linha.

### B8. Cabeçalho da lista de conversas apertado
- `conversation-list-sidebar.tsx`: com o botão novo "Salvas", são 4 controles ("Amigos (n)" com texto e mais 3 ícones de 36 px) dividindo a linha com o @usuário e o contador. Em 360 px o nome fica quase todo cortado.
- **Correção proposta:** em telas estreitas, "Amigos" vira ícone com contador, ou "Salvas" vai para um menu "…".

### B9. Formulário de avisos em duas colunas no celular
- `admin-announcements-tab.tsx`: os campos `datetime-local` ficam lado a lado (`grid-cols-2`) mesmo em 360 px. No Android, esse controle tem largura mínima grande e tende a estourar ou ficar ilegível.
- **Correção proposta:** `grid-cols-1 sm:grid-cols-2`.

### B10. Alinhamentos menores para revisar com o app logado
- Ícone do escudo (admin) no cabeçalho mobile com fundo destacado, enquanto os outros ícones não têm fundo: o peso visual fica diferente.
- Rótulos da barra inferior em 11 px com `truncate`: conferir "Estúdio" e "Comunidade" em pt-BR a 360 px.
- Varredura automática das páginas públicas (início, trilhas, comunidade, projetos, mensagens, auth, admin, downloads, conta) em 360 e 390 px: **nenhum estouro horizontal**.

## Observação de desenvolvimento
- `/trilhas` deslogado mostra skeleton por alguns segundos no `next dev`. Em 8 s todas as 7 trilhas carregam. É lentidão do dev, não trava.
- Aviso de hidratação no `OctopyBadge` (`loading` lazy vs eager), já conhecido, aparece só em dev.

## Notas por categoria (reavaliadas com os bugs)

| Categoria | Antes (`v0.1.45`) | Agora | Motivo |
|---|---|---|---|
| Segurança | 90 | 90 | B1 é de disponibilidade, não vaza dados: a falha é fechada |
| Docs | 90 | 90 | — |
| IDE | 80 | 80 | — |
| Arquitetura | 80 | 78 | Busca em segundo plano dispara toast (B1) |
| Multiplataforma | 85 | 80 | Barra piscando no Android (B2) |
| Chat | 84 | 78 | Ações de 10 px e escondidas no toque (B7), cabeçalho apertado (B8) |
| UI | 82 | 74 | Abas e filtros quebrando (B3, B4), desalinhamentos (B5) |
| Gamificação | 78 | 78 | — |
| Movimento/som/tato | 78 | 70 | Transição de página causa B2 |
| A11y | 78 | 72 | Alvos de toque pequenos e conteúdo só por hover (B7) |
| Admin | 75 | 66 | Navegação mobile ruim, UUID cru, subtítulo desatualizado (B3–B5) |
| Comunidade | 74 | 74 | — |
| Onboarding | 72 | 66 | Primeira visita deslogada já mostra erro (B1) |
| Conteúdo | 70 | 70 | — |
| i18n | — | 55 | Telas novas e admin fixos em pt-BR com o app em inglês (B6) |

## Por que algumas notas caíram

As notas anteriores foram dadas lendo o código e olhando só as páginas públicas. Nenhuma tela logada foi aberta no celular e o app não foi testado deslogado depois de aplicar as migrações. Os bugs acima são reais: confirmados no banco, no navegador ou na captura do Android. Eles se dividem em dois grupos.

- **Regressões introduzidas no `v0.1.45`:**
  - B1, erro `42501` para visitantes: é o pop-up que aparece logo após instalar.
  - B2, barra inferior piscando.
  - B3, abas do admin em duas linhas (`flex-wrap`).
  - B8, cabeçalho do chat apertado pelo botão "Salvas".
  - B9, campos de data lado a lado no formulário de avisos.
  - Parte de B6: as telas novas estão fixas em pt-BR.
- **Problemas antigos que a primeira avaliação não pegou:**
  - B4, filtro de denúncias estourando a caixa.
  - B5, UUID cru e subtítulo desatualizado.
  - B7, ações da mensagem com 10 px e só no hover.
  - Admin fixo em pt-BR (resto de B6).

Os bugs são fatos. A força de cada desconto e a categoria nova de idiomas são julgamento.

## Ordem sugerida de correção
1. B1 (migração de policy + falha silenciosa) e B2 (nomes de transição na barra e no cabeçalho), depois um patch `v0.1.46`.
2. B3, B4, B5 e B9 (admin no celular).
3. B7 e B8 (chat no toque).
4. B6 (i18n das telas novas).

## Status das correções (2026-12-08)

| Bug | Status | Onde |
|---|---|---|
| B1 | Corrigido e aplicado em produção | Migração `20261212000001`; `listLiveAnnouncements`, `getMyStreakFreezes` e `listSavedMessageIds` falham em silêncio; `toUserFacingDatabaseDetail` esconde "execute a migração" no build de produção |
| B2 | Corrigido | `.codit-vt-topbar` e `.codit-vt-bottombar` com `view-transition-name` próprio e sem animação. Conferido no Chromium em 390 px durante a transição; falta conferir no aparelho Android |
| B3 | Corrigido | Abas do admin em uma linha com rolagem (`.codit-scroll-row`); a aba ativa rola para a área visível |
| B4 | Corrigido | Filtro de denúncias rolável, botões sem quebra |
| B5 | Corrigido | Alvo mostra @usuário ou título do projeto; selo de status sem fonte mono; subtítulo novo; botões em grade; título da página traduzido |
| B6 | Parcial | Traduzidos: admin inteiro, telas novas do `v0.1.45`, trilhas, lição, primeiros passos, card "continuar" e rótulos do cabeçalho. Ainda fixos em pt-BR: projetos, comunidade, conta, login, configurações e chamadas (cerca de 400 textos) |
| B7 | Corrigido | No toque, o botão "⋯" abre `MessageActionSheet` com alvos de 44 px; no desktop a linha continua |
| B8 | Corrigido | "Amigos" vira ícone com contador abaixo de 420 px |
| B9 | Corrigido | Formulário de avisos em uma coluna no celular |
| B10 | Revisado | O escudo destacado é o estado "página ativa", igual às outras abas. Rótulos da barra inferior cabem em 360 px. Rótulos de seção da lição deixaram de usar caixa alta |

Conteúdo: +7 lições (`20261212000002`). HTML/CSS passou de 3 para 7, com nível intermediário. TypeScript passou de 6 para 9, com nível avançado. Total: 61 lições.

Validação: `tsc` e ESLint limpos; Vitest com 108 suítes e 600 testes passando; `next build` ok; nenhum estouro horizontal em 360 e 390 px.

### Notas depois das correções

| Categoria | Antes | Agora | Motivo |
|---|---|---|---|
| Segurança | 90 | 90 | Policy por papel; nenhuma instrução de SQL para o usuário final |
| Docs | 90 | 90 | — |
| Arquitetura | 78 | 84 | Buscas em segundo plano silenciosas; mensagens de erro separadas para dev e produção |
| Multiplataforma | 80 | 83 | B2 corrigido; falta confirmar no Android |
| Chat | 78 | 84 | Folha de ações no toque; cabeçalho cabe em 360 px |
| UI | 74 | 82 | Admin sem quebras; sem caixa alta nos rótulos |
| Admin | 66 | 82 | Navegação rolável, alvos legíveis, i18n completo |
| A11y | 72 | 81 | Alvos de 44 px no toque; ações sem depender de hover; rótulos ARIA traduzidos |
| Movimento/som/tato | 70 | 80 | A transição não cobre mais as barras fixas |
| IDE | 80 | 80 | — |
| Onboarding | 66 | 78 | Sem erro na primeira abertura; primeiros passos traduzidos |
| Gamificação | 78 | 78 | Sem mudança nesta rodada |
| Conteúdo | 70 | 76 | HTML/CSS e TS ganharam níveis que faltavam |
| Comunidade | 74 | 74 | Sem mudança nesta rodada |
| i18n | 55 | 70 | Fluxo principal traduzido; ainda há cerca de 400 textos fixos |

Ainda abaixo de 80: i18n, Comunidade, Conteúdo, Gamificação e Onboarding. Para chegar lá falta terminar a tradução das telas restantes, criar mais lições em Python e SQL avançado, e mexer em comunidade e gamificação.
