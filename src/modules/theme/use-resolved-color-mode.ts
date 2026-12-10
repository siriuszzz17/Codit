// Modo de cor que está valendo na tela agora ("system" resolvido pelo sistema operacional).
import { useSyncExternalStore } from "react";

export type ResolvedColorMode = "light" | "dark";

const LIGHT_QUERY = "(prefers-color-scheme: light)";

export function readResolvedColorMode(): ResolvedColorMode {
  if (typeof document === "undefined") return "dark";
  const mode = document.documentElement.getAttribute("data-color-mode");
  if (mode === "light" || mode === "dark") return mode;
  if (mode === "system" && typeof window.matchMedia === "function") {
    return window.matchMedia(LIGHT_QUERY).matches ? "light" : "dark";
  }
  return "dark";
}

function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-color-mode"],
  });
  const media =
    typeof window.matchMedia === "function" ? window.matchMedia(LIGHT_QUERY) : null;
  media?.addEventListener("change", onChange);
  return () => {
    observer.disconnect();
    media?.removeEventListener("change", onChange);
  };
}

export function useResolvedColorMode(): ResolvedColorMode {
  return useSyncExternalStore(subscribe, readResolvedColorMode, () => "dark");
}
