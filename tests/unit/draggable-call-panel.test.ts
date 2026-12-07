import { describe, expect, it } from "vitest";
import { clampPanelPosition } from "@/components/messaging/draggable-call-panel";

describe("posição do painel de chamada", () => {
  const panel = { width: 300, height: 100 };

  it("mantém o painel dentro da tela", () => {
    const viewport = { width: 1000, height: 600 };
    expect(clampPanelPosition({ x: -50, y: 900 }, panel, viewport)).toEqual({
      x: 8,
      y: 492,
    });
    expect(clampPanelPosition({ x: 200, y: 100 }, panel, viewport)).toEqual({
      x: 200,
      y: 100,
    });
  });

  it("encosta na borda quando a tela é menor que o painel", () => {
    expect(
      clampPanelPosition({ x: 100, y: 100 }, panel, { width: 200, height: 50 }),
    ).toEqual({ x: 8, y: 8 });
  });
});
