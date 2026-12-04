export interface IdeLayoutPrefs {
  sidebarWidth: number;
  sidebarOpen: boolean;
  bottomHeight: number;
  bottomOpen: boolean;
  rightOctopyOpen: boolean;
}

export const IDE_LAYOUT_STORAGE_KEY = "codit:ide-layout:v1";

export const DEFAULT_IDE_LAYOUT_PREFS: IdeLayoutPrefs = {
  sidebarWidth: 232,
  sidebarOpen: true,
  bottomHeight: 240,
  bottomOpen: true,
  rightOctopyOpen: false,
};

export function clampSidebarWidth(width: number): number {
  if (!Number.isFinite(width)) return DEFAULT_IDE_LAYOUT_PREFS.sidebarWidth;
  return Math.max(176, Math.min(420, Math.round(width)));
}

export function clampBottomHeight(height: number): number {
  if (!Number.isFinite(height)) return DEFAULT_IDE_LAYOUT_PREFS.bottomHeight;
  return Math.max(140, Math.min(540, Math.round(height)));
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
