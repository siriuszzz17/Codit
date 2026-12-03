import { describe, expect, it } from "vitest";
import {
  COMMAND_ROUTE_ITEMS,
  filterCommandRoutes,
  filterRecentProjects,
  isCommandPaletteShortcut,
  isEditableKeyboardTarget,
  isShortcutsHelpShortcut,
  KEYBOARD_SHORTCUT_GROUPS,
} from "@/components/layout/command-palette";
import type { SandboxProjectRow } from "@/lib/supabase/database.types";

function makeProject(
  overrides: Partial<SandboxProjectRow> = {},
): SandboxProjectRow {
  return {
    id: overrides.id ?? "proj-1",
    user_id: overrides.user_id ?? "user-1",
    title: overrides.title ?? "Calculadora Web",
    description: overrides.description ?? "Projeto de estudo",
    primary_language: overrides.primary_language ?? "html_css_js",
    runtime_target: overrides.runtime_target ?? "client_iframe",
    source_code: "",
    files: null,
    visibility: overrides.visibility ?? "private",
    share_slug: null,
    is_pinned: false,
    tags: [],
    repository_url: null,
    live_url: null,
    version: 1,
    created_at: "2026-12-01T10:00:00.000Z",
    updated_at: "2026-12-01T10:00:00.000Z",
    deleted_at: null,
    ...overrides,
  };
}

describe("command palette shortcuts and filters", () => {
  it("detects Ctrl+K and Cmd+K without Alt", () => {
    expect(
      isCommandPaletteShortcut({
        key: "k",
        ctrlKey: true,
        metaKey: false,
        altKey: false,
      }),
    ).toBe(true);
    expect(
      isCommandPaletteShortcut({
        key: "K",
        ctrlKey: false,
        metaKey: true,
        altKey: false,
      }),
    ).toBe(true);
    expect(
      isCommandPaletteShortcut({
        key: "k",
        ctrlKey: true,
        metaKey: false,
        altKey: true,
      }),
    ).toBe(false);
    expect(
      isCommandPaletteShortcut({
        key: "k",
        ctrlKey: false,
        metaKey: false,
        altKey: false,
      }),
    ).toBe(false);
  });

  it("detects ? only outside editable targets and Ctrl+/ everywhere", () => {
    expect(
      isShortcutsHelpShortcut({
        key: "?",
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        target: { tagName: "DIV" } as unknown as EventTarget,
      }),
    ).toBe(true);

    expect(
      isShortcutsHelpShortcut({
        key: "?",
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        target: { tagName: "INPUT" } as unknown as EventTarget,
      }),
    ).toBe(false);

    expect(
      isShortcutsHelpShortcut({
        key: "/",
        ctrlKey: true,
        metaKey: false,
        altKey: false,
        target: { tagName: "INPUT" } as unknown as EventTarget,
      }),
    ).toBe(true);
  });

  it("identifies editable targets including contenteditable and CodeMirror", () => {
    expect(isEditableKeyboardTarget({ tagName: "TEXTAREA" } as unknown as EventTarget)).toBe(true);
    expect(isEditableKeyboardTarget({ tagName: "SELECT" } as unknown as EventTarget)).toBe(true);
    expect(
      isEditableKeyboardTarget({
        tagName: "DIV",
        isContentEditable: true,
      } as unknown as EventTarget),
    ).toBe(true);
    expect(
      isEditableKeyboardTarget({
        tagName: "DIV",
        closest: (selector: string) => selector.includes(".cm-content"),
      } as unknown as EventTarget),
    ).toBe(true);
    expect(isEditableKeyboardTarget({ tagName: "BUTTON" } as unknown as EventTarget)).toBe(false);
  });

  it("filters routes ignoring accents and clears routes for @ handle queries", () => {
    expect(filterCommandRoutes("")).toHaveLength(COMMAND_ROUTE_ITEMS.length);
    expect(filterCommandRoutes("inicio").some((r) => r.href === "/")).toBe(true);
    expect(filterCommandRoutes("lgpd").some((r) => r.href === "/privacidade")).toBe(
      true,
    );
    expect(filterCommandRoutes("@ana")).toEqual([]);
  });

  it("filters recent projects by title or language and skips @ queries", () => {
    const projects = [
      makeProject({ id: "1", title: "API Flask", primary_language: "python" }),
      makeProject({ id: "2", title: "Landing Page", primary_language: "html_css_js" }),
    ];
    expect(filterRecentProjects(projects, "python").map((p) => p.id)).toEqual(["1"]);
    expect(filterRecentProjects(projects, "landing").map((p) => p.id)).toEqual(["2"]);
    expect(filterRecentProjects(projects, "@user")).toEqual([]);
  });

  it("exposes grouped keyboard shortcuts help entries", () => {
    expect(KEYBOARD_SHORTCUT_GROUPS.length).toBeGreaterThanOrEqual(3);
    expect(
      KEYBOARD_SHORTCUT_GROUPS.some((group) =>
        group.items.some((item) => item.keys.includes("K")),
      ),
    ).toBe(true);
  });
});
