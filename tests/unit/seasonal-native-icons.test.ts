import { afterEach, describe, expect, it, vi } from "vitest";
import { setNativeLauncherIcon } from "@/lib/codit-native-bridge";
import {
  isTauriRuntime,
  setDesktopWindowIcon,
} from "@/lib/desktop-window-icon";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ícone nativo sazonal", () => {
  it("repassa a variante para a ponte do Android", () => {
    const setLauncherIcon = vi.fn();
    vi.stubGlobal("window", { CoditNative: { getInsets: () => "", setLauncherIcon } });
    setNativeLauncherIcon("christmas");
    expect(setLauncherIcon).toHaveBeenCalledWith("christmas");
  });

  it("ignora APK antigo sem o método ou com erro na ponte", () => {
    vi.stubGlobal("window", { CoditNative: { getInsets: () => "" } });
    expect(() => setNativeLauncherIcon("default")).not.toThrow();
    vi.stubGlobal("window", {
      CoditNative: {
        getInsets: () => "",
        setLauncherIcon: () => {
          throw new Error("bridge");
        },
      },
    });
    expect(() => setNativeLauncherIcon("default")).not.toThrow();
  });

  it("não mexe no ícone fora do app desktop", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("window", {});
    vi.stubGlobal("fetch", fetchSpy);
    expect(isTauriRuntime()).toBe(false);
    await setDesktopWindowIcon(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("no desktop busca o ícone com gorro e tolera falha de rede", async () => {
    const fetchSpy = vi.fn().mockResolvedValue({ ok: false });
    vi.stubGlobal("window", { __TAURI_INTERNALS__: {} });
    vi.stubGlobal("fetch", fetchSpy);
    expect(isTauriRuntime()).toBe(true);
    await setDesktopWindowIcon(true);
    expect(fetchSpy).toHaveBeenCalledWith("/icons/seasonal/icon-192x192.png");
  });
});
