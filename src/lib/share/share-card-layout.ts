// Layout puro do cartão de compartilhamento. Recebe o modelo declarativo e uma
// função que mede texto; devolve a lista de operações de desenho. Não toca no
// DOM nem no canvas, então é testado sem navegador (`share-card.ts` desenha).

export type ShareCardFormat = "portrait" | "square";

export const SHARE_CARD_SIZES: Readonly<
  Record<ShareCardFormat, { width: number; height: number }>
> = {
  portrait: { width: 1080, height: 1350 },
  square: { width: 1080, height: 1080 },
};

export type OctopyMood = "default" | "happy" | "coding" | "headphones";

export const OCTOPY_IMAGE_SRC: Readonly<Record<OctopyMood, string>> = {
  default: "/icons/octopy-default.png",
  happy: "/icons/octopy-happy.png",
  coding: "/icons/octopy-coding.png",
  headphones: "/icons/octopy-headphones.png",
};

/** Papéis de cor, resolvidos a partir dos tokens do tema atual na hora de desenhar. */
export type ShareCardColorRole =
  | "canvas"
  | "surface"
  | "elevated"
  | "code"
  | "borderSubtle"
  | "borderStrong"
  | "textPrimary"
  | "textSecondary"
  | "textMuted"
  | "accent"
  | "accentFg"
  | "accentSoft"
  | CodeTokenColorRole;

export type CodeTokenKind =
  | "plain"
  | "keyword"
  | "string"
  | "number"
  | "comment"
  | "function"
  | "property"
  | "tag"
  | "punctuation";

export type CodeTokenColorRole = `code.${CodeTokenKind}` | "code.border" | "code.muted";

export interface CodeToken {
  kind: CodeTokenKind;
  text: string;
}

export type ShareCardFontFamily = "display" | "sans" | "mono";

export interface ShareCardFont {
  family: ShareCardFontFamily;
  size: number;
  weight: 400 | 500 | 600 | 700;
}

export interface ShareCardStat {
  /** Número já formatado (ex.: "1.240"). Desenhado em mono. */
  value: string;
  label: string;
}

export interface ShareCardCodeBlock {
  fileName: string;
  language?: string;
  /** Linhas já tokenizadas (`tokenizeCode`). */
  lines: CodeToken[][];
}

export interface ShareCardModel {
  format?: ShareCardFormat;
  /** Linha curta acima da marca à direita (ex.: "Certificado"). Sem caixa alta. */
  context?: string;
  title: string;
  subtitle?: string;
  /** Até 3 números em destaque. */
  stats?: ShareCardStat[];
  /** Até 8 etiquetas curtas (linguagens, títulos). */
  chips?: string[];
  /** Octopy no canto inferior direito; `null` para omitir. Padrão: "happy". */
  octopy?: OctopyMood | null;
  /** Rodapé em mono (ex.: "@ana · codit"). */
  footer?: string;
  /** Bloco de código (imagem do código). */
  code?: ShareCardCodeBlock;
}

export type ShareCardOp =
  | {
      type: "rect";
      x: number;
      y: number;
      w: number;
      h: number;
      radius: number;
      fill?: ShareCardColorRole;
      stroke?: ShareCardColorRole;
      lineWidth?: number;
    }
  | {
      type: "text";
      x: number;
      y: number;
      text: string;
      font: ShareCardFont;
      color: ShareCardColorRole;
      align?: "left" | "right";
    }
  | { type: "image"; src: string; x: number; y: number; w: number; h: number };

export interface ShareCardLayout {
  width: number;
  height: number;
  ops: ShareCardOp[];
}

export type TextMeasurer = (text: string, font: ShareCardFont) => number;

export const SHARE_CARD_LIMITS = {
  stats: 3,
  chips: 8,
  titleLines: 3,
  subtitleLines: 3,
  chipRows: 2,
} as const;

const ELLIPSIS = "…";

/** Corta o texto com reticências até caber na largura. */
export function truncateToWidth(
  text: string,
  maxWidth: number,
  font: ShareCardFont,
  measure: TextMeasurer,
): string {
  if (measure(text, font) <= maxWidth) return text;
  const chars = Array.from(text);
  let low = 0;
  let high = chars.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = chars.slice(0, mid).join("").trimEnd() + ELLIPSIS;
    if (measure(candidate, font) <= maxWidth) low = mid;
    else high = mid - 1;
  }
  return low === 0 ? ELLIPSIS : chars.slice(0, low).join("").trimEnd() + ELLIPSIS;
}

/**
 * Quebra por palavras até `maxLines`; a última linha recebe reticências se
 * sobrar texto. Palavra maior que a linha é cortada.
 */
export function wrapText(
  text: string,
  maxWidth: number,
  font: ShareCardFont,
  measure: TextMeasurer,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0 || maxLines <= 0) return [];
  const lines: string[] = [];
  let current = "";
  let index = 0;
  for (; index < words.length; index += 1) {
    const word = words[index] ?? "";
    const candidate = current ? `${current} ${word}` : word;
    if (measure(candidate, font) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current) {
      lines.push(current);
      if (lines.length === maxLines) break;
    }
    current = measure(word, font) <= maxWidth ? word : truncateToWidth(word, maxWidth, font, measure);
  }
  if (lines.length < maxLines && current) {
    lines.push(current);
    index = words.length;
  }
  if (index < words.length) {
    const last = lines.length - 1;
    lines[last] = truncateToWidth(`${lines[last]} ${words.slice(index).join(" ")}`, maxWidth, font, measure);
  }
  return lines;
}

interface Box {
  width: number;
  height: number;
  pad: number;
  octopySize: number;
  octopyTop: number;
  footerTop: number;
}

function widthAt(box: Box, top: number, bottom: number, hasOctopy: boolean): number {
  const full = box.width - box.pad * 2;
  if (hasOctopy && bottom > box.octopyTop && top < box.height - box.pad) {
    return full - box.octopySize - 32;
  }
  return full;
}

/** Monta as operações de desenho do cartão. Função pura. */
export function layoutShareCard(model: ShareCardModel, measure: TextMeasurer): ShareCardLayout {
  const format = model.format ?? "portrait";
  const { width, height } = SHARE_CARD_SIZES[format];
  const square = format === "square";
  const pad = 96;
  const octopy = model.octopy === undefined ? "happy" : model.octopy;
  const hasCode = Boolean(model.code && model.code.lines.length > 0);
  const octopySize = octopy ? (hasCode ? 120 : square ? 220 : 280) : 0;
  const footerFont: ShareCardFont = { family: "mono", size: 28, weight: 500 };
  const footerTop = height - pad - 34;
  const box: Box = {
    width,
    height,
    pad,
    octopySize,
    octopyTop: height - pad - octopySize + 24,
    footerTop,
  };
  const contentWidth = width - pad * 2;
  const ops: ShareCardOp[] = [];

  ops.push({ type: "rect", x: 0, y: 0, w: width, h: height, radius: 0, fill: "canvas" });
  ops.push({
    type: "rect",
    x: 36,
    y: 36,
    w: width - 72,
    h: height - 72,
    radius: 28,
    stroke: "borderSubtle",
    lineWidth: 2,
  });

  // Marca: quadrado de destaque + "Codit".
  ops.push({ type: "rect", x: pad, y: pad + 6, w: 32, h: 32, radius: 8, fill: "accent" });
  const brandFont: ShareCardFont = { family: "display", size: 40, weight: 700 };
  ops.push({ type: "text", x: pad + 48, y: pad + 1, text: "Codit", font: brandFont, color: "textPrimary" });
  if (model.context) {
    const contextFont: ShareCardFont = { family: "sans", size: 28, weight: 500 };
    const maxContext = contentWidth - 48 - measure("Codit", brandFont) - 48;
    ops.push({
      type: "text",
      x: width - pad,
      y: pad + 8,
      text: truncateToWidth(model.context, maxContext, contextFont, measure),
      font: contextFont,
      color: "textSecondary",
      align: "right",
    });
  }

  let y = pad + 44 + (square ? 72 : 112);
  const limit = hasCode ? footerTop - 40 : height - pad;

  const titleFont: ShareCardFont = { family: "display", size: square ? 72 : 84, weight: 700 };
  const titleLineHeight = Math.round(titleFont.size * 1.1);
  const titleLines = wrapText(
    model.title,
    contentWidth,
    titleFont,
    measure,
    hasCode ? 1 : square ? 2 : SHARE_CARD_LIMITS.titleLines,
  );
  for (const line of titleLines) {
    ops.push({ type: "text", x: pad, y, text: line, font: titleFont, color: "textPrimary" });
    y += titleLineHeight;
  }

  if (model.subtitle) {
    const subtitleFont: ShareCardFont = { family: "sans", size: square ? 34 : 38, weight: 400 };
    const lineHeight = Math.round(subtitleFont.size * 1.35);
    y += 20;
    const lines = wrapText(
      model.subtitle,
      contentWidth,
      subtitleFont,
      measure,
      hasCode ? 1 : square ? 2 : SHARE_CARD_LIMITS.subtitleLines,
    );
    for (const line of lines) {
      ops.push({ type: "text", x: pad, y, text: line, font: subtitleFont, color: "textSecondary" });
      y += lineHeight;
    }
  }

  const stats = (model.stats ?? []).slice(0, SHARE_CARD_LIMITS.stats);
  if (stats.length > 0) {
    const valueSize = square ? 72 : 84;
    const labelFont: ShareCardFont = { family: "sans", size: 28, weight: 500 };
    const blockHeight = Math.round(valueSize * 1.1) + 14 + 38;
    const top = y + (square ? 44 : 60);
    if (top + blockHeight <= limit) {
      const rowWidth = widthAt(box, top, top + blockHeight, Boolean(octopy));
      const gap = 40;
      const column = (rowWidth - gap * (stats.length - 1)) / stats.length;
      stats.forEach((stat, index) => {
        const x = pad + index * (column + gap);
        let size = valueSize;
        while (size > 44 && measure(stat.value, { family: "mono", size, weight: 700 }) > column) {
          size -= 4;
        }
        const valueFont: ShareCardFont = { family: "mono", size, weight: 700 };
        ops.push({
          type: "text",
          x,
          y: top + (valueSize - size),
          text: truncateToWidth(stat.value, column, valueFont, measure),
          font: valueFont,
          color: "accent",
        });
        ops.push({
          type: "text",
          x,
          y: top + Math.round(valueSize * 1.1) + 14,
          text: truncateToWidth(stat.label, column, labelFont, measure),
          font: labelFont,
          color: "textSecondary",
        });
      });
      y = top + blockHeight;
    }
  }

  const chips = (model.chips ?? []).map((chip) => chip.trim()).filter(Boolean).slice(0, SHARE_CARD_LIMITS.chips);
  if (chips.length > 0 && !hasCode) {
    const chipFont: ShareCardFont = { family: "mono", size: 28, weight: 500 };
    const chipHeight = 60;
    const chipGap = 16;
    let rowTop = y + (square ? 40 : 52);
    let rows = 0;
    let x = pad;
    let rowWidth = widthAt(box, rowTop, rowTop + chipHeight, Boolean(octopy));
    for (const chip of chips) {
      const maxChipText = rowWidth - 48;
      const text = truncateToWidth(chip, maxChipText, chipFont, measure);
      const chipWidth = measure(text, chipFont) + 48;
      if (x > pad && x + chipWidth > pad + rowWidth) {
        rows += 1;
        rowTop += chipHeight + chipGap;
        x = pad;
        rowWidth = widthAt(box, rowTop, rowTop + chipHeight, Boolean(octopy));
        if (x + chipWidth > pad + rowWidth) continue;
      }
      if (rows >= SHARE_CARD_LIMITS.chipRows || rowTop + chipHeight > limit) break;
      ops.push({
        type: "rect",
        x,
        y: rowTop,
        w: chipWidth,
        h: chipHeight,
        radius: 12,
        fill: "elevated",
        stroke: "borderStrong",
        lineWidth: 2,
      });
      ops.push({ type: "text", x: x + 24, y: rowTop + 14, text, font: chipFont, color: "textPrimary" });
      x += chipWidth + chipGap;
      y = rowTop + chipHeight;
    }
  }

  if (hasCode && model.code) {
    const top = y + 44;
    const bottom = footerTop - 40;
    const codeFont: ShareCardFont = { family: "mono", size: square ? 26 : 28, weight: 400 };
    const lineHeight = Math.round(codeFont.size * 1.55);
    const headerHeight = 76;
    const innerPad = 36;
    const available = bottom - top - headerHeight - innerPad * 2;
    const maxLines = Math.max(1, Math.floor(available / lineHeight));
    const lines = model.code.lines.slice(0, maxLines);
    const truncated = model.code.lines.length > maxLines;
    const blockHeight = headerHeight + innerPad * 2 + lines.length * lineHeight;
    ops.push({
      type: "rect",
      x: pad,
      y: top,
      w: contentWidth,
      h: Math.min(blockHeight, bottom - top),
      radius: 20,
      fill: "code",
      stroke: "code.border",
      lineWidth: 2,
    });
    const headerFont: ShareCardFont = { family: "mono", size: 24, weight: 500 };
    ops.push({
      type: "text",
      x: pad + innerPad,
      y: top + 26,
      text: truncateToWidth(model.code.fileName, contentWidth / 2, headerFont, measure),
      font: headerFont,
      color: "code.plain",
    });
    if (model.code.language) {
      ops.push({
        type: "text",
        x: pad + contentWidth - innerPad,
        y: top + 26,
        text: model.code.language,
        font: headerFont,
        color: "code.muted",
        align: "right",
      });
    }
    ops.push({
      type: "rect",
      x: pad,
      y: top + headerHeight,
      w: contentWidth,
      h: 2,
      radius: 0,
      fill: "code.border",
    });
    const maxX = pad + contentWidth - innerPad;
    lines.forEach((tokens, lineIndex) => {
      const lineY = top + headerHeight + innerPad + lineIndex * lineHeight;
      let x = pad + innerPad;
      for (const token of tokens) {
        if (!token.text) continue;
        const tokenWidth = measure(token.text, codeFont);
        if (x + tokenWidth > maxX) {
          const room = maxX - x;
          if (room > measure(ELLIPSIS, codeFont)) {
            ops.push({
              type: "text",
              x,
              y: lineY,
              text: truncateToWidth(token.text, room, codeFont, measure),
              font: codeFont,
              color: `code.${token.kind}`,
            });
          }
          break;
        }
        if (token.text.trim()) {
          ops.push({ type: "text", x, y: lineY, text: token.text, font: codeFont, color: `code.${token.kind}` });
        }
        x += tokenWidth;
      }
    });
    if (truncated) {
      ops.push({
        type: "text",
        x: pad + innerPad,
        y: top + headerHeight + innerPad + lines.length * lineHeight - 8,
        text: ELLIPSIS,
        font: codeFont,
        color: "code.muted",
      });
    }
  }

  if (model.footer) {
    const footerWidth = contentWidth - (octopy ? octopySize + 32 : 0);
    ops.push({
      type: "text",
      x: pad,
      y: footerTop,
      text: truncateToWidth(model.footer, footerWidth, footerFont, measure),
      font: footerFont,
      color: "textMuted",
    });
  }

  if (octopy) {
    ops.push({
      type: "image",
      src: OCTOPY_IMAGE_SRC[octopy],
      x: width - pad - octopySize,
      y: height - pad - octopySize + 24,
      w: octopySize,
      h: octopySize,
    });
  }

  return { width, height, ops };
}

/** Nome de arquivo seguro: minúsculas, sem acentos, `.png`. */
export function shareCardFileName(base: string): string {
  const slug = base
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${slug || "codit"}.png`;
}
