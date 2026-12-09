// Ícone da janela/barra de tarefas no app desktop (Tauri). O atalho e o .exe
// mantêm o ícone do build; aqui só muda o ícone exibido com o app aberto.

const SEASONAL_ICON = "/icons/seasonal/icon-192x192.png";
const DEFAULT_ICON = "/icons/icon-192x192.png";

let seasonalApplied = false;

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function setDesktopWindowIcon(seasonal: boolean): Promise<void> {
  // Sem tema e sem troca anterior: preserva o ícone original do executável.
  if (!isTauriRuntime() || seasonal === seasonalApplied) return;
  try {
    const response = await fetch(seasonal ? SEASONAL_ICON : DEFAULT_ICON);
    if (!response.ok) return;
    const bytes = new Uint8Array(await response.arrayBuffer());
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().setIcon(bytes);
    seasonalApplied = seasonal;
  } catch {
    // Permissão ausente ou build antigo: o ícone do executável continua.
  }
}
