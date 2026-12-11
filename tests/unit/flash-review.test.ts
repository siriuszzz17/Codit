import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { FLASH_CARDS, type FlashCard } from "@/modules/learning/flash-cards";
import {
  FLASH_SESSION_SECONDS,
  buildFlashDeck,
  formatSqlFlashResult,
  normalizeFlashSchedule,
  resolveFlashLanguages,
  scheduleFlashCard,
  summarizeFlashSession,
} from "@/modules/learning/flash-review";

const NOW = Date.parse("2026-12-10T12:00:00Z");
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

function card(id: string, language: FlashCard["language"]): FlashCard {
  return {
    id,
    language,
    code: "x",
    options: ["a", "b", "c"],
    answerIndex: 0,
    explanation: "e",
    concept: "c",
  };
}

describe("banco de cartões", () => {
  it("tem pelo menos 45 cartões cobrindo JS, Python e SQL", () => {
    expect(FLASH_CARDS.length).toBeGreaterThanOrEqual(45);
    for (const language of ["javascript", "python", "sql"] as const) {
      expect(FLASH_CARDS.filter((c) => c.language === language).length).toBeGreaterThanOrEqual(12);
    }
  });

  it("ids únicos, 3 a 4 opções sem repetir e resposta válida", () => {
    const ids = new Set<string>();
    for (const c of FLASH_CARDS) {
      expect(ids.has(c.id), c.id).toBe(false);
      ids.add(c.id);
      expect(c.options.length, c.id).toBeGreaterThanOrEqual(3);
      expect(c.options.length, c.id).toBeLessThanOrEqual(4);
      expect(new Set(c.options).size, c.id).toBe(c.options.length);
      expect(Number.isInteger(c.answerIndex), c.id).toBe(true);
      expect(c.answerIndex, c.id).toBeGreaterThanOrEqual(0);
      expect(c.answerIndex, c.id).toBeLessThan(c.options.length);
      expect(c.explanation.trim().length, c.id).toBeGreaterThan(0);
      expect(c.concept.trim().length, c.id).toBeGreaterThan(0);
    }
  });

  it("a posição da resposta varia no banco", () => {
    const positions = new Set(FLASH_CARDS.map((c) => c.answerIndex));
    expect(positions.size).toBeGreaterThanOrEqual(3);
  });

  it.each(FLASH_CARDS.filter((c) => c.language === "javascript").map((c) => [c.id, c] as const))(
    "o cartão JS %s imprime a resposta marcada",
    (_id, c) => {
      const lines: string[] = [];
      const fakeConsole = {
        log: (...args: unknown[]) => {
          for (const arg of args) {
            if (arg !== null && typeof arg === "object") {
              throw new Error(`${c.id}: console.log com objeto; use primitivos ou JSON.stringify`);
            }
          }
          lines.push(args.map((arg) => String(arg)).join(" "));
        },
      };
      new Function("console", c.code)(fakeConsole);
      expect(lines.join("\n")).toBe(c.options[c.answerIndex]);
    },
  );

  it("os cartões SQL devolvem a resposta marcada no sql.js", async () => {
    const require = createRequire(import.meta.url);
    const initSqlJs = require("sql.js") as () => Promise<{
      Database: new () => {
        exec: (sql: string) => { columns: string[]; values: unknown[][] }[];
        close: () => void;
      };
    }>;
    const SQL = await initSqlJs();
    for (const c of FLASH_CARDS.filter((item) => item.language === "sql")) {
      const db = new SQL.Database();
      const results = db.exec(c.code);
      db.close();
      const last = results[results.length - 1];
      expect(formatSqlFlashResult(last?.values ?? []), c.id).toBe(c.options[c.answerIndex]);
    }
  });
});

describe("formatSqlFlashResult", () => {
  it("junta colunas com barra e linhas com vírgula; NULL aparece escrito", () => {
    expect(formatSqlFlashResult([[1, "Ana"], [2, null]])).toBe("1 | Ana, 2 | NULL");
    expect(formatSqlFlashResult([])).toBe("(nenhuma linha)");
  });
});

describe("resolveFlashLanguages", () => {
  it("sem trilhas começadas usa todas as linguagens", () => {
    expect(resolveFlashLanguages([])).toEqual(["javascript", "python", "sql"]);
  });

  it("TypeScript e HTML contam como JavaScript", () => {
    expect(resolveFlashLanguages(["typescript"])).toEqual(["javascript"]);
    expect(resolveFlashLanguages(["html", "Python"])).toEqual(["javascript", "python"]);
  });

  it("linguagem sem cartões cai em todas", () => {
    expect(resolveFlashLanguages(["cobol"])).toEqual(["javascript", "python", "sql"]);
  });
});

describe("scheduleFlashCard (SM-2 leve)", () => {
  it("primeiro acerto agenda para 1 dia; segundo para 3 dias", () => {
    const first = scheduleFlashCard(undefined, true, NOW);
    expect(first.reps).toBe(1);
    expect(first.due).toBe(NOW + DAY);
    const second = scheduleFlashCard(first, true, NOW);
    expect(second.reps).toBe(2);
    expect(second.due).toBe(NOW + 3 * DAY);
  });

  it("depois do segundo acerto o intervalo cresce pela facilidade", () => {
    let entry = scheduleFlashCard(undefined, true, NOW);
    entry = scheduleFlashCard(entry, true, NOW);
    const third = scheduleFlashCard(entry, true, NOW);
    expect(third.interval).toBe(Math.round(3 * entry.ease));
    expect(third.ease).toBeLessThanOrEqual(2.8);
  });

  it("erro zera as repetições, volta em 10 minutos e reduz a facilidade", () => {
    const good = scheduleFlashCard(scheduleFlashCard(undefined, true, NOW), true, NOW);
    const miss = scheduleFlashCard(good, false, NOW);
    expect(miss.reps).toBe(0);
    expect(miss.interval).toBe(0);
    expect(miss.due).toBe(NOW + 10 * MINUTE);
    expect(miss.ease).toBeCloseTo(good.ease - 0.2);
  });

  it("facilidade nunca fica abaixo de 1,3", () => {
    let entry = scheduleFlashCard(undefined, false, NOW);
    for (let i = 0; i < 20; i += 1) entry = scheduleFlashCard(entry, false, NOW);
    expect(entry.ease).toBe(1.3);
  });
});

describe("normalizeFlashSchedule", () => {
  it("descarta entradas inválidas", () => {
    const schedule = normalizeFlashSchedule({
      cards: {
        ok: { due: NOW, interval: 1, ease: 2.5, reps: 1 },
        bad: { due: "x" },
        worse: null,
      },
    });
    expect(Object.keys(schedule.cards)).toEqual(["ok"]);
    expect(normalizeFlashSchedule("lixo").cards).toEqual({});
  });
});

describe("buildFlashDeck", () => {
  const cards = [
    card("js-1", "javascript"),
    card("js-2", "javascript"),
    card("py-1", "python"),
    card("sql-1", "sql"),
  ];

  it("filtra pelas linguagens pedidas", () => {
    const deck = buildFlashDeck(cards, { languages: ["python"], schedule: {}, now: NOW, seed: "s" });
    expect(deck.map((c) => c.id)).toEqual(["py-1"]);
  });

  it("vencidos primeiro (mais atrasado antes), depois novos, depois os que ainda não venceram", () => {
    const deck = buildFlashDeck(cards, {
      languages: ["javascript", "python", "sql"],
      schedule: {
        "js-1": { due: NOW - MINUTE, interval: 1, ease: 2.5, reps: 1 },
        "js-2": { due: NOW + DAY, interval: 1, ease: 2.5, reps: 1 },
        "py-1": { due: NOW - DAY, interval: 1, ease: 2.5, reps: 1 },
      },
      now: NOW,
      seed: "s",
    });
    expect(deck.map((c) => c.id)).toEqual(["py-1", "js-1", "sql-1", "js-2"]);
  });

  it("respeita o tamanho e é determinístico pela semente", () => {
    const many = Array.from({ length: 30 }, (_, i) => card(`c-${i}`, "javascript"));
    const a = buildFlashDeck(many, { languages: ["javascript"], schedule: {}, now: NOW, seed: "x", size: 10 });
    const b = buildFlashDeck(many, { languages: ["javascript"], schedule: {}, now: NOW, seed: "x", size: 10 });
    expect(a).toHaveLength(10);
    expect(a.map((c) => c.id)).toEqual(b.map((c) => c.id));
  });
});

describe("summarizeFlashSession", () => {
  it("conta acertos, erros e conceitos para revisar", () => {
    const summary = summarizeFlashSession([
      { cardId: "a", correct: true, concept: "laços" },
      { cardId: "b", correct: false, concept: "listas" },
      { cardId: "c", correct: false, concept: "listas" },
    ]);
    expect(summary).toEqual({ answered: 3, correct: 1, wrong: 2, accuracy: 33, weakConcepts: ["listas"] });
    expect(FLASH_SESSION_SECONDS).toBe(60);
  });

  it("sessão vazia não divide por zero", () => {
    expect(summarizeFlashSession([]).accuracy).toBe(0);
  });
});
