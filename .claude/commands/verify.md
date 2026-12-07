Valide as alterações atuais com foco em economia de tokens ($ARGUMENTS):

1. Se `mcp__context-mode__ctx_batch_execute` estiver disponível, execute nele `npm run typecheck`, `npm run lint` nos arquivos alterados e as suítes `vitest` diretamente afetadas.
2. Caso `context-mode` não esteja instalado, rode `npx tsc --noEmit` e `npx vitest run <testes-afetados> --reporter=dot`.
3. Retorne apenas `PASS` (com os comandos executados) ou as **linhas exatas da falha** sem despejar logs irrelevantes.
