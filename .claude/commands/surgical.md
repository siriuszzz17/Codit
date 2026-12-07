Modo cirúrgico estrito para: $ARGUMENTS

1. Consulte `docs/INDEX.md` primeiro (zero `Glob`/`Grep` cego).
2. Leia apenas a janela de linhas necessária (`offset` + `limit`) dos arquivos-alvo.
3. Aplique `Edit` tocando exclusivamente as linhas estritamente necessárias — proibido renomear variáveis vizinhas, reformatar o arquivo ou adicionar boilerplate.
4. Valide apenas o módulo afetado (`context-mode` se instalado, ou `npx vitest run <arquivo-teste> --reporter=dot` + `npx tsc --noEmit`) e responda em até 5 linhas.
