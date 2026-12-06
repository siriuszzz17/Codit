import { z } from "zod";

export const MAIN_SOURCE = "main";
export const MAX_WORKSPACE_WINDOWS = 6;
export const MIN_WINDOW_WIDTH = 280;
export const MIN_WINDOW_HEIGHT = 160;
export const WORKSPACE_STORAGE_PREFIX = "codit:workspace:v2:";

const rectSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().finite(),
  height: z.number().finite(),
});

const windowSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["console", "preview", "assistant", "terminal", "agent"]),
  // Sessão de execução observada: "main" (painel principal) ou id de um preview.
  source: z.string().min(1),
  rect: rectSchema,
  state: z.enum(["open", "minimized", "maximized"]),
  z: z.number().int(),
});

const workspaceSchema = z.object({
  version: z.literal(2),
  nextId: z.number().int().positive(),
  focusedId: z.string().nullable(),
  windows: z.array(windowSchema).max(MAX_WORKSPACE_WINDOWS),
});

export type WindowRect = z.infer<typeof rectSchema>;
export type WorkspaceWindow = z.infer<typeof windowSchema>;
export type WorkspaceWindowKind = WorkspaceWindow["kind"];
export type WorkspaceState = z.infer<typeof workspaceSchema>;

export interface WorkspaceBounds {
  width: number;
  height: number;
}

export const EMPTY_WORKSPACE: WorkspaceState = {
  version: 2,
  nextId: 1,
  focusedId: null,
  windows: [],
};

const clamp = (value: number, min: number, max: number) =>
  Math.round(Math.max(min, Math.min(value, max)));

export function clampWindowRect(
  rect: WindowRect,
  bounds: WorkspaceBounds,
): WindowRect {
  const width = clamp(
    rect.width,
    MIN_WINDOW_WIDTH,
    Math.max(MIN_WINDOW_WIDTH, bounds.width),
  );
  const height = clamp(
    rect.height,
    MIN_WINDOW_HEIGHT,
    Math.max(MIN_WINDOW_HEIGHT, bounds.height),
  );
  return {
    width,
    height,
    x: clamp(rect.x, 0, Math.max(0, bounds.width - width)),
    y: clamp(rect.y, 0, Math.max(0, bounds.height - height)),
  };
}

function topZ(state: WorkspaceState): number {
  return state.windows.reduce((max, item) => Math.max(max, item.z), 0);
}

function topVisibleId(windows: readonly WorkspaceWindow[]): string | null {
  const visible = windows.filter((item) => item.state !== "minimized");
  return visible.sort((a, b) => b.z - a.z)[0]?.id ?? null;
}

function updateWindow(
  state: WorkspaceState,
  id: string,
  patch: (item: WorkspaceWindow) => Partial<WorkspaceWindow>,
): WorkspaceState {
  return {
    ...state,
    windows: state.windows.map((item) =>
      item.id === id ? { ...item, ...patch(item) } : item,
    ),
  };
}

export function openWindow(
  state: WorkspaceState,
  kind: WorkspaceWindowKind,
): WorkspaceState {
  if (state.windows.length >= MAX_WORKSPACE_WINDOWS) return state;
  const id = `win-${state.nextId}`;
  const offset = (state.windows.length % MAX_WORKSPACE_WINDOWS) * 28;
  const size = {
    console: { width: 520, height: 260 },
    preview: { width: 520, height: 380 },
    assistant: { width: 440, height: 520 },
    terminal: { width: 620, height: 340 },
    agent: { width: 480, height: 520 },
  }[kind];
  return {
    version: 2,
    nextId: state.nextId + 1,
    focusedId: id,
    windows: [
      ...state.windows,
      {
        id,
        kind,
        source: kind === "preview" ? id : MAIN_SOURCE,
        rect: { x: 96 + offset, y: 96 + offset, ...size },
        state: "open",
        z: topZ(state) + 1,
      },
    ],
  };
}

export function focusWindow(state: WorkspaceState, id: string): WorkspaceState {
  const target = state.windows.find((item) => item.id === id);
  if (!target) return state;
  const top = topZ(state);
  if (state.focusedId === id && target.z === top) return state;
  return { ...updateWindow(state, id, () => ({ z: top + 1 })), focusedId: id };
}

export function minimizeWindow(
  state: WorkspaceState,
  id: string,
): WorkspaceState {
  const next = updateWindow(state, id, () => ({ state: "minimized" }));
  return { ...next, focusedId: topVisibleId(next.windows) };
}

export function restoreWindow(
  state: WorkspaceState,
  id: string,
): WorkspaceState {
  return focusWindow(
    updateWindow(state, id, () => ({ state: "open" })),
    id,
  );
}

export function toggleMaximizeWindow(
  state: WorkspaceState,
  id: string,
): WorkspaceState {
  return focusWindow(
    updateWindow(state, id, (item) => ({
      state: item.state === "maximized" ? "open" : "maximized",
    })),
    id,
  );
}

export function closeWindow(state: WorkspaceState, id: string): WorkspaceState {
  const windows = state.windows
    .filter((item) => item.id !== id)
    .map((item) =>
      item.source === id ? { ...item, source: MAIN_SOURCE } : item,
    );
  return { ...state, windows, focusedId: topVisibleId(windows) };
}

export function setWindowRect(
  state: WorkspaceState,
  id: string,
  rect: WindowRect,
  bounds: WorkspaceBounds,
): WorkspaceState {
  return updateWindow(state, id, () => ({
    rect: clampWindowRect(rect, bounds),
  }));
}

export function clampWorkspace(
  state: WorkspaceState,
  bounds: WorkspaceBounds,
): WorkspaceState {
  let changed = false;
  const windows = state.windows.map((item) => {
    const rect = clampWindowRect(item.rect, bounds);
    const same =
      rect.x === item.rect.x &&
      rect.y === item.rect.y &&
      rect.width === item.rect.width &&
      rect.height === item.rect.height;
    if (same) return item;
    changed = true;
    return { ...item, rect };
  });
  return changed ? { ...state, windows } : state;
}

export function setWindowSource(
  state: WorkspaceState,
  id: string,
  source: string,
): WorkspaceState {
  return updateWindow(state, id, () => ({ source }));
}

export function parseWorkspace(raw: string | null): WorkspaceState {
  if (!raw) return EMPTY_WORKSPACE;
  try {
    const parsed = workspaceSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : EMPTY_WORKSPACE;
  } catch {
    return EMPTY_WORKSPACE;
  }
}

export function readWorkspace(key: string): WorkspaceState {
  if (typeof window === "undefined") return EMPTY_WORKSPACE;
  try {
    return parseWorkspace(
      window.localStorage.getItem(WORKSPACE_STORAGE_PREFIX + key),
    );
  } catch {
    return EMPTY_WORKSPACE;
  }
}

export function writeWorkspace(key: string, state: WorkspaceState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      WORKSPACE_STORAGE_PREFIX + key,
      JSON.stringify(state),
    );
  } catch {
    // Ignora falha de cota ou modo privado
  }
}
