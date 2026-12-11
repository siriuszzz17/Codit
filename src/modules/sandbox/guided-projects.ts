// Projetos guiados do Estúdio: modelo com arquivos iniciais e etapas verificadas por
// testes (mesmo formato das lições). O conteúdo é copy pt-BR de ensino, como as lições.
import type { SandboxLanguage } from "@/lib/supabase/database.types";
import type { LessonTestCase } from "@/modules/learning/learning-schemas";
import type { LessonLanguage } from "@/modules/learning/lesson-language-meta";

export interface GuidedStep {
  id: string;
  title: string;
  instruction: string;
  cases: LessonTestCase[];
}

export interface GuidedProject {
  id: string;
  title: string;
  description: string;
  /** Linguagem das lições/trilhas que oferecem este projeto no fim do caminho. */
  lessonLanguage: Extract<LessonLanguage, "javascript" | "python" | "html">;
  sandboxLanguage: SandboxLanguage;
  entryFile: string;
  starterFiles: Record<string, string>;
  referenceFiles: Record<string, string>;
  steps: GuidedStep[];
}

function c(id: string, label: string, expression: string, expected: unknown): LessonTestCase {
  return { id, label, expression, expected };
}

const TASKS_STARTER = String.raw`// Lista de tarefas no console.
// Siga as etapas do painel: cada função abaixo começa vazia.

function criarTarefa(titulo) {
  // Devolva um objeto { titulo: titulo, feita: false }
}

function adicionar(lista, titulo) {
  // Coloque uma nova tarefa na lista e devolva a lista
}

function concluir(lista, indice) {
  // Marque a tarefa da posição indice como feita e devolva a lista
}

function pendentes(lista) {
  // Devolva só os títulos das tarefas que ainda não foram feitas
}

function resumo(lista) {
  // Devolva um texto como "1 de 3 tarefas concluídas"
}

function linhas(lista) {
  // Devolva uma linha por tarefa: "[x] titulo" se feita, "[ ] titulo" se não
}

const lista = [];
adicionar(lista, "Estudar JavaScript");
console.log(linhas(lista));
`;

const TASKS_REFERENCE = String.raw`// Lista de tarefas no console.
// Siga as etapas do painel: cada função abaixo começa vazia.

function criarTarefa(titulo) {
  return { titulo: titulo, feita: false };
}

function adicionar(lista, titulo) {
  lista.push(criarTarefa(titulo));
  return lista;
}

function concluir(lista, indice) {
  if (lista[indice]) {
    lista[indice].feita = true;
  }
  return lista;
}

function pendentes(lista) {
  return lista
    .filter(function (tarefa) { return !tarefa.feita; })
    .map(function (tarefa) { return tarefa.titulo; });
}

function resumo(lista) {
  const feitas = lista.filter(function (tarefa) { return tarefa.feita; }).length;
  return feitas + " de " + lista.length + " tarefas concluídas";
}

function linhas(lista) {
  return lista.map(function (tarefa) {
    return (tarefa.feita ? "[x] " : "[ ] ") + tarefa.titulo;
  });
}

const lista = [];
adicionar(lista, "Estudar JavaScript");
adicionar(lista, "Praticar no Estúdio");
concluir(lista, 0);
console.log(linhas(lista).join("\n"));
console.log(resumo(lista));
`;

const AB = 'concluir([criarTarefa("A"), criarTarefa("B")]';

const tasksProject: GuidedProject = {
  id: "guided-js-tarefas",
  title: "Lista de tarefas no console",
  description: "Monte uma lista de tarefas com funções simples e veja o resultado no console.",
  lessonLanguage: "javascript",
  sandboxLanguage: "javascript",
  entryFile: "tarefas.js",
  starterFiles: { "tarefas.js": TASKS_STARTER },
  referenceFiles: { "tarefas.js": TASKS_REFERENCE },
  steps: [
    {
      id: "criar",
      title: "Criar uma tarefa",
      instruction: "Faça criarTarefa(titulo) devolver um objeto com titulo e feita: false.",
      cases: [
        c("t1", 'criarTarefa("Ler")', 'criarTarefa("Ler")', { titulo: "Ler", feita: false }),
        c("t2", 'criarTarefa("Correr")', 'criarTarefa("Correr")', { titulo: "Correr", feita: false }),
      ],
    },
    {
      id: "adicionar",
      title: "Adicionar à lista",
      instruction: "Faça adicionar(lista, titulo) colocar a tarefa na lista e devolver a própria lista.",
      cases: [
        c("a1", "lista vazia ganha uma tarefa", 'adicionar([], "A").length', 1),
        c(
          "a2",
          "ordem preservada",
          'adicionar([criarTarefa("A")], "B").map(function (t) { return t.titulo; })',
          ["A", "B"],
        ),
      ],
    },
    {
      id: "concluir",
      title: "Concluir uma tarefa",
      instruction: "Faça concluir(lista, indice) marcar feita: true só na tarefa daquela posição.",
      cases: [
        c("c1", "conclui a segunda", `${AB}, 1).map(function (t) { return t.feita; })`, [false, true]),
        c("c2", "conclui a primeira", `${AB}, 0).map(function (t) { return t.feita; })`, [true, false]),
      ],
    },
    {
      id: "pendentes",
      title: "Listar as pendentes",
      instruction: "Faça pendentes(lista) devolver só os títulos das tarefas ainda não feitas.",
      cases: [
        c("p1", "uma pendente", `pendentes(${AB}, 0))`, ["B"]),
        c("p2", "nenhuma pendente", "pendentes([])", []),
      ],
    },
    {
      id: "resumo",
      title: "Resumo do progresso",
      instruction: 'Faça resumo(lista) devolver um texto como "1 de 3 tarefas concluídas".',
      cases: [
        c(
          "r1",
          "1 de 3",
          'resumo(concluir([criarTarefa("A"), criarTarefa("B"), criarTarefa("C")], 0))',
          "1 de 3 tarefas concluídas",
        ),
        c("r2", "lista vazia", "resumo([])", "0 de 0 tarefas concluídas"),
      ],
    },
    {
      id: "linhas",
      title: "Mostrar no console",
      instruction: 'Faça linhas(lista) devolver "[x] titulo" para feitas e "[ ] titulo" para pendentes.',
      cases: [
        c("l1", "feita e pendente", `linhas(${AB}, 0))`, ["[x] A", "[ ] B"]),
        c("l2", "lista vazia", "linhas([])", []),
      ],
    },
  ],
};

const REPORT_STARTER = String.raw`# Boletim de notas.
# Siga as etapas do painel: cada função abaixo começa vazia.

def media(notas):
    # Devolva a média das notas (0.0 se a lista for vazia)
    pass


def situacao(valor):
    # 7 ou mais: "Aprovado"; de 5 até 7: "Recuperação"; abaixo de 5: "Reprovado"
    pass


def maior_nota(notas):
    # Devolva a maior nota (0 se a lista for vazia)
    pass


def boletim(aluno, notas):
    # Devolva um texto como "Ana: 8.0 (Aprovado)" (média com uma casa decimal)
    pass


def aprovados(alunos):
    # alunos é um dicionário nome -> notas. Devolva os nomes dos aprovados
    pass


def relatorio(alunos):
    # Devolva uma lista com o boletim de cada aluno
    pass


turma = {"Ana": [8, 9, 7], "Beto": [3, 4]}
print(relatorio(turma))
`;

const REPORT_REFERENCE = String.raw`# Boletim de notas.
# Siga as etapas do painel: cada função abaixo começa vazia.

def media(notas):
    if not notas:
        return 0.0
    return sum(notas) / len(notas)


def situacao(valor):
    if valor >= 7:
        return "Aprovado"
    if valor >= 5:
        return "Recuperação"
    return "Reprovado"


def maior_nota(notas):
    return max(notas) if notas else 0


def boletim(aluno, notas):
    m = media(notas)
    return f"{aluno}: {m:.1f} ({situacao(m)})"


def aprovados(alunos):
    return [nome for nome, notas in alunos.items() if situacao(media(notas)) == "Aprovado"]


def relatorio(alunos):
    return [boletim(nome, notas) for nome, notas in alunos.items()]


turma = {"Ana": [8, 9, 7], "Beto": [3, 4]}
for linha in relatorio(turma):
    print(linha)
`;

const reportProject: GuidedProject = {
  id: "guided-py-boletim",
  title: "Boletim de notas",
  description: "Calcule médias, situação e um relatório da turma com funções em Python.",
  lessonLanguage: "python",
  sandboxLanguage: "python",
  entryFile: "boletim.py",
  starterFiles: { "boletim.py": REPORT_STARTER },
  referenceFiles: { "boletim.py": REPORT_REFERENCE },
  steps: [
    {
      id: "media",
      title: "Calcular a média",
      instruction: "Faça media(notas) devolver a média; para lista vazia, 0.0.",
      cases: [
        c("m1", "media([8, 9, 7])", "media([8, 9, 7])", 8),
        c("m2", "media([5, 6])", "media([5, 6])", 5.5),
        c("m3", "lista vazia", "media([])", 0),
      ],
    },
    {
      id: "situacao",
      title: "Definir a situação",
      instruction: 'Faça situacao(valor) devolver "Aprovado" (7+), "Recuperação" (5 a 6.9) ou "Reprovado".',
      cases: [
        c("s1", "7 é aprovado", "situacao(7)", "Aprovado"),
        c("s2", "5.5 é recuperação", "situacao(5.5)", "Recuperação"),
        c("s3", "4.9 é reprovado", "situacao(4.9)", "Reprovado"),
      ],
    },
    {
      id: "maior",
      title: "Achar a maior nota",
      instruction: "Faça maior_nota(notas) devolver a maior nota, ou 0 se não houver notas.",
      cases: [
        c("g1", "maior de três", "maior_nota([6, 9.5, 7])", 9.5),
        c("g2", "lista vazia", "maior_nota([])", 0),
      ],
    },
    {
      id: "boletim",
      title: "Montar o boletim de um aluno",
      instruction: 'Faça boletim(aluno, notas) devolver um texto como "Ana: 8.0 (Aprovado)".',
      cases: [
        c("b1", "aluna aprovada", 'boletim("Ana", [8, 9, 7])', "Ana: 8.0 (Aprovado)"),
        c("b2", "aluno reprovado", 'boletim("Beto", [3, 4])', "Beto: 3.5 (Reprovado)"),
      ],
    },
    {
      id: "aprovados",
      title: "Filtrar os aprovados",
      instruction: "Faça aprovados(alunos) devolver os nomes de quem tem situação Aprovado, na ordem do dicionário.",
      cases: [
        c(
          "p1",
          "dois aprovados",
          'aprovados({"Ana": [8, 9], "Beto": [3, 4], "Caio": [7, 7]})',
          ["Ana", "Caio"],
        ),
        c("p2", "ninguém aprovado", 'aprovados({"Beto": [3, 4]})', []),
      ],
    },
    {
      id: "relatorio",
      title: "Relatório da turma",
      instruction: "Faça relatorio(alunos) devolver o boletim de cada aluno, na ordem do dicionário.",
      cases: [
        c(
          "q1",
          "dois alunos",
          'relatorio({"Ana": [8, 9], "Beto": [3, 4]})',
          ["Ana: 8.5 (Aprovado)", "Beto: 3.5 (Reprovado)"],
        ),
      ],
    },
  ],
};

const CARD_STARTER_HTML = String.raw`<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <title>Cartão de perfil</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <main class="card">
    <h1>Seu nome</h1>
  </main>
</body>
</html>
`;

const CARD_STARTER_CSS = String.raw`/* Estilize o cartão nas últimas etapas. */
.card {
}
`;

const CARD_REFERENCE_HTML = String.raw`<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <title>Cartão de perfil</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <main class="card">
    <img class="avatar" alt="Foto de perfil da Ana" width="96" height="96"
      src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='96' height='96'%3E%3Ccircle cx='48' cy='48' r='48' fill='%238a8a8a'/%3E%3C/svg%3E">
    <h1>Ana Souza</h1>
    <p class="bio">Estudante de programação que adora transformar ideias em pequenos projetos.</p>
    <ul class="links">
      <li><a href="https://github.com/">GitHub</a></li>
      <li><a href="https://www.linkedin.com/">LinkedIn</a></li>
    </ul>
  </main>
</body>
</html>
`;

const CARD_REFERENCE_CSS = String.raw`.card {
  max-width: 320px;
  margin: 2rem auto;
  padding: 24px;
  border: 1px solid #cccccc;
  border-radius: 16px;
  text-align: center;
}

.avatar {
  border-radius: 50%;
}

.links {
  list-style: none;
  padding: 0;
}
`;

const CARD = 'document.querySelector(".card")';

const cardProject: GuidedProject = {
  id: "guided-web-cartao",
  title: "Cartão de perfil",
  description: "Construa um cartão de perfil com foto, bio e links, e depois estilize com CSS.",
  lessonLanguage: "html",
  sandboxLanguage: "html_css_js",
  entryFile: "index.html",
  starterFiles: { "index.html": CARD_STARTER_HTML, "style.css": CARD_STARTER_CSS },
  referenceFiles: { "index.html": CARD_REFERENCE_HTML, "style.css": CARD_REFERENCE_CSS },
  steps: [
    {
      id: "nome",
      title: "Seu nome no título",
      instruction: 'Troque o texto "Seu nome" do h1 pelo seu nome.',
      cases: [
        c(
          "n1",
          "h1 com nome próprio",
          '(function () { var t = document.querySelector("h1").textContent.trim(); return t.length > 0 && t !== "Seu nome"; })()',
          true,
        ),
      ],
    },
    {
      id: "foto",
      title: "Foto com texto alternativo",
      instruction: 'Adicione uma <img class="avatar"> com o atributo alt descrevendo a foto.',
      cases: [
        c(
          "f1",
          "img.avatar com alt",
          '(function () { var i = document.querySelector("img.avatar"); return !!i && i.alt.trim().length > 0; })()',
          true,
        ),
      ],
    },
    {
      id: "bio",
      title: "Uma bio curta",
      instruction: 'Adicione um <p class="bio"> com pelo menos 20 caracteres.',
      cases: [
        c(
          "b1",
          "p.bio com texto",
          '(function () { var p = document.querySelector("p.bio"); return !!p && p.textContent.trim().length >= 20; })()',
          true,
        ),
      ],
    },
    {
      id: "links",
      title: "Links do perfil",
      instruction: 'Adicione <ul class="links"> com pelo menos 2 links (<a href="https://...">).',
      cases: [
        c(
          "l1",
          "2 links https",
          '(function () { var a = Array.prototype.slice.call(document.querySelectorAll("ul.links a")); return a.length >= 2 && a.every(function (x) { return /^https?:\\/\\//.test(x.getAttribute("href") || ""); }); })()',
          true,
        ),
      ],
    },
    {
      id: "visual",
      title: "Cara de cartão",
      instruction: "No style.css, dê ao .card borda arredondada (border-radius) e espaço interno (padding de 16px ou mais).",
      cases: [
        c("v1", "cantos arredondados", `parseFloat(getComputedStyle(${CARD}).borderTopLeftRadius) > 0`, true),
        c("v2", "padding de 16px ou mais", `parseFloat(getComputedStyle(${CARD}).paddingTop) >= 16`, true),
      ],
    },
    {
      id: "centro",
      title: "Tudo centralizado",
      instruction: "No .card, centralize o texto (text-align: center).",
      cases: [c("z1", "texto centralizado", `getComputedStyle(${CARD}).textAlign`, "center")],
    },
  ],
};

export const GUIDED_PROJECTS: readonly GuidedProject[] = [tasksProject, reportProject, cardProject];

export function findGuidedProject(id: string): GuidedProject | null {
  return GUIDED_PROJECTS.find((project) => project.id === id) ?? null;
}

export function guidedProjectsForTrackLanguage(language: string): GuidedProject[] {
  return GUIDED_PROJECTS.filter((project) => project.lessonLanguage === language);
}

/** Código entregue ao runner de lições: o arquivo principal (web inlina o CSS no HTML). */
export function buildCheckCode(project: GuidedProject, files: Record<string, string>): string {
  const entry = files[project.entryFile] ?? "";
  if (project.lessonLanguage !== "html") return entry;
  return entry.replace(
    /<link\b[^>]*href=["']([^"']+\.css)["'][^>]*>/gi,
    (_match, href: string) => {
      const css = files[href.replace(/^\.\//, "")];
      return css === undefined ? "" : `<style>${css}</style>`;
    },
  );
}

export interface GuidedStepResult {
  stepId: string;
  passed: boolean;
  error: string | null;
}

/** Roda todas as etapas em ordem; cada etapa é independente e acumula no código final. */
export async function runGuidedChecklist(
  project: GuidedProject,
  files: Record<string, string>,
  run: (
    language: string,
    code: string,
    cases: readonly LessonTestCase[],
  ) => Promise<{ passed: boolean; runtimeError: string | null }>,
): Promise<GuidedStepResult[]> {
  const code = buildCheckCode(project, files);
  const results: GuidedStepResult[] = [];
  for (const step of project.steps) {
    try {
      const summary = await run(project.lessonLanguage, code, step.cases);
      results.push({ stepId: step.id, passed: summary.passed, error: summary.runtimeError });
    } catch (error) {
      results.push({
        stepId: step.id,
        passed: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return results;
}
