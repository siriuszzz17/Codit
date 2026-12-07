import type { ProfileFontId } from "@/lib/supabase/database.types";

export type ProfileFontCategory = "sans" | "serif" | "mono" | "handwriting";

export interface ProfileFontMeta {
  id: ProfileFontId;
  label: string;
  category: ProfileFontCategory;
  fontFamily: string;
  sampleText: string;
}

export const PROFILE_FONT_IDS: readonly ProfileFontId[] = [
  "default",
  "inter",
  "outfit",
  "space_grotesk",
  "lora",
  "merriweather",
  "jetbrains_mono",
  "fira_code",
  "caveat",
  "patrick_hand",
  "nunito",
  "montserrat",
  "comfortaa",
  "orbitron",
  "playfair_display",
  "source_code_pro",
  "press_start_2p",
  "dancing_script",
  "pacifico",
] as const;

export const DEFAULT_PROFILE_FONT: ProfileFontId = "default";

export const PROFILE_FONTS: Record<ProfileFontId, ProfileFontMeta> = {
  default: {
    id: "default",
    label: "Codit Padrão",
    category: "sans",
    fontFamily: 'var(--font-geist), system-ui, -apple-system, sans-serif',
    sampleText: "Código limpo, estudo constante.",
  },
  inter: {
    id: "inter",
    label: "Inter",
    category: "sans",
    fontFamily: '"Codit Inter", system-ui, -apple-system, sans-serif',
    sampleText: "Clareza geométrica para leitura rápida.",
  },
  outfit: {
    id: "outfit",
    label: "Outfit",
    category: "sans",
    fontFamily: '"Codit Outfit", system-ui, -apple-system, sans-serif',
    sampleText: "Traços modernos e equilibrados.",
  },
  space_grotesk: {
    id: "space_grotesk",
    label: "Space Grotesk",
    category: "sans",
    fontFamily: '"Codit Space Grotesk", system-ui, -apple-system, sans-serif',
    sampleText: "Personalidade técnica e editorial.",
  },
  lora: {
    id: "lora",
    label: "Lora",
    category: "serif",
    fontFamily: '"Codit Lora", Georgia, "Times New Roman", serif',
    sampleText: "Serifa contemporânea de leitura fluida.",
  },
  merriweather: {
    id: "merriweather",
    label: "Merriweather",
    category: "serif",
    fontFamily: '"Codit Merriweather", Georgia, "Times New Roman", serif',
    sampleText: "Editorial clássico com alto contraste.",
  },
  jetbrains_mono: {
    id: "jetbrains_mono",
    label: "JetBrains Mono",
    category: "mono",
    fontFamily: 'var(--font-jetbrains-mono), ui-monospace, monospace',
    sampleText: "const focus = () => learn();",
  },
  fira_code: {
    id: "fira_code",
    label: "Fira Code",
    category: "mono",
    fontFamily: '"Codit Fira Code", ui-monospace, monospace',
    sampleText: "fn build() -> Result<Code> {}",
  },
  caveat: {
    id: "caveat",
    label: "Caveat",
    category: "handwriting",
    fontFamily: '"Codit Caveat", "Comic Sans MS", cursive',
    sampleText: "Anotações de caderno e ideias soltas.",
  },
  patrick_hand: {
    id: "patrick_hand",
    label: "Patrick Hand",
    category: "handwriting",
    fontFamily: '"Codit Patrick Hand", "Comic Sans MS", cursive',
    sampleText: "Manuscrita legível e amigável.",
  },
  nunito: {
    id: "nunito",
    label: "Nunito",
    category: "sans",
    fontFamily: '"Codit Nunito", system-ui, sans-serif',
    sampleText: "Cantos arredondados e acolhedores.",
  },
  montserrat: {
    id: "montserrat",
    label: "Montserrat",
    category: "sans",
    fontFamily: '"Codit Montserrat", system-ui, sans-serif',
    sampleText: "Geometria urbana e marcante.",
  },
  comfortaa: {
    id: "comfortaa",
    label: "Comfortaa",
    category: "sans",
    fontFamily: '"Codit Comfortaa", system-ui, sans-serif',
    sampleText: "Curvas suaves e leves.",
  },
  orbitron: {
    id: "orbitron",
    label: "Orbitron",
    category: "sans",
    fontFamily: '"Codit Orbitron", system-ui, sans-serif',
    sampleText: "Painel de nave em alta rotação.",
  },
  playfair_display: {
    id: "playfair_display",
    label: "Playfair Display",
    category: "serif",
    fontFamily: '"Codit Playfair Display", Georgia, serif',
    sampleText: "Elegância de capa de revista.",
  },
  source_code_pro: {
    id: "source_code_pro",
    label: "Source Code Pro",
    category: "mono",
    fontFamily: '"Codit Source Code Pro", ui-monospace, monospace',
    sampleText: "SELECT * FROM ideias;",
  },
  press_start_2p: {
    id: "press_start_2p",
    label: "Press Start 2P",
    category: "mono",
    fontFamily: '"Codit Press Start 2P", ui-monospace, monospace',
    sampleText: "PRESS START",
  },
  dancing_script: {
    id: "dancing_script",
    label: "Dancing Script",
    category: "handwriting",
    fontFamily: '"Codit Dancing Script", cursive',
    sampleText: "Letra cursiva com movimento.",
  },
  pacifico: {
    id: "pacifico",
    label: "Pacifico",
    category: "handwriting",
    fontFamily: '"Codit Pacifico", cursive',
    sampleText: "Traço de pincel descontraído.",
  },
};

export function isValidProfileFont(value: unknown): value is ProfileFontId {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(PROFILE_FONTS, value)
  );
}

export function getProfileFontMeta(
  fontId: string | null | undefined,
): ProfileFontMeta {
  if (isValidProfileFont(fontId)) {
    return PROFILE_FONTS[fontId];
  }
  return PROFILE_FONTS.default;
}

export function clampBackgroundOpacity(value: unknown, fallback = 0.25): number {
  const num =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : Number.NaN;
  if (!Number.isFinite(num)) {
    return fallback;
  }
  const clamped = Math.min(1, Math.max(0, num));
  return Math.round(clamped * 100) / 100;
}

/**
 * Computes a minimum opaque surface scrim so profile text always stays readable
 * (WCAG AA contrast) even when the user sets background_opacity to 1.0 over a
 * bright or high-contrast custom image.
 */
export function computeProfileContentScrimOpacity(
  backgroundOpacity: number,
  hasActiveBackground: boolean,
): number {
  if (!hasActiveBackground) {
    return 1;
  }
  const safeOpacity = clampBackgroundOpacity(backgroundOpacity, 0.25);
  // Keep card surface between 0.80 (at full background visibility) and 0.96
  return Math.round((0.96 - safeOpacity * 0.16) * 100) / 100;
}
