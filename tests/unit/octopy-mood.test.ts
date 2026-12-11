import { describe, expect, it } from "vitest";
import { resolveOctopyMood } from "@/modules/learning/octopy-mood";

describe("resolveOctopyMood", () => {
  it("parado usa a variante padrão sem sobreposição", () => {
    expect(resolveOctopyMood({ running: false, passed: null })).toEqual({
      mood: "idle",
      variant: "default",
      overlay: "none",
      tilt: false,
    });
  });

  it("rodando usa a variante de código", () => {
    expect(resolveOctopyMood({ running: true, passed: null }).variant).toBe("coding");
  });

  it("rodar de novo depois de falhar volta a codar", () => {
    const mood = resolveOctopyMood({ running: true, passed: false });
    expect(mood.mood).toBe("running");
    expect(mood.overlay).toBe("none");
  });

  it("passou usa a variante feliz", () => {
    const mood = resolveOctopyMood({ running: false, passed: true });
    expect(mood.mood).toBe("passed");
    expect(mood.variant).toBe("happy");
    expect(mood.tilt).toBe(false);
  });

  it("falhou usa a variante padrão com interrogação e inclinação", () => {
    expect(resolveOctopyMood({ running: false, passed: false })).toEqual({
      mood: "failed",
      variant: "default",
      overlay: "question",
      tilt: true,
    });
  });
});
