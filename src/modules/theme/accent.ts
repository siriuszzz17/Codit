/** Cor de destaque escolhida pelo usuário, ajustada para continuar legível. */

export interface AccentTokens {
  primary: string;
  hover: string;
  foreground: string;
  soft: string;
}

const DARK_SURFACE = "#16181D";
const LIGHT_SURFACE = "#FFFFFF";

export const ACCENT_PRESETS: readonly { hex: string; label: string }[] = [
  { hex: "#5865F2", label: "Blurple" },
  { hex: "#8B5CF6", label: "Violeta" },
  { hex: "#D946EF", label: "Magenta" },
  { hex: "#EC4899", label: "Rosa" },
  { hex: "#EF4444", label: "Vermelho" },
  { hex: "#F97316", label: "Laranja" },
  { hex: "#EAB308", label: "Amarelo" },
  { hex: "#84CC16", label: "Lima" },
  { hex: "#22C55E", label: "Verde" },
  { hex: "#14B8A6", label: "Turquesa" },
  { hex: "#06B6D4", label: "Ciano" },
  { hex: "#3B82F6", label: "Azul" },
];

export function normalizeAccentHex(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(raw.trim());
  if (!match?.[1]) return null;
  const digits =
    match[1].length === 3 ? [...match[1]].map((c) => c + c).join("") : match[1];
  return `#${digits.toUpperCase()}`;
}

function channels(hex: string): number[] {
  return [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
}

function mix(hex: string, target: string, amount: number): string {
  const to = channels(target);
  const mixed = channels(hex).map((value, i) =>
    Math.round(value + ((to[i] ?? value) - value) * amount)
      .toString(16)
      .padStart(2, "0"),
  );
  return `#${mixed.join("").toUpperCase()}`;
}

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = channels(hex).map((value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((high ?? 0) + 0.05) / ((low ?? 0) + 0.05);
}

function tokens(hex: string, surface: string, towards: string): AccentTokens {
  let primary = hex;
  for (
    let step = 1;
    contrastRatio(primary, surface) < 4.5 && step <= 20;
    step += 1
  ) {
    primary = mix(hex, towards, step / 20);
  }
  const foreground =
    contrastRatio("#FFFFFF", primary) >= contrastRatio("#000000", primary)
      ? "#FFFFFF"
      : "#000000";
  const [r, g, b] = channels(primary);
  return {
    primary,
    hover: mix(primary, towards, 0.18),
    foreground,
    soft: `rgba(${r}, ${g}, ${b}, 0.14)`,
  };
}

export function deriveAccent(hex: string): {
  dark: AccentTokens;
  light: AccentTokens;
} {
  return {
    dark: tokens(hex, DARK_SURFACE, "#FFFFFF"),
    light: tokens(hex, LIGHT_SURFACE, "#000000"),
  };
}
