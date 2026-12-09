# Primeiros passos no Codit

Guia para quem vai mexer no código pela primeira vez. O mapa técnico completo está em
[[INDEX]]; aqui fica o caminho mais curto até a primeira mudança.

## 1. O que é o Codit

Plataforma para aprender programação com lições que se corrigem sozinhas, um tutor
(Octopy) que dá pistas em vez de respostas, projetos, turmas e comunidade. O app é um
site estático (Next.js com `output: "export"`) que fala direto com o Supabase. O mesmo
build vira app de computador (Tauri) e de Android (Capacitor).

## 2. Rodar na sua máquina

1. Instale Node.js LTS.
2. `npm ci`
3. `cp .env.example .env.local` e preencha `NEXT_PUBLIC_SUPABASE_URL` e
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`. O resto é opcional e está comentado no arquivo.
4. `npm run dev` e abra `http://localhost:3000`.

Sem Supabase configurado, as páginas públicas abrem, mas login e dados não funcionam.
Para um banco local, instale o Supabase CLI e Docker e rode `supabase start`.

## 3. Comandos do dia a dia

| Comando | Para quê |
|---|---|
| `npm run typecheck` | Checagem de tipos. |
| `npm run lint` | ESLint. Avisos de `max-lines` indicam arquivos para quebrar. |
| `npm run test` | Testes unitários (Vitest). |
| `npm run test:e2e` | Playwright sobre o build estático, com checagem de acessibilidade (axe). |
| `npm run build` | Build de produção em `out/`. Confere a CSP antes. |
| `npm run csp:sync` | Regrava a CSP nos arquivos de plataforma a partir de `csp.config.mjs`. |
| `npm run content:check` | Valida as lições em `content/tracks`. |
| `npm run db:types:check` | Compara `database.types.ts` com o banco (precisa do Supabase local). |
| `npm run docs:stats` | Contagens atuais de rotas, tabelas, migrações e suítes. |

## 4. Onde as coisas ficam

- `src/app/`: rotas. Cada pasta com `page.tsx` é uma página.
- `src/modules/`: regras de negócio e acesso a dados, por domínio (learning, messaging…).
- `src/components/`: interface, sem acesso direto ao banco.
- `supabase/migrations/`: schema do banco. Só se acrescenta arquivo novo, nunca se edita um antigo.
- `supabase/functions/`: Edge Functions (IA, execução de código, push, GitHub).
- `content/`: lições em JSON. Veja `content/README.md`.
- `docs/`: notas técnicas. Comece por [[INDEX]] e [[STATE]].

## 5. Regras que evitam retrabalho

- **Cores:** só tokens (`var(--bg-surface)`, `var(--text-primary)`, `var(--accent-primary)`…).
  Detalhes em [[DESIGN]].
- **Textos:** interface em português. Toda chave nova vai em `pt-br.ts` e `en.ts`.
- **Banco:** toda tabela tem RLS. Colunas protegidas de `profiles` só mudam por RPC.
  Coluna ou RPC nova exige atualizar `src/lib/supabase/database.types.ts`.
- **Segredos:** nunca em `NEXT_PUBLIC_*`. Ficam nos Supabase Secrets.
- **Código de aluno:** roda só em iframe com `sandbox="allow-scripts"`, Worker ou Edge Function.
- **CSP:** mude só `csp.config.mjs` e rode `npm run csp:sync`.
- **Recursos fora do foco do TCC:** ficam atrás de flags desligadas
  (`src/lib/feature-flags.ts`). Para ligar no seu navegador:
  `localStorage.setItem("codit.features", "nameplates,chatWallpapers")`.
- **Commits:** Conventional Commits (`feat:`, `fix:`, `docs:`…).

## 6. Sua primeira mudança

1. Leia a nota de [[INDEX]] do domínio que você vai tocar.
2. Faça a mudança e um teste em `tests/unit/`.
3. Rode `npm run typecheck`, `npm run lint` e o teste do arquivo.
4. Se criou rota, tabela, RPC ou Edge Function, atualize a nota em `docs/` e [[STATE]].
