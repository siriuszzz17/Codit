// Fonte da trilha tutorial "Primeiros passos na programação".
// Gere o JSON com: node scripts/build-tutorial-track.mjs
//
// Cada lição tem:
//   explainer: texto do conceito + cenários (código que roda passo a passo) + resumo.
//     notes: fala de cada linha. Chave "linha" ou "linha:call" / "linha:return".
//     Valor: texto, lista (uma fala por visita à linha) ou função (s) => texto,
//     com s.visit, s.v (variáveis), s.ret, s.next (próxima linha) e s.out.
//   challenge + interaction + starter/solution + test_cases: a atividade de fixação.

/** Modo blocos: o template usa {{0}}, {{1}}...; answers preenche as lacunas na ordem. */
function blocks(template, chips, answers) {
  const solution = template.replace(/\{\{(\d+)\}\}/g, (_, index) => answers[Number(index)]);
  const starter = template.replace(/\{\{\d+\}\}/g, "___");
  return { blocks: { template, chips }, starter, solution };
}

/** Modo ordenar: o aluno recebe as linhas embaralhadas (ordem fixa) e põe na ordem certa. */
function order(lines, shuffle) {
  return {
    order: { lines },
    starter: `${shuffle.map((index) => lines[index]).join("\n")}\n`,
    solution: `${lines.join("\n")}\n`,
  };
}

function hints(concept, clue, almost) {
  return [
    { level: 1, title: "Conceito", content: concept },
    { level: 2, title: "Pista", content: clue },
    { level: 3, title: "Quase lá", content: almost },
  ];
}

function tests(...cases) {
  return cases.map(([label, expression, expected], index) => ({
    id: `t${index + 1}`,
    label,
    expression,
    expected,
  }));
}

const show = (value) => (typeof value === "string" ? `"${value}"` : value === true ? "True" : value === false ? "False" : String(value));

// ---------------------------------------------------------------------------
// 1. O que é programar
// ---------------------------------------------------------------------------
const l1 = blocks(
  "def saudacao():\n    return {{0}}\n",
  ['"Olá, mundo!"', "Olá, mundo!", '"Olá, mundo!', "print"],
  ['"Olá, mundo!"'],
);

const lessonProgramar = {
  slug: "pp-o-que-e-programar",
  title: "O que é programar",
  summary: "Um programa é uma lista de instruções que o computador segue, uma linha de cada vez.",
  explainer: {
    intro: `
Programar é escrever instruções para o computador seguir. Ele não adivinha nada: faz exatamente o que está escrito, **uma linha de cada vez, de cima para baixo**.

Pense numa receita de bolo. Se você assar antes de misturar a massa, o bolo sai errado. Com programas é igual: a ordem das linhas muda o resultado.

A instrução \`print(...)\` mostra uma mensagem na tela. O texto vai entre aspas, assim: \`"Olá"\`. As aspas avisam ao computador que aquilo é um texto pronto, e não um comando.

Aperte **Próximo** para ver o programa rodando. A linha destacada é a que acabou de rodar, e o que ela mostra aparece na saída.
`,
    scenarios: [
      {
        label: "Receita certa",
        code: `
print("1. Misturar a massa")
print("2. Colocar na forma")
print("3. Assar por 40 minutos")
print("Bolo pronto!")
`,
        notes: {
          1: "O computador começa pela primeira linha. O `print` mostra na saída o texto que está entre aspas.",
          2: "Terminou a linha 1, então ele desce para a linha 2. Ele nunca pula linhas por conta própria.",
          3: "Mais uma linha, mais uma mensagem na saída, sempre na ordem em que foram escritas.",
          4: "Última linha. Depois dela não há mais instruções, então o programa termina.",
        },
        checkpoint: {
          step: 2,
          question: "Qual mensagem aparece agora?",
          options: ["3. Assar por 40 minutos", "Bolo pronto!", "1. Misturar a massa"],
          answer: 0,
          explain: "O programa segue a ordem: depois da linha 2 vem a linha 3.",
        },
      },
      {
        label: "Ordem trocada",
        code: `
print("1. Colocar na forma")
print("2. Assar por 40 minutos")
print("3. Misturar a massa")
print("Bolo pronto?")
`,
        notes: {
          1: "Mesmas instruções, ordem diferente. O computador não sabe que isso está errado: ele só obedece.",
          2: "Assou a forma vazia! O computador faz o que está escrito, mesmo que não faça sentido.",
          3: "Só agora a massa é misturada. Tarde demais.",
          4: "A ordem das linhas é parte do programa. Trocar a ordem muda o resultado.",
        },
      },
    ],
    recap: [
      "Um programa é uma lista de instruções.",
      "O computador roda uma linha por vez, de cima para baixo.",
      '`print("...")` mostra um texto na tela, e o texto vai entre aspas.',
    ],
  },
  challenge: `
### Desafio
O robô da Bia responde o que o programa mandar. Faça ele dizer a frase **Olá, mundo!**.

Arraste o bloco certo para a lacuna. Não se preocupe com a linha \`def saudacao():\`: ela só dá um nome ao programa, e você vai entender isso na lição de funções. O \`return\` entrega a resposta.

### Regras
- A resposta precisa ser exatamente o texto \`Olá, mundo!\`.
- Lembre: texto vai entre aspas, abrindo e fechando.
`,
  interaction: {
    version: 1,
    mode: "blocks",
    scene: {
      kind: "robot",
      caption: "O robô repete a frase que o seu programa devolver.",
      success: "O robô disse: Olá, mundo!",
      fail: "O robô travou. Será que faltaram as aspas?",
    },
    blocks: l1.blocks,
  },
  starter_code: l1.starter,
  solution_code: l1.solution,
  language: "python",
  difficulty: "beginner",
  estimated_minutes: 6,
  xp_reward: 20,
  hints: hints(
    "Texto em Python fica entre aspas: uma no começo e outra no fim.",
    "Dos blocos com a frase, só um abre e fecha as aspas.",
    'Use o bloco `"Olá, mundo!"`, com as duas aspas.',
  ),
  test_cases: tests(
    ["O robô diz Olá, mundo!", "saudacao()", "Olá, mundo!"],
    ["A resposta é um texto", "type(saudacao()).__name__", "str"],
  ),
  concepts: ["sequência", "strings"],
};

// ---------------------------------------------------------------------------
// 2. Variáveis
// ---------------------------------------------------------------------------
const l2 = blocks(
  "def total_figurinhas():\n    figurinhas = {{0}}\n    figurinhas = figurinhas + {{1}}\n    return {{2}}\n",
  ["3", "4", "figurinhas", '"figurinhas"', "10"],
  ["3", "4", "figurinhas"],
);

const lessonVariaveis = {
  slug: "pp-variaveis",
  title: "Variáveis: caixas com nome",
  summary: "Guarde valores com um nome para usar e mudar depois.",
  explainer: {
    intro: `
Uma **variável** é como uma caixa com etiqueta: o programa guarda um valor nela para usar depois.

\`pontos = 10\` se lê assim: "guarde 10 na caixa chamada \`pontos\`". O sinal \`=\` não é o "igual" da matemática. Ele quer dizer **guardar**.

Se você guardar outro valor na mesma caixa, o valor antigo é jogado fora. E dá para calcular o novo valor a partir do antigo: \`pontos = pontos + 5\` pega o que está na caixa, soma 5 e guarda o resultado de volta.

Acompanhe a coluna **Memória**: cada caixa aparece com o nome e o valor guardado.
`,
    scenarios: [
      {
        label: "Placar do jogo",
        code: `
pontos = 0
pontos = pontos + 10
pontos = pontos + 5
jogador = "Bia"
print(jogador, "fez", pontos, "pontos")
`,
        notes: {
          1: "Criamos a caixa `pontos` e guardamos 0 nela. Olhe a memória: a caixa apareceu.",
          2: "O Python resolve o lado direito primeiro: `pontos + 10` é 0 + 10, que dá 10. Depois guarda o 10 na própria caixa `pontos`.",
          3: "De novo: 10 + 5 dá 15. O valor antigo, 10, foi trocado pelo novo.",
          4: 'Uma caixa nova, `jogador`, agora com um texto: "Bia".',
          5: "O `print` mostra várias coisas separadas por vírgula. Onde está o nome de uma caixa, ele usa o valor guardado.",
        },
        checkpoint: {
          step: 2,
          question: "Depois de `pontos = pontos + 5`, quanto vale `pontos`?",
          options: ["5", "15", "10"],
          answer: 1,
          explain: "A caixa tinha 10. O Python calcula 10 + 5 e guarda 15 no lugar do valor antigo.",
        },
      },
    ],
    recap: [
      "Variável é um nome que guarda um valor.",
      "O `=` quer dizer guardar: o lado direito é calculado primeiro e o resultado vai para a caixa da esquerda.",
      "Guardar de novo na mesma variável troca o valor antigo.",
    ],
  },
  challenge: `
### Desafio
A Bia tinha **3** figurinhas e ganhou mais **4** do irmão. Monte o programa que guarda as figurinhas, soma as novas e devolve o total.

### Regras
- Comece guardando 3 na variável \`figurinhas\`.
- Some 4 a ela.
- Devolva a variável (sem aspas: com aspas seria o texto "figurinhas", e não o valor da caixa).
`,
  interaction: {
    version: 1,
    mode: "blocks",
    scene: {
      kind: "aquarium",
      caption: "Cada figurinha vira um peixinho no aquário.",
      success: "Sete peixinhos nadando: a conta fechou!",
      fail: "O aquário não encheu do jeito certo.",
    },
    blocks: l2.blocks,
  },
  starter_code: l2.starter,
  solution_code: l2.solution,
  language: "python",
  difficulty: "beginner",
  estimated_minutes: 7,
  xp_reward: 20,
  hints: hints(
    "Uma variável guarda um valor, e `figurinhas = figurinhas + 4` atualiza o que está guardado.",
    "Primeiro o valor inicial (3), depois o que ela ganhou (4).",
    "As lacunas ficam: `3`, `4` e `figurinhas` sem aspas.",
  ),
  test_cases: tests(
    ["A Bia fica com 7 figurinhas", "total_figurinhas()", 7],
    ["O total é um número, não um texto", "type(total_figurinhas()).__name__", "int"],
  ),
  concepts: ["variáveis"],
};

// ---------------------------------------------------------------------------
// 3. Tipos de dados
// ---------------------------------------------------------------------------
const l3 = blocks(
  'def idade_no_ano_que_vem():\n    idade_texto = "15"\n    idade = {{0}}(idade_texto)\n    return idade {{1}} 1\n',
  ["int", "str", "+", "-", "print"],
  ["int", "+"],
);

const lessonTipos = {
  slug: "pp-tipos-de-dados",
  title: "Tipos de dados: número, texto e lógico",
  summary: "Cada valor tem um tipo, e o tipo decide o que dá para fazer com ele.",
  explainer: {
    intro: `
Todo valor tem um **tipo**. Os três mais usados:

- **números**: inteiros como \`7\` e \`-3\`, ou decimais como \`2.5\` (com ponto, não vírgula);
- **textos**: qualquer coisa entre aspas, como \`"Bia"\` ou \`"42"\`;
- **lógicos**: só dois valores, \`True\` (verdadeiro) e \`False\` (falso).

O tipo muda o resultado. \`7 + 3\` soma e dá \`10\`. Já \`"7" + "3"\` junta os dois textos e dá \`"73"\`.

Para transformar um texto em número, use \`int("7")\`. Para o contrário, \`str(7)\`. Na memória, o tipo de cada valor aparece embaixo dele.
`,
    scenarios: [
      {
        label: "Somando idades",
        code: `
idade = 15
nome = "Leo"
ano_que_vem = idade + 1
texto = "15" + "1"
convertido = int("15") + 1
maior_de_idade = False
print(nome, ano_que_vem, texto, convertido)
`,
        notes: {
          1: "`15` sem aspas é um número inteiro.",
          2: 'Com aspas, "Leo" é um texto.',
          3: "Número mais número é uma conta: 15 + 1 dá 16.",
          4: 'Texto mais texto junta os pedaços: "15" + "1" vira "151". Não é conta!',
          5: '`int("15")` transforma o texto em número. Agora sim, 15 + 1 dá 16.',
          6: "`False` é um valor lógico: quer dizer não, falso. Repare que não leva aspas.",
          7: "O `print` mostra os valores. Na saída, o texto aparece sem as aspas.",
        },
        checkpoint: {
          step: 3,
          question: 'Quanto vale `"15" + "1"`?',
          options: ["16", '"151"', "Dá erro"],
          answer: 1,
          explain: "Os dois são textos, então o + junta os pedaços em vez de somar.",
        },
      },
    ],
    recap: [
      "Números fazem contas; textos ficam entre aspas e o + junta os pedaços.",
      "`True` e `False` são os valores lógicos, sem aspas.",
      '`int("7")` vira número e `str(7)` vira texto.',
    ],
  },
  challenge: `
### Desafio
O Leo digitou a idade num formulário e ela chegou como texto: \`"15"\`. Transforme o texto em número e devolva a idade que ele vai ter no ano que vem.

### Regras
- \`idade_texto\` é um texto. Converta antes de fazer a conta.
- A resposta é um número: 16.
`,
  interaction: {
    version: 1,
    mode: "blocks",
    scene: {
      kind: "cake",
      caption: "O bolo de aniversário ganha as velinhas da idade nova.",
      success: "Parabéns, Leo! 16 velinhas no bolo.",
      fail: "As velinhas não bateram. A idade ainda é texto?",
    },
    blocks: l3.blocks,
  },
  starter_code: l3.starter,
  solution_code: l3.solution,
  language: "python",
  difficulty: "beginner",
  estimated_minutes: 7,
  xp_reward: 20,
  hints: hints(
    "Não dá para somar texto com número. Primeiro converta o texto.",
    "`int(...)` transforma texto em número inteiro.",
    "Use `int` na primeira lacuna e `+` na segunda.",
  ),
  test_cases: tests(
    ["No ano que vem o Leo terá 16", "idade_no_ano_que_vem()", 16],
    ["A resposta é um número inteiro", "type(idade_no_ano_que_vem()).__name__", "int"],
  ),
  concepts: ["tipos de dados", "variáveis"],
};

// ---------------------------------------------------------------------------
// 4. Contas e expressões
// ---------------------------------------------------------------------------
const l4 = blocks(
  "def preco_dos_combos():\n    lanche = 8\n    suco = 5\n    return {{0}}lanche + suco{{1}} * {{2}}\n",
  ["(", ")", "3", "2", "[", "]"],
  ["(", ")", "3"],
);

const lessonContas = {
  slug: "pp-contas",
  title: "Contas e expressões",
  summary: "Some, subtraia, multiplique e divida, respeitando a ordem das operações.",
  explainer: {
    intro: `
O Python faz contas com estes sinais:

- \`+\` soma e \`-\` subtrai;
- \`*\` multiplica e \`/\` divide (a divisão sempre dá um número decimal, como \`7.5\`).

Como na matemática da escola, **multiplicação e divisão vêm antes de soma e subtração**. Em \`8 + 5 * 2\`, o Python faz \`5 * 2\` primeiro.

Quer outra ordem? Use **parênteses**: o que está dentro deles é calculado antes. \`(8 + 5) * 2\` dá \`26\`.
`,
    scenarios: [
      {
        label: "Cantina",
        code: `
preco_lanche = 8
preco_suco = 5
quantidade = 2
total = preco_lanche + preco_suco * quantidade
total_certo = (preco_lanche + preco_suco) * quantidade
metade = total_certo / 2
print(total, total_certo, metade)
`,
        notes: {
          1: "Um lanche custa 8 reais.",
          2: "Um suco custa 5 reais.",
          3: "A Bia quer 2 lanches com suco.",
          4: "Cuidado: a multiplicação vem antes. O Python faz 5 * 2 = 10 e depois 8 + 10 = 18. Não é o que a Bia queria!",
          5: "Com parênteses, primeiro 8 + 5 = 13, depois 13 * 2 = 26. Esse é o preço de verdade.",
          6: "A divisão com `/` sempre dá decimal: 26 / 2 = 13.0.",
          7: "Compare os resultados: os parênteses mudaram a conta.",
        },
        checkpoint: {
          step: 3,
          question: "Quanto vale `8 + 5 * 2`?",
          options: ["26", "18", "15"],
          answer: 1,
          explain: "A multiplicação vem antes: 5 * 2 = 10, e 8 + 10 = 18.",
        },
      },
    ],
    recap: [
      "`+`, `-`, `*` e `/` fazem as contas básicas.",
      "Multiplicação e divisão vêm antes de soma e subtração.",
      "Parênteses mudam a ordem: o que está dentro é calculado primeiro.",
    ],
  },
  challenge: `
### Desafio
Na cantina, um combo é **um lanche (8 reais) mais um suco (5 reais)**. A Bia vai comprar **3 combos**. Complete a conta para dar o preço certo.

### Regras
- Some o lanche e o suco antes de multiplicar pela quantidade.
- O preço certo de 3 combos é 39 reais.
`,
  interaction: {
    version: 1,
    mode: "blocks",
    scene: {
      kind: "register",
      caption: "O caixa da cantina cobra o que a sua conta calcular.",
      success: "39 reais certinhos. Bom lanche!",
      fail: "O caixa cobrou errado. Confira a ordem da conta.",
    },
    blocks: l4.blocks,
  },
  starter_code: l4.starter,
  solution_code: l4.solution,
  language: "python",
  difficulty: "beginner",
  estimated_minutes: 7,
  xp_reward: 20,
  hints: hints(
    "Sem parênteses, o Python multiplica antes de somar.",
    "Coloque `lanche + suco` dentro de parênteses e multiplique pela quantidade de combos.",
    "As lacunas ficam: `(`, `)` e `3`.",
  ),
  test_cases: tests(["Três combos custam 39 reais", "preco_dos_combos()", 39]),
  concepts: ["aritmética"],
};

// ---------------------------------------------------------------------------
// 5. Funções
// ---------------------------------------------------------------------------
const l5 = blocks(
  "def valor_da_venda(quantidade):\n    return {{0}} {{1}} {{2}}\n",
  ["quantidade", "*", "4", "+", '"quantidade"', "3"],
  ["quantidade", "*", "4"],
);

const lessonFuncoes = {
  slug: "pp-funcoes",
  title: "Funções: máquinas que recebem e devolvem",
  summary: "Dê nome a um pedaço de código, passe valores para ele e receba o resultado.",
  explainer: {
    intro: `
Uma **função** é uma máquina com nome: entra um valor, ela faz um trabalho e devolve um resultado.

- \`def dobro(n):\` cria a máquina \`dobro\`. Quem usar a máquina entrega um valor, que lá dentro se chama \`n\` (o **parâmetro**).
- As linhas de dentro ficam com 4 espaços na frente. Elas **só rodam quando alguém chama a função**, assim: \`dobro(5)\`.
- O \`return\` devolve o resultado para quem chamou.

A mesma função pode ser usada muitas vezes, com valores diferentes. Repare que, quando a função é chamada, aparece uma caixa de memória só dela, que some quando ela termina.
`,
    scenarios: [
      {
        label: "Dobro",
        code: `
def dobro(n):
    resultado = n * 2
    return resultado

a = dobro(5)
b = dobro(a)
print(a, b)
`,
        notes: {
          1: "O `def` só cria a função. Nada de dentro rodou ainda! A memória ganhou a máquina `dobro`.",
          "5:call": "Chamando `dobro(5)`: o Python entra na função, e o parâmetro `n` recebe 5. A função ganhou uma memória só dela.",
          2: (s) => `Dentro da função: \`resultado\` = ${s.v.n} * 2 = ${s.v.resultado}.`,
          "3:return": (s) => `\`return\` devolve ${s.ret} para quem chamou. A função termina e a memória dela some.`,
          5: "O valor devolvido, 10, foi guardado em `a`.",
          "6:call": "Agora `dobro(a)`: o `n` recebe o valor de `a`, que é 10.",
          6: "A função devolveu 20, que foi para `b`.",
          7: "A mesma máquina foi usada duas vezes, com valores diferentes.",
        },
        checkpoint: {
          step: 8,
          question: "Quanto vai valer `b`?",
          options: ["10", "20", "5"],
          answer: 1,
          explain: "`b = dobro(a)`, e `a` vale 10. O dobro de 10 é 20.",
        },
      },
    ],
    recap: [
      "`def nome(parametro):` cria uma função; o código de dentro fica recuado.",
      "A função só roda quando é chamada: `nome(valor)`.",
      "`return` devolve o resultado para quem chamou.",
    ],
  },
  challenge: `
### Desafio
A Bia vende pulseiras por **4 reais** cada. Faça a função \`valor_da_venda\` receber a quantidade vendida e devolver quanto ela recebe.

### Regras
- \`valor_da_venda(quantidade)\` recebe um número inteiro (pode ser 0).
- Devolva \`quantidade\` vezes 4.
`,
  interaction: {
    version: 1,
    mode: "blocks",
    scene: {
      kind: "register",
      caption: "A caixinha da Bia guarda o valor de cada venda.",
      success: "A conta das pulseiras fechou!",
      fail: "O valor não bateu com as vendas.",
    },
    blocks: l5.blocks,
    playground: {
      prompt: "Mude a quantidade de pulseiras e veja o valor que sua função devolve.",
      expression: "valor_da_venda({{quantidade}})",
      output: "number",
      max: 80,
      controls: [{ type: "number", id: "quantidade", label: "Pulseiras vendidas", min: 0, max: 20, step: 1, default: 3 }],
    },
  },
  starter_code: l5.starter,
  solution_code: l5.solution,
  language: "python",
  difficulty: "beginner",
  estimated_minutes: 8,
  xp_reward: 20,
  hints: hints(
    "O parâmetro `quantidade` muda a cada chamada. Use o nome dele na conta.",
    "Cada pulseira custa 4: multiplique.",
    "`return quantidade * 4`",
  ),
  test_cases: tests(
    ["3 pulseiras dão 12 reais", "valor_da_venda(3)", 12],
    ["Nenhuma pulseira dá 0", "valor_da_venda(0)", 0],
    ["10 pulseiras dão 40 reais", "valor_da_venda(10)", 40],
  ),
  concepts: ["funções", "parâmetros"],
};

// ---------------------------------------------------------------------------
// 6. Comparações
// ---------------------------------------------------------------------------
const l6 = blocks(
  "def pode_votar(idade):\n    return idade {{0}} {{1}}\n",
  [">=", ">", "==", "16", "18"],
  [">=", "16"],
);

const comparisonNotes = {
  1: (s) => `Guardamos a idade: ${s.v.idade}.`,
  2: (s) => `A pergunta \`idade >= 16\` vira ${show(s.v.pode_votar)}: ${s.v.idade} ${s.v.pode_votar ? "é" : "não é"} maior ou igual a 16.`,
  3: (s) => `\`idade >= 18\` vira ${show(s.v.pode_dirigir)}.`,
  4: '`==` pergunta se é igual. "Ana" e "ana" são diferentes para o Python: maiúscula conta! Por isso dá False.',
  5: "Comparações sempre respondem com `True` ou `False`.",
};

const lessonComparacoes = {
  slug: "pp-comparacoes",
  title: "Comparações: perguntas de sim ou não",
  summary: "Compare valores e receba True ou False como resposta.",
  explainer: {
    intro: `
Programas fazem perguntas o tempo todo: "a idade é 16 ou mais?", "a senha está certa?". A resposta é sempre um valor lógico: \`True\` ou \`False\`.

- \`>\` maior que, \`<\` menor que;
- \`>=\` maior ou igual, \`<=\` menor ou igual;
- \`==\` igual, \`!=\` diferente.

Atenção: \`=\` **guarda** um valor numa variável, e \`==\` **pergunta** se dois valores são iguais.

Troque o cenário lá em cima para ver as respostas mudarem com outra idade.
`,
    scenarios: [
      {
        label: "Idade 16",
        code: `
idade = 16
pode_votar = idade >= 16
pode_dirigir = idade >= 18
mesmo_nome = "Ana" == "ana"
print(pode_votar, pode_dirigir, mesmo_nome)
`,
        notes: comparisonNotes,
        checkpoint: {
          step: 2,
          question: "Com 16 anos, quanto vale `idade >= 18`?",
          options: ["True", "False"],
          answer: 1,
          explain: "16 não é maior nem igual a 18, então a resposta é False.",
        },
      },
      {
        label: "Idade 20",
        code: `
idade = 20
pode_votar = idade >= 16
pode_dirigir = idade >= 18
mesmo_nome = "Ana" == "ana"
print(pode_votar, pode_dirigir, mesmo_nome)
`,
        notes: comparisonNotes,
      },
    ],
    recap: [
      "Comparações respondem `True` ou `False`.",
      "`>=` é maior ou igual; `<=` é menor ou igual; `!=` é diferente.",
      "`=` guarda; `==` compara.",
    ],
  },
  challenge: `
### Desafio
No Brasil, dá para votar a partir dos **16 anos**. Complete \`pode_votar\` para responder \`True\` ou \`False\`.

### Regras
- Com exatamente 16 anos, já pode votar.
- Menos de 16, não pode.
`,
  interaction: {
    version: 1,
    mode: "blocks",
    scene: {
      kind: "traffic",
      caption: "O sinal fica verde para quem pode votar.",
      success: "Sinal verde: a regra está certa para todas as idades.",
      fail: "O sinal deixou passar quem não podia, ou barrou quem podia.",
    },
    blocks: l6.blocks,
    playground: {
      prompt: "Escolha uma idade e veja a resposta da sua função.",
      expression: "pode_votar({{idade}})",
      output: "boolean",
      controls: [{ type: "number", id: "idade", label: "Idade", min: 0, max: 100, step: 1, default: 16 }],
    },
  },
  starter_code: l6.starter,
  solution_code: l6.solution,
  language: "python",
  difficulty: "beginner",
  estimated_minutes: 7,
  xp_reward: 20,
  hints: hints(
    "A pergunta é: a idade é maior ou igual a 16?",
    "`>` deixaria quem tem 16 de fora. Precisa incluir o 16.",
    "`return idade >= 16`",
  ),
  test_cases: tests(
    ["Com 16 anos pode votar", "pode_votar(16)", true],
    ["Com 15 anos não pode", "pode_votar(15)", false],
    ["Com 40 anos pode", "pode_votar(40)", true],
    ["Com 0 anos não pode", "pode_votar(0)", false],
  ),
  concepts: ["comparação", "booleanos"],
};

// ---------------------------------------------------------------------------
// 7. if / else
// ---------------------------------------------------------------------------
const l7 = blocks(
  "def roupa_do_dia(temperatura):\n    if temperatura {{0}} 25:\n        return {{1}}\n    else:\n        return {{2}}\n",
  [">=", "<", '"camiseta"', '"casaco"', "camiseta"],
  [">=", '"camiseta"', '"casaco"'],
);

const ifNotes = {
  1: (s) => `A temperatura de hoje é ${s.v.temperatura} graus.`,
  2: (s) =>
    s.v.temperatura >= 25
      ? `A pergunta é \`${s.v.temperatura} >= 25\`: verdadeira! O Python entra no bloco do \`if\`.`
      : `A pergunta é \`${s.v.temperatura} >= 25\`: falsa. O Python pula o bloco do \`if\` e vai para o \`else\`.`,
  3: 'Dia quente: `roupa` recebe "camiseta". O bloco do `else` vai ser pulado.',
  5: 'Dia frio: `roupa` recebe "casaco". O bloco do `if` não rodou.',
  6: "Só um dos dois caminhos rodou. O programa continua normalmente depois do if/else.",
};

const ifCode = (temperatura) => `
temperatura = ${temperatura}
if temperatura >= 25:
    roupa = "camiseta"
else:
    roupa = "casaco"
print("Hoje é dia de", roupa)
`;

const lessonIfElse = {
  slug: "pp-if-else",
  title: "Decisões com if e else",
  summary: "Faça o programa escolher um caminho conforme uma condição.",
  explainer: {
    intro: `
Até aqui, toda linha rodava. Com \`if\` (se) e \`else\` (senão), o programa **escolhe** o que fazer.

- \`if condição:\` roda o bloco de baixo só quando a condição é \`True\`.
- \`else:\` roda quando ela é \`False\`.
- O **bloco** é o conjunto de linhas com 4 espaços a mais. É o recuo que diz o que está dentro do if.

Só um dos dois caminhos roda, nunca os dois. Troque entre **Dia quente** e **Dia frio** e veja o destaque pular de um bloco para o outro.
`,
    scenarios: [
      {
        label: "Dia quente",
        code: ifCode(30),
        notes: ifNotes,
        checkpoint: {
          step: 2,
          question: "Qual linha roda agora?",
          options: ['roupa = "camiseta"', 'roupa = "casaco"', "As duas"],
          answer: 0,
          explain: "30 >= 25 é verdadeiro, então só o bloco do if roda.",
        },
      },
      { label: "Dia frio", code: ifCode(15), notes: ifNotes },
    ],
    recap: [
      "`if` roda um bloco só quando a condição é verdadeira.",
      "`else` é o caminho de quando ela é falsa.",
      "O recuo (4 espaços) mostra quais linhas estão dentro de cada caminho.",
    ],
  },
  challenge: `
### Desafio
O app de clima da Bia sugere a roupa do dia. Com **25 graus ou mais**, sugere \`"camiseta"\`; abaixo disso, \`"casaco"\`.

### Regras
- \`roupa_do_dia(temperatura)\` recebe um número.
- 25 graus em ponto já é dia de camiseta.
`,
  interaction: {
    version: 1,
    mode: "blocks",
    scene: {
      kind: "thermostat",
      caption: "O termômetro sobe e desce; a sua função escolhe a roupa.",
      success: "Roupa certa para qualquer temperatura!",
      fail: "Alguém saiu de casaco no calor, ou de camiseta no frio.",
    },
    blocks: l7.blocks,
    playground: {
      prompt: "Mexa na temperatura e veja a roupa que a sua função escolhe.",
      expression: "roupa_do_dia({{temperatura}})",
      output: "text",
      onValues: ["camiseta"],
      controls: [{ type: "number", id: "temperatura", label: "Temperatura (°C)", min: -5, max: 40, step: 1, default: 28 }],
    },
  },
  starter_code: l7.starter,
  solution_code: l7.solution,
  language: "python",
  difficulty: "beginner",
  estimated_minutes: 8,
  xp_reward: 20,
  hints: hints(
    "O `if` testa a condição; o `else` cobre todo o resto.",
    "A condição precisa incluir o 25. As respostas são textos, então vão com aspas.",
    'Use `>=`, depois `"camiseta"` e por fim `"casaco"`.',
  ),
  test_cases: tests(
    ["30 graus pede camiseta", "roupa_do_dia(30)", "camiseta"],
    ["Exatamente 25 graus pede camiseta", "roupa_do_dia(25)", "camiseta"],
    ["24 graus pede casaco", "roupa_do_dia(24)", "casaco"],
    ["Frio de 5 graus pede casaco", "roupa_do_dia(5)", "casaco"],
  ),
  concepts: ["condicionais"],
};

// ---------------------------------------------------------------------------
// 8. elif
// ---------------------------------------------------------------------------
const l8 = order(
  [
    "def acao_no_semaforo(cor):",
    '    if cor == "verde":',
    '        return "siga"',
    '    elif cor == "amarelo":',
    '        return "atenção"',
    "    else:",
    '        return "pare"',
  ],
  [0, 5, 2, 3, 6, 1, 4],
);

const elifNotes = {
  1: (s) => `A nota da prova é ${s.v.nota}.`,
  2: (s) => (s.v.nota >= 9 ? `\`${s.v.nota} >= 9\`? Sim! Entra no primeiro bloco.` : `\`${s.v.nota} >= 9\`? Não. Vai para a próxima pergunta, o \`elif\`.`),
  3: 'Conceito "A". As outras perguntas nem são feitas.',
  4: (s) => (s.v.nota >= 6 ? `\`${s.v.nota} >= 6\`? Sim! Entra no bloco do \`elif\`.` : `\`${s.v.nota} >= 6\`? Também não. Sobrou o \`else\`.`),
  5: 'Conceito "B". O `else` é pulado.',
  7: 'Nenhuma pergunta deu certo, então o `else` roda: conceito "C".',
  8: "Só um bloco rodou: o da primeira pergunta verdadeira.",
};

const elifCode = (nota) => `
nota = ${nota}
if nota >= 9:
    conceito = "A"
elif nota >= 6:
    conceito = "B"
else:
    conceito = "C"
print("Conceito", conceito)
`;

const lessonElif = {
  slug: "pp-elif",
  title: "Várias opções com elif",
  summary: "Teste uma condição depois da outra até achar a certa.",
  explainer: {
    intro: `
E quando há mais de dois caminhos? Use \`elif\` (abreviação de "senão, se").

O Python testa as condições **de cima para baixo** e para na **primeira verdadeira**. As outras nem são olhadas. Se nenhuma for verdadeira, roda o \`else\`.

A ordem importa: em \`if nota >= 6\` seguido de \`elif nota >= 9\`, uma nota 10 cairia no primeiro bloco e nunca chegaria ao segundo. Por isso a condição mais exigente vem primeiro.
`,
    scenarios: [
      {
        label: "Nota 9",
        code: elifCode(9),
        notes: elifNotes,
      },
      {
        label: "Nota 6",
        code: elifCode(6),
        notes: elifNotes,
        checkpoint: {
          step: 2,
          question: "Com nota 6, o que acontece agora?",
          options: ["Entra no elif e o conceito vira B", "Vai direto para o else", "Volta para o primeiro if"],
          answer: 0,
          explain: "6 >= 9 deu falso, mas 6 >= 6 é verdadeiro. O elif é o primeiro caminho verdadeiro.",
        },
      },
      {
        label: "Nota 3",
        code: elifCode(3),
        notes: elifNotes,
      },
    ],
    recap: [
      "`elif` testa outra condição quando as de cima deram falso.",
      "O Python para na primeira condição verdadeira.",
      "`else` pega todos os casos que sobraram.",
    ],
  },
  challenge: `
### Desafio
Monte o semáforo do cruzamento: **verde** responde \`"siga"\`, **amarelo** responde \`"atenção"\`, e qualquer outra cor responde \`"pare"\`.

Coloque as linhas na ordem certa. O recuo de cada linha já está pronto e mostra o que fica dentro de quê.

### Regras
- \`acao_no_semaforo(cor)\` recebe um texto.
- Uma cor desconhecida também é \`"pare"\`: na dúvida, segurança.
`,
  interaction: {
    version: 1,
    mode: "order",
    scene: {
      kind: "traffic",
      caption: "Os carros obedecem ao que a sua função responder.",
      success: "Trânsito fluindo e ninguém furou o sinal!",
      fail: "Confusão no cruzamento. Confira a ordem das linhas.",
    },
    order: l8.order,
  },
  starter_code: l8.starter,
  solution_code: l8.solution,
  language: "python",
  difficulty: "beginner",
  estimated_minutes: 8,
  xp_reward: 20,
  hints: hints(
    "Primeiro vem o `def`, depois o `if`, o `elif` e por último o `else`.",
    "Cada `return` fica logo abaixo da pergunta que ele responde.",
    "Ordem: def, if verde, return siga, elif amarelo, return atenção, else, return pare.",
  ),
  test_cases: tests(
    ["Verde: siga", 'acao_no_semaforo("verde")', "siga"],
    ["Amarelo: atenção", 'acao_no_semaforo("amarelo")', "atenção"],
    ["Vermelho: pare", 'acao_no_semaforo("vermelho")', "pare"],
    ["Cor desconhecida: pare", 'acao_no_semaforo("azul")', "pare"],
  ),
  concepts: ["condicionais"],
};

// ---------------------------------------------------------------------------
// 9. and, or, not
// ---------------------------------------------------------------------------
const l9 = blocks(
  "def pode_emprestar(tem_carteirinha, tem_atraso):\n    return tem_carteirinha {{0}} {{1}} tem_atraso\n",
  ["and", "or", "not", "=="],
  ["and", "not"],
);

const logicNotes = {
  1: (s) => `A altura é ${s.v.altura} metro.`,
  2: (s) => `A idade é ${s.v.idade} anos.`,
  3: (s) => `Está com um adulto? ${show(s.v.acompanhado)}.`,
  4: (s) => `\`${s.v.altura} >= 1.40\` dá ${show(s.v.alto_o_bastante)}.`,
  5: (s) => `\`${s.v.idade} >= 12\` dá ${show(s.v.velho_o_bastante)}.`,
  6: (s) =>
    `Primeiro os parênteses: \`${show(s.v.velho_o_bastante)} or ${show(s.v.acompanhado)}\` dá ${show(s.v.velho_o_bastante || s.v.acompanhado)} (o or precisa de pelo menos um True). Depois o and com a altura: ${show(s.v.pode_ir)}.`,
  7: (s) => (s.v.pode_ir ? "Liberado para o brinquedo!" : "Ainda não dá: falta cumprir uma das regras."),
};

const logicCode = (acompanhado) => `
altura = 1.45
idade = 11
acompanhado = ${acompanhado ? "True" : "False"}
alto_o_bastante = altura >= 1.40
velho_o_bastante = idade >= 12
pode_ir = alto_o_bastante and (velho_o_bastante or acompanhado)
print("Pode ir no brinquedo?", pode_ir)
`;

const lessonLogica = {
  slug: "pp-and-or-not",
  title: "Combinando condições: and, or e not",
  summary: "Junte várias perguntas numa só decisão.",
  explainer: {
    intro: `
Às vezes uma decisão depende de mais de uma condição. Para juntá-las:

- \`and\` (e): verdadeiro só quando **os dois lados** são verdadeiros;
- \`or\` (ou): verdadeiro quando **pelo menos um** lado é verdadeiro;
- \`not\` (não): inverte o valor; \`not True\` é \`False\`.

Na montanha-russa do parque, a regra é: ter pelo menos 1,40 m **e** (ter 12 anos **ou** estar com um adulto). Os parênteses dizem o que é resolvido primeiro.
`,
    scenarios: [
      { label: "Sozinho", code: logicCode(false), notes: logicNotes },
      {
        label: "Com um adulto",
        code: logicCode(true),
        notes: logicNotes,
        checkpoint: {
          step: 5,
          question: "Com um adulto, `pode_ir` vai ser...",
          options: ["True", "False"],
          answer: 0,
          explain: "`False or True` dá True, e `True and True` também dá True.",
        },
      },
    ],
    recap: [
      "`and` exige que tudo seja verdadeiro.",
      "`or` aceita se pelo menos uma parte for verdadeira.",
      "`not` inverte: verdadeiro vira falso e falso vira verdadeiro.",
    ],
  },
  challenge: `
### Desafio
A biblioteca da escola só empresta livro para quem **tem carteirinha** e **não tem** livro atrasado. Complete a regra.

### Regras
- \`pode_emprestar(tem_carteirinha, tem_atraso)\` recebe \`True\` ou \`False\` em cada parâmetro.
- Responda \`True\` só quando tiver carteirinha e não tiver atraso.
`,
  interaction: {
    version: 1,
    mode: "blocks",
    scene: {
      kind: "vault",
      caption: "O armário de livros só abre quando a regra deixa.",
      success: "A regra da biblioteca está perfeita!",
      fail: "O armário abriu para quem não podia, ou ficou fechado para quem podia.",
    },
    blocks: l9.blocks,
    playground: {
      prompt: "Ligue e desligue as opções para testar a sua regra.",
      expression: "pode_emprestar({{carteirinha}}, {{atraso}})",
      output: "boolean",
      controls: [
        { type: "toggle", id: "carteirinha", label: "Tem carteirinha", default: true },
        { type: "toggle", id: "atraso", label: "Tem livro atrasado", default: false },
      ],
    },
  },
  starter_code: l9.starter,
  solution_code: l9.solution,
  language: "python",
  difficulty: "beginner",
  estimated_minutes: 8,
  xp_reward: 20,
  hints: hints(
    "As duas coisas precisam valer ao mesmo tempo: isso é `and`.",
    "A segunda condição é NÃO ter atraso. Qual bloco inverte um valor?",
    "`return tem_carteirinha and not tem_atraso`",
  ),
  test_cases: tests(
    ["Carteirinha e sem atraso: pode", "pode_emprestar(True, False)", true],
    ["Carteirinha com atraso: não pode", "pode_emprestar(True, True)", false],
    ["Sem carteirinha: não pode", "pode_emprestar(False, False)", false],
    ["Sem carteirinha e com atraso: não pode", "pode_emprestar(False, True)", false],
  ),
  concepts: ["operadores lógicos", "booleanos"],
};

// ---------------------------------------------------------------------------
// 10. while
// ---------------------------------------------------------------------------
const l10 = order(
  [
    "def soma_ate(n):",
    "    total = 0",
    "    contador = 1",
    "    while contador <= n:",
    "        total = total + contador",
    "        contador = contador + 1",
    "    return total",
  ],
  [0, 3, 6, 2, 5, 1, 4],
);

const lessonWhile = {
  slug: "pp-while",
  title: "Repetindo com while",
  summary: "Repita um bloco enquanto uma condição for verdadeira.",
  explainer: {
    intro: `
Imagine escrever \`print\` cem vezes. Com uma **repetição** (também chamada de laço), você escreve uma vez e o computador repete.

\`while condição:\` quer dizer "enquanto a condição for verdadeira, repita o bloco". A cada volta, o Python testa a condição de novo. Quando ela fica falsa, o laço acaba e o programa segue para depois dele.

Cuidado: alguma coisa dentro do bloco precisa mudar, senão a condição nunca fica falsa e o programa repete para sempre.
`,
    scenarios: [
      {
        label: "Meta de água",
        code: `
copos = 0
while copos < 3:
    copos = copos + 1
    print("Bebi o copo", copos)
print("Meta de água cumprida!")
`,
        notes: {
          1: "Começamos com 0 copos.",
          2: (s) =>
            s.next === 3
              ? `\`${s.v.copos} < 3\`? Sim: entra no laço para a volta ${s.v.copos + 1}.`
              : `\`${s.v.copos} < 3\`? Não! A condição ficou falsa e o laço termina.`,
          3: (s) => `Mais um copo: \`copos\` agora vale ${s.v.copos}. É isso que faz o laço chegar ao fim.`,
          4: "Mostrou a mensagem. Fim do bloco: o Python volta para a linha do `while` e pergunta de novo.",
          5: "Saímos do laço. Esta linha roda uma vez só, depois de todas as voltas.",
        },
        checkpoint: {
          step: 4,
          question: "Quantas vezes \"Bebi o copo\" vai aparecer no total?",
          options: ["2", "3", "4"],
          answer: 1,
          explain: "O laço roda com copos valendo 0, 1 e 2. Quando copos chega a 3, `3 < 3` é falso.",
        },
      },
    ],
    recap: [
      "`while` repete o bloco enquanto a condição for verdadeira.",
      "A condição é testada de novo no começo de cada volta.",
      "Algo no bloco precisa mudar para o laço terminar.",
    ],
  },
  challenge: `
### Desafio
O professor pediu a soma de todos os números de 1 até \`n\`. Para \`n = 4\`, é 1 + 2 + 3 + 4 = 10. Coloque as linhas na ordem certa.

### Regras
- \`soma_ate(n)\` recebe um inteiro maior ou igual a 0.
- Para \`n = 0\`, a soma é 0.
`,
  interaction: {
    version: 1,
    mode: "order",
    scene: {
      kind: "rocket",
      caption: "Cada volta do laço abastece um pouco o foguete.",
      success: "Tanque cheio, contas certas. Decolagem!",
      fail: "O combustível não bateu. Confira a ordem das linhas do laço.",
    },
    order: l10.order,
  },
  starter_code: l10.starter,
  solution_code: l10.solution,
  language: "python",
  difficulty: "beginner",
  estimated_minutes: 9,
  xp_reward: 20,
  hints: hints(
    "Antes do laço, prepare as variáveis. Dentro, some e avance o contador. Depois, devolva.",
    "Some o contador ao total antes de aumentar o contador, senão o 1 fica de fora.",
    "def, total = 0, contador = 1, while, total = total + contador, contador = contador + 1, return total.",
  ),
  test_cases: tests(
    ["De 1 até 4 dá 10", "soma_ate(4)", 10],
    ["De 1 até 1 dá 1", "soma_ate(1)", 1],
    ["Com n = 0 a soma é 0", "soma_ate(0)", 0],
    ["De 1 até 10 dá 55", "soma_ate(10)", 55],
  ),
  concepts: ["laços"],
};

// ---------------------------------------------------------------------------
// 11. for e range
// ---------------------------------------------------------------------------
const l11 = blocks(
  "def tamanho_da_planta(semanas):\n    tamanho = 1\n    for semana in range({{0}}):\n        tamanho = tamanho {{1}} {{2}}\n    return tamanho\n",
  ["semanas", "tamanho", "*", "+", "2", "1"],
  ["semanas", "*", "2"],
);

const lessonFor = {
  slug: "pp-for-range",
  title: "Repetindo um número certo de vezes: for",
  summary: "Use for e range para repetir um bloco uma quantidade conhecida de vezes.",
  explainer: {
    intro: `
Quando você já sabe quantas vezes quer repetir, o \`for\` é mais simples que o \`while\`.

\`for numero in range(1, 4):\` faz a variável \`numero\` valer 1, depois 2, depois 3, e roda o bloco uma vez para cada valor. O \`range\` **para antes** do número final: \`range(1, 4)\` não inclui o 4.

Com um número só, \`range(3)\` começa do zero: 0, 1 e 2. São 3 voltas.

Um padrão muito usado é o **acumulador**: uma variável que começa em 0 e vai somando a cada volta.
`,
    scenarios: [
      {
        label: "Somando de 1 a 3",
        code: `
total = 0
for numero in range(1, 4):
    total = total + numero
    print("Somei", numero, "e o total é", total)
print("Resultado:", total)
`,
        notes: {
          1: "O acumulador começa em 0.",
          2: (s) =>
            s.next === 3
              ? `O \`range\` entrega o próximo número: \`numero\` agora vale ${s.v.numero}.`
              : "Acabaram os números do `range`. O laço termina.",
          3: (s) => `\`total\` recebe ${s.v.total - s.v.numero} + ${s.v.numero} = ${s.v.total}.`,
          4: "Mostrou o andamento. O Python volta para o `for` e pega o próximo número.",
          5: "Depois do laço: 1 + 2 + 3 = 6.",
        },
        checkpoint: {
          step: 1,
          question: "Quais números o `range(1, 4)` vai entregar?",
          options: ["1, 2, 3, 4", "1, 2, 3", "0, 1, 2, 3"],
          answer: 1,
          explain: "O range para antes do número final: o 4 não entra.",
        },
      },
    ],
    recap: [
      "`for variavel in range(...)` repete o bloco uma vez para cada número.",
      "`range(1, 4)` dá 1, 2 e 3; `range(3)` dá 0, 1 e 2.",
      "Acumulador: começa em 0 e soma algo a cada volta.",
    ],
  },
  challenge: `
### Desafio
A planta da Bia **dobra de tamanho toda semana**. Ela começa com 1 cm. Complete a função que diz o tamanho depois de algumas semanas.

### Regras
- \`tamanho_da_planta(semanas)\` recebe um inteiro maior ou igual a 0.
- Com 0 semanas, a planta ainda tem 1 cm. Com 3 semanas, 1 → 2 → 4 → 8 cm.
`,
  interaction: {
    version: 1,
    mode: "blocks",
    scene: {
      kind: "plant",
      caption: "Cada volta do laço é uma semana de crescimento.",
      success: "A planta cresceu do tamanho certinho!",
      fail: "A planta cresceu torto. Confira quantas voltas e qual conta.",
    },
    blocks: l11.blocks,
    playground: {
      prompt: "Escolha as semanas e veja o tamanho que sua função calcula.",
      expression: "tamanho_da_planta({{semanas}})",
      output: "number",
      max: 256,
      controls: [{ type: "number", id: "semanas", label: "Semanas", min: 0, max: 8, step: 1, default: 3 }],
    },
  },
  starter_code: l11.starter,
  solution_code: l11.solution,
  language: "python",
  difficulty: "beginner",
  estimated_minutes: 9,
  xp_reward: 20,
  hints: hints(
    "O laço precisa dar uma volta por semana.",
    "Dobrar é multiplicar por 2.",
    "As lacunas ficam: `semanas`, `*` e `2`.",
  ),
  test_cases: tests(
    ["Com 0 semanas a planta tem 1 cm", "tamanho_da_planta(0)", 1],
    ["Com 1 semana tem 2 cm", "tamanho_da_planta(1)", 2],
    ["Com 3 semanas tem 8 cm", "tamanho_da_planta(3)", 8],
    ["Com 5 semanas tem 32 cm", "tamanho_da_planta(5)", 32],
  ),
  concepts: ["laços"],
};

// ---------------------------------------------------------------------------
// 12. Listas
// ---------------------------------------------------------------------------
const l12 = blocks(
  "def total_gasto(precos):\n    total = 0\n    for preco in {{0}}:\n        total = total + {{1}}\n    return total\n",
  ["precos", "preco", "total", '"precos"'],
  ["precos", "preco"],
);

const lessonListas = {
  slug: "pp-listas",
  title: "Listas: vários valores numa variável",
  summary: "Guarde vários valores em ordem e percorra todos com for.",
  explainer: {
    intro: `
Uma **lista** guarda vários valores em ordem, dentro de colchetes: \`["arroz", "feijão"]\`.

- Cada item tem uma posição, e **a contagem começa do 0**: \`compras[0]\` é o primeiro item.
- \`compras.append("banana")\` coloca um item no fim da lista.
- \`len(compras)\` diz quantos itens ela tem.
- \`for item in compras:\` passa por cada item, um de cada vez.
`,
    scenarios: [
      {
        label: "Lista de compras",
        code: `
compras = ["arroz", "feijão"]
compras.append("banana")
primeiro = compras[0]
quantidade = len(compras)
for item in compras:
    print("Comprar", item)
`,
        notes: {
          1: "Uma lista com dois itens. Na memória, cada um aparece com a sua posição: 0 e 1.",
          2: "O `append` colocou \"banana\" no fim. Agora são três itens.",
          3: 'Posição 0 é o primeiro item: "arroz".',
          4: "`len` contou 3 itens.",
          5: (s) => (s.next === 6 ? `O \`for\` pegou o próximo item: \`item\` vale "${s.v.item}".` : "Todos os itens foram visitados. Fim do laço."),
          6: "Mostrou o item. Volta para o `for`.",
        },
        checkpoint: {
          step: 2,
          question: "Quanto vale `compras[0]`?",
          options: ['"feijão"', '"arroz"', '"banana"'],
          answer: 1,
          explain: "A contagem começa do 0, então a posição 0 é o primeiro item.",
        },
      },
    ],
    recap: [
      "Lista guarda vários valores em ordem: `[a, b, c]`.",
      "A primeira posição é 0; `len(lista)` dá o tamanho.",
      "`for item in lista:` visita cada item.",
    ],
  },
  challenge: `
### Desafio
A Bia anotou numa lista o preço de tudo o que comprou na feira. Complete a função que soma todos os preços.

### Regras
- \`total_gasto(precos)\` recebe uma lista de números.
- Lista vazia dá 0.
`,
  interaction: {
    version: 1,
    mode: "blocks",
    scene: {
      kind: "register",
      caption: "O caixa soma cada item da lista.",
      success: "Conta da feira certinha!",
      fail: "O total da feira não bateu.",
    },
    blocks: l12.blocks,
  },
  starter_code: l12.starter,
  solution_code: l12.solution,
  language: "python",
  difficulty: "beginner",
  estimated_minutes: 9,
  xp_reward: 20,
  hints: hints(
    "O `for` percorre a lista inteira; a cada volta, a variável do laço é um preço.",
    "Percorra `precos` (a lista) e some `preco` (o item da vez).",
    "As lacunas ficam: `precos` e `preco`.",
  ),
  test_cases: tests(
    ["10 + 5 + 3 dá 18", "total_gasto([10, 5, 3])", 18],
    ["Lista vazia dá 0", "total_gasto([])", 0],
    ["Um item só", "total_gasto([7])", 7],
    ["Muitos itens", "total_gasto([1, 2, 3, 4, 5, 6])", 21],
  ),
  concepts: ["listas", "laços"],
};

// ---------------------------------------------------------------------------
// 13. Laço com decisão (primeira atividade de código livre)
// ---------------------------------------------------------------------------
const lessonJuntando = {
  slug: "pp-laco-com-decisao",
  title: "Juntando tudo: repetição com decisão",
  summary: "Use for e if juntos para contar e filtrar itens de uma lista.",
  explainer: {
    intro: `
O poder de verdade aparece quando você junta as peças. Um \`if\` **dentro** de um \`for\` decide o que fazer com cada item.

O padrão **contador** é assim:

- antes do laço, uma variável começa em 0;
- dentro do laço, um \`if\` testa o item;
- quando o teste dá certo, o contador aumenta 1.

Repare no recuo: o \`if\` está dentro do \`for\`, e a soma está dentro do \`if\`.
`,
    scenarios: [
      {
        label: "Contando aprovados",
        code: `
notas = [8, 5, 9, 6]
aprovados = 0
for nota in notas:
    if nota >= 6:
        aprovados = aprovados + 1
print(aprovados, "alunos aprovados")
`,
        notes: {
          1: "As notas da turma.",
          2: "O contador começa em 0.",
          3: (s) => (s.next === 4 ? `Próxima nota: ${s.v.nota}.` : "Todas as notas foram vistas."),
          4: (s) => (s.next === 5 ? `\`${s.v.nota} >= 6\`? Sim, vamos contar.` : `\`${s.v.nota} >= 6\`? Não, essa não conta. Volta para o for.`),
          5: (s) => `Contador: ${s.v.aprovados}.`,
          6: "No fim, o contador tem a resposta.",
        },
        checkpoint: {
          step: 6,
          question: "Com a nota 5, o contador vai aumentar?",
          options: ["Sim", "Não"],
          answer: 1,
          explain: "5 >= 6 é falso, então a linha de dentro do if é pulada.",
        },
      },
    ],
    recap: [
      "Um `if` dentro de um `for` decide o que fazer com cada item.",
      "Contador: começa em 0 e soma 1 quando a condição é verdadeira.",
      "O recuo mostra o que está dentro do laço e o que está dentro do if.",
    ],
  },
  challenge: `
### Desafio
Agora é com você, escrevendo o código. A escola quer saber **quantos alunos passaram**: nota 6 ou mais. Escreva a função \`contar_aprovados\`.

### Regras
- \`contar_aprovados(notas)\` recebe uma lista de números.
- Conte as notas maiores ou iguais a 6. Lista vazia dá 0.
`,
  interaction: {
    version: 1,
    mode: "code",
    scene: {
      kind: "conveyor",
      caption: "As provas passam pela esteira; o seu código separa as aprovadas.",
      success: "Contagem perfeita!",
      fail: "A contagem saiu diferente. Confira a condição e o contador.",
    },
  },
  starter_code:
    "def contar_aprovados(notas):\n    # 1. Crie um contador valendo 0\n    # 2. Para cada nota da lista, se ela for 6 ou mais, some 1 no contador\n    # 3. Devolva o contador\n    return 0\n",
  solution_code:
    "def contar_aprovados(notas):\n    aprovados = 0\n    for nota in notas:\n        if nota >= 6:\n            aprovados = aprovados + 1\n    return aprovados\n",
  language: "python",
  difficulty: "beginner",
  estimated_minutes: 10,
  xp_reward: 25,
  hints: hints(
    "É o padrão contador: zero antes do laço, mais um quando o if dá certo.",
    "Dentro de `for nota in notas:`, use `if nota >= 6:` e aumente o contador.",
    "aprovados = 0 / for nota in notas: / if nota >= 6: / aprovados = aprovados + 1 / return aprovados",
  ),
  test_cases: tests(
    ["Notas 8, 5, 9 e 6: três aprovados", "contar_aprovados([8, 5, 9, 6])", 3],
    ["Lista vazia: ninguém", "contar_aprovados([])", 0],
    ["Ninguém passou", "contar_aprovados([5, 4, 2])", 0],
    ["Nota 6 em ponto conta", "contar_aprovados([6])", 1],
    ["Todos passaram", "contar_aprovados([10, 7, 9])", 3],
  ),
  concepts: ["laços", "condicionais", "contagem"],
};

// ---------------------------------------------------------------------------
// 14. Objetos e classes
// ---------------------------------------------------------------------------
const l14 = blocks(
  "class Livro:\n    def __init__(self, titulo, paginas):\n        self.titulo = {{0}}\n        self.paginas = {{1}}\n        self.lido = {{2}}\n",
  ["titulo", "paginas", "False", "True", '"titulo"', "self"],
  ["titulo", "paginas", "False"],
);

const lessonObjetos = {
  slug: "pp-objetos",
  title: "Objetos: moldes e coisas de verdade",
  summary: "Crie uma classe como molde e fabrique objetos com dados próprios.",
  explainer: {
    intro: `
Até agora, cada variável guardava um valor solto. Na **programação orientada a objetos**, juntamos dados que andam juntos num **objeto**.

- A **classe** é o molde, como uma forma de biscoito: \`class Pet:\`.
- O **objeto** é o biscoito feito com a forma: \`rex = Pet("Rex", "cachorro")\`. Com a mesma forma, dá para fazer quantos biscoitos quiser.
- \`__init__\` é a função que roda sozinha quando um objeto é criado. Ela prepara os dados dele.
- \`self\` é o próprio objeto que está sendo montado. \`self.nome = nome\` guarda o nome **dentro** do objeto.
- Esses dados guardados se chamam **atributos**. Para ler, use ponto: \`rex.nome\`.

Na memória, veja cada objeto como um cartão com os próprios atributos.
`,
    scenarios: [
      {
        label: "Pets",
        code: `
class Pet:
    def __init__(self, nome, especie):
        self.nome = nome
        self.especie = especie
        self.fome = 5

rex = Pet("Rex", "cachorro")
mia = Pet("Mia", "gato")
print(rex.nome, "é um", rex.especie)
print(mia.nome, "é um", mia.especie)
`,
        notes: {
          1: "O `class` só cria o molde `Pet`. Nenhum pet existe ainda.",
          "7:call": "Criando um pet: o Python monta um objeto novo e chama o `__init__`. O `self` é esse objeto, ainda vazio.",
          "8:call": "Outro pet com o mesmo molde. O `self` agora é um objeto novo, diferente do rex.",
          3: (s) => `\`self.nome\` guarda "${s.v.nome}" dentro do objeto.`,
          4: (s) => `\`self.especie\` guarda "${s.v.especie}".`,
          "5:return": "Todo pet começa com fome 5. O objeto está pronto e o `__init__` termina.",
          7: "O objeto pronto foi guardado em `rex`.",
          8: "E este em `mia`. São dois objetos separados, cada um com seus atributos.",
          9: "Com o ponto, lemos os atributos do rex.",
          10: "E os da mia. O mesmo molde, dados diferentes.",
        },
        checkpoint: {
          step: 9,
          question: "Quanto vai valer `mia.fome`?",
          options: ["5", "0", "Dá erro, só o rex tem fome"],
          answer: 0,
          explain: "O `__init__` roda para cada objeto criado, então a mia também ganhou `fome = 5`.",
        },
      },
    ],
    recap: [
      "Classe é o molde; objeto é a coisa feita com o molde.",
      "`__init__` prepara os atributos quando o objeto nasce.",
      "`self.atributo` guarda um dado dentro do objeto, e `objeto.atributo` lê esse dado.",
    ],
  },
  challenge: `
### Desafio
A biblioteca vai cadastrar os livros como objetos. Complete o molde \`Livro\`: cada livro guarda o título, o número de páginas e se já foi lido (todo livro novo começa **não lido**).

### Regras
- \`Livro(titulo, paginas)\` cria o livro.
- \`livro.lido\` começa como \`False\`.
`,
  interaction: {
    version: 1,
    mode: "blocks",
    scene: {
      kind: "robot",
      caption: "O robô bibliotecário cadastra cada livro que o molde criar.",
      success: "Livros cadastrados com todos os dados certos!",
      fail: "Algum dado do livro ficou errado no cadastro.",
    },
    blocks: l14.blocks,
  },
  starter_code: l14.starter,
  solution_code: l14.solution,
  language: "python",
  difficulty: "beginner",
  estimated_minutes: 10,
  xp_reward: 25,
  hints: hints(
    "Cada atributo recebe o parâmetro de mesmo nome que chegou no `__init__`.",
    "Sem aspas: `\"titulo\"` seria a palavra titulo, e não o título recebido.",
    "As lacunas ficam: `titulo`, `paginas` e `False`.",
  ),
  test_cases: tests(
    ["O livro guarda o título", 'Livro("Dom Casmurro", 256).titulo', "Dom Casmurro"],
    ["O livro guarda as páginas", 'Livro("Dom Casmurro", 256).paginas', 256],
    ["Livro novo começa não lido", 'Livro("Iracema", 120).lido', false],
    ["Cada livro tem os próprios dados", 'Livro("A", 10).paginas + Livro("B", 20).paginas', 30],
  ),
  concepts: ["classes", "objetos"],
};

// ---------------------------------------------------------------------------
// 15. Métodos
// ---------------------------------------------------------------------------
const l15 = blocks(
  "class Lampada:\n    def __init__(self):\n        self.acesa = False\n\n    def ligar(self):\n        self.acesa = {{0}}\n        return self.acesa\n\n    def desligar(self):\n        {{1}}.acesa = {{2}}\n        return self.acesa\n",
  ["True", "False", "self", "Lampada", '"True"'],
  ["True", "self", "False"],
);

const lessonMetodos = {
  slug: "pp-metodos",
  title: "Métodos: o que o objeto sabe fazer",
  summary: "Escreva funções dentro da classe que leem e mudam os atributos do objeto.",
  explainer: {
    intro: `
Objetos não só guardam dados: eles também **fazem coisas**. Uma função escrita dentro da classe se chama **método**.

- O primeiro parâmetro de todo método é \`self\`, o objeto que está sendo usado.
- Para chamar, use ponto: \`meu.guardar(10)\`. O Python passa o \`meu\` como \`self\` sozinho.
- Dentro do método, \`self.saldo\` lê e muda o atributo **daquele** objeto.

Assim, o objeto cuida dos próprios dados. Isso se chama **encapsulamento**.
`,
    scenarios: [
      {
        label: "Cofrinho",
        code: `
class Cofrinho:
    def __init__(self):
        self.saldo = 0

    def guardar(self, valor):
        self.saldo = self.saldo + valor
        return self.saldo

meu = Cofrinho()
meu.guardar(10)
meu.guardar(5)
print("Tenho", meu.saldo, "reais")
`,
        notes: {
          1: "O molde `Cofrinho` foi criado, com dois métodos dentro: `__init__` e `guardar`.",
          "9:call": "Criando o cofrinho: o `__init__` roda.",
          "3:return": "O cofrinho nasce com saldo 0.",
          9: "O objeto foi guardado em `meu`.",
          "10:call": "`meu.guardar(10)`: o método roda com `self` = meu e `valor` = 10.",
          "11:call": "`meu.guardar(5)`: o mesmo método, agora com `valor` = 5.",
          6: (s) => `\`self.saldo\` vira ${s.v.self.saldo - s.v.valor} + ${s.v.valor} = ${s.v.self.saldo}. A mudança fica guardada no objeto.`,
          "7:return": (s) => `O método devolve o saldo novo: ${s.ret}.`,
          10: "Voltamos para o programa. O saldo continua guardado no objeto.",
          11: "Mais um depósito feito.",
          12: "O objeto lembrou de tudo: 10 + 5 = 15.",
        },
        checkpoint: {
          step: 9,
          question: "Depois de `meu.guardar(5)`, quanto vai ter no cofrinho?",
          options: ["5", "15", "10"],
          answer: 1,
          explain: "O saldo já era 10, porque o objeto guarda o valor entre uma chamada e outra.",
        },
      },
    ],
    recap: [
      "Método é uma função dentro da classe; o primeiro parâmetro é `self`.",
      "Chame com ponto: `objeto.metodo()`.",
      "O método muda os atributos do próprio objeto, e a mudança fica guardada.",
    ],
  },
  challenge: `
### Desafio
Complete a classe \`Lampada\`: o método \`ligar\` acende e o método \`desligar\` apaga. Os dois devolvem se a lâmpada ficou acesa.

### Regras
- Toda lâmpada nasce apagada (\`acesa = False\`).
- \`ligar()\` deixa \`acesa\` como \`True\`; \`desligar()\`, como \`False\`.
`,
  interaction: {
    version: 1,
    mode: "blocks",
    scene: {
      kind: "lamp",
      caption: "A lâmpada obedece aos métodos do seu objeto.",
      success: "Liga e desliga funcionando!",
      fail: "A lâmpada não respondeu direito aos métodos.",
    },
    blocks: l15.blocks,
  },
  starter_code: l15.starter,
  solution_code: l15.solution,
  language: "python",
  difficulty: "beginner",
  estimated_minutes: 10,
  xp_reward: 25,
  hints: hints(
    "Dentro do método, o objeto se chama `self`.",
    "`ligar` guarda o valor lógico de aceso; `desligar` muda o atributo de `self` para apagado.",
    "As lacunas ficam: `True`, `self` e `False`.",
  ),
  test_cases: tests(
    ["A lâmpada nasce apagada", "Lampada().acesa", false],
    ["ligar() acende", "Lampada().ligar()", true],
    ["Ligar e depois desligar apaga", "[(lampada := Lampada()).ligar(), lampada.desligar(), lampada.acesa]", [true, false, false]],
    ["Uma lâmpada não muda a outra", "[(sala := Lampada()).ligar(), Lampada().acesa]", [true, false]],
  ),
  concepts: ["classes", "métodos", "objetos"],
};

// ---------------------------------------------------------------------------
// 16. Projeto final
// ---------------------------------------------------------------------------
const lessonProjeto = {
  slug: "pp-projeto-final",
  title: "Projeto: a planta virtual",
  summary: "Junte classe, métodos, condições e contas num pequeno projeto.",
  explainer: {
    intro: `
Hora de juntar tudo o que você viu: variáveis, contas, \`if\`, laços e objetos.

No exemplo, um herói de jogo leva golpes. O método \`levar_dano\` tira vida, mas usa um \`if\` para a vida **nunca ficar negativa**. Um \`for\` aplica cada golpe da lista.

Essa ideia de "não deixar passar do limite" aparece em todo lugar: bateria que não passa de 100%, estoque que não fica negativo, volume entre 0 e 10. Você vai usá-la na atividade.
`,
    scenarios: [
      {
        label: "Herói",
        code: `
class Heroi:
    def __init__(self, nome):
        self.nome = nome
        self.vida = 10

    def levar_dano(self, dano):
        self.vida = self.vida - dano
        if self.vida < 0:
            self.vida = 0

heroi = Heroi("Lia")
for golpe in [4, 3, 5]:
    heroi.levar_dano(golpe)
print(heroi.nome, "ficou com", heroi.vida, "de vida")
`,
        notes: {
          1: "O molde `Heroi`, com o `__init__` e o método `levar_dano`.",
          "11:call": "Criando a heroína Lia.",
          3: "`self.nome` guarda \"Lia\".",
          "4:return": "Ela começa com 10 de vida.",
          11: "A heroína está pronta na variável `heroi`.",
          12: (s) => (s.next === 13 ? `Próximo golpe da lista: ${s.v.golpe} de dano.` : "Acabaram os golpes."),
          "13:call": (s) => `Chamando \`levar_dano\` com \`dano\` = ${s.v.dano}.`,
          7: (s) => `A vida cai ${s.v.dano}: agora é ${s.v.self.vida}.`,
          8: (s) => `\`${s.v.self.vida} < 0\`? Sim! A vida não pode ficar negativa.`,
          "8:return": (s) => `\`${s.v.self.vida} < 0\`? Não. A vida continua ${s.v.self.vida} e o método termina.`,
          "9:return": "O `if` corrigiu a vida para 0. O método termina.",
          13: "De volta ao laço, com a vida atualizada no objeto.",
          14: "A Lia ficou com 0 de vida, e não com -2: o if segurou o limite.",
        },
        checkpoint: {
          step: 19,
          question: "A vida ficou em -2. O que o if faz agora?",
          options: ["Deixa em -2", "Troca para 0", "Volta para 10"],
          answer: 1,
          explain: "-2 < 0 é verdadeiro, então o if troca a vida por 0. Ela nunca fica negativa.",
        },
      },
    ],
    recap: [
      "Classes guardam dados e métodos que cuidam desses dados.",
      "Um `if` dentro do método protege as regras do objeto (como limites).",
      "Laços e listas aplicam a mesma ação muitas vezes.",
    ],
  },
  challenge: `
### Desafio
Crie a planta virtual da Bia. A classe \`Planta\` já guarda o nome e a água (começa em 0). Escreva os dois métodos:

- \`regar(ml)\`: soma \`ml\` à água, **sem passar de 100**, e devolve a água atual.
- \`precisa_de_agua()\`: devolve \`True\` quando a água está **abaixo de 30**.

### Regras
- Se a água passar de 100, ela fica em 100.
- Com exatamente 30, a planta não precisa de água.
`,
  interaction: {
    version: 1,
    mode: "code",
    scene: {
      kind: "plant",
      caption: "A planta da Bia depende dos seus métodos para crescer.",
      success: "Planta regada na medida certa. Você terminou o tutorial!",
      fail: "A planta ficou com água de menos, ou de mais. Confira os limites.",
    },
  },
  starter_code:
    "class Planta:\n    def __init__(self, nome):\n        self.nome = nome\n        self.agua = 0\n\n    def regar(self, ml):\n        # some ml na água, sem passar de 100, e devolva a água\n        pass\n\n    def precisa_de_agua(self):\n        # devolva True se a água estiver abaixo de 30\n        pass\n",
  solution_code:
    "class Planta:\n    def __init__(self, nome):\n        self.nome = nome\n        self.agua = 0\n\n    def regar(self, ml):\n        self.agua = self.agua + ml\n        if self.agua > 100:\n            self.agua = 100\n        return self.agua\n\n    def precisa_de_agua(self):\n        return self.agua < 30\n",
  language: "python",
  difficulty: "beginner",
  estimated_minutes: 12,
  xp_reward: 30,
  hints: hints(
    "Use `self.agua` para ler e mudar a água da planta. Depois de somar, um `if` corrige o limite.",
    "Em `regar`: some, teste `if self.agua > 100:` e devolva `self.agua`. Em `precisa_de_agua`: compare com 30.",
    "regar: `self.agua = self.agua + ml`, `if self.agua > 100: self.agua = 100`, `return self.agua`. precisa_de_agua: `return self.agua < 30`.",
  ),
  test_cases: tests(
    ["Planta nova precisa de água", 'Planta("Samambaia").precisa_de_agua()', true],
    ["Regar 40 ml deixa 40", 'Planta("Cacto").regar(40)', 40],
    ["A água não passa de 100", '[(rosa := Planta("Rosa")).regar(70), rosa.regar(50)]', [70, 100]],
    ["Com 30 ml já não precisa", '[(hera := Planta("Hera")).regar(30), hera.precisa_de_agua()]', [30, false]],
    ["Regas pequenas se somam", '[(lirio := Planta("Lírio")).regar(10), lirio.regar(10), lirio.precisa_de_agua()]', [10, 20, true]],
  ),
  concepts: ["classes", "métodos", "condicionais", "projeto"],
};

export const tutorialTrack = {
  slug: "primeiros-passos-programacao",
  title: "Primeiros passos na programação",
  description:
    "Comece aqui, mesmo sem nunca ter programado. Cada lição explica uma ideia, mostra o código rodando passo a passo e termina com uma atividade curta. Ao terminar as lições e a mini prova, as trilhas iniciantes são liberadas.",
  category: "tutorial",
  level: "beginner",
  difficulty: "beginner",
  language: "python",
  estimated_minutes: 140,
  order_index: 0,
  is_published: true,
  lessons: [
    lessonProgramar,
    lessonVariaveis,
    lessonTipos,
    lessonContas,
    lessonFuncoes,
    lessonComparacoes,
    lessonIfElse,
    lessonElif,
    lessonLogica,
    lessonWhile,
    lessonFor,
    lessonListas,
    lessonJuntando,
    lessonObjetos,
    lessonMetodos,
    lessonProjeto,
  ],
  exam: [
    {
      prompt: "O que este programa mostra na tela?",
      code: 'pontos = 5\npontos = pontos + 3\nprint(pontos)',
      code_language: "python",
      options: ["5", "8", "3", "pontos + 3"],
      answer: 1,
      explanation: "A variável começa com 5; `pontos + 3` dá 8, que é guardado de volta em `pontos`.",
    },
    {
      prompt: "Qual mensagem aparece quando `temperatura` vale 18?",
      code: 'temperatura = 18\nif temperatura >= 25:\n    print("camiseta")\nelse:\n    print("casaco")',
      code_language: "python",
      options: ["camiseta", "camiseta e casaco", "casaco", "Nada aparece"],
      answer: 2,
      explanation: "18 >= 25 é falso, então só o bloco do `else` roda.",
    },
    {
      prompt: "Quantas vezes a palavra \"oi\" aparece?",
      code: 'for i in range(4):\n    print("oi")',
      code_language: "python",
      options: ["3", "5", "1", "4"],
      answer: 3,
      explanation: "`range(4)` entrega 0, 1, 2 e 3: são 4 voltas.",
    },
    {
      prompt: "Qual é o valor de `frutas[1]`?",
      code: 'frutas = ["maçã", "uva", "pera"]',
      code_language: "python",
      options: ['"uva"', '"maçã"', '"pera"', "Dá erro"],
      answer: 0,
      explanation: "A contagem das posições começa em 0, então a posição 1 é o segundo item.",
    },
    {
      prompt: "Sobre classes e objetos, qual frase está certa?",
      options: [
        "Uma classe só pode criar um objeto.",
        "A classe é o molde, e cada objeto criado com ela guarda os próprios atributos.",
        "O `__init__` precisa ser chamado à mão depois de criar o objeto.",
        "`self` é o nome da classe.",
      ],
      answer: 1,
      explanation: "Com o mesmo molde dá para criar vários objetos. O `__init__` roda sozinho na criação, e `self` é o próprio objeto.",
    },
  ],
};
