# Roadmap do Codit

Plano aprovado em 2026-12-10, a partir da revisão de produto da `v0.1.56`.
Tese: o gargalo não é falta de feature. É feature pronta e desligada em produção,
deploy de banco manual e falta de medida. O próximo ciclo vai para ativação,
fundação e conteúdo.

## Prioridade (RICE)

Alcance (R) estimado de 0 a 10, impacto (I) de 0,25 a 3, confiança (C) de 0 a 1,
esforço (E) em semanas-pessoa.

| # | Item | R | I | C | E | RICE | Status |
|---|---|---|---|---|---|---|---|
| 1 | Aplicar `20261217000001` + `npm run content:seed` (tutorial e provas) | 10 | 3 | 1,0 | 0,1 | 300 | Pendente (produção) |
| 2 | `NEXT_PUBLIC_LEGAL_*` + `NEXT_PUBLIC_SANDBOX_ORIGIN` | 10 | 1 | 1,0 | 0,1 | 100 | Pendente (produção) |
| 3 | Secrets `SANDBOX_*` (Judge0/Piston) + VAPID | 6 | 2 | 0,8 | 0,2 | 48 | Pendente (produção) |
| 4 | Histórico de migrações no banco remoto | 10 | 2 | 0,9 | 0,5 | 36 | Pendente (produção), passos abaixo |
| 5 | Funil de alunos novos | 10 | 2 | 0,8 | 1 | 16 | Código pronto; falta aplicar `20261219000001` |
| 6 | E2E do caminho de ouro (cadastro, tutorial, lição, prova, certificado) | 10 | 1,5 | 0,9 | 1 | 13,5 | A fazer |
| 7 | Volume de conteúdo (~10 lições nas 4 a 6 trilhas principais) | 10 | 3 | 0,7 | 3 | 7 | Em andamento (`content/tracks`) |
| 8 | Painel do professor em Turmas | 3 | 2 | 0,5 | 2 | 1,5 | Depois do 5 e do 7 |
| 9 | Quebrar arquivos com mais de 1.300 linhas | 2 | 1 | 0,8 | 2 | 0,8 | Só ao mexer no arquivo |
| 10 | SFU LiveKit para chamadas em grupo | 1 | 1 | 0,3 | 5 | 0,06 | Não fazer |

## Ativação em produção (itens 1 a 4)

O código já está na `master`. Ordem sugerida:

1. **Histórico de migrações.** O banco remoto não tem `supabase_migrations.schema_migrations`
   preenchido, por isso `supabase db push` está proibido. Para corrigir:
   1. Listar no SQL Editor as versões que já existem de fato (conferir objeto a objeto
      as migrações mais recentes, a partir de `20261215000001`).
   2. `npx supabase migration repair --status applied <versões já aplicadas>` com o projeto linkado.
   3. `npx supabase db diff --linked` deve sair vazio para as versões marcadas.
   4. Daí em diante, `npx supabase db push` aplica só o que falta.
2. **Migrações pendentes:** `20261217000001`, `20261218000001` (conferir) e `20261219000001`.
   Depois, `npm run content:seed`.
3. **Variáveis de build:** `NEXT_PUBLIC_LEGAL_CONTROLLER_NAME`, `NEXT_PUBLIC_LEGAL_CONTACT_EMAIL`,
   `NEXT_PUBLIC_SANDBOX_ORIGIN` (publicar `sandbox-host/` antes) e `NEXT_PUBLIC_VAPID_PUBLIC_KEY`.
4. **Supabase Secrets:** `SANDBOX_API_URL`, `SANDBOX_PROVIDER`, `SANDBOX_API_KEY`,
   `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.
5. Conferir no `/admin`, aba Saúde: erros no cliente, aparelhos com push e o funil.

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
