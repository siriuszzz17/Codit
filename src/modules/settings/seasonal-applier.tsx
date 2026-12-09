"use client";

import { useEffect } from "react";
import { setNativeLauncherIcon } from "@/lib/codit-native-bridge";
import { setDesktopWindowIcon } from "@/lib/desktop-window-icon";
import { useChristmasThemeActive } from "@/modules/settings/seasonal-settings";

// Ícones com gorro: cópias em public/icons/seasonal/ (scripts/generate-seasonal-icons.mjs).
const SEASONAL_ICON_FILES = new Set([
  "octopy-mark.svg",
  "icon-192x192.png",
  "icon-512x512.png",
  "apple-touch-icon.png",
]);
const SEASONAL_LINK_ATTR = "data-codit-seasonal-icon";

/**
 * Os <link> do metadata pertencem ao React/Next: mudar o href deles faz a
 * hidratação reinserir os originais. Por isso o tema anexa cópias no fim do
 * <head>; entre ícones equivalentes, o navegador usa o último declarado.
 */
function applySeasonalIcons(seasonal: boolean): void {
  for (const link of document.querySelectorAll(`link[${SEASONAL_LINK_ATTR}]`)) {
    link.remove();
  }
  if (!seasonal) return;

  const originals = document.querySelectorAll<HTMLLinkElement>(
    'link[rel~="icon"], link[rel="apple-touch-icon"]',
  );
  const seen = new Set<string>();
  for (const original of originals) {
    const href = original.getAttribute("href") ?? "";
    const match = /^(.*\/icons\/)([^/?#]+)$/.exec(href);
    const file = match?.[2];
    if (!match || !file || !SEASONAL_ICON_FILES.has(file) || seen.has(href)) {
      continue;
    }
    seen.add(href);
    const copy = original.cloneNode(false) as HTMLLinkElement;
    copy.setAttribute("href", `${match[1]}seasonal/${file}`);
    copy.setAttribute(SEASONAL_LINK_ATTR, "");
    document.head.appendChild(copy);
  }
}

/** Marca `<html data-seasonal="christmas">` (neve + gorro via CSS) e troca o favicon. */
export function SeasonalApplier() {
  const active = useChristmasThemeActive();

  useEffect(() => {
    const root = document.documentElement;
    if (active) {
      root.setAttribute("data-seasonal", "christmas");
    } else {
      root.removeAttribute("data-seasonal");
    }
    applySeasonalIcons(active);
    setNativeLauncherIcon(active ? "christmas" : "default");
    void setDesktopWindowIcon(active);
    if (!active) return;

    // O metadata pode chegar depois (streaming): mantém as cópias por último.
    const observer = new MutationObserver((records) => {
      const metadataIconAdded = records.some((record) =>
        Array.from(record.addedNodes).some(
          (node) =>
            node instanceof HTMLLinkElement &&
            !node.hasAttribute(SEASONAL_LINK_ATTR) &&
            /(^|\s)(icon|apple-touch-icon)(\s|$)/.test(node.rel),
        ),
      );
      if (metadataIconAdded) applySeasonalIcons(true);
    });
    observer.observe(document.head, { childList: true });
    return () => observer.disconnect();
  }, [active]);

  return null;
}
