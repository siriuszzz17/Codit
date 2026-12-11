# Guia de autoria das lições interativas

Guia para criar lições novas no Codit. O formato curto está em `content/README.md`; este
arquivo explica as regras, o que o verificador confere e como fazer lições que vão além
do básico.

## Onde ficam

- Uma trilha por arquivo: `content/tracks/<slug-da-trilha>.json`. O formato completo está em `content/schema.mjs`.
- A configuração interativa fica num bloco ` ```codit-interaction ` dentro do `content_md` da lição.
  - O schema está em `src/modules/learning/lesson-interaction.ts`.
  - O aluno não vê esse bloco, e o Octopy (o tutor de IA) também não o recebe.
- Não se escreve SQL nem migração para conteúdo novo: tudo é JSON versionado.

## Conteúdo atual (35 trilhas, 369 lições, todas interativas)

| Trilha | Linguagem | Nível | Lições |
|---|---|---|---|
| `primeiros-passos-programacao` (tutorial) | python | iniciante | 16 |
| `logica-do-dia-a-dia` | python | iniciante | 12 |
| `fundamentos-python` | python | iniciante | 4 |
| `python-textos` | python | iniciante | 10 |
| `python-listas-e-dicionarios` | python | iniciante | 10 |
| `python-dados-do-dia-a-dia` | python | intermediário | 10 |
| `python-fundamentos` | python | iniciante | 12 |
| `ciencia-e-natureza` | python | intermediário | 10 |
| `python-alem-do-basico` | python | intermediário | 13 |
| `python-avancado` | python | avançado | 13 |
| `fundamentos-javascript` | javascript | iniciante | 12 |
| `desafios-do-cotidiano` | javascript | iniciante | 10 |
| `javascript-primeiros-programas` | javascript | iniciante | 10 |
| `javascript-arrays-na-pratica` | javascript | iniciante | 10 |
| `javascript-textos-e-numeros` | javascript | intermediário | 10 |
| `javascript-alem-do-basico` | javascript | intermediário | 14 |
| `javascript-avancado` | javascript | avançado | 12 |
| `algoritmos-e-logica` | javascript | intermediário | 8 |
| `caca-ao-bug` (4 lições JS e 4 de Python, desbloqueia como trilha de JavaScript) | javascript | intermediário | 8 |
| `algoritmos-avancados` | javascript | avançado | 14 |
| `typescript-primeiros-tipos` | typescript | iniciante | 10 |
| `typescript-essencial` | typescript | iniciante | 9 |
| `typescript-alem-do-basico` | typescript | intermediário | 11 |
| `sql-na-pratica` | sql | iniciante | 9 |
| `sql-primeiras-consultas` | sql | iniciante | 10 |
| `sql-mao-na-massa` | sql | iniciante | 10 |
| `sql-juntando-tabelas` | sql | intermediário | 10 |
| `sql-relatorios-de-verdade` | sql | intermediário | 12 |
| `sql-avancado` | sql | avançado | 12 |
| `html-css-pratica` | html | iniciante | 7 |
| `html-primeira-pagina` | html | iniciante | 10 |
| `css-layout-na-pratica` | html | iniciante | 10 |
| `dom-primeiros-scripts` | html | intermediário | 10 |
| `html-css-acessivel` | html | intermediário | 11 |
| `interfaces-interativas` | html | avançado | 10 |

**Lacunas que sobram:**

- TypeScript não tem trilha avançada. Os testes só enxergam o comportamento em tempo de execução, então tipos condicionais e mapeados não têm como ser cobrados.
- JS assíncrono (`Promise`, `async`/`await`) não tem lição: os testes de JS são síncronos.
- Fundamentos de Python ainda tem só 4 lições (as trilhas `python-textos` e `python-listas-e-dicionarios` cobrem o mesmo nível).
- CSS não tem como testar layout de verdade (larguras, quebras de linha, `:hover`): o iframe do app é oculto, então os testes leem `getComputedStyle` e o CSSOM.

## Linguagens suportadas e como os testes funcionam

O app suporta só `javascript`, `typescript`, `python`, `sql` e `html`. Uma linguagem nova
exige um runner novo no código (`src/modules/learning/lesson-language-runner.ts`).

| Linguagem | Onde roda | `expression` | `expected` |
|---|---|---|---|
| JS / TS | Sandbox | Chamada da função do aluno, ex.: `paraCelsius(212)` | Valor JSON (número, string, array, objeto, bool) |
| Python | Pyodide | Chamada da função, ex.: `tem_luz(True, False)` | Valor JSON (`true`, `false`, listas...) |
| SQL | sql.js | O setup da tabela: `CREATE TABLE ...; INSERT ...;`. A consulta do aluno roda depois. | Linhas como matriz de strings: `[["57.5"]]` |
| HTML / CSS | Documento renderizado | JS sobre o DOM, ex.: `document.querySelectorAll("ul > li").length`. Para CSS: `getComputedStyle(document.querySelector(...)).color` | Valor JSON |

São os `test_cases` que decidem a aprovação. XP, revisão espaçada e certificados não mudam.

## Campos de cada lição

- `slug`: único em todas as trilhas.
- `title`, `summary`.
- `content_md`, `starter_code`, `solution_code`.
- `language`, `difficulty`: `beginner`, `intermediate` ou `advanced`.
- `estimated_minutes`, `xp_reward`: de 20 a 30 nas iniciantes; de 30 a 50 nas intermediárias e avançadas; 60 nos projetos-cápsula.
- `hints`: exatamente 3 dicas.
  - Nível 1, "Conceito".
  - Nível 2, "Pista".
  - Nível 3, "Quase lá".
- `test_cases`: cada um com `id`, `label`, `expression` e `expected`.
- `concepts`: lista de conceitos. Alimenta o domínio de conceitos e a revisão espaçada.

A ordem das lições no arquivo define a ordem na trilha.

## O `content_md`

````
### Desafio
Situação do dia a dia (quem, o quê, por quê) + o que a função deve fazer.

### Regras
- assinatura e tipos dos parâmetros
- casos especiais

```codit-interaction
{ ... }
```
````

- O título "Desafio" (ou "Objetivo") vira o card que fica sempre visível.
- "Regras" vai para a parte recolhida "Regras e detalhes".

## O bloco `codit-interaction`

```json
{
  "version": 1,
  "mode": "code | blocks | order",
  "scene": { "kind": "lamp", "caption": "...", "success": "...", "fail": "..." },
  "blocks": { "template": "def f(a, b):\n    return {{0}} {{1}} {{2}}\n", "chips": ["a", "and", "b", "or", "not"] },
  "order": { "lines": ["linha 1 na ordem certa", "linha 2", "..."] },
  "playground": {
    "prompt": "...",
    "expression": "f({{x}}, {{y}})",
    "output": "boolean | number | text",
    "max": 100,
    "onValues": ["..."],
    "controls": [
      { "type": "toggle", "id": "x", "label": "...", "default": true },
      { "type": "number", "id": "y", "label": "...", "min": 0, "max": 40, "step": 1, "default": 20 },
      { "type": "select", "id": "z", "label": "...", "options": [{ "label": "...", "value": "..." }], "default": 0 },
      { "type": "text", "id": "w", "label": "...", "default": "" }
    ]
  }
}
```

### Os 3 modos

**`code`:** editor livre.
- O `starter_code` não pode passar nos testes; o verificador confere isso.
- É o modo para lições intermediárias e avançadas.

**`blocks`:** o aluno arrasta chips para as lacunas.
- Lacunas `{{0}}`, `{{1}}`... em sequência, sem repetir.
- No máximo 16 chips, com distratores.
- O template preenchido precisa ser igual à `solution_code`.
- No `starter_code`, use o template com `___` nas lacunas. É a reserva para versões antigas do app.

**`order`:** o aluno ordena as linhas.
- `order.lines` vai na ordem correta, de 2 a 16 linhas de até 160 caracteres.
- O app embaralha as linhas.
- Juntas, as linhas precisam formar a `solution_code`, com a indentação dentro de cada linha.
- No `starter_code`, use as linhas embaralhadas.

### Cena (`scene.kind`)

Uma das 16 cenas de `src/components/learning/scenes/`:

- `lamp`, `plant`, `traffic`, `rocket`, `vault`, `coffee`, `cake`, `robot`
- `thermostat`, `register`, `conveyor`, `bridge`, `aquarium`, `music`, `heart`, `weather`

A cena mostra o progresso (testes aprovados sobre o total) e a falha ou o sucesso.
`caption`, `success` e `fail` têm até 160 caracteres.

### Laboratório (`playground`, opcional)

Roda a função do aluno com os valores dos controles, e a cena reage ao resultado.

- Regras:
  - De 1 a 4 controles.
  - `id` em `snake_case` com até 24 caracteres.
  - Cada `{{id}}` da expressão precisa existir nos controles.
  - O `default` de `number` precisa estar dentro de `min` e `max`.
- Tipos de `output`:
  - `boolean`: liga ou desliga a cena.
  - `number`: preenche a cena até `max`.
  - `text`: só liga a cena para os valores em `onValues`.
- Use só em JS/TS/Python com função pura. Em SQL e HTML não faz sentido.

## Ordem das trilhas e mini prova

- **Tutorial:** uma única trilha com `"category": "tutorial"` (o check recusa duas). Ela abre as trilhas iniciantes.
- **Níveis:** a intermediária de uma linguagem abre quando o aluno conclui uma iniciante **da mesma linguagem**; a avançada, quando conclui uma intermediária. Concluir = todas as lições + mini prova aprovada.
- **`exam`:** toda trilha publicada termina com exatamente 5 questões (`npm run content:check` falha sem elas):

```json
{ "prompt": "O que este código mostra?", "code": "print(2 + 3)", "code_language": "python",
  "options": ["5", "23", "Dá erro", "2 + 3"], "answer": 0, "explanation": "Soma de números." }
```

  - 2 a 5 opções sem repetir; `answer` é o índice da certa. Varie a posição da resposta entre as questões.
  - Questão com código: confira a saída rodando o código de verdade antes de publicar.
  - O aluno aprova com 4 de 5. Reprovado, espera 1 minuto e só vê quais errou; aprovado vê o gabarito e a `explanation`.

## Explicação animada (`codit-explainer`, trilha tutorial)

- Bloco ` ```codit-explainer ` no `content_md` (schema em `src/modules/learning/lesson-explainer.ts`, espelhado em `content/schema.mjs`): `intro` (markdown curto), `scenarios` (código + passos) e `recap`.
- Os passos não se escrevem à mão: `scripts/explainer-trace.py` roda o código Python com `sys.settrace` e gera linha, memória (por chamada de função), saída e retorno de cada passo.
- O tutorial é gerado a partir de `content/src/tutorial.mjs` com `node scripts/build-tutorial-track.mjs` (usa `py` no Windows ou `PYTHON`). Cada passo precisa de uma fala (`notes` por linha, `linha:kind` ou função); o script falha se faltar alguma.
- `checkpoint.step` é o índice do passo escondido até o aluno responder a pergunta de previsão.

## Comandos e fluxo para publicar

1. Edite o JSON e rode `npm run content:check`. Ele valida o schema e os modos `blocks`/`order`, e também roda no CI.
2. Rode `npm run content:verify [slug-da-trilha]`. Ele confere três coisas:
   - A `solution_code` de cada lição passa em todos os testes.
   - O laboratório roda com os valores padrão.
   - O `starter_code` do modo `code` não passa.
3. A meta é "N lições conferidas, 0 com problema".
4. Commit, PR, CI verde e merge.
5. **Só depois** que a Vercel e o release estiverem no ar, rode `npm run content:seed`. Ele faz upsert por slug e pode rodar quantas vezes precisar.
   - Precisa de `SUPABASE_URL` e da chave de serviço só no terminal, obtida com `npx supabase projects api-keys`. A chave nunca vai em `NEXT_PUBLIC_*`.

## Como fazer lições que não sejam superficiais

- **Progressão por trilha:**
  - Começo: `blocks`, para aprender a sintaxe.
  - Depois: `order`, para entender a sequência.
  - Do meio para o fim: `code`.
  - Lições intermediárias e avançadas devem ser quase todas `code`.
- **Testes que exigem entender o conceito, não acertar um exemplo:**
  - De 4 a 6 casos, incluindo casos-limite: vazio, zero, negativo, empate, duplicados, maiúsculas e acentos, `None`/`null`.
  - O `label` diz o que está sendo testado ("Lista vazia devolve 0").
- **Conceitos mais profundos para cobrir:**
  - **JS/TS:**
    - Closures, `map`/`filter`/`reduce`, imutabilidade, objetos aninhados, desestruturação.
    - Ordenação com comparador, `Set`/`Map`, recursão, memoização.
    - Generics, union types e narrowing, tipos utilitários.
    - Validação de dados, parsing de strings e datas.
    - Algoritmos: busca binária, dois ponteiros, janela deslizante, BFS em grade.
  - **Python:**
    - Compreensões, dicionários e `Counter`, tuplas e desempacotamento.
    - Funções de ordem superior, `sorted` com `key`, `*args`/`**kwargs`.
    - Classes e dataclasses, exceções, geradores, recursão, pilhas e filas.
  - **SQL:**
    - JOINs (inner, left, autojoin), `GROUP BY` + `HAVING`, subconsultas, `CASE`.
    - Funções de janela (`ROW_NUMBER`, `RANK`, `LAG`, `NTILE`, molduras `ROWS BETWEEN`), CTE recursiva e `ON CONFLICT`: o sql.js suporta todas.
    - Datas como texto, `NULL` com `COALESCE`, `DISTINCT`, ranking/top-N.
  - **HTML/CSS:**
    - Semântica (`header`, `nav`, `main`, `article`) e formulários com `label`/`for`.
    - Acessibilidade (`alt`, `aria-*`), tabelas.
    - Flexbox e grid verificados via `getComputedStyle`, especificidade, variáveis CSS, media queries.
- **Projetos-cápsula:** no fim de cada trilha, 1 ou 2 lições que combinam vários conceitos. Exemplos: carrinho com desconto e frete, ranking de notas, relatório de vendas em SQL, página de perfil acessível.
- **Tom:** situações do cotidiano com personagens (a Bia, a loja, a feira). Textos curtos, em pt-BR. Código e identificadores em português, como nas lições atuais (`tem_luz`, `vendas_lab`).
- **Dicas:**
  - A dica 3 quase entrega a resposta.
  - As dicas 1 e 2 ensinam o conceito sem dar a resposta.

## Limites dos runners (o que aprendemos nas trilhas avançadas)

- **Tempo:**
  - JS/TS: 4 s para todos os testes juntos no app. O `content:verify` dá 2 s por teste.
  - Python: 5 s para todos os testes juntos no Pyodide, que é algumas vezes mais lento que o Python local. O `content:verify` não tem limite de tempo em Python.
- **Testes de desempenho:** use uma entrada grande em que a solução certa leve poucos milissegundos e a ingênua (O(n²), recursão sem memória) leve segundos. Meça as duas antes de publicar. Exemplo de armadilha: um cache LRU com `Map` fica lento se o teste faz muitos despejos seguidos, porque o `Map` acumula buracos no começo; um teste com mais acertos que despejos mede o que importa.
- **Python:** todos os testes rodam no mesmo namespace. Cada teste cria os próprios objetos. Para cobrar uma exceção, ponha uma função de apoio no fim do código inicial e da solução (`capturar_erro`), marcada como "não precisa mexer".
- **JS/TS:** os testes são síncronos. Para tempo (debounce, agendamentos), entregue um relógio falso no código de apoio, como em `jsa-debounce-busca`.
- **SQL:** os valores saem como texto (`100.0` vira `"100"`). Arredonde com `ROUND` e ordene sempre. A resposta pode ter vários comandos; vale a última tabela.
- **HTML:** o documento fica num iframe escondido. `focus()`, tamanho de layout e media queries de largura não funcionam ali: confira media queries e grid pelas regras do CSSOM. Uma `transition` atrasa o `getComputedStyle` no verificador (que usa uma página visível): desligue a transição dentro do teste. Formulário com `submit` não dispara no iframe sem `allow-forms`: use botões com `click`.
- **Mutantes:** antes de publicar, escreva 2 ou 3 soluções erradas plausíveis (esquecer o empate, comparar texto em vez de número, `in` em vez de `Object.hasOwn`) e confira que cada uma falha em algum teste.

## Cuidados

- Slug de lição é único em todas as trilhas. Mudar um slug existente quebra o progresso dos alunos.
- Trilha nova: escolha `order_index`, `difficulty` e `level`.
- Trocar de trilha pelo título já funciona para qualquer quantidade de trilhas.
- Nada de cor, HTML ou script no `content_md` além do Markdown simples: títulos `##`/`###`, listas, código inline e blocos de código.
