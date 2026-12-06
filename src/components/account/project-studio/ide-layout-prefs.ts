export type PreviewDock = "auto" | "bottom" | "right" | "floating";

export interface FloatRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface IdeLayoutPrefs {
  sidebarWidth: number;
  sidebarOpen: boolean;
  bottomHeight: number;
  bottomOpen: boolean;
  rightOctopyOpen: boolean;
  previewDock: PreviewDock;
  floatRect: FloatRect;
}

export const IDE_LAYOUT_STORAGE_KEY = "codit:ide-layout:v1";

export const DEFAULT_IDE_LAYOUT_PREFS: IdeLayoutPrefs = {
  sidebarWidth: 232,
  sidebarOpen: true,
  bottomHeight: 240,
  bottomOpen: true,
  rightOctopyOpen: false,
  previewDock: "auto",
  floatRect: { x: 120, y: 120, width: 520, height: 380 },
};

export function clampSidebarWidth(width: number): number {
  if (!Number.isFinite(width)) return DEFAULT_IDE_LAYOUT_PREFS.sidebarWidth;
  return Math.max(176, Math.min(420, Math.round(width)));
}

export function clampBottomHeight(height: number): number {
  if (!Number.isFinite(height)) return DEFAULT_IDE_LAYOUT_PREFS.bottomHeight;
  return Math.max(140, Math.min(540, Math.round(height)));
}

export function clampFloatRect(rect: Partial<FloatRect> | undefined): FloatRect {
  const base = DEFAULT_IDE_LAYOUT_PREFS.floatRect;
  const num = (v: unknown, fb: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.round(v) : fb;
  const vw = typeof window === "undefined" ? 1280 : window.innerWidth;
  const vh = typeof window === "undefined" ? 800 : window.innerHeight;
  const width = Math.max(280, Math.min(num(rect?.width, base.width), vw));
  const height = Math.max(180, Math.min(num(rect?.height, base.height), vh));
  return {
    width,
    height,
    x: Math.max(0, Math.min(num(rect?.x, base.x), vw - 80)),
    y: Math.max(0, Math.min(num(rect?.y, base.y), vh - 48)),
  };
}

export function readIdeLayoutPrefs(): IdeLayoutPrefs {
  if (typeof window === "undefined") {
    return DEFAULT_IDE_LAYOUT_PREFS;
  }
  try {
    const raw = window.localStorage.getItem(IDE_LAYOUT_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_IDE_LAYOUT_PREFS;
    }
    const parsed = JSON.parse(raw) as Partial<IdeLayoutPrefs> | null;
    if (!parsed || typeof parsed !== "object") {
      return DEFAULT_IDE_LAYOUT_PREFS;
    }
    return {
      sidebarWidth: clampSidebarWidth(
        parsed.sidebarWidth ?? DEFAULT_IDE_LAYOUT_PREFS.sidebarWidth,
      ),
      sidebarOpen:
        typeof parsed.sidebarOpen === "boolean"
          ? parsed.sidebarOpen
          : DEFAULT_IDE_LAYOUT_PREFS.sidebarOpen,
      bottomHeight: clampBottomHeight(
        parsed.bottomHeight ?? DEFAULT_IDE_LAYOUT_PREFS.bottomHeight,
      ),
      bottomOpen:
        typeof parsed.bottomOpen === "boolean"
          ? parsed.bottomOpen
          : DEFAULT_IDE_LAYOUT_PREFS.bottomOpen,
      rightOctopyOpen:
        typeof parsed.rightOctopyOpen === "boolean"
          ? parsed.rightOctopyOpen
          : DEFAULT_IDE_LAYOUT_PREFS.rightOctopyOpen,
      previewDock:
        parsed.previewDock === "bottom" ||
        parsed.previewDock === "right" ||
        parsed.previewDock === "floating"
          ? parsed.previewDock
          : "auto",
      floatRect: clampFloatRect(parsed.floatRect),
    };
  } catch {
    return DEFAULT_IDE_LAYOUT_PREFS;
  }
}

export function writeIdeLayoutPrefs(prefs: IdeLayoutPrefs): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(IDE_LAYOUT_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignora falha de cota ou modo privado
  }
}
