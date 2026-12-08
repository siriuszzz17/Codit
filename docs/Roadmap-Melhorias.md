# Codit — Avaliação & Roadmap de Melhorias (`v0.1.44`, 2026-12-08)

> Nota de planejamento. Nada aqui foi implementado. As notas são estimativas a partir do código e de `docs/`, **não** de medições com usuários (sem Lighthouse, sem analytics de uso).

---

## 1. Notas por categoria (1–100)

| Categoria | Nota | Por quê |
| :--- | :---: | :--- |
| Segurança & privacidade | **90** | RLS em 100% das tabelas, GUC guards, sandboxes opacos, PKCE em 3 plataformas, LGPD com export/exclusão e consentimento de replay. Débito: CSP do Tauri ainda com `'unsafe-inline'`. |
| Documentação & processo | **90** | `docs/` roteado, 106 suítes, CI com 5 jobs, releases sincronizadas em 3 plataformas. |
| Multiplataforma | **85** | Web/PWA, Tauri com auto-update, Android com `RemoteInput`, `CallForegroundService` e captura de tela. Poucos projetos de TCC chegam aqui. |
| Arquitetura & código | **78** | Camadas limpas (schemas → services → components). Débito real: componentes de 1.000–1.780 linhas (`project-studio-modal.tsx`, `messages-workspace.tsx`, `sandbox-preview.tsx`, `message-thread-panel.tsx`), i18n parcial. |
| Estúdio IDE | **80** | 15 linguagens, Yjs, diff, `.zip`, tela cheia estilo VS Code. Perde pontos porque 7 linguagens aparecem e respondem `service_not_configured` em produção (secrets do Judge0/Piston pendentes). Primeira impressão ruim. |
| Acessibilidade | **76** | `useDialogA11y`, alto contraste, tamanho de texto, reduzir animações, foco reforçado. Falta auditoria de leitor de tela nas telas grandes (chat, estúdio). |
| Chat, voz & vídeo | **72** | Tipos ricos, notas de voz, chamadas mesh com tela, reações, menções, busca na conversa. Falta o que o Discord ensinou a esperar (ver §3.2). |
| Gamificação & didática | **70** | SM-2, desafio diário, duelos, corrida fantasma, passo a passo, mapa de conceitos, certificados. São diferenciais fortes, mas sem celebração, sem proteção de sequência e sem prática focada nos erros. |
| UI visual (estático) | **74** | Tokens, 6 temas, 8 wallpapers, nameplates e fontes. Coerente. |
| Admin & moderação | **52** | Emblemas, papéis, denúncias, lições, IA, saúde. Falta log de auditoria, avisos globais, castigo temporário, visão 360 do usuário e feature flags. |
| Comunidade | **60** | Feed, curtidas, comentários, ranking semanal entre amigos. Não tem um motivo forte para voltar todo dia (perguntas e respostas, remix, comentários em linha). |
| Onboarding & retenção | **50** | `FirstStepsCard` e lembretes locais. Não há tour, teste de nivelamento nem "continue de onde parou" universal. |
| **Conteúdo educacional** | **35** | **O maior problema do app:** 16 lições (JS e Python, iniciante/intermediário). As features de aprendizado estão muito à frente do conteúdo que elas servem. Uma pessoa termina tudo em um fim de semana. |
| **Movimento, som & tato** | **22** | 3 `@keyframes` em `globals.css`, ~304 `transition-colors` e quase nada além. Nenhum som de interface (só toque de chamada), nenhuma vibração, nenhuma View Transition, nenhuma celebração. Modais e drawers aparecem e somem sem transição. |

**Média ponderada (peso maior para conteúdo, UX e retenção): ~64.** Engenharia de nível profissional; a experiência ainda parece uma ferramenta, não um produto que as pessoas querem abrir.

---

## 2. Os 10 itens de maior impacto (ordem recomendada)

| # | Item | Impacto | Esforço | Por que primeiro |
| :-: | :--- | :--- | :--- | :--- |
| 1 | **Sistema de movimento + som + vibração** (§4) | Muito alto | Médio | Muda a sensação de *todas* as telas de uma vez. É o que você pediu e o que está mais fraco. |
| 2 | **Esconder linguagens remotas sem secrets** ou configurar o Judge0/Piston | Alto | Baixo | Hoje o usuário escolhe Java, roda e recebe erro. |
| 3 | **Fábrica de conteúdo**: editor de trilhas para professores + geração IA revisada (§3.1) | Muito alto | Alto | Sem conteúdo, SM-2, duelos e certificados não têm o que reforçar. |
| 4 | **Prática dos meus erros** (§3.1) | Alto | Baixo | `failed_case_ids` e `concept-mastery` já existem; falta a tela. |
| 5 | **Sequência protegida + sequência com amigos** (§3.1) | Alto | Médio | É a mecânica de retenção mais copiada do Duolingo, e a que menos irrita. |
| 6 | **Colar/arrastar arquivo no chat, markdown nas bolhas, salvar mensagem** (§3.2) | Alto | Baixo–Médio | É a reclamação diária de qualquer usuário de chat. |
| 7 | **Código executável dentro do chat + "sugerir correção"** (§3.2) | Muito alto | Médio | Nenhum concorrente tem; usa os runners que você já tem. |
| 8 | **Modo dupla (pair programming)**: chamada + editor seguindo o cursor (§3.3) | Muito alto | Médio | Yjs e WebRTC já estão prontos; falta juntar. |
| 9 | **"O que há de novo" após cada update + avisos globais do admin** (§3.5) | Médio | Baixo | Você lança várias versões por dia; ninguém fica sabendo do que mudou. |
| 10 | **Log de auditoria do staff + castigo temporário** (§3.5) | Médio | Baixo–Médio | Obrigatório quando há `admin` além do `founder`. |

---

## 3. Sugestões por área

Cada item diz de onde vem a reclamação real e como aproveitar o que já existe no Codit.

### 3.1 Aprendizado (Duolingo, Codecademy, LeetCode, Beecrowd)

1. **Prática dos meus erros.**
   *Reclamação:* no Duolingo, "Praticar erros" é recurso pago; no LeetCode você esquece por que errou.
   *Codit:* uma sessão de 5 minutos montada a partir de `failed_case_ids` + conceitos com menor domínio (`concept-mastery.ts`). Reusa `QuickPracticeModal`. Entra na fila "Revisar hoje" do SM-2.

2. **Sequência protegida + sequência com amigos.**
   *Reclamação:* ansiedade de sequência e perda injusta por um dia ruim. O Duolingo adicionou "Friend Streaks" em 2024 e foi bem recebido.
   *Codit:* congelamentos ganhos com XP (máx. 2 guardados, nunca vendidos), "reparo" em até 24 h fazendo 2 revisões, e uma sequência compartilhada entre dois amigos (os dois precisam estudar no dia). Exige RPC + coluna nova, não `UPDATE` direto em `current_streak`.

3. **Sem corações/energia. Nunca.**
   *Reclamação:* o sistema de energia do Duolingo é a crítica mais repetida do app. Vale deixar isso escrito como decisão de produto (`DEC-XXX`).

4. **Teste de nivelamento / pular unidade.**
   *Reclamação:* quem já sabe JS é obrigado a refazer o básico (no Duolingo isso piorou com o novo caminho).
   *Codit:* 6–8 exercícios do fim de cada nível; passou, as lições anteriores ficam marcadas como dominadas e entram no SM-2 com intervalo longo.

5. **Discussão por lição com spoiler.**
   *Reclamação:* o Duolingo removeu os fóruns por frase em 2022, e a comunidade ainda pede de volta.
   *Codit:* um fio por lição (e por caso de teste), com solução borrada até a pessoa passar ou desistir. A resposta marcada como útil rende XP pequeno ao autor.

6. **Explicação visual da falha.**
   Hoje o caso falha e mostra o resultado. Melhor: diff colorido *esperado × obtido* (já existe `sandbox-diff.ts`) + botão "ver passo a passo até aqui" que abre o `TraceStepper` na linha do primeiro desvio.

7. **Fábrica de conteúdo** (resolve a nota 35).
   - Editor de trilhas para `admin` e professores: enunciado em markdown com prévia ao vivo, casos de teste executados no próprio editor antes de publicar e solução de referência obrigatória (que precisa passar).
   - Rascunho gerado por IA (o fluxo de `classroom-lesson-service.ts` já gera e confere no sandbox), mas **sempre** revisado por humano antes de publicar.
   - Meta mínima para o TCC: 3 trilhas × 3 níveis × ~10 lições (JS, Python, SQL), usando o runner SQL que já existe e hoje não tem trilha.

8. **Saúde das lições** (para admin): alerta automático quando uma lição tem taxa de aprovação fora da curva ou um caso de teste que falha para 80% das pessoas. Os dados já estão em `get_learning_retention_analytics`.

9. **Lições offline.** No Duolingo é pago. O `sw.js` já tem cache; empacotar trilha + Pyodide sob demanda ("Baixar trilha") é um diferencial real para estudante com internet ruim no Android.

### 3.2 Chat (Discord, Slack, WhatsApp)

1. **Colar imagem (`Ctrl+V`) e arrastar arquivo para a conversa.** Não encontrei `onPaste`/`onDrop` em `src/components/messaging`. É o QoL mais esperado.
2. **Markdown nas bolhas:** `**negrito**`, `` `código` ``, e uma cerca ```` ``` ```` digitada vira automaticamente mensagem do tipo `code`. Não encontrei renderização de formatação nas bolhas.
3. **Salvar mensagem / "me lembre disso"** (pedido mais antigo do Discord; o Slack tem "Later"). Lista em `/mensagens` + notificação no horário escolhido.
4. **Fixar mensagens por conversa** (até 50, como no Discord).
5. **Rascunho por conversa**, salvo localmente e restaurado ao voltar. Opcional: sincronizar entre dispositivos.
6. **Marcador "novas mensagens" + "pular para onde parei"** fixos no topo ao abrir uma conversa com não lidas.
7. **Resumo do que perdi** via Octopy (`ai-gateway`) quando há mais de 30 não lidas. Só sob pedido, nunca automático.
8. **Mobile:** deslizar para responder, toque duplo para reagir, pressionar e segurar abre o menu de ações em folha inferior.
9. **Enviar depois** (agendar mensagem) e **busca global** (mensagens + projetos + lições + pessoas), aproveitando os índices trigram que já existem.
10. **Código executável no chat** (diferencial).
    *Reclamação:* no Discord, bloco de código é texto morto; você copia, cola no editor, roda e volta.
    *Codit:* botão ▶ no `code-message-block` roda no mesmo `iframe`/Pyodide da IDE, com saída embaixo da bolha. Botões "Abrir no estúdio" e **"Sugerir correção"**, no estilo das *suggestions* do GitHub: quem recebe vê o diff e aplica no projeto com um clique.
11. **Paleta `Ctrl+K` como seletor rápido:** hoje ela cobre rotas, projetos e perfis; não vi conversas nem lições. Adicionar essas duas e comandos (`silenciar 1h`, `status não perturbe`, `nova nota de voz`).

### 3.3 Estúdio / IDE (GitHub, Replit, CodePen, VS Code Live Share)

1. **Modo dupla.** Chamada de voz + editor colaborativo com "seguir" (meu editor acompanha o arquivo e o cursor de quem está conduzindo) e "passar a vez". Substitui o compartilhamento de tela de código, que fica borrado e é pesado no celular.
2. **Comentários em linha** em projetos públicos e entre colaboradores (o equivalente ao review do GitHub para iniciantes). Comentário preso a `arquivo + linha + versão`, resolvível.
3. **Remix com genealogia.** "Clonar" já copia arquivos; falta mostrar "remixado de @fulano" e a contagem de remixes no original (CodePen/Replit). Motiva quem publica.
4. **Linha do tempo do projeto:** usar `sandbox_project_versions` para um controle deslizante "voltar no tempo", com prévia ao vivo de cada versão.
5. **Prévia ao vivo em cartões da comunidade:** miniatura do `iframe` renderizado em vez de imagem estática.
6. **Meus trechos:** biblioteca pessoal de snippets inserível no editor e no chat.

### 3.4 Turmas (Google Classroom, GitHub Classroom)

1. **Mapa de calor da turma** por caso de teste: o professor vê *qual* caso derruba a sala e aborda isso na aula ao vivo.
2. **Prazos, entrega atrasada e exportação CSV** das notas.
3. **Indicador de colagem no replay:** grandes inserções de uma vez destacadas na linha do tempo (só com o consentimento de replay já existente). É a dor nº 1 de professor de programação.
4. **Projetar o código de um aluno** na aula ao vivo, com permissão explícita do aluno na hora.
5. **Similaridade entre entregas** (normaliza identificadores e compara tokens). Apenas um sinal para o professor revisar, nunca punição automática.

### 3.5 Admin & moderação (o que falta para operar de verdade)

1. **Log de auditoria do staff:** tabela append-only (quem, o quê, alvo, antes/depois, quando) gravada pelas próprias RPCs `SECURITY DEFINER`. Visível só ao `founder`.
2. **Castigo temporário** (o "Timeout" do Discord): silenciar por 1 h/24 h/7 d, com motivo, sem banir. Hoje a escala é denúncia → nada ou tudo.
3. **Fila de denúncias com contexto:** trecho da mensagem, histórico de denúncias do usuário, ações rápidas (dispensar, avisar, silenciar, remover conteúdo).
4. **Visão 360 do usuário:** XP, papéis, emblemas, denúncias feitas/recebidas, dispositivos com push e última atividade, em uma tela só.
5. **Avisos globais e modo manutenção:** faixa no topo segmentada por plataforma/versão, e um aviso "atualize o app" quando o Android estiver abaixo de uma versão mínima.
6. **"O que há de novo"** após cada atualização: modal curto lido de um changelog versionado no repositório.
7. **Feature flags com rollout percentual:** ligar recurso para 10% ou só para staff sem gerar APK/instalador novo. Essencial com 3 plataformas e releases diários.
8. **Filtro automático** (lista de palavras + limite de links/menções por minuto) antes da denúncia manual.
9. **Painel de métricas:** DAU, lições concluídas por dia, retenção D1/D7 e chamadas com falha, a partir de dados que já estão no banco.

### 3.6 Perfil & comunidade (GitHub, Discord)

1. **Gráfico de atividade** estilo contribuições do GitHub, mas de *estudo + código*, com opção de ocultar (reclamação comum no GitHub: não dá para mostrar aprendizado nem esconder dias).
2. **Portfólio público:** projetos fixados com prévia ao vivo + certificados + conceitos dominados, em um link compartilhável para currículo.
3. **Perguntas e respostas na comunidade** com "resolvido" e XP para a melhor resposta. As perguntas de ajuda não se perdem no feed (problema clássico dos canais de ajuda do Discord).

### 3.7 Retomada & QoL transversal

1. **"Continue de onde parou"** na home: última lição (com o código digitado), último projeto (arquivo + posição do cursor) e última conversa.
2. **Desfazer em vez de confirmar:** apagar mensagem/projeto/notificação mostra um toast "Desfazer" por 6 s, em vez de modal de confirmação. Confirmação fica só para o irreversível (excluir conta).
3. **Densidade compacta/confortável** (Discord e Gmail têm) e **modo foco** na lição (esconde a barra lateral e as notificações).
4. **Atalhos globais no desktop** (Tauri): abrir o Codit, mutar o microfone na chamada, badge de não lidas no ícone da bandeja.

---

## 4. Movimento, som e tato: especificação proposta

### 4.1 Princípios
- **O movimento explica de onde as coisas vêm.** O drawer desliza do lado em que está, o modal cresce a partir do botão, a mensagem nova sobe da caixa de texto.
- **Rápido para sair, um pouco mais lento para entrar:** entrada 180–240 ms, saída 120–160 ms.
- **Celebração proporcional:** passar num caso de teste é um tique; terminar uma trilha é uma festa. Nada de confete para salvar configuração.
- **Reduzir animações** (`data-reduce-motion` já existe) troca deslocamento e escala por opacidade pura. Nunca desliga o feedback por completo.
- Atualizar a regra "movimento contido 150–200 ms só em feedback" de `docs/design-system.md`, que hoje é o motivo de o app parecer estático.

### 4.2 Tokens (em `globals.css`)
```
--ease-out:    cubic-bezier(0.22, 1, 0.36, 1)    /* entradas */
--ease-in:     cubic-bezier(0.4, 0, 1, 1)        /* saídas */
--ease-spring: linear(...)                       /* mola via linear(), sem biblioteca */
--dur-1: 90ms  (press)   --dur-2: 160ms (hover/saída)
--dur-3: 220ms (entrada) --dur-4: 320ms (painéis/rotas)
```
**Sem biblioteca de animação.** Tailwind 4 + `@starting-style` + `transition-behavior: allow-discrete` animam entrada e saída de `<dialog>`, popovers e elementos que montam, em CSS puro. Molas via `linear()` também.

### 4.3 Onde aplicar (por prioridade)
| Elemento | Hoje | Proposta |
| :--- | :--- | :--- |
| Botões | só cor | `active: scale(0.97)` em 90 ms; ícones de toggle com troca cruzada |
| Modais (`useDialogA11y`) | aparecem secos | fundo com fade 160 ms; caixa `scale .96→1` + fade 220 ms; saída 140 ms |
| Drawers / folha inferior mobile | secos | deslizam do lado de origem; arrastar para fechar no mobile |
| Troca de rota | corte seco | View Transitions (`document.startViewTransition`, compatível com WebView2 e Android WebView recente); avatar e título do perfil "voam" entre lista e perfil. Confirmar o suporte do Next 16 em `node_modules/next/dist/docs/` antes |
| Indicador da aba ativa (sidebar/bottom bar) | troca seca | pílula que desliza entre itens |
| Mensagem enviada | aparece | sobe 8 px + fade; estado "enviando" com opacidade 0,6 que vai a 1 |
| Reações | aparecem | "pop" `0.6→1.15→1` com mola; contador rola o número |
| Indicador de digitação | — | três pontos em onda |
| Casos de teste | lista estática | resultados entram em sequência (40 ms entre itens); ✓ desenhado com `stroke-dashoffset`; falha treme 2 px uma vez |
| XP / sequência | número troca | contador que sobe; chama da sequência acende ao completar o dia |
| Fim de trilha / certificado | toast | tela cheia curta (≤ 1,5 s): partículas em canvas leve, certificado gira para a frente, botão "compartilhar" |
| Skeleton → conteúdo | troca seca | crossfade de 160 ms, sem salto de layout |
| Toasts | — | empilham com mola; deslizar para dispensar |
| Chamada | anel estático | anel de quem fala pulsa com o nível real do áudio (o nível já é medido) |

### 4.4 Som (Web Audio sintetizado, sem arquivos)
Gerar os sons com `OscillatorNode` + envelope: zero assets, nenhum download e **nenhuma mudança de CSP** (evita mexer nos 5 arquivos de `media-src`).

| Evento | Som | Padrão |
| :--- | :--- | :--- |
| Mensagem enviada | "pop" curto e agudo | ligado |
| Mensagem recebida (aba fora de foco) | duas notas suaves | ligado |
| Menção a você | três notas, timbre distinto | ligado |
| Entrar/sair da chamada, mutar/desmutar | sobe/desce (o Discord é lembrado por isso) | ligado |
| Caso de teste passou / lição concluída | terça maior / arpejo curto | ligado |
| Falha | nota grave e macia, nunca "buzz" | ligado |
| Cliques e toggles | tique quase inaudível | **desligado** |

Configurações: volume próprio de "Sons da interface" (padrão 40%), liga/desliga por categoria, silêncio automático em "Não perturbe" e durante chamada (exceto os sons da própria chamada). Fica em `src/modules/settings/` ao lado de `voice-settings.ts`.

### 4.5 Vibração (Android)
`@capacitor/haptics` (ou `navigator.vibrate` com a permissão `VIBRATE`): leve em toggles e reações, dupla no sucesso, uma média no erro, e padrão próprio para chamada recebida. Liga/desliga em Acessibilidade.

### 4.6 Conforto visual
- Texto principal nos temas escuros em branco quente (não `#fff` puro) e linhas de leitura das lições com 65–75 caracteres.
- `font-variant-numeric: tabular-nums` em XP, contadores e timers (os números param de "dançar").
- Tema automático por horário (claro de dia, escuro à noite), opcional.
- Foco visível animado (anel que cresce 2 px) em vez de contorno seco.

---

## 5. Débito técnico que afeta a experiência

1. **Dividir os 4 componentes acima de 1.300 linhas** antes de adicionar movimento; animar dentro deles vai multiplicar re-renderizações.
2. **i18n:** só parte do app está em `en`. Quem escolhe inglês vê telas misturadas. Ou termina, ou esconde o seletor até terminar.
3. **Secrets pendentes** (Web Push VAPID, Judge0/Piston): recursos visíveis que não funcionam em produção derrubam a confiança mais que recursos ausentes.
4. **Atualizações otimistas:** curtir, reagir e marcar como lido deveriam refletir na hora (`useOptimistic` do React 19 não é usado em nenhum lugar).
5. **Medir antes de otimizar:** rodar Lighthouse/Web Vitals em `/mensagens` e `/projetos` no Android de entrada antes da fase de animações, para ter uma linha de base.

---

## 6. Fases sugeridas

| Fase | Conteúdo | Resultado esperado |
| :--- | :--- | :--- |
| **A — Sensação** (1–2 semanas) | §4 inteiro + desfazer + atualizações otimistas + esconder linguagens sem secrets | O app passa a *parecer* polido. |
| **B — Chat de verdade** (1–2 semanas) | Colar/arrastar, markdown, salvar, fixar, rascunhos, marcador de não lidas, código executável no chat | Fim das reclamações diárias. |
| **C — Retenção** (2 semanas) | Prática dos erros, sequência protegida e com amigos, continue de onde parou, nivelamento | O motivo de voltar todo dia. |
| **D — Conteúdo** (contínuo) | Editor de trilhas + geração IA revisada + trilha SQL + saúde das lições | Resolve a nota 35. |
| **E — Operação** (1 semana) | Log de auditoria, castigo temporário, avisos, "o que há de novo", feature flags, painel de métricas | Dá para operar com mais de um admin. |
| **F — Diferenciais** | Modo dupla, comentários em linha, remix, recursos da turma | Coisas que nenhum app de referência faz junto. |

---

Navegação: [[INDEX]] · [[STATE]] · [[DESIGN]] · [[design-system]] · [[Frontend]]
