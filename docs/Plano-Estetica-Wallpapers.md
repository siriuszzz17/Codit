# Plano — Auditoria Estética & Papéis de Parede do Chat (`v0.1.52`, 2026-12-09)

> Fonte: crítica `impeccable` em duas avaliações isoladas — (A) revisão de design lendo o código e (B) detector automático + 24 capturas Playwright de páginas públicas (desktop/mobile, claro/escuro). Páginas com login (chat, Estúdio, trilha logada) **não foram renderizadas**: o único helper E2E exige Supabase local com Docker, ausente na máquina. Nada de código foi alterado nesta etapa.

## 1. Veredito

O Codit é específico, não "slop de IA": Octopy, copy honesta, mono para `@handle`/caminhos, hairlines reais e papéis de parede procedurais com nome de ofício. O problema é **governança do sistema**, não direção: dois vocabulários de token, cinco raios para o mesmo botão, i18n pela metade e três desvios do "Warm Technical Craft" (glows radiais nos presets do chat, nó 3D estilo Duolingo, halo âmbar no fundo de todas as páginas).

**Nielsen: 26/40** — Status 3 · Mundo real 3 · Controle 2 · Consistência 2 · Prevenção de erro 2 · Reconhecer 3 · Eficiência 3 · Minimalismo 3 · Recuperação 2 · Ajuda 3.

## 2. Achados

| ID | Sev. | Onde | Problema | Correção |
|---|---|---|---|---|
| F1 | P1 | `globals.css:452-462` | Aliases legados (`text-muted`, `bg-surface-muted`, `bg-accent`) convivem com `var(--*)`; `--color-muted` aponta para `--text-secondary`, então `text-muted` ≠ `var(--text-muted)`. | Codemod para tokens semânticos, remover aliases, teste que bloqueia regressão. |
| F2 | P1 | `community-hub.tsx`, `project-studio-modal.tsx`, `auth-screen.tsx:495-532`, `message-thread-panel.tsx:853,862`, `chat-wallpaper.ts:91,148` | i18n parcial: telas inteiras sem `t()`, erros fixos em pt-BR. | Mover para dicionários; serviços lançam códigos, UI traduz. |
| F3 | P1 | `project-studio-modal.tsx:1482` | "Recarregar v+" no conflito faz `setFiles(fresh)` sem confirmar — perde trabalho local. | Diálogo de conflito: ver diferenças / salvar minha versão como cópia / descartar e recarregar. |
| F4 | P1 | `src/app/page.tsx:79-95`, `hero-workbench.tsx:288` | Usuário logado vê "Criar conta grátis" antes do progresso. | Hero sensível à sessão com "Continuar: <lição>" como CTA primário. |
| F5 | P1 | `message-thread-panel.tsx:842-862, 941, ~1215, 1462-1476, 1523` | Horário/"Visto" 10px `text-muted`, divisor de data, mensagens de sistema, nome do remetente e status da fila ficam soltos sobre o fundo — ilegíveis com papel de parede. | Horário e "Visto" dentro da bolha; pill opaca (`--bg-surface` 90% + hairline) para todo texto solto. |
| F6 | P1 | `chat-wallpaper.ts:45`, `chat-outbox.ts:65` | Imagem em data URL (~0,3–0,8 MB) divide os ~5 MB do `localStorage` com a fila offline, cujo erro de cota é engolido; chave não é separada por usuário (vaza entre alunos em PC compartilhado). | Imagem em IndexedDB (Blob) por `userId`; chave `v2:{userId}`; limpar no logout. |
| F7 | P2 | `chat-wallpaper-dialog.tsx:365`, `page.tsx:82`, `/mensagens` | CTA primário com 5 raios (`md` 63, `full` 30, `xl` 21, `lg` 11, `2xl` 3); `DESIGN.md:83` fixa `md`. | Componente `<Button variant>` único. |
| F8 | P2 | 67× `text-[10px]`, 5× `text-[9px]`; `project-file-explorer.tsx:446-448` (★ 9px só com `title`; `py-0.2` inválido) | Microtipografia abaixo do legível. | Piso 11px desktop / 12px toque; `aria-label` no ★. |
| F9 | P2 | `project-studio-modal.tsx:1386-1500` | ~10 controles mono 11px com o mesmo peso; botão rotulado "Ctrl+P". | Executar/Salvar primários; menu "Projeto" (Importar/Exportar/GitHub); "Abrir arquivo" + `<kbd>`. |
| F10 | P2 | `globals.css:1498-1520` | Presets `ember/ocean/forest/dusk` são glows radiais decorativos com `--status-*` (proibido em `DESIGN.md:8`, esvazia semântica de estado). | Trocar por padrões de ofício (ver §3). |
| F11 | P2 | `chat-wallpaper.ts:129-131`, `chat-wallpaper-dialog.tsx:63,213` | Aplicar "todas" apaga o fundo próprio da conversa em silêncio; escopo sempre abre em "esta conversa"; trocar preset zera o escurecimento. | Aviso explícito; abrir em "padrão" sem personalização; preservar `dim`. |
| F12 | P2 | `chat-wallpaper.ts:67-71,142`, `dialog:86` | `getSnapshot` lê e compara string de MBs a cada render da thread. | Cache em memória invalidado só por evento. |
| F18 | P1 | `/trilhas/licao?slug=variaveis-e-saudacao` (build `out/` de 11:50) | JSON cru da cena aparece sob "Regras"; no mobile corta texto. Build pode estar desatualizado (código de lições mudou às 18:52). | Rebuild e conferir; se persistir, corrigir o parser de bloco de cena. |
| F19 | P2 | Tema sazonal (`SeasonalSnowfall`) | Partículas de neve passam sobre CTAs e texto. | Camada abaixo do conteúdo ou máscara nas áreas de texto/CTA. |
| F20 | P2 | Lição (desktop) | Contraste 3,7:1 (`#666c7a` sobre `#0a0b0e`) em `--bg-code`. | Usar `--text-secondary` em áreas de código. |
| F13 | P3 | `pt-br.ts:688`, `globals.css:1465` | "Escurecer" clareia no modo claro. | "Suavizar fundo". |
| F14 | P3 | `community-hub.tsx:569`, `message-thread-panel.tsx:1453`, 130× `min-h-8` | Alvos de toque 28–36px. | 44px no toque. |
| F15 | P3 | `DESIGN.md:28,63` | Doc desatualizada (`--text-muted` real `#858B9A`; "thread sempre sólida"). | Atualizar. |
| F16 | P3 | `message-thread-panel.tsx:846` | Avatar de grupo placeholder "G{n}". | Mosaico dos avatares dos membros. |
| F17 | P3 | `message-thread-panel.tsx:1396` | Bolha própria em âmbar saturado cansa e se funde a fundos quentes. | `--accent-soft` + `--text-primary`, ou tom ajustável. |
| F21 | P3 | Fundo global | Halo radial âmbar em todas as páginas (detector `radial-halo`). | Remover ou restringir ao hero. |
| F22 | P3 | `/trilhas` (`globals.css:1542`) | Sombra deslocada sem blur (`0 5px 0`) no caminho e no card — estilo Duolingo destoa do craft. | Decisão de identidade (pergunta 3). |
| F23 | P3 | Títulos/subtítulos | Palavras órfãs ("Octopy.", "Codit") e 9 chips de trilha quebrando em 3 linhas. | `text-wrap: balance/pretty`; chips em scroll horizontal. |

Detector: 8 avisos `bounce-easing` são falsos positivos (`--ease-spring` é ease-out-expo sem overshoot); `codex-grid-background` só no preset opcional `blueprint_grid`.

## 3. Papéis de parede do chat — estado atual e lacunas vs WhatsApp

**Já existe** (`2c337f3`): fundo padrão global + fundo por conversa (`resolveChatWallpaper`), 7 presets CSS + imagem própria, escurecimento 0–80%, prévia com duas bolhas, entrada pelo menu ⋮. **Porém atrás da flag `chatWallpapers`, desligada por padrão** — nenhum usuário vê.

**Lacunas:** sem variante claro/escuro · sem cores sólidas · sem doodle sobre cor/imagem · sem entrada em Configurações/Aparência nem `Ctrl+K` · prévia pequena sem horário/divisor/"Visto" · sem "redefinir todas" · só no aparelho (o wallpaper do app sincroniza em `profiles`) · F5, F6, F10–F13.

## 4. Plano de execução

### Fase 1 — Papéis de parede (pedido principal)
1. **Liberar o recurso:** remover `chatWallpapers` de `FEATURE_FLAGS` e o gate em `message-thread-panel.tsx:220`.
2. **Modelo v2** (`src/modules/messaging/chat-wallpaper.ts`): `{ global, conversations }`, cada fundo = `{ light: Variant; dark: Variant | "same"; dim; doodle }`, `Variant = preset | solid | image(ref)`; migração automática da `v1`; ids antigos `ember/ocean/forest/dusk` mapeados para os novos presets.
3. **Armazenamento:** chave por usuário `codit:chat-wallpaper:v2:{userId}`; imagens em IndexedDB (Blob + `URL.createObjectURL`), nunca em `localStorage`; limpeza no logout; cache de snapshot (F12). Sincronização em conta conforme decisão (pergunta 1).
4. **Presets craft:** Código (doodle atual), Pontos, Grade, Papel milimetrado, Blueprint, Circuitos, Topográfico, Constelação — todos via `color-mix` com tokens; **cores sólidas** derivadas das superfícies dos 6 temas; **doodle opcional** sobre sólido/imagem.
5. **Legibilidade (F5, F17):** horário e "Visto" dentro da bolha; pills opacas para data, sistema, remetente e fila; hairline na bolha recebida; `dim` sugerido pela luminância média da imagem (padrão ≥ 0,45).
6. **Diálogo (F11, F13):** abre em "Padrão" se a conversa não tem fundo próprio; aviso ao sobrescrever; `dim` preservado; "Suavizar fundo"; prévia maior com divisor de data, horário e "Visto" + alternância claro/escuro; "Redefinir todas as conversas".
7. **Entradas:** menu ⋮ (esta conversa), Aparência › "Papel de parede das conversas" (padrão) e comando no `Ctrl+K`.
8. **i18n:** erros como códigos (`ChatWallpaperError.code`) traduzidos em `pt-br.ts` + `en.ts`.
9. **Testes:** ampliar `tests/unit/chat-wallpaper.test.ts` (migração v1→v2, variante por modo, escopo, chave por usuário).
10. **Docs:** `Frontend.md` (chave `localStorage`, diálogo), `design-system.md` (presets do chat), `DESIGN.md:63` (regra de contraste revisada), `STATE.md`.

### Fase 2 — Estética P1
F18 (rebuild + conferir lição) · F4 (hero logado) · F1 (tokens: corrigir `--color-muted` e codemod) · F2 (i18n Comunidade/Estúdio/auth) · F3 (diálogo de conflito do Estúdio).

### Fase 3 — Polimento P2/P3
F7 `<Button>` único · F8 piso tipográfico · F9 toolbar do Estúdio · F19 neve sob o conteúdo · F20 contraste em `--bg-code` · F14 alvos de toque · F21 halo · F22 (conforme decisão) · F23 `text-wrap` · F15 docs · F16 avatar de grupo.

## 4.1 Execução (2026-12-09, branch `feat/chat-wallpapers-v2`)
- **Fase 1:** concluída (itens 1–10).
- **Fase 2:** F18 era build antigo (o `out/` de 11:50 não tinha as lições interativas de `30e6938`; com build novo a cena renderiza); F4, F1, F2 (Comunidade, Estúdio, login) e F3 concluídos.
- **Fora do escopo, encontrado no caminho:** erro de hidratação pré-existente no ponto "visual personalizado" de `AppearanceNavbarControl` (`appearance-menu.tsx`) quando há aparência salva.
- **Fase 3 (2026-12-10):** F19 neve em `z-index:-1` dentro de `.codit-app-content` (cai só sobre o canvas); F21 halo `original` reduzido a um brilho de topo 8%; F23 `text-wrap` global; F20 gutter `#858B9A` + tokens escuros dentro de `--bg-code`; F8 71× `text-[9/10px]` → 11px (12px no toque < `sm`), ★ com `aria-label`; F14 área de toque 44px via `::after` em `pointer: coarse`; F16 `GroupAvatar` (mosaico de até 4 membros + "+N"); F9 Importar/Exportar/GitHub no menu "Projeto", rótulos sem mono; F7 `components/ui/button.tsx` + 89 botões normalizados para `rounded-md`; F15 DESIGN.md atualizado. Chips de trilha (parte de F23) não localizados — sem mudança.

## 5. Decisões do usuário (2026-12-09)
1. **Armazenamento:** só no aparelho (como o WhatsApp) — sem migração SQL; imagem em IndexedDB, chave por usuário.
2. **Escopo:** executar Fases 1 + 2; Fase 3 fica para depois.
3. **Trilhas:** manter o caminho 3D estilo Duolingo — F22 sai do plano.

Navegação: [[INDEX]] · [[STATE]] · [[DESIGN]] · [[design-system]] · [[Frontend]] · [[Roadmap-Melhorias]]
