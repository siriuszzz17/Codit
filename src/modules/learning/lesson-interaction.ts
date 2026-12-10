// Lições interativas: cena animada, blocos para arrastar, linhas para ordenar e
// um "laboratório" que roda a função do aluno com valores escolhidos na tela.
// A configuração vive num bloco ```codit-interaction dentro de content_md, então
// não precisa de coluna nova no banco e continua editável pelo painel admin.
// Os testes da lição seguem decidindo acerto e erro (XP, SM-2 e certificados
// não mudam); a cena só reage ao resultado.
import { z } from "zod";

export const INTERACTION_FENCE = "codit-interaction";

export const SCENE_KINDS = [
  "lamp",
  "plant",
  "traffic",
  "rocket",
  "vault",
  "coffee",
  "cake",
  "robot",
  "thermostat",
  "register",
  "conveyor",
  "bridge",
  "aquarium",
  "music",
  "heart",
  "weather",
] as const;

export type SceneKind = (typeof SCENE_KINDS)[number];

export const INTERACTION_MODES = ["code", "blocks", "order"] as const;
export type InteractionMode = (typeof INTERACTION_MODES)[number];

const controlId = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,23}$/, "use letras minúsculas, números e _");
const controlLabel = z.string().trim().min(1).max(40);
const literal = z.union([z.string().max(60), z.number(), z.boolean()]);

export const playgroundControlSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("toggle"),
    id: controlId,
    label: controlLabel,
    default: z.boolean().default(false),
  }),
  z.object({
    type: z.literal("number"),
    id: controlId,
    label: controlLabel,
    min: z.number(),
    max: z.number(),
    step: z.number().positive().default(1),
    default: z.number(),
  }),
  z.object({
    type: z.literal("select"),
    id: controlId,
    label: controlLabel,
    options: z
      .array(z.object({ label: controlLabel, value: literal }))
      .min(2)
      .max(8),
    default: z.number().int().min(0).default(0),
  }),
  z.object({
    type: z.literal("text"),
    id: controlId,
    label: controlLabel,
    default: z.string().max(60).default(""),
  }),
]);

export type PlaygroundControl = z.infer<typeof playgroundControlSchema>;
export type PlaygroundValue = string | number | boolean;

export const PLAYGROUND_OUTPUTS = ["boolean", "number", "text"] as const;
export type PlaygroundOutput = (typeof PLAYGROUND_OUTPUTS)[number];

const sceneSchema = z.object({
  kind: z.enum(SCENE_KINDS),
  caption: z.string().trim().max(160).optional(),
  success: z.string().trim().max(160).optional(),
  fail: z.string().trim().max(160).optional(),
});

export type LessonScene = z.infer<typeof sceneSchema>;

const SLOT_PATTERN = /\{\{(\d+)\}\}/g;

export const lessonInteractionSchema = z
  .object({
    version: z.literal(1).default(1),
    mode: z.enum(INTERACTION_MODES).default("code"),
    scene: sceneSchema.optional(),
    blocks: z
      .object({
        template: z.string().min(1).max(4000),
        chips: z.array(z.string().min(1).max(80)).min(1).max(16),
      })
      .optional(),
    order: z
      .object({
        lines: z.array(z.string().max(160)).min(2).max(16),
      })
      .optional(),
    playground: z
      .object({
        prompt: z.string().trim().max(160).optional(),
        expression: z.string().trim().min(1).max(400),
        output: z.enum(PLAYGROUND_OUTPUTS).default("boolean"),
        max: z.number().positive().optional(),
        /** Saída em texto: só estas respostas "ligam" a cena (sem a lista, qualquer texto liga). */
        onValues: z.array(z.string().max(60)).max(8).optional(),
        controls: z.array(playgroundControlSchema).min(1).max(4),
      })
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (value.mode === "blocks") {
      if (!value.blocks) {
        ctx.addIssue({ code: "custom", path: ["blocks"], message: "modo blocks pede blocks" });
        return;
      }
      const slots = listSlotIndexes(value.blocks.template);
      if (slots.length === 0) {
        ctx.addIssue({ code: "custom", path: ["blocks", "template"], message: "template sem lacunas {{0}}" });
      }
      const unique = [...new Set(slots)].sort((a, b) => a - b);
      if (unique.some((slot, index) => slot !== index) || unique.length !== slots.length) {
        ctx.addIssue({
          code: "custom",
          path: ["blocks", "template"],
          message: "lacunas devem ser {{0}}, {{1}}... sem repetir",
        });
      }
      if (value.blocks.chips.length < slots.length) {
        ctx.addIssue({ code: "custom", path: ["blocks", "chips"], message: "faltam blocos para as lacunas" });
      }
    }
    if (value.mode === "order" && !value.order) {
      ctx.addIssue({ code: "custom", path: ["order"], message: "modo order pede order" });
    }
    if (value.playground) {
      const ids = new Set(value.playground.controls.map((control) => control.id));
      for (const match of value.playground.expression.matchAll(/\{\{([a-z][a-z0-9_]*)\}\}/g)) {
        if (!ids.has(match[1] ?? "")) {
          ctx.addIssue({
            code: "custom",
            path: ["playground", "expression"],
            message: `controle inexistente: ${match[1]}`,
          });
        }
      }
      value.playground.controls.forEach((control, index) => {
        if (control.type === "number" && (control.min >= control.max || control.default < control.min || control.default > control.max)) {
          ctx.addIssue({ code: "custom", path: ["playground", "controls", index], message: "faixa numérica inválida" });
        }
        if (control.type === "select" && control.default >= control.options.length) {
          ctx.addIssue({ code: "custom", path: ["playground", "controls", index], message: "default fora das opções" });
        }
      });
    }
  });

export type LessonInteraction = z.infer<typeof lessonInteractionSchema>;

const FENCE_PATTERN = new RegExp("```" + INTERACTION_FENCE + "[^\\n]*\\n([\\s\\S]*?)\\n?```", "m");

/** Lê o bloco ```codit-interaction do enunciado. Configuração inválida vira null (lição comum). */
export function parseLessonInteraction(contentMd: string | null | undefined): LessonInteraction | null {
  if (!contentMd) return null;
  // Só converte "\n" literal (linhas antigas do banco) quando não há quebra real:
  // dentro do JSON, "\n" é escape de string e precisa continuar como está.
  const normalized = /\n/.test(contentMd)
    ? contentMd.replace(/\r\n/g, "\n")
    : contentMd.replace(/\\r\\n|\\n/g, "\n");
  const match = FENCE_PATTERN.exec(normalized);
  if (!match) return null;
  try {
    const result = lessonInteractionSchema.safeParse(JSON.parse(match[1] ?? ""));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

/** Remove o bloco de configuração do texto mostrado ao aluno (e enviado ao tutor). */
export function stripLessonInteraction(contentMd: string): string {
  const normalized = contentMd.replace(/\r\n/g, "\n");
  return normalized
    .replace(new RegExp(FENCE_PATTERN.source, "gm"), "")
    .replace(/```codit-explainer[^\n]*\n[\s\S]*?\n?```/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// ---------- Blocos ----------

export type TemplateSegment =
  | { type: "text"; value: string }
  | { type: "slot"; index: number };

export function listSlotIndexes(template: string): number[] {
  return [...template.matchAll(SLOT_PATTERN)].map((match) => Number(match[1]));
}

/** Divide o template em linhas de segmentos (texto e lacunas) para desenhar o código. */
export function splitTemplateLines(template: string): TemplateSegment[][] {
  return template.replace(/\n$/, "").split("\n").map((line) => {
    const segments: TemplateSegment[] = [];
    let last = 0;
    for (const match of line.matchAll(SLOT_PATTERN)) {
      const start = match.index ?? 0;
      if (start > last) segments.push({ type: "text", value: line.slice(last, start) });
      segments.push({ type: "slot", index: Number(match[1]) });
      last = start + match[0].length;
    }
    if (last < line.length) segments.push({ type: "text", value: line.slice(last) });
    return segments;
  });
}

/** placement[slot] = índice do bloco escolhido (ou null). Lacuna vazia vira `___`. */
export function composeBlocksCode(
  template: string,
  chips: readonly string[],
  placement: readonly (number | null)[],
): string {
  return template.replace(SLOT_PATTERN, (_, raw: string) => {
    const chipIndex = placement[Number(raw)];
    return chipIndex === null || chipIndex === undefined ? "___" : (chips[chipIndex] ?? "___");
  });
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Tenta recuperar a posição dos blocos a partir de um código salvo (best_code). */
export function restoreBlocksPlacement(
  template: string,
  chips: readonly string[],
  code: string,
): (number | null)[] | null {
  const slots = listSlotIndexes(template);
  const parts = template.split(SLOT_PATTERN);
  // split com grupo de captura intercala texto e índice: [texto, idx, texto, idx, texto]
  let pattern = "^";
  for (let i = 0; i < parts.length; i += 1) {
    pattern += i % 2 === 0 ? escapeRegExp(parts[i] ?? "") : "([\\s\\S]+?)";
  }
  pattern += "\\s*$";
  const match = new RegExp(pattern).exec(code.replace(/\r\n/g, "\n"));
  if (!match) return null;
  const used = new Set<number>();
  const placement: (number | null)[] = slots.map(() => null);
  for (let order = 0; order < slots.length; order += 1) {
    const slot = slots[order] ?? 0;
    const text = match[order + 1] ?? "";
    const chipIndex = chips.findIndex((chip, index) => chip === text && !used.has(index));
    if (chipIndex < 0) return null;
    used.add(chipIndex);
    placement[slot] = chipIndex;
  }
  return placement;
}

// ---------- Ordenar linhas ----------

function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Embaralhamento estável por lição (sempre a mesma ordem inicial, nunca a correta). */
export function shuffledOrder(count: number, seed: string): number[] {
  const order = Array.from({ length: count }, (_, index) => index);
  let state = hashSeed(seed) || 1;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j] ?? 0, order[i] ?? 0];
  }
  if (count > 1 && order.every((value, index) => value === index)) {
    order.push(order.shift() ?? 0);
  }
  return order;
}

export function composeOrderCode(lines: readonly string[], order: readonly number[]): string {
  return `${order.map((index) => lines[index] ?? "").join("\n")}\n`;
}

/** Recupera a ordem a partir de um código salvo; null se as linhas não baterem. */
export function restoreOrder(lines: readonly string[], code: string): number[] | null {
  const saved = code.replace(/\r\n/g, "\n").replace(/\n+$/, "").split("\n");
  if (saved.length !== lines.length) return null;
  const used = new Set<number>();
  const order: number[] = [];
  for (const line of saved) {
    const index = lines.findIndex((candidate, i) => candidate === line && !used.has(i));
    if (index < 0) return null;
    used.add(index);
    order.push(index);
  }
  return order;
}

/**
 * Código inicial coerente com o editor interativo: recupera as escolhas salvas
 * ou começa com lacunas vazias / linhas embaralhadas. Lição comum: devolve igual.
 */
export function resolveInteractiveCode(
  interaction: LessonInteraction | null,
  seed: string,
  code: string,
): string {
  if (interaction?.mode === "blocks" && interaction.blocks) {
    const { template, chips } = interaction.blocks;
    const placement =
      restoreBlocksPlacement(template, chips, code) ?? listSlotIndexes(template).map(() => null);
    return composeBlocksCode(template, chips, placement);
  }
  if (interaction?.mode === "order" && interaction.order) {
    const { lines } = interaction.order;
    return composeOrderCode(lines, restoreOrder(lines, code) ?? shuffledOrder(lines.length, seed));
  }
  return code;
}

/** Lição de blocos com alguma lacuna vazia (não dá para executar ainda). */
export function hasEmptyBlocks(interaction: LessonInteraction | null, code: string): boolean {
  if (interaction?.mode !== "blocks" || !interaction.blocks) return false;
  return restoreBlocksPlacement(interaction.blocks.template, interaction.blocks.chips, code) === null;
}

// ---------- Laboratório ----------

export function defaultPlaygroundValues(controls: readonly PlaygroundControl[]): Record<string, PlaygroundValue> {
  const values: Record<string, PlaygroundValue> = {};
  for (const control of controls) {
    if (control.type === "select") {
      values[control.id] = control.options[control.default]?.value ?? control.options[0]?.value ?? "";
    } else {
      values[control.id] = control.default;
    }
  }
  return values;
}

/** Converte um valor da tela em literal da linguagem da lição. */
export function toLanguageLiteral(value: PlaygroundValue, language: string): string {
  const isPython = language.toLowerCase() === "python";
  if (typeof value === "boolean") {
    return isPython ? (value ? "True" : "False") : String(value);
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "0";
  }
  return JSON.stringify(value);
}

export function buildPlaygroundExpression(
  expression: string,
  values: Readonly<Record<string, PlaygroundValue>>,
  language: string,
): string {
  return expression.replace(/\{\{([a-z][a-z0-9_]*)\}\}/g, (_, id: string) =>
    toLanguageLiteral(values[id] ?? "", language),
  );
}

/** Mostra o valor como a linguagem da lição escreveria (Python: True/False/None). */
export function formatProbeText(text: string, language: string): string {
  if (language.toLowerCase() !== "python") return text;
  if (text === "true") return "True";
  if (text === "false") return "False";
  if (text === "null") return "None";
  return text;
}

export interface SceneProbe {
  /** Valor devolvido pela função do aluno, já legível. */
  text: string;
  /** Liga a cena (lâmpada acesa, porta aberta...). */
  on: boolean;
  /** 0..1 para cenas com intensidade (termômetro, combustível). */
  level: number;
}

/** Interpreta o valor formatado pelo runner (JSON em Python e JS) para a cena. */
export function toSceneProbe(
  actualFormatted: string,
  output: PlaygroundOutput,
  max = 100,
  onValues?: readonly string[],
): SceneProbe {
  let value: unknown = actualFormatted;
  try {
    value = JSON.parse(actualFormatted);
  } catch {
    value = actualFormatted.replace(/^'(.*)'$/, "$1");
  }
  const text = typeof value === "string" ? value : JSON.stringify(value);
  if (output === "number") {
    const numeric = typeof value === "number" ? value : Number(value);
    const safe = Number.isFinite(numeric) ? numeric : 0;
    return { text, on: safe > 0, level: Math.max(0, Math.min(1, safe / max)) };
  }
  if (onValues && onValues.length > 0) {
    const on = onValues.includes(text);
    return { text, on, level: on ? 1 : 0 };
  }
  const on =
    output === "text"
      ? typeof value === "string" && value.trim().length > 0
      : value === true || (typeof value === "number" && value !== 0) ||
        (typeof value === "string" && value.length > 0 && !/^(false|none|null|0)$/i.test(value));
  return { text, on, level: on ? 1 : 0 };
}
