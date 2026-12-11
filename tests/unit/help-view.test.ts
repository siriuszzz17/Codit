import { describe, expect, it, vi } from "vitest";
import {
  activeHelpView,
  guardTimeline,
  helpAppliedKey,
  restoreOwnCode,
} from "@/modules/learning/help-view";

const VIEW = { senderName: "Ana", messageId: "m1", slug: "variaveis", ownCode: "x = 1" };

describe("ajuda de amigo na lição (?ajuda=)", () => {
  it("R1: a linha do tempo não grava o código do amigo", () => {
    const timeline = {
      start: vi.fn(),
      recordChange: vi.fn(),
      recordPaste: vi.fn(),
      recordRun: vi.fn(),
      elapsedMs: () => 5,
    };
    const guarded = guardTimeline(timeline, true);
    guarded.recordChange("print(1)");
    guarded.recordPaste(10);
    guarded.recordRun({ passed: true, passedCount: 1, totalCount: 1 }, "print(1)");
    expect(timeline.recordChange).not.toHaveBeenCalled();
    expect(timeline.recordPaste).not.toHaveBeenCalled();
    expect(timeline.recordRun).not.toHaveBeenCalled();
    expect(guarded.elapsedMs()).toBe(5);
    guardTimeline(timeline, false).recordChange("meu código");
    expect(timeline.recordChange).toHaveBeenCalledWith("meu código");
  });

  it("R3: voltar restaura o rascunho do aluno, não só o melhor código salvo", () => {
    expect(restoreOwnCode("rascunho meu", "melhor salvo")).toBe("rascunho meu");
    expect(restoreOwnCode(null, "melhor salvo")).toBe("melhor salvo");
  });

  it("U1: a visão de ajuda vale só para a lição em que foi aberta", () => {
    expect(activeHelpView(VIEW, "variaveis")).toBe(VIEW);
    expect(activeHelpView(VIEW, "funcoes")).toBeNull();
    expect(activeHelpView(null, "variaveis")).toBeNull();
    expect(helpAppliedKey("variaveis", "m1")).not.toBe(helpAppliedKey("funcoes", "m1"));
  });
});
