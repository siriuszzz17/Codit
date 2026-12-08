// Plano de fundo das conversas, salvo só neste aparelho (igual ao WhatsApp).
// Um fundo padrão vale para todas as conversas; cada conversa pode ter o seu.
import { useSyncExternalStore } from "react";
import { z } from "zod";

export const CHAT_WALLPAPER_PRESETS = [
  "none",
  "doodle",
  "dots",
  "grid",
  "ember",
  "ocean",
  "forest",
  "dusk",
] as const;

export type ChatWallpaperPresetId = (typeof CHAT_WALLPAPER_PRESETS)[number];

const presetSchema = z.object({
  kind: z.literal("preset"),
  id: z.enum(CHAT_WALLPAPER_PRESETS),
  dim: z.number().min(0).max(0.8),
});

const imageSchema = z.object({
  kind: z.literal("image"),
  dataUrl: z.string().startsWith("data:image/"),
  dim: z.number().min(0).max(0.8),
});

const wallpaperSchema = z.discriminatedUnion("kind", [presetSchema, imageSchema]);

const storeSchema = z.object({
  global: wallpaperSchema.nullable(),
  conversations: z.record(z.string(), wallpaperSchema),
});

export type ChatWallpaper = z.infer<typeof wallpaperSchema>;
type ChatWallpaperStore = z.infer<typeof storeSchema>;

export type ChatWallpaperScope =
  | { kind: "global"; clearConversationId?: string }
  | { kind: "conversation"; conversationId: string };

const STORAGE_KEY = "codit:chat-wallpaper:v1";
const CHANGE_EVENT = "codit:chat-wallpaper-change";
const EMPTY_STORE: ChatWallpaperStore = { global: null, conversations: {} };

/** Lado maior da imagem própria; JPEG reduzido cabe com folga no localStorage. */
const MAX_IMAGE_SIDE = 1440;
const IMAGE_QUALITY = 0.8;

export class ChatWallpaperStorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChatWallpaperStorageError";
  }
}

let cachedRaw: string | null | undefined;
let cachedStore: ChatWallpaperStore = EMPTY_STORE;

function readStore(): ChatWallpaperStore {
  if (typeof window === "undefined") return EMPTY_STORE;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return EMPTY_STORE;
  }
  if (raw === cachedRaw) return cachedStore;
  cachedRaw = raw;
  if (!raw) {
    cachedStore = EMPTY_STORE;
    return cachedStore;
  }
  try {
    const parsed = storeSchema.safeParse(JSON.parse(raw));
    cachedStore = parsed.success ? parsed.data : EMPTY_STORE;
  } catch {
    cachedStore = EMPTY_STORE;
  }
  return cachedStore;
}

function writeStore(next: ChatWallpaperStore): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    throw new ChatWallpaperStorageError(
      "Sem espaço neste aparelho para salvar a imagem. Remova o fundo de outra conversa ou use um estilo pronto.",
    );
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void): () => void {
  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", handleStorage);
  };
}

export function getChatWallpaperStore(): ChatWallpaperStore {
  return readStore();
}

/** Fundo efetivo: o da conversa vence o padrão. `null` = sem fundo. */
export function resolveChatWallpaper(
  store: ChatWallpaperStore,
  conversationId: string,
): ChatWallpaper | null {
  const value = store.conversations[conversationId] ?? store.global;
  if (!value || (value.kind === "preset" && value.id === "none")) return null;
  return value;
}

export function setChatWallpaper(
  scope: ChatWallpaperScope,
  wallpaper: ChatWallpaper | null,
): void {
  const current = readStore();
  if (scope.kind === "global") {
    // O padrão novo passa a valer na conversa aberta: some o fundo próprio dela.
    const conversations = { ...current.conversations };
    if (scope.clearConversationId) delete conversations[scope.clearConversationId];
    writeStore({ global: wallpaper, conversations });
    return;
  }
  const conversations = { ...current.conversations };
  if (wallpaper) conversations[scope.conversationId] = wallpaper;
  else delete conversations[scope.conversationId];
  writeStore({ ...current, conversations });
}

export function useChatWallpaperStore(): ChatWallpaperStore {
  return useSyncExternalStore(subscribe, readStore, () => EMPTY_STORE);
}

/** Reduz a imagem escolhida para JPEG ≤ 1440 px antes de guardar. */
export async function compressWallpaperImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new ChatWallpaperStorageError("Escolha um arquivo de imagem.");
  }
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) {
    throw new ChatWallpaperStorageError("Não foi possível abrir essa imagem.");
  }
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new ChatWallpaperStorageError("Não foi possível processar essa imagem.");
  }
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", IMAGE_QUALITY);
}
