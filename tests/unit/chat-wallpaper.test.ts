import { describe, expect, it } from "vitest";
import {
  NO_CHAT_WALLPAPER,
  chatWallpaperStorageKey,
  convertLegacyChatWallpapers,
  referencedImageIds,
  resolveChatWallpaper,
  suggestedDimForLuminance,
  type ChatWallpaper,
  type ChatWallpaperStore,
} from "@/modules/messaging/chat-wallpaper";

const dots: ChatWallpaper = {
  light: { kind: "preset", id: "dots" },
  dark: null,
  dim: 0,
  doodle: false,
};
const sage: ChatWallpaper = {
  light: { kind: "solid", id: "sage" },
  dark: null,
  dim: 0.2,
  doodle: true,
};

function store(partial: Partial<ChatWallpaperStore>): ChatWallpaperStore {
  return { version: 2, global: null, conversations: {}, ...partial };
}

describe("resolveChatWallpaper", () => {
  it("usa o fundo padrão quando a conversa não tem o seu", () => {
    expect(resolveChatWallpaper(store({ global: dots }), "c1", "dark")).toEqual({
      variant: { kind: "preset", id: "dots" },
      dim: 0,
      doodle: false,
    });
  });

  it("o fundo da conversa vence o padrão e mantém os desenhos sobre a cor", () => {
    const resolved = resolveChatWallpaper(
      store({ global: dots, conversations: { c1: sage } }),
      "c1",
      "light",
    );
    expect(resolved).toEqual({ variant: { kind: "solid", id: "sage" }, dim: 0.2, doodle: true });
  });

  it("'Nenhum' na conversa desliga o padrão só nela", () => {
    const value = store({ global: dots, conversations: { c1: NO_CHAT_WALLPAPER } });
    expect(resolveChatWallpaper(value, "c1", "dark")).toBeNull();
    expect(resolveChatWallpaper(value, "c2", "dark")?.variant).toEqual({
      kind: "preset",
      id: "dots",
    });
  });

  it("usa a variante do modo escuro quando existe", () => {
    const split: ChatWallpaper = { ...dots, dark: { kind: "image", imageId: "u1:img" } };
    const value = store({ global: split });
    expect(resolveChatWallpaper(value, "c1", "light")?.variant.kind).toBe("preset");
    expect(resolveChatWallpaper(value, "c1", "dark")?.variant).toEqual({
      kind: "image",
      imageId: "u1:img",
    });
  });

  it("desenhos não se aplicam por cima de um estilo pronto", () => {
    const value = store({ global: { ...dots, doodle: true } });
    expect(resolveChatWallpaper(value, "c1", "dark")?.doodle).toBe(false);
  });

  it("sem fundo algum retorna null", () => {
    expect(resolveChatWallpaper(store({}), "c1", "light")).toBeNull();
  });
});

describe("armazenamento por usuário", () => {
  it("cada usuário tem a sua chave", () => {
    expect(chatWallpaperStorageKey("a")).not.toBe(chatWallpaperStorageKey("b"));
  });

  it("lista as imagens em uso nos dois modos", () => {
    const value = store({
      global: { ...dots, light: { kind: "image", imageId: "u:1" } },
      conversations: { c1: { ...sage, dark: { kind: "image", imageId: "u:2" } } },
    });
    expect([...referencedImageIds(value)].sort()).toEqual(["u:1", "u:2"]);
  });
});

describe("migração da v1", () => {
  it("converte estilos e troca os brilhos antigos por cores sólidas", () => {
    const converted = convertLegacyChatWallpapers({
      global: { kind: "preset", id: "ember", dim: 0.1 },
      conversations: {
        c1: { kind: "preset", id: "dots", dim: 0 },
        c2: { kind: "image", dataUrl: "data:image/jpeg;base64,AAAA", dim: 0.35 },
      },
    });
    expect(converted?.store.global).toEqual({
      light: { kind: "solid", id: "clay" },
      dark: null,
      dim: 0.1,
      doodle: false,
    });
    expect(converted?.store.conversations.c1?.light).toEqual({ kind: "preset", id: "dots" });
    expect(converted?.store.conversations.c2).toBeUndefined();
    expect(converted?.images).toEqual([
      { conversationId: "c2", dataUrl: "data:image/jpeg;base64,AAAA", dim: 0.35 },
    ]);
  });

  it("ignora dados inválidos", () => {
    expect(convertLegacyChatWallpapers({ foo: 1 })).toBeNull();
  });
});

describe("suggestedDimForLuminance", () => {
  it("imagens claras pedem mais suavização, dentro de 30–70%", () => {
    expect(suggestedDimForLuminance(0)).toBe(0.3);
    expect(suggestedDimForLuminance(1)).toBe(0.7);
    expect(suggestedDimForLuminance(0.5)).toBe(0.45);
    expect(suggestedDimForLuminance(null)).toBe(0.45);
  });
});
