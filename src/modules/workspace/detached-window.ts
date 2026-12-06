import { isTauriDesktop } from "@/lib/desktop-updater";

export const DETACHED_ROUTE = "/projetos/janela";

export function canDetachWindows(): boolean {
  if (
    typeof window === "undefined" ||
    typeof BroadcastChannel === "undefined"
  ) {
    return false;
  }
  const capacitor = (
    window as { Capacitor?: { isNativePlatform?: () => boolean } }
  ).Capacitor;
  return capacitor?.isNativePlatform?.() !== true;
}

export async function openDetachedWindow(channelId: string): Promise<boolean> {
  const url = `${DETACHED_ROUTE}?canal=${channelId}`;
  if (isTauriDesktop()) {
    const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
    const view = new WebviewWindow(`tool-${channelId}`, {
      url,
      title: "Codit",
      width: 720,
      height: 480,
    });
    return new Promise((resolve) => {
      void view.once("tauri://created", () => resolve(true));
      void view.once("tauri://error", () => resolve(false));
    });
  }
  return (
    window.open(url, `codit-${channelId}`, "popup,width=720,height=480") !==
    null
  );
}
