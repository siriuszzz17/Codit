import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import {
  buildAssertWorkerScript,
  normalizeRunnerPayload,
} from "@/modules/learning/assert-runner";
import {
  extractFunctionSignature,
  normalizeLessonMarkdown,
  parseLessonMarkdown,
  splitLessonSections,
} from "@/modules/learning/lesson-markdown";
import type { LessonTestCase } from "@/modules/learning/learning-schemas";

interface CatalogLessonFixture {
  slug: string;
  language: "javascript" | "python";
  difficulty: "beginner" | "intermediate";
  xpReward: number;
  starterCode: string;
  solutionCode: string;
  testCases: LessonTestCase[];
}

const JS_CATALOG_LESSONS: CatalogLessonFixture[] = [
  {
    slug: "variaveis-e-saudacao",
    language: "javascript",
    difficulty: "beginner",
    xpReward: 50,
    starterCode:
      'function saudar(nome) {\n  // Remova espaços extras e retorne a saudação esperada\n  return "";\n}\n',
    solutionCode:
      'function saudar(nome) {\n  const limpo = String(nome ?? "").trim();\n  if (!limpo) {\n    return "Olá, estudante!";\n  }\n  return `Olá, ${limpo}!`;\n}\n',
    testCases: [
      {
        id: "c1",
        label: "Saúda um nome simples",
        expression: 'saudar("Ana")',
        expected: "Olá, Ana!",
      },
      {
        id: "c2",
        label: "Remove espaços extras nas pontas",
        expression: 'saudar("  Lucas  ")',
        expected: "Olá, Lucas!",
      },
      {
        id: "c3",
        label: "Usa fallback para string vazia",
        expression: 'saudar("   ")',
        expected: "Olá, estudante!",
      },
    ],
  },
  {
    slug: "condicionais-e-logica",
    language: "javascript",
    difficulty: "beginner",
    xpReward: 60,
    starterCode:
      'function classificarNota(nota) {\n  // Retorne "Excelente", "Aprovado", "Recuperação" ou "Reprovado"\n}\n',
    solutionCode:
      'function classificarNota(nota) {\n  if (nota >= 9) return "Excelente";\n  if (nota >= 7) return "Aprovado";\n  if (nota >= 5) return "Recuperação";\n  return "Reprovado";\n}\n',
    testCases: [
      {
        id: "c1",
        label: "Nota 9.5 é Excelente",
        expression: "classificarNota(9.5)",
        expected: "Excelente",
      },
      {
        id: "c2",
        label: "Nota 7 é Aprovado",
        expression: "classificarNota(7)",
        expected: "Aprovado",
      },
      {
        id: "c3",
        label: "Nota 5.5 é Recuperação",
        expression: "classificarNota(5.5)",
        expected: "Recuperação",
      },
      {
        id: "c4",
        label: "Nota 4 é Reprovado",
        expression: "classificarNota(4)",
        expected: "Reprovado",
      },
    ],
  },
  {
    slug: "funcoes-e-calculos",
    language: "javascript",
    difficulty: "beginner",
    xpReward: 70,
    starterCode:
      "function aplicarDesconto(preco, percentual) {\n  // Calcule o preço com desconto arredondado para 2 casas\n}\n",
    solutionCode:
      "function aplicarDesconto(preco, percentual) {\n  const taxa = Math.min(100, Math.max(0, percentual));\n  const final = preco * (1 - taxa / 100);\n  return Math.round((final + Number.EPSILON) * 100) / 100;\n}\n",
    testCases: [
      {
        id: "c1",
        label: "Aplica 10% sobre 100",
        expression: "aplicarDesconto(100, 10)",
        expected: 90,
      },
      {
        id: "c2",
        label: "Arredonda para 2 casas decimais",
        expression: "aplicarDesconto(49.9, 15)",
        expected: 42.42,
      },
      {
        id: "c3",
        label: "Limita desconto negativo a 0%",
        expression: "aplicarDesconto(80, -20)",
        expected: 80,
      },
      {
        id: "c4",
        label: "Limita desconto acima de 100%",
        expression: "aplicarDesconto(80, 150)",
        expected: 0,
      },
    ],
  },
  {
    slug: "arrays-e-lacos",
    language: "javascript",
    difficulty: "beginner",
    xpReward: 80,
    starterCode:
      "function somarPositivos(numeros) {\n  // Some apenas os números maiores que zero\n}\n",
    solutionCode:
      "function somarPositivos(numeros) {\n  let total = 0;\n  for (const n of numeros) {\n    if (n > 0) {\n      total += n;\n    }\n  }\n  return total;\n}\n",
    testCases: [
      {
        id: "c1",
        label: "Soma positivos misturados com negativos",
        expression: "somarPositivos([3, -2, 7, 0, -5, 4])",
        expected: 14,
      },
      {
        id: "c2",
        label: "Retorna 0 para lista vazia",
        expression: "somarPositivos([])",
        expected: 0,
      },
      {
        id: "c3",
        label: "Ignora lista só com negativos",
        expression: "somarPositivos([-1, -10, 0])",
        expected: 0,
      },
    ],
  },
  {
    slug: "objetos-e-transformacao",
    language: "javascript",
    difficulty: "beginner",
    xpReward: 100,
    starterCode:
      "function resumirAluno(aluno) {\n  // Calcule a média e retorne { nome, media, aprovado }\n}\n",
    solutionCode:
      "function resumirAluno(aluno) {\n  const notas = Array.isArray(aluno.notas) ? aluno.notas : [];\n  const soma = notas.reduce((acc, n) => acc + n, 0);\n  const media = notas.length > 0 ? Number((soma / notas.length).toFixed(1)) : 0;\n  return {\n    nome: aluno.nome,\n    media,\n    aprovado: media >= 7,\n  };\n}\n",
    testCases: [
      {
        id: "c1",
        label: "Aluno aprovado com média exata",
        expression: 'resumirAluno({ nome: "Bia", notas: [8, 9, 7] })',
        expected: { nome: "Bia", media: 8, aprovado: true },
      },
      {
        id: "c2",
        label: "Aluno reprovado com arredondamento",
        expression: 'resumirAluno({ nome: "Caio", notas: [5, 6, 6] })',
        expected: { nome: "Caio", media: 5.7, aprovado: false },
      },
      {
        id: "c3",
        label: "Lista de notas vazia retorna média 0",
        expression: 'resumirAluno({ nome: "Duda", notas: [] })',
        expected: { nome: "Duda", media: 0, aprovado: false },
      },
    ],
  },
  {
    slug: "js-filtrar-e-mapear",
    language: "javascript",
    difficulty: "intermediate",
    xpReward: 90,
    starterCode:
      "function listarAprovados(alunos) {\n  // Filtre nota >= 7, limpe os nomes e ordene alfabeticamente\n}\n",
    solutionCode:
      "function listarAprovados(alunos) {\n  return alunos\n    .filter((aluno) => aluno.nota >= 7)\n    .map((aluno) => String(aluno.nome).trim())\n    .sort((a, b) => a.localeCompare(b));\n}\n",
    testCases: [
      {
        id: "c1",
        label: "Filtra aprovados e ordena nomes",
        expression:
          'listarAprovados([{ nome: "  Carlos ", nota: 8 }, { nome: "Ana", nota: 9.5 }, { nome: "Bruno", nota: 6.5 }])',
        expected: ["Ana", "Carlos"],
      },
      {
        id: "c2",
        label: "Inclui nota exatamente igual a 7",
        expression:
          'listarAprovados([{ nome: "Lia", nota: 7 }, { nome: "Dan", nota: 6.9 }])',
        expected: ["Lia"],
      },
      {
        id: "c3",
        label: "Retorna lista vazia quando ninguém passa",
        expression: 'listarAprovados([{ nome: "Rui", nota: 4 }])',
        expected: [],
      },
    ],
  },
  {
    slug: "js-contar-palavras",
    language: "javascript",
    difficulty: "intermediate",
    xpReward: 100,
    starterCode:
      "function contarPalavras(texto) {\n  // Retorne um objeto com a contagem de cada palavra em minúsculas\n}\n",
    solutionCode:
      'function contarPalavras(texto) {\n  const limpo = String(texto ?? "").trim().toLowerCase();\n  if (!limpo) return {};\n  const contagem = {};\n  for (const palavra of limpo.split(/\\s+/)) {\n    contagem[palavra] = (contagem[palavra] ?? 0) + 1;\n  }\n  return contagem;\n}\n',
    testCases: [
      {
        id: "c1",
        label: "Conta palavras repetidas sem diferenciar maiúsculas",
        expression: 'contarPalavras("Codit JS codit  js")',
        expected: { codit: 2, js: 2 },
      },
      {
        id: "c2",
        label: "Ignora espaços extras nas pontas",
        expression: 'contarPalavras("   ola mundo ola   ")',
        expected: { ola: 2, mundo: 1 },
      },
      {
        id: "c3",
        label: "Retorna objeto vazio para string vazia",
        expression: 'contarPalavras("   ")',
        expected: {},
      },
    ],
  },
  {
    slug: "js-agrupar-por-categoria",
    language: "javascript",
    difficulty: "intermediate",
    xpReward: 120,
    starterCode:
      "function somarPorCategoria(itens) {\n  // Agrupe e some os valores por categoria com 2 casas decimais\n}\n",
    solutionCode:
      "function somarPorCategoria(itens) {\n  const totais = {};\n  for (const item of itens) {\n    const acumulado = (totais[item.categoria] ?? 0) + item.valor;\n    totais[item.categoria] = Math.round((acumulado + Number.EPSILON) * 100) / 100;\n  }\n  return totais;\n}\n",
    testCases: [
      {
        id: "c1",
        label: "Soma itens de categorias iguais e distintas",
        expression:
          'somarPorCategoria([{ categoria: "livros", valor: 39.9 }, { categoria: "cursos", valor: 100 }, { categoria: "livros", valor: 10.1 }])',
        expected: { livros: 50, cursos: 100 },
      },
      {
        id: "c2",
        label: "Mantém precisão decimal em somas de centavos",
        expression:
          'somarPorCategoria([{ categoria: "cafe", valor: 0.1 }, { categoria: "cafe", valor: 0.2 }])',
        expected: { cafe: 0.3 },
      },
      {
        id: "c3",
        label: "Retorna objeto vazio para lista vazia",
        expression: "somarPorCategoria([])",
        expected: {},
      },
    ],
  },
];

const PYTHON_CATALOG_LESSONS: CatalogLessonFixture[] = [
  {
    slug: "python-variaveis-e-print",
    language: "python",
    difficulty: "beginner",
    xpReward: 50,
    starterCode: 'nome = "Codit"\nidade = 20\nprint(f"Olá, {nome}!")\n',
    solutionCode:
      'nome = "Codit"\nidade = 20\nprint(f"Olá, {nome}! Idade: {idade}")\n',
    testCases: [
      {
        id: "var-nome",
        label: "Variável nome deve ser string não vazia",
        expression: "isinstance(nome, str) and len(nome.strip()) > 0",
        expected: true,
      },
      {
        id: "var-idade",
        label: "Variável idade deve ser inteiro positivo",
        expression: "isinstance(idade, int) and idade > 0",
        expected: true,
      },
    ],
  },
  {
    slug: "python-listas-e-medias",
    language: "python",
    difficulty: "beginner",
    xpReward: 60,
    starterCode:
      'def calcular_media(notas):\n    return sum(notas) / len(notas)\n',
    solutionCode:
      'def calcular_media(notas):\n    return sum(notas) / len(notas)\n',
    testCases: [
      {
        id: "fn-calcular-media",
        label: "Função calcular_media definida",
        expression: "callable(calcular_media)",
        expected: true,
      },
      {
        id: "media-correta",
        label: "calcular_media([8, 9, 10]) == 9.0",
        expression: "abs(calcular_media([8, 9, 10]) - 9.0) < 1e-6",
        expected: true,
      },
    ],
  },
  {
    slug: "python-funcoes-e-condicionais",
    language: "python",
    difficulty: "beginner",
    xpReward: 70,
    starterCode:
      'def verificar_status(nota):\n    if nota >= 7.0:\n        return "aprovado"\n    return "revisar"\n',
    solutionCode:
      'def verificar_status(nota):\n    if nota >= 7.0:\n        return "aprovado"\n    return "revisar"\n',
    testCases: [
      {
        id: "status-aprovado",
        label: "verificar_status(7.5) retorna aprovado",
        expression: 'verificar_status(7.5) == "aprovado"',
        expected: true,
      },
      {
        id: "status-revisar",
        label: "verificar_status(5.0) retorna revisar",
        expression: 'verificar_status(5.0) == "revisar"',
        expected: true,
      },
    ],
  },
  {
    slug: "python-strings-e-formatacao",
    language: "python",
    difficulty: "beginner",
    xpReward: 60,
    starterCode:
      'def formatar_usuario(nome):\n    # Retorne "@parte1.parte2" ou "@estudante" se vazio\n    return "@estudante"\n',
    solutionCode:
      'def formatar_usuario(nome):\n    partes = str(nome).strip().lower().split()\n    if not partes:\n        return "@estudante"\n    return "@" + ".".join(partes)\n',
    testCases: [
      {
        id: "c1",
        label: "Formata nome composto com espaços extras",
        expression: 'formatar_usuario("  Maria   Silva ")',
        expected: "@maria.silva",
      },
      {
        id: "c2",
        label: "Formata nome simples",
        expression: 'formatar_usuario("Octopy")',
        expected: "@octopy",
      },
      {
        id: "c3",
        label: "Usa fallback para texto vazio",
        expression: 'formatar_usuario("   ")',
        expected: "@estudante",
      },
    ],
  },
  {
    slug: "python-lacos-e-pares",
    language: "python",
    difficulty: "beginner",
    xpReward: 70,
    starterCode:
      "def somar_pares(numeros):\n    # Some apenas os números pares da lista\n    return 0\n",
    solutionCode:
      "def somar_pares(numeros):\n    return sum(n for n in numeros if n % 2 == 0)\n",
    testCases: [
      {
        id: "c1",
        label: "Soma pares misturados com ímpares",
        expression: "somar_pares([1, 2, 3, 4, 5, 6])",
        expected: 12,
      },
      {
        id: "c2",
        label: "Inclui pares negativos",
        expression: "somar_pares([-4, -3, 2, 7])",
        expected: -2,
      },
      {
        id: "c3",
        label: "Retorna 0 para lista sem pares",
        expression: "somar_pares([1, 3, 5])",
        expected: 0,
      },
    ],
  },
  {
    slug: "python-dicionarios-e-contagem",
    language: "python",
    difficulty: "intermediate",
    xpReward: 90,
    starterCode:
      'def contar_vogais(texto):\n    return {"a": 0, "e": 0, "i": 0, "o": 0, "u": 0}\n',
    solutionCode:
      'def contar_vogais(texto):\n    contagem = {"a": 0, "e": 0, "i": 0, "o": 0, "u": 0}\n    for ch in str(texto).lower():\n        if ch in contagem:\n            contagem[ch] += 1\n    return contagem\n',
    testCases: [
      {
        id: "c1",
        label: "Conta vogais em maiúsculas e minúsculas",
        expression: 'contar_vogais("Codit Python AI")',
        expected: { a: 1, e: 0, i: 2, o: 2, u: 0 },
      },
      {
        id: "c2",
        label: "Retorna tudo zerado para texto sem vogais",
        expression: 'contar_vogais("rhythm")',
        expected: { a: 0, e: 0, i: 0, o: 0, u: 0 },
      },
      {
        id: "c3",
        label: "Conta vogais repetidas corretamente",
        expression: 'contar_vogais("aeiouAEIOU")',
        expected: { a: 2, e: 2, i: 2, o: 2, u: 2 },
      },
    ],
  },
  {
    slug: "python-compreensao-e-filtro",
    language: "python",
    difficulty: "intermediate",
    xpReward: 100,
    starterCode:
      "def filtrar_acima_da_media(numeros):\n    return []\n",
    solutionCode:
      "def filtrar_acima_da_media(numeros):\n    if not numeros:\n        return []\n    media = sum(numeros) / len(numeros)\n    return [n for n in numeros if n > media]\n",
    testCases: [
      {
        id: "c1",
        label: "Filtra valores acima da média mantendo a ordem",
        expression: "filtrar_acima_da_media([10, 4, 8, 6, 12])",
        expected: [10, 12],
      },
      {
        id: "c2",
        label: "Retorna vazio quando todos os valores são iguais",
        expression: "filtrar_acima_da_media([5, 5, 5])",
        expected: [],
      },
      {
        id: "c3",
        label: "Retorna vazio para lista vazia",
        expression: "filtrar_acima_da_media([])",
        expected: [],
      },
    ],
  },
  {
    slug: "python-validacao-de-senha",
    language: "python",
    difficulty: "intermediate",
    xpReward: 120,
    starterCode:
      "def senha_forte(senha):\n    return False\n",
    solutionCode:
      "def senha_forte(senha):\n    if not isinstance(senha, str) or len(senha) < 8:\n        return False\n    tem_maiuscula = any(c.isupper() for c in senha)\n    tem_minuscula = any(c.islower() for c in senha)\n    tem_digito = any(c.isdigit() for c in senha)\n    return tem_maiuscula and tem_minuscula and tem_digito\n",
    testCases: [
      {
        id: "c1",
        label: "Aceita senha forte",
        expression: 'senha_forte("Codit2026")',
        expected: true,
      },
      {
        id: "c2",
        label: "Rejeita senha curta",
        expression: 'senha_forte("Codit26")',
        expected: false,
      },
      {
        id: "c3",
        label: "Rejeita senha sem dígito",
        expression: 'senha_forte("CoditForte")',
        expected: false,
      },
      {
        id: "c4",
        label: "Rejeita senha sem maiúscula",
        expression: 'senha_forte("codit2026")',
        expected: false,
      },
    ],
  },
];

function findPythonExecutable(): string | null {
  for (const bin of ["python3", "py", "python"]) {
    try {
      execFileSync(bin, ["--version"], { stdio: "ignore" });
      return bin;
    } catch {
      continue;
    }
  }
  return null;
}

describe("lesson-markdown parser & formatting", () => {
  it("normalizes literal \\n sequences into real line breaks", () => {
    const raw =
      '### Desafio\\nCrie `saudar(nome)`\\n\\n### Regras\\n- Use `.trim()`';
    const normalized = normalizeLessonMarkdown(raw);
    expect(normalized).not.toContain("\\n");
    expect(normalized.split("\n")).toEqual([
      "### Desafio",
      "Crie `saudar(nome)`",
      "",
      "### Regras",
      "- Use `.trim()`",
    ]);
  });

  it("parses headings, lists, inline code, and fenced code blocks without raw markdown leakage", () => {
    const raw =
      '### Desafio\\nImplemente `resumirAluno(aluno)` retornando:\\n```js\\n{ nome, media }\\n```\\n\\n### Regras\\n- Use `media >= 7`.';
    const blocks = parseLessonMarkdown(raw);
    expect(blocks.map((b) => b.type)).toEqual([
      "heading",
      "paragraph",
      "code",
      "heading",
      "list",
    ]);

    const sections = splitLessonSections(raw);
    expect(sections.objectiveBlocks).toHaveLength(2);
    expect(sections.rulesBlocks).toHaveLength(1);
    expect(sections.rulesBlocks[0]?.type).toBe("list");
  });

  it("extracts function signatures for JS and Python starter code", () => {
    expect(
      extractFunctionSignature(
        "function aplicarDesconto(preco, percentual) {\n}\n",
        "javascript",
      ),
    ).toBe("function aplicarDesconto(preco, percentual)");

    expect(
      extractFunctionSignature(
        "def calcular_media(notas):\n    return 0\n",
        "python",
      ),
    ).toBe("def calcular_media(notas):");

    expect(
      extractFunctionSignature('nome = "Codit"\nidade = 20\n', "python"),
    ).toBeNull();
  });
});

describe("official catalog lessons validation & IEEE 754 precision", () => {
  it("passes 100% of registered JavaScript official solutions including aplicarDesconto(49.9, 15)", () => {
    for (const lesson of JS_CATALOG_LESSONS) {
      const messages: unknown[] = [];
      const runId = `catalog-${lesson.slug}`;
      const harness = buildAssertWorkerScript(
        lesson.solutionCode,
        lesson.testCases,
        runId,
      );
      new Function("self", harness)({
        postMessage: (msg: unknown) => messages.push(msg),
      });

      const summary = normalizeRunnerPayload(
        messages[0],
        runId,
        lesson.testCases,
      );
      expect(summary, `Lição ${lesson.slug} deve retornar resumo válido`).not.toBeNull();
      expect(
        summary?.passed,
        `Lição ${lesson.slug} falhou: ${JSON.stringify(summary?.results)}`,
      ).toBe(true);
      expect(summary?.passedCount).toBe(lesson.testCases.length);
    }
  });

  it("handles IEEE 754 floating-point drift in deepEqual tolerance", () => {
    const cases: LessonTestCase[] = [
      {
        id: "f1",
        label: "0.1 + 0.2 == 0.3",
        expression: "somar(0.1, 0.2)",
        expected: 0.3,
      },
    ];
    const messages: unknown[] = [];
    const harness = buildAssertWorkerScript(
      "function somar(a, b) { return a + b; }",
      cases,
      "run-float",
    );
    new Function("self", harness)({
      postMessage: (msg: unknown) => messages.push(msg),
    });

    const summary = normalizeRunnerPayload(messages[0], "run-float", cases);
    expect(summary?.passed).toBe(true);
  });

  it("passes 100% of registered Python official solutions (beginner and intermediate)", () => {
    const pyBin = findPythonExecutable();
    expect(PYTHON_CATALOG_LESSONS).toHaveLength(8);
    expect(
      PYTHON_CATALOG_LESSONS.some((item) => item.difficulty === "intermediate"),
    ).toBe(true);

    for (const lesson of PYTHON_CATALOG_LESSONS) {
      expect(lesson.xpReward).toBeGreaterThan(0);
      expect(lesson.testCases.length).toBeGreaterThanOrEqual(2);
    }

    if (!pyBin) {
      return;
    }

    const runnerScript = [
      "import contextlib, io, json, sys",
      "payload = json.loads(sys.stdin.read())",
      "ns = {}",
      "with contextlib.redirect_stdout(io.StringIO()):",
      "    exec(payload['solution'], ns)",
      "results = []",
      "for tc in payload['cases']:",
      "    actual = eval(tc['expression'], ns)",
      "    results.append({'id': tc['id'], 'passed': actual == tc['expected'], 'actual': actual, 'expected': tc['expected']})",
      "print(json.dumps(results))",
    ].join("\n");

    for (const lesson of PYTHON_CATALOG_LESSONS) {
      const stdout = execFileSync(pyBin, ["-c", runnerScript], {
        input: JSON.stringify({
          solution: lesson.solutionCode,
          cases: lesson.testCases,
        }),
        encoding: "utf8",
      });
      const results = JSON.parse(stdout) as Array<{
        id: string;
        passed: boolean;
        actual: unknown;
        expected: unknown;
      }>;
      expect(results).toHaveLength(lesson.testCases.length);
      for (const r of results) {
        expect(
          r.passed,
          `Lição Python ${lesson.slug} caso ${r.id} falhou: actual=${JSON.stringify(r.actual)} expected=${JSON.stringify(r.expected)}`,
        ).toBe(true);
      }
    }
  }, 15_000);
});
