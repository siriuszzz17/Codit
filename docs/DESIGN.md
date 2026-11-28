# DESIGN.md — Codit Design System

## 1. Direção Estética ("Craft Studio", não "AI SaaS")
O Codit é um estúdio de código com comunidade e tutoria socrática (**Octopy**), rodando em Web/PWA, Desktop e Android.
O visual deve transmitir a sensação de uma **ferramenta de engenharia autoral** (referências: Linear, Raycast, Zed, GitHub) combinada com clareza editorial — **nunca** um template genérico de startup de IA.

### Regras Inegociáveis (Anti-AI Slop)
- **PROIBIDO:** Gradientes roxo/índigo/ciano, brilho neon (`shadow-[0_0_20px_...]`), `backdrop-blur` exagerado (glassmorphism), fundos `#000000` puros com texto `#FFFFFF` puro, e grades repetitivas de 3 ou 4 cards iguais com ícones genéricos dentro de círculos coloridos.
- **PROIBIDO:** Mais de 2 CTAs (botões de ação) no mesmo bloco visual. Toda tela tem **1 ação primária** e no máximo **1 secundária**.
- **OBRIGATÓRIO:** Separação por **hairlines** (`border-b`, `border-r` de `1px`) e contraste de superfície sólido em vez de sombras difusas (`shadow-lg`, `shadow-xl`).
- **OBRIGATÓRIO:** Densidade funcional. Interfaces de código, feed e chat devem aproveitar a largura útil com margens precisas, sem "ar desperdiçado".

---

## 2. Tokens de Cor (Tailwind CSS v4 `@theme` / CSS Variables)

O sistema usa **neutros com temperatura consistente (Slate/Zinc frio-neutro)** e **apenas uma cor de destaque funcional (Âmbar/Tangerina)** para ações primárias, reservando verde/vermelho/azul estritamente para semântica de código e status.

Como o Codit possui menu de **Aparência** (tema + papel de parede), toda cor deve passar por tokens semânticos — **nunca** use cores hardcoded (`bg-zinc-900`, `text-purple-500`) direto nos componentes.

```css
/* globals.css / tokens.css */
:root {
  /* Modo Escuro (Padrão do Estúdio) */
  --bg-canvas: #0D0E11;        /* Fundo principal do app */
  --bg-surface: #13151A;       /* Painéis, sidebar, editor */
  --bg-elevated: #1A1D24;      /* Popovers, hover, inputs ativos */
  --bg-code: #0A0B0E;          /* Área interna do Sandbox / código */

  --border-subtle: #23262F;    /* Divisórias padrão (hairlines) */
  --border-strong: #323744;    /* Hover de borda, inputs em foco */

  --text-primary: #ECEEF2;     /* Títulos e texto principal */
  --text-secondary: #9AA0AE;   /* Descrições, metadados */
  --text-muted: #666C7A;       /* Timestamps, placeholders, @usuário secundário */

  /* Cor de Destaque Única (Ação Primária / Marca) */
  --accent-primary: #F59E0B;       /* Amber 500 — Botão primário, foco */
  --accent-primary-hover: #D97706; /* Amber 600 */
  --accent-primary-fg: #0D0E11;    /* Texto escuro sobre botão âmbar (alto contraste) */
  --accent-soft: rgba(245, 158, 11, 0.12);

  /* Semântica Estrita (Nunca usar como decoração) */
  --status-success: #22C55E;   /* Código rodando, teste passou, online */
  --status-error: #EF4444;     /* Erro de sintaxe, alerta */
  --status-voice: #38BDF8;     /* Sala de voz ativa / compartilhamento de tela */
  --octopy-accent: #10B981;    /* Identidade sutil do tutor Octopy */
}

[data-theme="light"] {
  --bg-canvas: #F8F8F6;        /* Papel quente suave, zero branco estourado */
  --bg-surface: #FFFFFF;
  --bg-elevated: #F1F1EE;
  --bg-code: #121419;          /* Editor permanece escuro para legibilidade */

  --border-subtle: #E4E4DF;
  --border-strong: #C9C9C1;

  --text-primary: #141518;
  --text-secondary: #525660;
  --text-muted: #828794;

  --accent-primary: #D97706;
  --accent-primary-hover: #B45309;
  --accent-primary-fg: #FFFFFF;
  --accent-soft: rgba(217, 119, 6, 0.10);
}
```

### Regra para Papel de Parede (Menu Aparência)
Quando o usuário ativar um papel de parede personalizado:
- Aplicar o wallpaper **apenas** no `--bg-canvas` com overlay de opacidade (`rgba(13, 14, 17, 0.88)` no dark / `rgba(248, 248, 246, 0.90)` no light).
- Painéis de leitura, editor de código e chat mantêm fundo sólido (`--bg-surface`) para nunca comprometer legibilidade.

---

## 3. Tipografia Tripla Intencional

Configure 3 famílias no Tailwind (`font-display`, `font-sans`, `font-mono`):

| Papel | Fonte | Classes Tailwind Base | Uso no Codit |
| :--- | :--- | :--- | :--- |
| **Display / Títulos** | `Plus Jakarta Sans` ou `Space Grotesk` | `font-display font-semibold tracking-[-0.025em]` | Títulos de tela, H1/H2, nome de trilhas |
| **Interface / Leitura** | `Geist` ou `IBM Plex Sans` | `font-sans text-[14px] leading-[1.6]` | Posts da comunidade, chat, explicações do Octopy |
| **Código / Metadados** | `JetBrains Mono` ou `Geist Mono` | `font-mono text-[12px] tracking-tight` | Sandbox, nomes de arquivo (`index.html`), `@usuário`, badges de linguagem, status |

### Escala Tipográfica
- **H1 (Landing / Hero):** `text-3xl md:text-5xl font-semibold tracking-tight leading-[1.1]`
- **H2 (Seções / Cabeçalhos de App):** `text-xl md:text-2xl font-semibold tracking-tight`
- **H3 (Subtítulos / Títulos de Projeto):** `text-base font-medium`
- **Corpo:** `text-sm text-[var(--text-secondary)] leading-relaxed`
- **Micro / Labels:** `text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--text-muted)]`

---

## 4. Geometria, Espaçamento e Bordas

- **Raios de borda contidos:**
  - Botões, inputs, badges, tabs: `rounded-md` (`6px`)
  - Containers, painéis do Sandbox, modais: `rounded-lg` (`8px`)
  - Avatares: `rounded-full`
  - **Evitar** `rounded-2xl` ou `rounded-3xl` em painéis de interface.
- **Bordas:** Sempre `border border-[var(--border-subtle)]`. Nunca empilhe bordas duplas (container com borda + filho imediato com borda).
- **Sombras:** Zero sombras em cards estáticos. Use `shadow-sm` apenas em dropdowns, menus flutuantes e modais.
- **Grade de Espaçamento:** Múltiplos estritos de `4px` (`gap-2`, `gap-3`, `gap-4`, `p-4`, `p-6`).

---

## 5. Arquitetura de Layout (Web + Desktop + Android/PWA)

### Shell Único (Fim da Navegação Duplicada)
- **Desktop (`lg:` acima):**
  - **Sidebar fixa à esquerda (`w-[220px]`):** Logo `Codit`, navegação principal (`Início`, `Trilhas`, `Projetos`, `Comunidade`, `Mensagens`), separador hairline, e no rodapé da sidebar: acesso compacto a `Aparência`, `Amigos` e `Perfil (@usuário)`.
  - **Área principal fluida:** Ocupa o restante da tela sem barra superior redundante. O topo interno de cada página exibe apenas o **contexto da rota** (ex: título da trilha, abas de arquivo do Sandbox ou busca da comunidade).
- **Mobile / Android Capacitor (`< lg`):**
  - **Bottom Tab Bar fixa (`h-14`):** Máximo 5 ícones limpos (`Início`, `Trilhas`, `Estúdio`, `Feed`, `Chat`) com `pb-[env(safe-area-inset-bottom)]`.
  - **Top Bar minimalista (`h-12`):** Apenas nome da rota à esquerda + ícones discretos de `Aparência` e `Perfil` à direita.

---

## 6. Diretrizes por Módulo do Codit

### A. Página Inicial (`/`) — Menos Pitch, Mais Produto
- **Hero Assimétrico (2 colunas no desktop):**
  - Esquerda: H1 direto (máx. 2 linhas), subtítulo conciso de 2 linhas, **apenas 2 botões** (`Abrir estúdio` como primário âmbar + `Explorar trilhas` como secundário outline).
  - Direita: **Preview vivo e interativo do Sandbox** (`index.html`, output real e uma dica curta do **Octopy** ancorada no rodapé do painel) — sem poluição de badges flutuantes em volta.
- **Substituir a grade genérica de 4 cards:** Use um **Bento Assimétrico** ou **lista estruturada com divisórias hairlines** onde cada área (`Estúdio`, `Comunidade`, `Mensagens & Voz`, `Trilhas`) mostra uma miniatura real da interface (ex: mini-snippet, mini-post `@usuário`, indicador de sala de voz) em vez de texto genérico + ícone.
- **Roadmap:** Apresentar como uma tabela/timeline horizontal compacta em `font-mono` (`01 · Integrado`, `02 · Próxima entrega`, `03 · Planejado`), sem cards grandes.

### B. Estúdio & Sandbox (`/projetos`)
- Layout estilo IDE enxuto: Barra de arquivos compacta (`h-9`) + Editor (`--bg-code`) + Preview isolado lado a lado (em abas no mobile).
- **Painel Octopy (Tutor Socrático):** Dock lateral recolhível ou barra inferior discreta com borda esquerda fina (`border-l-2 border-[var(--octopy-accent)]`), nunca um balão de chat flutuante que cobre o código.

### C. Comunidade (`/comunidade`)
- **Feed em lista contínua (estilo X/GitHub), não cards flutuantes:** Cada projeto/post separado por `border-b border-[var(--border-subtle)]` e `py-5 hover:bg-[var(--bg-elevated)]/40`.
- O único elemento em destaque visual dentro de um post é o **bloco de preview/código clonável** (`rounded-lg border bg-[var(--bg-code)]`).
- Ações (`Curtir`, `Comentar`, `Clonar`) alinhadas à esquerda em `font-mono text-xs`, sem botões coloridos.

### D. Mensagens & Voz (`/mensagens`)
- Layout 2 colunas (lista de conversas/grupos `w-72` + área de chat) com barra de **Sala de Voz** ancorada no topo do grupo quando ativa (`--status-voice`), mostrando participantes e botão de compartilhar tela em uma única linha compacta.

---

## 7. Checklist de Auditoria (Rodar Antes de Aprovar Qualquer Tela)
1. Existe algum gradiente decorativo ou sombra neon? -> **Remover.**
2. Há mais de 2 botões competindo na mesma seção? -> **Reduzir.**
3. O contraste do texto secundário está legível em tela de celular com brilho médio? -> **Ajustar para `--text-secondary`.**
4. Os espaçamentos e bordas funcionam tanto em 390px (Android) quanto em 1440px (Desktop)? -> **Validar sem scroll horizontal.**
5. As tags de código, arquivos e `@usuário` estão em `font-mono`? -> **Padronizar.**