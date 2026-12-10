#!/usr/bin/env node
// Monta content/tracks/<slug>.json da trilha tutorial a partir de content/src/tutorial.mjs.
//
//   node scripts/build-tutorial-track.mjs
//
// Para cada cenário da explicação animada, roda o código em Python de verdade
// (scripts/explainer-trace.py) e junta a fala de cada passo. Toda linha que
// roda precisa de uma fala: o build falha se faltar alguma.
// Python: use PYTHON=py no Windows se `python` não for o interpretador.
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { contentTrackSchema } from "../content/schema.mjs";
import { tutorialTrack } from "../content/src/tutorial.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const python = process.env.PYTHON || (process.platform === "win32" ? "py" : "python3");

function toPlain(value) {
  switch (value.t) {
    case "none":
      return null;
    case "list":
      return value.v.map(toPlain);
    case "dict":
    case "obj":
      return Object.fromEntries(value.v.map(([key, item]) => [key, toPlain(item)]));
    default:
      return value.v;
  }
}

function trace(code) {
  const result = spawnSync(python, [join(root, "scripts", "explainer-trace.py")], {
    input: JSON.stringify({ code }),
    encoding: "utf8",
    env: { ...process.env, PYTHONIOENCODING: "utf-8" },
  });
  if (result.status !== 0) {
    throw new Error(`falha ao rodar o exemplo:\n${code}\n${result.stderr}`);
  }
  return JSON.parse(result.stdout).steps;
}

function pickNote(notes, step, index, steps, visits) {
  const keys = [`${step.l}:${step.k}`, String(step.l)];
  for (const key of keys) {
    const note = notes[key];
    if (note === undefined) continue;
    const visit = visits.get(key) ?? 0;
    visits.set(key, visit + 1);
    const vars = {};
    for (const frame of step.f) {
      for (const [name, value] of frame.vars) vars[name] = toPlain(value);
    }
    const context = {
      visit,
      v: vars,
      kind: step.k,
      ret: step.r ? toPlain(step.r) : undefined,
      next: steps[index + 1]?.l ?? null,
      out: step.o,
    };
    if (typeof note === "function") return note(context);
    if (Array.isArray(note)) return note[Math.min(visit, note.length - 1)];
    return note;
  }
  return null;
}

function buildScenario(lessonSlug, scenario) {
  const code = scenario.code.replace(/^\n/, "").replace(/\s+$/, "");
  const raw = trace(code);
  const visits = new Map();
  const steps = raw.map((step, index) => {
    const note = pickNote(scenario.notes, step, index, raw, visits);
    if (!note) {
      throw new Error(`${lessonSlug} / ${scenario.label}: falta fala para a linha ${step.l} (${step.k})`);
    }
    const compact = { l: step.l, f: step.f, n: note };
    if (step.k !== "line") compact.k = step.k;
    if (step.o) compact.o = step.o;
    // "devolve None" (como no __init__) só confunde quem está começando.
    if (step.r && step.r.t !== "none") compact.r = step.r;
    return compact;
  });
  const result = { label: scenario.label, code, steps };
  if (scenario.checkpoint) result.checkpoint = scenario.checkpoint;
  return result;
}

function buildLesson(lesson) {
  const explainer = {
    version: 1,
    intro: lesson.explainer.intro.trim(),
    scenarios: lesson.explainer.scenarios.map((scenario) => buildScenario(lesson.slug, scenario)),
    recap: lesson.explainer.recap,
  };
  const content = [
    lesson.challenge.trim(),
    "",
    "```codit-explainer",
    JSON.stringify(explainer),
    "```",
    "",
    "```codit-interaction",
    JSON.stringify(lesson.interaction),
    "```",
  ].join("\n");
  const { explainer: _explainer, challenge: _challenge, interaction: _interaction, ...rest } = lesson;
  return { ...rest, content_md: content };
}

const built = {
  ...tutorialTrack,
  lessons: tutorialTrack.lessons.map(buildLesson),
};
const parsed = contentTrackSchema.safeParse(built);
if (!parsed.success) {
  for (const issue of parsed.error.issues) console.error(`${issue.path.join(".")}: ${issue.message}`);
  process.exit(1);
}
const target = join(root, "content", "tracks", `${built.slug}.json`);
writeFileSync(target, `${JSON.stringify(built, null, 2)}\n`);
const stepCount = parsed.data.lessons.length;
console.log(`ok ${built.slug}: ${stepCount} lições, ${built.exam.length} questões`);
