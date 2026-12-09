import { isTauriDesktop } from "@/lib/desktop-updater";

/** Rota da janela de ferramentas locais (terminal e agentes). */
export const LOCAL_TOOLS_ROUTE = "/projetos/ferramentas";
/** Mesmo rótulo de `BRIDGE_WINDOW` em `src-tauri/src/bridge.rs`. */
export const LOCAL_TOOLS_WINDOW_LABEL = "bridge";

export type LocalTool = "terminal" | "agent";

export function buildLocalToolsUrl(scope: string, tool: LocalTool): string {
  const params = new URLSearchParams({ escopo: scope, ferramenta: tool });
  return `${LOCAL_TOOLS_ROUTE}?${params.toString()}`;
}

/**
 * Abre (ou reabre) a janela dedicada do desktop. Só ela tem permissão para os
 * comandos do bridge (SEC-01); a janela principal, que mostra conteúdo de
 * outras pessoas, não consegue abrir terminal nem falar com agentes.
 */
export async function openLocalToolsWindow(
  scope: string,
  tool: LocalTool,
): Promise<boolean> {
  if (!isTauriDesktop()) {
    return false;
  }
  const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
  const existing = await WebviewWindow.getByLabel(LOCAL_TOOLS_WINDOW_LABEL);
  if (existing) {
    // Outro projeto ou ferramenta: fecha e reabre na URL certa.
    const closed = new Promise<void>((resolve) => {
      void existing.once("tauri://destroyed", () => resolve());
    });
    await existing.close();
    await closed;
  }
  const view = new WebviewWindow(LOCAL_TOOLS_WINDOW_LABEL, {
    url: buildLocalToolsUrl(scope, tool),
    title: "Codit · Ferramentas locais",
    width: 900,
    height: 560,
  });
  return new Promise((resolve) => {
    void view.once("tauri://created", () => resolve(true));
    void view.once("tauri://error", () => resolve(false));
  });
}
