// Atalhos globais da paleta (Ctrl+K) e da ajuda (?). Ficam fora de
// command-palette.tsx para o shell ouvir o teclado sem carregar a paleta (PERF-01).

export function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object") {
    return false;
  }
  const element = target as {
    tagName?: string;
    isContentEditable?: boolean;
    getAttribute?: (name: string) => string | null;
    closest?: (selector: string) => unknown;
  };
  const tag = element.tagName?.toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  if (
    element.isContentEditable ||
    element.getAttribute?.("contenteditable") === "true"
  ) {
    return true;
  }
  if (typeof element.closest === "function") {
    if (element.closest('[contenteditable="true"], .cm-content')) {
      return true;
    }
  }
  return false;
}

export function isCommandPaletteShortcut(event: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}): boolean {
  return (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    event.key.toLowerCase() === "k"
  );
}

export function isShortcutsHelpShortcut(event: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  target?: EventTarget | null;
}): boolean {
  if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key === "/") {
    const targetEl = event.target as {
      closest?: (s: string) => Element | null;
    } | null;
    if (
      typeof targetEl?.closest === "function" &&
      targetEl.closest(".cm-editor, .cm-content")
    ) {
      return false;
    }
    return true;
  }
  if (
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    event.key === "?" &&
    !isEditableKeyboardTarget(event.target ?? null)
  ) {
    return true;
  }
  return false;
}
