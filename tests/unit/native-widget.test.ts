import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  WIDGET_PAYLOAD_MAX_CHARS,
  WIDGET_PUBLISH_DEBOUNCE_MS,
  WIDGET_TITLE_MAX_CHARS,
  buildWidgetPayload,
  buildWidgetSnapshot,
  clearWidgetSnapshot,
  isSafeWidgetHref,
  publishWidgetSnapshot,
  type WidgetSnapshot,
} from "@/lib/native-widget";

const NOW = new Date("2026-12-10T15:00:00.000Z");

function snapshot(overrides: Partial<WidgetSnapshot> = {}): WidgetSnapshot {
  return {
    streak: 4,
    goalDone: 1,
    goalTarget: 3,
    studiedToday: true,
    nextLessonTitle: "Laços com for",
    nextLessonHref: "/trilhas/licao?slug=python-lacos",
    updatedAt: NOW.toISOString(),
    ...overrides,
  };
}

function stubBridge(extra: Record<string, unknown> = {}) {
  const updateWidget = vi.fn();
  const clearWidget = vi.fn();
  vi.stubGlobal("window", {
    CoditNative: { getInsets: () => "", updateWidget, clearWidget, ...extra },
  });
  return { updateWidget, clearWidget };
}

describe("isSafeWidgetHref", () => {
  it("aceita só rotas internas de trilhas", () => {
    expect(isSafeWidgetHref("/trilhas")).toBe(true);
    expect(isSafeWidgetHref("/trilhas/licao?slug=python-lacos")).toBe(true);
  });

  it("recusa links externos, protocolos e rotas fora de trilhas", () => {
    for (const href of [
      "https://evil.example/trilhas",
      "//evil.example/trilhas",
      "/\\evil.example",
      "javascript:alert(1)",
      "/mensagens?c=1",
      "/trilhasx",
      "trilhas/licao",
      "/trilhas/licao?slug=a\nb",
      `/trilhas/licao?slug=${"a".repeat(300)}`,
      "",
    ]) {
      expect(isSafeWidgetHref(href), href).toBe(false);
    }
  });
});

describe("buildWidgetPayload", () => {
  it("serializa os campos do contrato com versão", () => {
    const json = buildWidgetPayload(snapshot());
    expect(JSON.parse(json)).toEqual({
      v: 1,
      streak: 4,
      goalDone: 1,
      goalTarget: 3,
      studiedToday: true,
      nextLessonTitle: "Laços com for",
      nextLessonHref: "/trilhas/licao?slug=python-lacos",
      updatedAt: NOW.toISOString(),
    });
  });

  it("normaliza números inválidos, negativos e enormes", () => {
    const parsed = JSON.parse(
      buildWidgetPayload(
        snapshot({ streak: -3, goalDone: Number.NaN, goalTarget: 1e9 }),
      ),
    );
    expect(parsed.streak).toBe(0);
    expect(parsed.goalDone).toBe(0);
    expect(parsed.goalTarget).toBe(99);
    const fractional = JSON.parse(buildWidgetPayload(snapshot({ streak: 7.8 })));
    expect(fractional.streak).toBe(7);
  });

  it("limita a meta feita ao alvo", () => {
    const parsed = JSON.parse(
      buildWidgetPayload(snapshot({ goalDone: 5, goalTarget: 3 })),
    );
    expect(parsed.goalDone).toBe(3);
  });

  it("corta o título, remove caracteres de controle e descarta href inseguro", () => {
    const parsed = JSON.parse(
      buildWidgetPayload(
        snapshot({
          nextLessonTitle: `  Título\u0000 ${"x".repeat(200)}`,
          nextLessonHref: "https://evil.example",
        }),
      ),
    );
    expect(parsed.nextLessonTitle.length).toBeLessThanOrEqual(WIDGET_TITLE_MAX_CHARS);
    expect(parsed.nextLessonTitle.startsWith("Título x")).toBe(true);
    expect(parsed.nextLessonHref).toBeNull();
  });

  it("troca título vazio por null e data inválida pela data atual", () => {
    const parsed = JSON.parse(
      buildWidgetPayload(
        snapshot({ nextLessonTitle: "   ", updatedAt: "ontem" }),
        NOW,
      ),
    );
    expect(parsed.nextLessonTitle).toBeNull();
    expect(parsed.updatedAt).toBe(NOW.toISOString());
  });

  it("nunca passa do limite aceito pela ponte", () => {
    const json = buildWidgetPayload(
      snapshot({ nextLessonTitle: "😀".repeat(500) }),
    );
    expect(json.length).toBeLessThanOrEqual(WIDGET_PAYLOAD_MAX_CHARS);
  });
});

describe("buildWidgetSnapshot", () => {
  it("monta a partir do perfil e da próxima lição, com meta 0/0 desconhecida", () => {
    const result = buildWidgetSnapshot({
      profile: { current_streak: 6, last_activity_date: "2026-12-10" },
      nextLesson: { title: "Funções", slug: "python-funcoes" },
      now: NOW,
    });
    expect(result).toEqual({
      streak: 6,
      goalDone: 0,
      goalTarget: 0,
      studiedToday: true,
      nextLessonTitle: "Funções",
      nextLessonHref: "/trilhas/licao?slug=python-funcoes",
      updatedAt: NOW.toISOString(),
    });
  });

  it("marca como não estudado quando a última atividade é de outro dia", () => {
    const result = buildWidgetSnapshot({
      profile: { current_streak: 2, last_activity_date: "2026-12-09" },
      nextLesson: null,
      now: NOW,
    });
    expect(result.studiedToday).toBe(false);
    expect(result.nextLessonTitle).toBeNull();
    expect(result.nextLessonHref).toBe("/trilhas");
  });

  it("usa a meta diária quando informada", () => {
    const result = buildWidgetSnapshot({
      profile: { current_streak: 1, last_activity_date: null },
      nextLesson: null,
      dailyGoal: { done: 2, target: 3 },
      now: NOW,
    });
    expect(result.goalDone).toBe(2);
    expect(result.goalTarget).toBe(3);
  });

  it("oculta o título da lição quando a pessoa esconde prévias", () => {
    const result = buildWidgetSnapshot({
      profile: { current_streak: 1, last_activity_date: null },
      nextLesson: { title: "Funções", slug: "python-funcoes" },
      hideTitles: true,
      now: NOW,
    });
    expect(result.nextLessonTitle).toBeNull();
    expect(result.nextLessonHref).toBe("/trilhas/licao?slug=python-funcoes");
  });
});

describe("publishWidgetSnapshot", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    clearWidgetSnapshot();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("agrupa publicações seguidas e envia só a última", () => {
    const { updateWidget } = stubBridge();
    publishWidgetSnapshot(snapshot({ streak: 1 }));
    publishWidgetSnapshot(snapshot({ streak: 2 }));
    expect(updateWidget).not.toHaveBeenCalled();
    vi.advanceTimersByTime(WIDGET_PUBLISH_DEBOUNCE_MS);
    expect(updateWidget).toHaveBeenCalledTimes(1);
    expect(JSON.parse(updateWidget.mock.calls[0]![0] as string).streak).toBe(2);
  });

  it("não reenvia um payload idêntico", () => {
    const { updateWidget } = stubBridge();
    publishWidgetSnapshot(snapshot());
    vi.advanceTimersByTime(WIDGET_PUBLISH_DEBOUNCE_MS);
    publishWidgetSnapshot(snapshot());
    vi.advanceTimersByTime(WIDGET_PUBLISH_DEBOUNCE_MS);
    expect(updateWidget).toHaveBeenCalledTimes(1);
  });

  it("limpar cancela a publicação pendente e avisa a ponte", () => {
    const { updateWidget, clearWidget } = stubBridge();
    publishWidgetSnapshot(snapshot());
    clearWidgetSnapshot();
    vi.advanceTimersByTime(WIDGET_PUBLISH_DEBOUNCE_MS);
    expect(updateWidget).not.toHaveBeenCalled();
    expect(clearWidget).toHaveBeenCalledTimes(1);
  });

  it("publica de novo o mesmo payload depois de limpar", () => {
    const { updateWidget } = stubBridge();
    publishWidgetSnapshot(snapshot());
    vi.advanceTimersByTime(WIDGET_PUBLISH_DEBOUNCE_MS);
    clearWidgetSnapshot();
    publishWidgetSnapshot(snapshot());
    vi.advanceTimersByTime(WIDGET_PUBLISH_DEBOUNCE_MS);
    expect(updateWidget).toHaveBeenCalledTimes(2);
  });

  it("não faz nada fora do Android nem com APK antigo", () => {
    vi.stubGlobal("window", {});
    expect(() => {
      publishWidgetSnapshot(snapshot());
      vi.advanceTimersByTime(WIDGET_PUBLISH_DEBOUNCE_MS);
      clearWidgetSnapshot();
    }).not.toThrow();
    vi.stubGlobal("window", { CoditNative: { getInsets: () => "" } });
    expect(() => {
      publishWidgetSnapshot(snapshot());
      vi.advanceTimersByTime(WIDGET_PUBLISH_DEBOUNCE_MS);
      clearWidgetSnapshot();
    }).not.toThrow();
  });

  it("engole erro da ponte", () => {
    stubBridge({
      updateWidget: () => {
        throw new Error("bridge");
      },
      clearWidget: () => {
        throw new Error("bridge");
      },
    });
    publishWidgetSnapshot(snapshot());
    expect(() => vi.advanceTimersByTime(WIDGET_PUBLISH_DEBOUNCE_MS)).not.toThrow();
    expect(() => clearWidgetSnapshot()).not.toThrow();
  });

  it("não quebra sem window (SSR)", () => {
    vi.stubGlobal("window", undefined);
    expect(() => publishWidgetSnapshot(snapshot())).not.toThrow();
    expect(() => clearWidgetSnapshot()).not.toThrow();
  });
});

describe("paridade com StudyWidgetProvider.java", () => {
  it("o Java valida href, título e limites com as mesmas regras", () => {
    const java = readFileSync(
      "android/app/src/main/java/com/codit/app/StudyWidgetProvider.java",
      "utf8",
    );
    const match = /SAFE_HREF =\s*Pattern\.compile\("((?:[^"\\]|\\.)*)"\)/.exec(java);
    expect(match).not.toBeNull();
    const javaHref = new RegExp(match![1]!.replace(/\\\\/g, "\\"));
    for (const href of [
      "/trilhas",
      "/trilhas/licao?slug=python-lacos",
      "//evil.example/trilhas",
      "/trilhasx",
      "/mensagens",
      "/trilhas/licao?slug=a b",
    ]) {
      expect(javaHref.test(href), href).toBe(isSafeWidgetHref(href));
    }
    expect(java).toContain(`MAX_TITLE_CODE_POINTS = ${WIDGET_TITLE_MAX_CHARS};`);
    expect(java).toContain("MAX_HREF_CHARS = 200;");
    expect(java).toContain("MAX_STREAK = 99999;");
    expect(java).toContain("MAX_GOAL = 99;");
  });
});
