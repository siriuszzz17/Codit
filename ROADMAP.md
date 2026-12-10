# Roadmap do Codit

Plano aprovado em 2026-12-10, a partir da revisão de produto da `v0.1.56`.
Tese: o gargalo não é falta de feature, é falta de medida e de garantia de que o
fluxo principal funciona. Na conferência de produção (2026-12-10) a maior parte da
ativação já estava feita; o próximo ciclo vai para medir, testar o caminho de ouro
e ligar a CSP estrita.

## Prioridade (RICE)

Alcance (R) estimado de 0 a 10, impacto (I) de 0,25 a 3, confiança (C) de 0 a 1,
esforço (E) em semanas-pessoa.

| # | Item | R | I | C | E | RICE | Status |
|---|---|---|---|---|---|---|---|
| 1 | Aplicar `20261217000001` + `npm run content:seed` (tutorial e provas) | 10 | 3 | 1,0 | 0,1 | 300 | Feito (já estava aplicado) |
| 2 | `NEXT_PUBLIC_LEGAL_*` + `NEXT_PUBLIC_SANDBOX_ORIGIN` | 10 | 1 | 1,0 | 0,1 | 100 | LEGAL e VAPID feitos; CSP estrita pendente |
| 3 | Secrets `SANDBOX_*` (Judge0/Piston) + VAPID | 6 | 2 | 0,8 | 0,2 | 48 | Feito (smoke `nodejs` aprovado em produção) |
| 4 | Histórico de migrações no banco remoto | 10 | 2 | 0,9 | 0,5 | 36 | Feito (histórico alinhado, 81/81) |
| 5 | Funil de alunos novos | 10 | 2 | 0,8 | 1 | 16 | Feito (aplicado; aparece no próximo deploy web) |
| 6 | E2E do caminho de ouro (cadastro, tutorial, lição, prova, certificado) | 10 | 1,5 | 0,9 | 1 | 13,5 | A fazer |
| 7 | Volume de conteúdo (~10 lições nas 4 a 6 trilhas principais) | 10 | 3 | 0,7 | 3 | 7 | Já atendido: 361 lições, cerca de 10 por trilha |
| 8 | Painel do professor em Turmas | 3 | 2 | 0,5 | 2 | 1,5 | Depois do 5 e do 7 |
| 9 | Quebrar arquivos com mais de 1.300 linhas | 2 | 1 | 0,8 | 2 | 0,8 | Só ao mexer no arquivo |
| 10 | SFU LiveKit para chamadas em grupo | 1 | 1 | 0,3 | 5 | 0,06 | Não fazer |

## Ativação em produção

Conferido em 2026-12-10:

- Histórico de migrações remoto alinhado com o repositório. `npx supabase db push --remote` é o caminho daqui em diante.
- `20261217000001` e `20261218000001` já estavam aplicadas; `20261219000001` (funil) e `20261219000002` aplicadas nesta data.
- Conteúdo do banco igual a `content/tracks`: 34 trilhas, 361 lições, 170 questões de prova.
- Secrets do runner remoto, VAPID, TURN e variáveis `NEXT_PUBLIC_LEGAL_*` e VAPID na Vercel presentes.
- Corrigido: a exclusão de conta falhava para todos os usuários (trigger antigo de storage ainda vivo). Ver `20261219000002`.

Falta:

1. **CSP estrita.** Publicar `sandbox-host/` como projeto Vercel separado, gerar um preview do app com
   `NEXT_PUBLIC_SANDBOX_ORIGIN` + `CODIT_STRICT_CSP=1` (`npm run csp:sync`), rodar uma lição de cada motor
   (JS, Python, SQL, React) no preview e só então ligar em produção e lançar Android/desktop.
2. **Revisão jurídica** de `/privacidade` e `/termos`.

## Funil de alunos novos (item 5)

A RPC `admin_product_funnel(p_days)` calcula, para quem se cadastrou no período:
tentou uma lição, passou numa lição, voltou após 1 dia, voltou após 7 dias e fez uma prova.
Usa só tabelas existentes (`profiles`, `exercise_submissions`, `track_exam_attempts`).
Nenhum evento novo é coletado no cliente, então nada muda na política de privacidade.
Os números aparecem em `/admin`, aba Saúde.

Metas para revisar depois de 30 dias de dados: tentou ≥ 70% dos cadastros,
voltou após 7 dias ≥ 20% dos elegíveis.

## E2E do caminho de ouro (item 6)

Hoje `tests/e2e/learning-lessons.spec.ts` cobre cadastro e duas lições. Falta o fluxo
tutorial, prova e certificado. Requisitos antes de escrever o teste:

- o job `e2e` do CI precisa rodar `npm run content:seed` contra o Supabase local,
  senão a prova não tem questões;
- conferir se o tutorial obrigatório trava as lições que o spec atual abre direto por slug.

## O que não fazer

Congelado: manter funcionando, sem evoluir.

- **Agentes Codex/Claude, terminal e MCP no desktop:** já atrás da flag `localTools` (desligada).
- **AI Gateway com vários provedores, BYOK e seletor de modelos:** o tutor da lição basta para alunos.
- **Chamadas em grupo, compartilhamento de tela no Android e SFU:** manter chamadas 1:1.
- **Colaboração Yjs no estúdio:** só expandir se o uso em Turmas aparecer.
- **Personalização cosmética** (faixas de nome, fontes, fundos, temas sazonais): nada novo.
- **Instalador desktop:** manutenção mínima; Web/PWA e Android são os canais principais.
