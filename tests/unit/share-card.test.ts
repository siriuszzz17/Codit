import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  layoutShareCard,
  shareCardFileName,
  truncateToWidth,
  wrapText,
  SHARE_CARD_SIZES,
  type ShareCardFont,
  type ShareCardModel,
  type ShareCardOp,
} from "@/lib/share/share-card-layout";

const saveFileMock = vi.fn();
const isTauriMock = vi.fn(() => false);

vi.mock("@/modules/downloads/download-manager", () => ({
  saveFile: (...args: unknown[]) => saveFileMock(...args),
}));
vi.mock("@/lib/desktop-updater", () => ({
  isTauriDesktop: () => isTauriMock(),
}));

// Medidor determinístico: cada caractere ocupa 0,55 do tamanho da fonte.
const measure = (text: string, font: ShareCardFont) => Array.from(text).length * font.size * 0.55;

function textOps(ops: ShareCardOp[]) {
  return ops.filter((op): op is Extract<ShareCardOp, { type: "text" }> => op.type === "text");
}

function opBounds(op: ShareCardOp): { x: number; y: number; w: number; h: number } {
  if (op.type === "text") {
    const w = measure(op.text, op.font);
    return { x: op.align === "right" ? op.x - w : op.x, y: op.y, w, h: op.font.size };
  }
  return { x: op.x, y: op.y, w: op.w, h: op.h };
}

describe("wrapText / truncateToWidth", () => {
  const font: ShareCardFont = { family: "sans", size: 20, weight: 400 };

  it("quebra por palavras sem passar da largura", () => {
    const lines = wrapText("um dois tres quatro cinco seis", 100, font, measure, 5);
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) expect(measure(line, font)).toBeLessThanOrEqual(100);
    expect(lines.join(" ")).toBe("um dois tres quatro cinco seis");
  });

  it("limita as linhas e põe reticências na última", () => {
    const lines = wrapText("a b c d e f g h i j k l m n o p", 50, font, measure, 2);
    expect(lines).toHaveLength(2);
    expect(lines[1]?.endsWith("…")).toBe(true);
  });

  it("corta palavra maior que a linha", () => {
    const [line = ""] = wrapText("supercalifragilisticexpialidocious", 80, font, measure, 1);
    expect(line.endsWith("…")).toBe(true);
    expect(measure(line, font)).toBeLessThanOrEqual(80);
  });

  it("texto vazio não gera linhas", () => {
    expect(wrapText("   ", 100, font, measure, 3)).toEqual([]);
    expect(truncateToWidth("abc", 1000, font, measure)).toBe("abc");
  });
});

describe("layoutShareCard", () => {
  const model: ShareCardModel = {
    title: "Concluí a trilha JavaScript: primeiros passos no Codit com muitos desafios",
    subtitle: "12 desafios práticos com correção automática",
    context: "Certificado",
    stats: [
      { value: "12", label: "desafios" },
      { value: "1.240", label: "XP" },
      { value: "30", label: "dias seguidos" },
      { value: "99", label: "ignorado" },
    ],
    chips: ["JavaScript", "Python", "SQL", "HTML", "TypeScript", "CSS", "Go", "Rust", "PHP"],
    footer: "@ana · codit",
  };

  it("usa os tamanhos 1080×1350 e 1080×1080", () => {
    expect(layoutShareCard(model, measure)).toMatchObject(SHARE_CARD_SIZES.portrait);
    expect(layoutShareCard({ ...model, format: "square" }, measure)).toMatchObject({ width: 1080, height: 1080 });
  });

  it.each(["portrait", "square"] as const)("nenhum elemento sai do cartão (%s)", (format) => {
    const layout = layoutShareCard({ ...model, format }, measure);
    for (const op of layout.ops) {
      const b = opBounds(op);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w).toBeLessThanOrEqual(layout.width + 0.5);
      expect(b.y + b.h).toBeLessThanOrEqual(layout.height + 0.5);
    }
  });

  it("mostra no máximo 3 números, em mono", () => {
    const layout = layoutShareCard(model, measure);
    const values = textOps(layout.ops).filter((op) => op.color === "accent");
    expect(values.map((op) => op.text)).toEqual(["12", "1.240", "30"]);
    expect(values.every((op) => op.font.family === "mono")).toBe(true);
  });

  it("etiquetas não ficam por baixo do Octopy", () => {
    const layout = layoutShareCard(model, measure);
    const octopy = layout.ops.find((op) => op.type === "image");
    expect(octopy).toBeDefined();
    const o = opBounds(octopy!);
    const chips = layout.ops.filter((op) => op.type === "rect" && op.fill === "elevated");
    expect(chips.length).toBeGreaterThan(0);
    for (const chip of chips) {
      const c = opBounds(chip);
      const overlaps = c.x < o.x + o.w && c.x + c.w > o.x && c.y < o.y + o.h && c.y + c.h > o.y;
      expect(overlaps).toBe(false);
    }
  });

  it("sem Octopy quando `octopy: null`", () => {
    const layout = layoutShareCard({ ...model, octopy: null }, measure);
    expect(layout.ops.some((op) => op.type === "image")).toBe(false);
  });

  it("bloco de código respeita o espaço e marca truncamento", () => {
    const lines = Array.from({ length: 80 }, (_, i) => [
      { kind: "keyword" as const, text: "const" },
      { kind: "plain" as const, text: ` linha${i} = ` },
      { kind: "string" as const, text: `"${"x".repeat(i)}"` },
    ]);
    const layout = layoutShareCard(
      { title: "main.js", subtitle: "JavaScript", code: { fileName: "src/main.js", language: "JavaScript", lines } },
      measure,
    );
    const codeTexts = textOps(layout.ops).filter((op) => op.color.startsWith("code."));
    expect(codeTexts.some((op) => op.color === "code.keyword")).toBe(true);
    expect(codeTexts.some((op) => op.text === "…")).toBe(true);
    for (const op of layout.ops) {
      const b = opBounds(op);
      expect(b.y + b.h).toBeLessThanOrEqual(layout.height);
      expect(b.x + b.w).toBeLessThanOrEqual(layout.width);
    }
  });
});

describe("shareCardFileName", () => {
  it("gera nome seguro com .png", () => {
    expect(shareCardFileName("Certificado: Lógica & Algoritmos!")).toBe("certificado-logica-algoritmos.png");
    expect(shareCardFileName("***")).toBe("codit.png");
  });
});

describe("shareOrDownload", () => {
  const file = new File([new Uint8Array([1, 2, 3])], "cartao.png", { type: "image/png" });

  beforeEach(() => {
    saveFileMock.mockReset();
    saveFileMock.mockResolvedValue("saved");
    isTauriMock.mockReturnValue(false);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function run(input = { file, text: "Olha isso", url: "https://codit.app/x" }) {
    const { shareOrDownload } = await import("@/lib/share/share-card");
    return shareOrDownload(input);
  }

  it("usa navigator.share quando canShare aceita arquivos", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { share, canShare: () => true });
    await expect(run()).resolves.toBe("shared");
    expect(share).toHaveBeenCalledWith(
      expect.objectContaining({ files: [file], text: "Olha isso https://codit.app/x" }),
    );
    expect(saveFileMock).not.toHaveBeenCalled();
  });

  it("cancelar o compartilhamento não baixa", async () => {
    const share = vi.fn().mockRejectedValue(new DOMException("cancel", "AbortError"));
    vi.stubGlobal("navigator", { share, canShare: () => true });
    await expect(run()).resolves.toBe("cancelled");
    expect(saveFileMock).not.toHaveBeenCalled();
  });

  it("falha do share cai para o download", async () => {
    const share = vi.fn().mockRejectedValue(new DOMException("nope", "NotAllowedError"));
    vi.stubGlobal("navigator", { share, canShare: () => true });
    await expect(run()).resolves.toBe("downloaded");
    expect(saveFileMock).toHaveBeenCalledWith("cartao.png", file);
  });

  it("sem canShare baixa pela bandeja", async () => {
    vi.stubGlobal("navigator", { share: vi.fn() });
    await expect(run()).resolves.toBe("downloaded");
    expect(saveFileMock).toHaveBeenCalledTimes(1);
  });

  it("canShare recusando arquivos baixa", async () => {
    vi.stubGlobal("navigator", { share: vi.fn(), canShare: () => false });
    await expect(run()).resolves.toBe("downloaded");
  });

  it("no desktop (Tauri) vai direto para Downloads", async () => {
    isTauriMock.mockReturnValue(true);
    const share = vi.fn();
    vi.stubGlobal("navigator", { share, canShare: () => true });
    await expect(run()).resolves.toBe("downloaded");
    expect(share).not.toHaveBeenCalled();
  });

  it("seletor 'Salvar como' cancelado no Android devolve cancelled", async () => {
    vi.stubGlobal("navigator", {});
    saveFileMock.mockResolvedValue("cancelled");
    await expect(run()).resolves.toBe("cancelled");
  });
});
