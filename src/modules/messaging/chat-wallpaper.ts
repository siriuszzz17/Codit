// Plano de fundo das conversas, salvo só neste aparelho (como no WhatsApp).
// Um fundo padrão vale para todas as conversas; cada conversa pode ter o seu.
// Cada fundo tem uma versão para o modo claro e, se quiser, outra para o escuro.
// As configurações ficam no localStorage por usuário; as imagens, no IndexedDB.
import { useEffect, useSyncExternalStore } from "react";
import { z } from "zod";
import {
  pruneWallpaperImages,
  saveWallpaperImage,
} from "@/modules/messaging/chat-wallpaper-images";

export const CHAT_WALLPAPER_PRESETS = [
  "none",
  "doodle",
  "dots",
  "grid",
  "graph",
  "blueprint",
  "circuit",
  "topo",
  "constellation",
] as const;

export const CHAT_WALLPAPER_SOLIDS = [
  "neutral",
  "sand",
  "clay",
  "sage",
  "teal",
  "slate",
  "plum",
  "rose",
] as const;

export type ChatWallpaperPresetId = (typeof CHAT_WALLPAPER_PRESETS)[number];
export type ChatWallpaperSolidId = (typeof CHAT_WALLPAPER_SOLIDS)[number];
export type ChatWallpaperMode = "light" | "dark";

const variantSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("preset"), id: z.enum(CHAT_WALLPAPER_PRESETS) }),
  z.object({ kind: z.literal("solid"), id: z.enum(CHAT_WALLPAPER_SOLIDS) }),
  z.object({ kind: z.literal("image"), imageId: z.string().min(1).max(160) }),
]);

const wallpaperSchema = z.object({
  light: variantSchema,
  /** `null` = o modo escuro usa o mesmo fundo do claro. */
  dark: variantSchema.nullable(),
  dim: z.number().min(0).max(0.8),
  /** Desenhos do Codit por cima de cor sólida ou imagem. */
  doodle: z.boolean(),
});

const storeSchema = z.object({
  version: z.literal(2),
  global: wallpaperSchema.nullable(),
  conversations: z.record(z.string(), wallpaperSchema),
});

export type ChatWallpaperVariant = z.infer<typeof variantSchema>;
export type ChatWallpaper = z.infer<typeof wallpaperSchema>;
export type ChatWallpaperStore = z.infer<typeof storeSchema>;

/** O que a tela desenha: a variante do modo atual, já sem "nenhum". */
export interface ResolvedChatWallpaper {
  variant: ChatWallpaperVariant;
  dim: number;
  doodle: boolean;
}

export type ChatWallpaperScope =
  | { kind: "global" }
  | { kind: "conversation"; conversationId: string };

export type ChatWallpaperErrorCode =
  | "storage_full"
  | "not_image"
  | "image_unreadable"
  | "image_process_failed"
  | "image_save_failed";

/** Erro com código; a interface traduz (`chat.wallpaper.error.<code>`). */
export class ChatWallpaperError extends Error {
  readonly code: ChatWallpaperErrorCode;

  constructor(code: ChatWallpaperErrorCode) {
    super(code);
    this.name = "ChatWallpaperError";
    this.code = code;
  }
}

export const NO_CHAT_WALLPAPER: ChatWallpaper = {
  light: { kind: "preset", id: "none" },
  dark: null,
  dim: 0,
  doodle: false,
};

const LEGACY_STORAGE_KEY = "codit:chat-wallpaper:v1";
const STORAGE_KEY_PREFIX = "codit:chat-wallpaper:v2:";
const CHANGE_EVENT = "codit:chat-wallpaper-change";
const EMPTY_STORE: ChatWallpaperStore = { version: 2, global: null, conversations: {} };

/** Lado maior da imagem própria e qualidade do JPEG guardado. */
const MAX_IMAGE_SIDE = 2048;
const IMAGE_QUALITY = 0.85;

export function chatWallpaperStorageKey(userId: string): string {
  return `${STORAGE_KEY_PREFIX}${userId}`;
}

export function isEmptyVariant(variant: ChatWallpaperVariant): boolean {
  return variant.kind === "preset" && variant.id === "none";
}

export function variantForMode(
  wallpaper: ChatWallpaper,
  mode: ChatWallpaperMode,
): ChatWallpaperVariant {
  return mode === "dark" ? (wallpaper.dark ?? wallpaper.light) : wallpaper.light;
}

/** Fundo efetivo: o da conversa vence o padrão. `null` = sem fundo. */
export function resolveChatWallpaper(
  store: ChatWallpaperStore,
  conversationId: string,
  mode: ChatWallpaperMode,
): ResolvedChatWallpaper | null {
  const value = store.conversations[conversationId] ?? store.global;
  if (!value) return null;
  const variant = variantForMode(value, mode);
  if (isEmptyVariant(variant)) return null;
  return {
    variant,
    dim: value.dim,
    doodle: value.doodle && variant.kind !== "preset",
  };
}

export function hasAnyChatWallpaper(store: ChatWallpaperStore): boolean {
  return store.global !== null || Object.keys(store.conversations).length > 0;
}

/** Ids de imagem usados por algum fundo (as demais podem ser apagadas). */
export function referencedImageIds(store: ChatWallpaperStore): Set<string> {
  const ids = new Set<string>();
  const all = [store.global, ...Object.values(store.conversations)];
  for (const wallpaper of all) {
    if (!wallpaper) continue;
    for (const variant of [wallpaper.light, wallpaper.dark]) {
      if (variant?.kind === "image") ids.add(variant.imageId);
    }
  }
  return ids;
}

// ---------------------------------------------------------------------------
// Armazenamento por usuário (localStorage), com cache em memória.

const cache = new Map<string, ChatWallpaperStore>();

function parseStore(raw: string | null): ChatWallpaperStore {
  if (!raw) return EMPTY_STORE;
  try {
    const parsed = storeSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : EMPTY_STORE;
  } catch {
    return EMPTY_STORE;
  }
}

function readStore(userId: string | null): ChatWallpaperStore {
  if (!userId || typeof window === "undefined") return EMPTY_STORE;
  const key = chatWallpaperStorageKey(userId);
  const hit = cache.get(key);
  if (hit) return hit;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(key);
  } catch {
    raw = null;
  }
  const store = parseStore(raw);
  cache.set(key, store);
  return store;
}

function writeStore(userId: string, next: ChatWallpaperStore): void {
  const key = chatWallpaperStorageKey(userId);
  try {
    window.localStorage.setItem(key, JSON.stringify(next));
  } catch {
    throw new ChatWallpaperError("storage_full");
  }
  cache.set(key, next);
  window.dispatchEvent(new Event(CHANGE_EVENT));
  void pruneWallpaperImages(userId, referencedImageIds(next)).catch(() => undefined);
}

function subscribe(onChange: () => void): () => void {
  const handleStorage = (event: StorageEvent) => {
    if (event.key?.startsWith(STORAGE_KEY_PREFIX)) {
      cache.delete(event.key);
      onChange();
    }
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", handleStorage);
  };
}

export function getChatWallpaperStore(userId: string | null): ChatWallpaperStore {
  return readStore(userId);
}

export function setChatWallpaper(
  userId: string,
  scope: ChatWallpaperScope,
  wallpaper: ChatWallpaper | null,
): void {
  const current = readStore(userId);
  if (scope.kind === "global") {
    writeStore(userId, { ...current, global: wallpaper });
    return;
  }
  const conversations = { ...current.conversations };
  if (wallpaper) conversations[scope.conversationId] = wallpaper;
  else delete conversations[scope.conversationId];
  writeStore(userId, { ...current, conversations });
}

/** Tira o padrão e o fundo de todas as conversas. */
export function resetAllChatWallpapers(userId: string): void {
  writeStore(userId, EMPTY_STORE);
}

export function useChatWallpaperStore(userId: string | null): ChatWallpaperStore {
  useEffect(() => {
    if (userId) void migrateLegacyChatWallpapers(userId);
  }, [userId]);
  return useSyncExternalStore(
    subscribe,
    () => readStore(userId),
    () => EMPTY_STORE,
  );
}

// ---------------------------------------------------------------------------
// Imagem própria: reduz, sugere o quanto suavizar e guarda no IndexedDB.

function averageLuminance(bitmap: ImageBitmap): number | null {
  const sample = document.createElement("canvas");
  sample.width = 24;
  sample.height = 24;
  const context = sample.getContext("2d");
  if (!context) return null;
  context.drawImage(bitmap, 0, 0, 24, 24);
  const { data } = context.getImageData(0, 0, 24, 24);
  let total = 0;
  for (let index = 0; index < data.length; index += 4) {
    const red = data[index] ?? 0;
    const green = data[index + 1] ?? 0;
    const blue = data[index + 2] ?? 0;
    total += (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
  }
  return total / (data.length / 4);
}

/** Quanto suavizar para as bolhas ficarem legíveis: imagens claras pedem mais. */
export function suggestedDimForLuminance(luminance: number | null): number {
  if (luminance === null) return 0.45;
  const value = Math.min(0.7, Math.max(0.3, 0.2 + luminance * 0.5));
  return Math.round(value * 20) / 20;
}

export async function prepareWallpaperImage(
  userId: string,
  file: File,
): Promise<{ imageId: string; suggestedDim: number }> {
  if (!file.type.startsWith("image/")) throw new ChatWallpaperError("not_image");
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new ChatWallpaperError("image_unreadable");
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new ChatWallpaperError("image_process_failed");
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const luminance = averageLuminance(bitmap);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", IMAGE_QUALITY),
  );
  if (!blob) throw new ChatWallpaperError("image_process_failed");
  try {
    const imageId = await saveWallpaperImage(userId, blob);
    return { imageId, suggestedDim: suggestedDimForLuminance(luminance) };
  } catch {
    throw new ChatWallpaperError("image_save_failed");
  }
}

// ---------------------------------------------------------------------------
// Migração da v1 (um só registro por navegador, imagens em data URL).

const LEGACY_PRESET_MAP: Record<string, ChatWallpaperVariant> = {
  none: { kind: "preset", id: "none" },
  doodle: { kind: "preset", id: "doodle" },
  dots: { kind: "preset", id: "dots" },
  grid: { kind: "preset", id: "grid" },
  ember: { kind: "solid", id: "clay" },
  ocean: { kind: "solid", id: "teal" },
  forest: { kind: "solid", id: "sage" },
  dusk: { kind: "solid", id: "plum" },
};

const legacyWallpaperSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("preset"), id: z.string(), dim: z.number().min(0).max(0.8) }),
  z.object({
    kind: z.literal("image"),
    dataUrl: z.string().startsWith("data:image/"),
    dim: z.number().min(0).max(0.8),
  }),
]);

const legacyStoreSchema = z.object({
  global: legacyWallpaperSchema.nullable(),
  conversations: z.record(z.string(), legacyWallpaperSchema),
});

export interface LegacyImageEntry {
  /** `null` = fundo padrão; senão, id da conversa. */
  conversationId: string | null;
  dataUrl: string;
  dim: number;
}

/** Converte a v1; imagens voltam à parte para irem ao IndexedDB. */
export function convertLegacyChatWallpapers(
  raw: unknown,
): { store: ChatWallpaperStore; images: LegacyImageEntry[] } | null {
  const parsed = legacyStoreSchema.safeParse(raw);
  if (!parsed.success) return null;
  const images: LegacyImageEntry[] = [];
  const convert = (
    value: z.infer<typeof legacyWallpaperSchema>,
    conversationId: string | null,
  ): ChatWallpaper | null => {
    if (value.kind === "image") {
      images.push({ conversationId, dataUrl: value.dataUrl, dim: value.dim });
      return null;
    }
    const variant = LEGACY_PRESET_MAP[value.id];
    if (!variant) return null;
    return { light: variant, dark: null, dim: value.dim, doodle: false };
  };
  const conversations: Record<string, ChatWallpaper> = {};
  for (const [id, value] of Object.entries(parsed.data.conversations)) {
    const converted = convert(value, id);
    if (converted) conversations[id] = converted;
  }
  const global = parsed.data.global ? convert(parsed.data.global, null) : null;
  return { store: { version: 2, global, conversations }, images };
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  const [, type, payload] = /^data:([^;,]+);base64,(.*)$/.exec(dataUrl) ?? [];
  if (!type || !payload) return null;
  try {
    const binary = atob(payload);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return new Blob([bytes], { type });
  } catch {
    return null;
  }
}

const migratedUsers = new Set<string>();

async function migrateLegacyChatWallpapers(userId: string): Promise<void> {
  if (migratedUsers.has(userId)) return;
  migratedUsers.add(userId);
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return;
    if (window.localStorage.getItem(chatWallpaperStorageKey(userId))) {
      window.localStorage.removeItem(LEGACY_STORAGE_KEY);
      return;
    }
  } catch {
    return;
  }
  let legacy: unknown = null;
  try {
    legacy = JSON.parse(raw);
  } catch {
    legacy = null;
  }
  const converted = convertLegacyChatWallpapers(legacy);
  if (converted) {
    const { store, images } = converted;
    for (const entry of images) {
      const blob = dataUrlToBlob(entry.dataUrl);
      if (!blob) continue;
      try {
        const imageId = await saveWallpaperImage(userId, blob);
        const wallpaper: ChatWallpaper = {
          light: { kind: "image", imageId },
          dark: null,
          dim: entry.dim,
          doodle: false,
        };
        if (entry.conversationId) store.conversations[entry.conversationId] = wallpaper;
        else store.global = wallpaper;
      } catch {
        // Sem IndexedDB: a imagem antiga fica de fora; os estilos continuam.
      }
    }
    try {
      writeStore(userId, store);
    } catch {
      return;
    }
  }
  try {
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // ignora
  }
}
