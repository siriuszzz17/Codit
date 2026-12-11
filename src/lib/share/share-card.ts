"use client";

/**
 * Cartão de compartilhamento do Codit (PNG gerado no cliente).
 *
 * API estável (outras telas, como a vitória da lição, usam só isto):
 *
 * ```ts
 * import { createShareCardFile, shareOrDownload } from "@/lib/share/share-card";
 *
 * const file = await createShareCardFile(
 *   { format: "portrait", title: "Trilha concluída", subtitle: "JavaScript básico",
 *     stats: [{ value: "12", label: "desafios" }], chips: ["JavaScript"],
 *     octopy: "happy", footer: "@ana · codit" },
 *   "trilha-javascript",
 * );
 * const outcome = await shareOrDownload({ file, text: "Concluí uma trilha no Codit", url });
 * // outcome: "shared" | "downloaded" | "cancelled"
 * ```
 *
 * - `renderShareCard(model)` → `Blob` PNG (1080×1350 retrato ou 1080×1080 quadrado).
 *   Cores vêm dos tokens do tema atual (`--bg-*`, `--text-*`, `--accent-*`,
 *   bloco de código pelos tokens de `.codit-code-surface`), fontes das variáveis
 *   do layout, depois de `document.fonts.ready`.
 * - `shareOrDownload` usa `navigator.share({ files })` quando `canShare` aceita
 *   o arquivo (fora do app desktop); senão salva pela bandeja de downloads
 *   (Tauri grava em Downloads, Android usa a ponte `saveFile`, Web baixa).
 * - O modelo nunca deve carregar e-mail ou dado que o perfil público não mostra.
 */

import { saveFile } from "@/modules/downloads/download-manager";
import { isTauriDesktop } from "@/lib/desktop-updater";
import {
  layoutShareCard,
  shareCardFileName,
  type ShareCardColorRole,
  type ShareCardFont,
  type ShareCardFontFamily,
  type ShareCardModel,
} from "@/lib/share/share-card-layout";

export type {
  CodeToken,
  CodeTokenKind,
  OctopyMood,
  ShareCardCodeBlock,
  ShareCardFormat,
  ShareCardModel,
  ShareCardStat,
} from "@/lib/share/share-card-layout";
export { SHARE_CARD_SIZES, layoutShareCard, shareCardFileName } from "@/lib/share/share-card-layout";

export type ShareCardPalette = Record<ShareCardColorRole, string>;

const BASE_ROLES: ReadonlyArray<[ShareCardColorRole, string, string]> = [
  ["canvas", "--bg-canvas", "#0D0E11"],
  ["surface", "--bg-surface", "#13151A"],
  ["elevated", "--bg-elevated", "#1A1D24"],
  ["code", "--bg-code", "#0A0B0E"],
  ["borderSubtle", "--border-subtle", "#23262F"],
  ["borderStrong", "--border-strong", "#323744"],
  ["textPrimary", "--text-primary", "#ECEEF2"],
  ["textSecondary", "--text-secondary", "#9AA0AE"],
  ["textMuted", "--text-muted", "#858B9A"],
  ["accent", "--accent-primary", "#F59E0B"],
  ["accentFg", "--accent-primary-fg", "#0D0E11"],
  ["accentSoft", "--accent-soft", "rgba(245, 158, 11, 0.12)"],
];

// Mesmo mapeamento do editor (`sandbox-code-editor.tsx`), lido dentro de
// `.codit-code-surface` para a escala escura valer também no modo claro.
const CODE_ROLES: ReadonlyArray<[ShareCardColorRole, string, string]> = [
  ["code.plain", "--text-primary", "#ECEEF2"],
  ["code.muted", "--text-muted", "#818897"],
  ["code.border", "--border-subtle", "#23262F"],
  ["code.keyword", "--accent-primary", "#F59E0B"],
  ["code.string", "--status-success", "#22C55E"],
  ["code.number", "--status-voice", "#38BDF8"],
  ["code.comment", "--text-muted", "#818897"],
  ["code.function", "--status-warning", "#FBBF24"],
  ["code.property", "--octopy-accent", "#10B981"],
  ["code.tag", "--status-error", "#EF4444"],
  ["code.punctuation", "--text-secondary", "#9AA0AE"],
];

function resolveInto(
  container: HTMLElement,
  roles: ReadonlyArray<[ShareCardColorRole, string, string]>,
  target: Partial<ShareCardPalette>,
) {
  const probe = document.createElement("span");
  container.appendChild(probe);
  for (const [role, token, fallback] of roles) {
    probe.style.color = fallback;
    probe.style.color = `var(${token}, ${fallback})`;
    target[role] = getComputedStyle(probe).color || fallback;
  }
  probe.remove();
}

/** Lê as cores computadas dos tokens do tema atual. */
export function readShareCardPalette(): ShareCardPalette {
  const palette: Partial<ShareCardPalette> = {};
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = "position:fixed;left:-9999px;top:0;visibility:hidden;pointer-events:none";
  document.body.appendChild(host);
  try {
    resolveInto(host, BASE_ROLES, palette);
    const codeHost = document.createElement("div");
    codeHost.className = "codit-code-surface";
    host.appendChild(codeHost);
    resolveInto(codeHost, CODE_ROLES, palette);
  } finally {
    host.remove();
  }
  return palette as ShareCardPalette;
}

const FONT_FALLBACK: Record<ShareCardFontFamily, string> = {
  display: '"Plus Jakarta Sans", system-ui, sans-serif',
  sans: '"Geist", "Segoe UI", system-ui, sans-serif',
  mono: '"JetBrains Mono", ui-monospace, Consolas, monospace',
};

function readFontFamilies(): Record<ShareCardFontFamily, string> {
  const style = getComputedStyle(document.body);
  const read = (name: string, family: ShareCardFontFamily) =>
    style.getPropertyValue(name).trim() || FONT_FALLBACK[family];
  return {
    display: read("--font-display", "display"),
    sans: read("--font-sans", "sans"),
    mono: read("--font-mono", "mono"),
  };
}

function fontString(font: ShareCardFont, families: Record<ShareCardFontFamily, string>): string {
  return `${font.weight} ${font.size}px ${families[font.family]}`;
}

async function waitForFonts(families: Record<ShareCardFontFamily, string>, model: ShareCardModel) {
  if (typeof document === "undefined" || !document.fonts) return;
  const sample = `${model.title} ${model.subtitle ?? ""} 0123456789`;
  const wanted: ShareCardFont[] = [
    { family: "display", size: 84, weight: 700 },
    { family: "sans", size: 38, weight: 400 },
    { family: "sans", size: 28, weight: 500 },
    { family: "mono", size: 84, weight: 700 },
    { family: "mono", size: 28, weight: 500 },
    { family: "mono", size: 28, weight: 400 },
  ];
  await Promise.allSettled(wanted.map((font) => document.fonts.load(fontString(font, families), sample)));
  await document.fonts.ready;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  if (r <= 0) {
    ctx.rect(x, y, w, h);
    return;
  }
  const radius = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/** Desenha o cartão e devolve o PNG. */
export async function renderShareCard(model: ShareCardModel): Promise<Blob> {
  const families = readFontFamilies();
  await waitForFonts(families, model);
  const palette = readShareCardPalette();

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Seu navegador não conseguiu gerar a imagem.");

  const measure = (text: string, font: ShareCardFont) => {
    ctx.font = fontString(font, families);
    return ctx.measureText(text).width;
  };
  const layout = layoutShareCard(model, measure);
  canvas.width = layout.width;
  canvas.height = layout.height;

  const images = new Map<string, HTMLImageElement | null>();
  await Promise.all(
    layout.ops
      .filter((op) => op.type === "image")
      .map(async (op) => {
        if (op.type === "image" && !images.has(op.src)) images.set(op.src, await loadImage(op.src));
      }),
  );

  ctx.textBaseline = "top";
  for (const op of layout.ops) {
    if (op.type === "rect") {
      roundedRect(ctx, op.x, op.y, op.w, op.h, op.radius);
      if (op.fill) {
        ctx.fillStyle = palette[op.fill];
        ctx.fill();
      }
      if (op.stroke) {
        ctx.strokeStyle = palette[op.stroke];
        ctx.lineWidth = op.lineWidth ?? 1;
        ctx.stroke();
      }
    } else if (op.type === "text") {
      ctx.font = fontString(op.font, families);
      ctx.fillStyle = palette[op.color];
      ctx.textAlign = op.align ?? "left";
      ctx.fillText(op.text, op.x, op.y);
    } else {
      const image = images.get(op.src);
      if (image) {
        const scale = Math.min(op.w / image.naturalWidth, op.h / image.naturalHeight);
        const w = image.naturalWidth * scale;
        const h = image.naturalHeight * scale;
        ctx.drawImage(image, op.x + (op.w - w) / 2, op.y + (op.h - h), w, h);
      }
    }
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Seu navegador não conseguiu gerar a imagem."));
    }, "image/png");
  });
}

/** Gera o PNG já como `File` (nome seguro a partir de `baseName`). */
export async function createShareCardFile(model: ShareCardModel, baseName: string): Promise<File> {
  const blob = await renderShareCard(model);
  return new File([blob], shareCardFileName(baseName), { type: "image/png" });
}

export interface ShareOrDownloadInput {
  file: File;
  /** Texto que acompanha a imagem no compartilhamento nativo. */
  text?: string;
  /** Link público (ex.: verificação do certificado). */
  url?: string;
  title?: string;
}

export type ShareOutcome = "shared" | "downloaded" | "cancelled";

function canShareFile(file: File): boolean {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") return false;
  if (typeof navigator.canShare !== "function") return false;
  try {
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

/**
 * Abre o compartilhamento do sistema com a imagem; sem suporte, salva o
 * arquivo pela bandeja de downloads. Cancelar o compartilhamento não baixa.
 */
export async function shareOrDownload({ file, text, url, title }: ShareOrDownloadInput): Promise<ShareOutcome> {
  // No desktop o WebView2 até expõe `navigator.share`, mas a folha do Windows
  // não é o que se espera de "salvar a imagem": vai direto para Downloads.
  if (!isTauriDesktop() && canShareFile(file)) {
    try {
      await navigator.share({
        files: [file],
        ...(title ? { title } : {}),
        ...(text || url ? { text: [text, url].filter(Boolean).join(" ") } : {}),
      });
      return "shared";
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") return "cancelled";
      // NotAllowedError (sem gesto do usuário) ou falha do sistema: baixa.
    }
  }
  const result = await saveFile(file.name, file);
  return result === "saved" ? "downloaded" : "cancelled";
}
