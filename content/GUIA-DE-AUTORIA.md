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

## Conteúdo atual (`v0.1.52`: 10 trilhas, 93 lições, todas interativas)

| Trilha | Linguagem | Nível | Lições |
|---|---|---|---|
| `logica-do-dia-a-dia` | python | iniciante | 12 |
| `fundamentos-python` | python | iniciante | 4 |
| `python-fundamentos` | python | iniciante | 12 |
| `ciencia-e-natureza` | python | intermediário | 10 |
| `fundamentos-javascript` | javascript | iniciante | 12 |
| `desafios-do-cotidiano` | javascript | iniciante | 10 |
| `algoritmos-e-logica` | javascript | intermediário | 8 |
| `typescript-essencial` | typescript | iniciante | 9 |
| `sql-na-pratica` | sql | iniciante | 9 |
| `html-css-pratica` | html | iniciante | 7 |

**Lacuna principal:** quase tudo é iniciante. Não há nada avançado, e SQL, HTML/CSS e
TypeScript não passam do básico.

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
- `estimated_minutes`, `xp_reward`: hoje variam de 20 a 30.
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
    - Funções de janela, se o sql.js suportar: verifique com `content:verify`.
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

## Cuidados

- Slug de lição é único em todas as trilhas. Mudar um slug existente quebra o progresso dos alunos.
- Trilha nova: escolha `order_index`, `difficulty` e `level`.
- Trocar de trilha pelo título já funciona para qualquer quantidade de trilhas.
- Nada de cor, HTML ou script no `content_md` além do Markdown simples: títulos `##`/`###`, listas, código inline e blocos de código.
