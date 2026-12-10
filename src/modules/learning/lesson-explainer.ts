// Explicação animada da lição (trilha tutorial): o aluno lê o conceito, depois
// vê o programa rodando linha a linha (memória e saída mudando a cada passo) e
// só então faz a atividade de fixação. A configuração vive num bloco
// ```codit-explainer dentro de content_md, como o ```codit-interaction, então
// não precisa de coluna nova no banco. Os passos são gerados ao rodar o código
// de verdade (Python com sys.settrace) na autoria; o app só reproduz.
import { z } from "zod";

export const EXPLAINER_FENCE = "codit-explainer";

export type ExplainerValue =
  | { t: "int" | "float"; v: number }
  | { t: "str"; v: string }
  | { t: "bool"; v: boolean }
  | { t: "none" }
  | { t: "fn" | "cls"; v: string }
  | { t: "list"; v: ExplainerValue[] }
  | { t: "dict"; v: [string, ExplainerValue][] }
  | { t: "obj"; cls: string; v: [string, ExplainerValue][] };

export const explainerValueSchema: z.ZodType<ExplainerValue> = z.lazy(() =>
  z.union([
    z.object({ t: z.enum(["int", "float"]), v: z.number() }),
    z.object({ t: z.literal("str"), v: z.string().max(400) }),
    z.object({ t: z.literal("bool"), v: z.boolean() }),
    z.object({ t: z.literal("none") }),
    z.object({ t: z.enum(["fn", "cls"]), v: z.string().max(60) }),
    z.object({ t: z.literal("list"), v: z.array(explainerValueSchema).max(24) }),
    z.object({
      t: z.literal("dict"),
      v: z.array(z.tuple([z.string().max(60), explainerValueSchema])).max(16),
    }),
    z.object({
      t: z.literal("obj"),
      cls: z.string().max(60),
      v: z.array(z.tuple([z.string().max(60), explainerValueSchema])).max(16),
    }),
  ]),
);

const frameSchema = z.object({
  /** "programa" para o nível de fora; nome da função nas chamadas. */
  name: z.string().min(1).max(60),
  vars: z.array(z.tuple([z.string().min(1).max(60), explainerValueSchema])).max(16),
});

export type ExplainerFrame = z.infer<typeof frameSchema>;

const stepSchema = z.object({
  /** Linha (1-based) que acabou de rodar. */
  l: z.number().int().min(1),
  /** Pilha de chamadas depois da linha, de fora para dentro. */
  f: z.array(frameSchema).min(1).max(6),
  /** Texto impresso nesta linha. */
  o: z.string().max(400).optional(),
  /** "call": a linha chamou uma função; "return": a função devolveu `r`. */
  k: z.enum(["line", "call", "return"]).default("line"),
  r: explainerValueSchema.optional(),
  /** O que o Octopy fala neste passo. */
  n: z.string().min(1).max(320),
});

export type ExplainerStep = z.infer<typeof stepSchema>;

const checkpointSchema = z
  .object({
    /** Índice (0-based) do passo que fica escondido até o aluno responder. */
    step: z.number().int().min(0),
    question: z.string().min(1).max(200),
    options: z.array(z.string().min(1).max(80)).min(2).max(4),
    answer: z.number().int().min(0),
    explain: z.string().min(1).max(320),
  })
  .refine((value) => value.answer < value.options.length, {
    message: "answer fora das opções",
    path: ["answer"],
  });

export type ExplainerCheckpoint = z.infer<typeof checkpointSchema>;

const scenarioSchema = z
  .object({
    label: z.string().min(1).max(40),
    code: z.string().min(1).max(2000),
    steps: z.array(stepSchema).min(1).max(80),
    checkpoint: checkpointSchema.optional(),
  })
  .superRefine((scenario, ctx) => {
    const lineCount = scenario.code.split("\n").length;
    scenario.steps.forEach((step, index) => {
      if (step.l > lineCount) {
        ctx.addIssue({ code: "custom", path: ["steps", index, "l"], message: "linha fora do código" });
      }
    });
    if (scenario.checkpoint && scenario.checkpoint.step >= scenario.steps.length) {
      ctx.addIssue({ code: "custom", path: ["checkpoint", "step"], message: "checkpoint depois do último passo" });
    }
  });

export type ExplainerScenario = z.infer<typeof scenarioSchema>;

export const lessonExplainerSchema = z.object({
  version: z.literal(1).default(1),
  /** Texto do conceito (markdown simples: parágrafos, listas, `código`, **negrito**). */
  intro: z.string().min(1).max(3000),
  scenarios: z.array(scenarioSchema).min(1).max(4),
  /** Pontos para lembrar, mostrados ao fim da animação. */
  recap: z.array(z.string().min(1).max(200)).min(1).max(5),
});

export type LessonExplainer = z.infer<typeof lessonExplainerSchema>;

const FENCE_PATTERN = new RegExp("```" + EXPLAINER_FENCE + "[^\\n]*\\n([\\s\\S]*?)\\n?```", "m");

/** Lê o bloco ```codit-explainer. Configuração inválida vira null (lição comum). */
export function parseLessonExplainer(contentMd: string | null | undefined): LessonExplainer | null {
  const match = FENCE_PATTERN.exec(contentMd ?? "");
  if (!match?.[1]) return null;
  try {
    const parsed = lessonExplainerSchema.safeParse(JSON.parse(match[1]));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Saída acumulada até o passo `index` (inclusive). */
export function collectOutput(steps: readonly ExplainerStep[], index: number): string[] {
  const lines: string[] = [];
  for (let i = 0; i <= index && i < steps.length; i += 1) {
    const text = steps[i]?.o;
    if (!text) continue;
    const parts = text.replace(/\n$/, "").split("\n");
    lines.push(...parts);
  }
  return lines;
}

/** Variáveis que mudaram (ou surgiram) neste passo, como "frame:nome". */
export function changedVariables(previous: ExplainerStep | undefined, current: ExplainerStep): Set<string> {
  const changed = new Set<string>();
  const before = new Map<string, string>();
  previous?.f.forEach((frame, depth) => {
    for (const [name, value] of frame.vars) before.set(`${depth}:${name}`, JSON.stringify(value));
  });
  current.f.forEach((frame, depth) => {
    for (const [name, value] of frame.vars) {
      const key = `${depth}:${name}`;
      if (before.get(key) !== JSON.stringify(value)) changed.add(key);
    }
  });
  return changed;
}

/** Texto do valor como o Python mostraria (`"Ana"`, `True`, `[1, 2]`). */
export function formatExplainerValue(value: ExplainerValue): string {
  switch (value.t) {
    case "int":
    case "float":
      return value.t === "float" && Number.isInteger(value.v) ? `${value.v}.0` : String(value.v);
    case "str":
      return JSON.stringify(value.v);
    case "bool":
      return value.v ? "True" : "False";
    case "none":
      return "None";
    case "fn":
      return `função ${value.v}`;
    case "cls":
      return `classe ${value.v}`;
    case "list":
      return `[${value.v.map(formatExplainerValue).join(", ")}]`;
    case "dict":
      return `{${value.v.map(([key, item]) => `${key}: ${formatExplainerValue(item)}`).join(", ")}}`;
    case "obj":
      return `${value.cls}(${value.v.map(([key, item]) => `${key}=${formatExplainerValue(item)}`).join(", ")})`;
  }
}

/** Nome do tipo em pt-BR, para iniciantes. */
export function describeExplainerType(value: ExplainerValue): string {
  switch (value.t) {
    case "int":
      return "número inteiro";
    case "float":
      return "número decimal";
    case "str":
      return "texto";
    case "bool":
      return "lógico";
    case "none":
      return "vazio";
    case "fn":
      return "função";
    case "cls":
      return "classe";
    case "list":
      return "lista";
    case "dict":
      return "dicionário";
    case "obj":
      return "objeto";
  }
}
