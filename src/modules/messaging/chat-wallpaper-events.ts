// Abre o editor do fundo padrão das conversas de qualquer lugar (Aparência, Ctrl+K).
export const OPEN_CHAT_WALLPAPER_EVENT = "codit:open-chat-wallpaper";

export function openChatWallpaperSettings(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(OPEN_CHAT_WALLPAPER_EVENT));
}
