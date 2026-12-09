import { describe, expect, it } from "vitest";
import { resolveChatWallpaper } from "@/modules/messaging/chat-wallpaper";

describe("resolveChatWallpaper", () => {
  const global = { kind: "preset", id: "dots", dim: 0 } as const;
  const own = { kind: "preset", id: "ocean", dim: 0.2 } as const;

  it("usa o fundo padrão quando a conversa não tem o seu", () => {
    expect(resolveChatWallpaper({ global, conversations: {} }, "c1")).toEqual(global);
  });

  it("o fundo da conversa vence o padrão", () => {
    expect(
      resolveChatWallpaper({ global, conversations: { c1: own } }, "c1"),
    ).toEqual(own);
  });

  it("'Nenhum' na conversa desliga o padrão só nela", () => {
    const store = {
      global,
      conversations: { c1: { kind: "preset", id: "none", dim: 0 } as const },
    };
    expect(resolveChatWallpaper(store, "c1")).toBeNull();
    expect(resolveChatWallpaper(store, "c2")).toEqual(global);
  });

  it("sem fundo algum retorna null", () => {
    expect(resolveChatWallpaper({ global: null, conversations: {} }, "c1")).toBeNull();
  });
});
