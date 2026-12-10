// Imagens próprias de papel de parede do chat, guardadas no IndexedDB deste aparelho.
// Ficam fora do localStorage para não disputar cota com a fila offline (chat-outbox).
// A chave começa com o id do usuário: quem entra depois no mesmo navegador não as vê.
import { useEffect, useState } from "react";

const DB_NAME = "codit-chat-wallpapers";
const STORE_NAME = "images";
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("indexeddb_unavailable"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("indexeddb_open_failed"));
  }).catch((error: unknown) => {
    dbPromise = null;
    throw error;
  });
  return dbPromise;
}

function runRequest<T>(
  mode: IDBTransactionMode,
  build: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const request = build(db.transaction(STORE_NAME, mode).objectStore(STORE_NAME));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error("indexeddb_request_failed"));
      }),
  );
}

function userPrefix(userId: string): string {
  return `${userId}:`;
}

function newImageId(userId: string): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  return `${userPrefix(userId)}${random}`;
}

/** Guarda a imagem e devolve o id que o papel de parede referencia. */
export async function saveWallpaperImage(userId: string, blob: Blob): Promise<string> {
  const id = newImageId(userId);
  await runRequest("readwrite", (store) => store.put(blob, id));
  return id;
}

async function loadWallpaperImage(id: string): Promise<Blob | null> {
  const value = await runRequest<unknown>("readonly", (store) => store.get(id));
  return value instanceof Blob ? value : null;
}

const urlCache = new Map<string, Promise<string | null>>();

/** URL `blob:` da imagem, criada uma vez por sessão. */
export function getWallpaperImageUrl(id: string): Promise<string | null> {
  const cached = urlCache.get(id);
  if (cached) return cached;
  const pending = loadWallpaperImage(id)
    .then((blob) => (blob ? URL.createObjectURL(blob) : null))
    .catch(() => null);
  urlCache.set(id, pending);
  return pending;
}

/** Apaga as imagens deste usuário que nenhum papel de parede usa mais. */
export async function pruneWallpaperImages(
  userId: string,
  keepIds: ReadonlySet<string>,
): Promise<void> {
  const prefix = userPrefix(userId);
  const keys = await runRequest<IDBValidKey[]>("readonly", (store) =>
    store.getAllKeys(IDBKeyRange.bound(prefix, `${prefix}￿`)),
  );
  const stale = keys.filter(
    (key): key is string => typeof key === "string" && !keepIds.has(key),
  );
  for (const id of stale) {
    await runRequest("readwrite", (store) => store.delete(id));
    const url = urlCache.get(id);
    urlCache.delete(id);
    void url?.then((value) => {
      if (value) URL.revokeObjectURL(value);
    });
  }
}

/** Carrega a URL da imagem; `null` enquanto carrega ou se ela sumiu. */
export function useWallpaperImageUrl(id: string | null): string | null {
  const [loaded, setLoaded] = useState<{ id: string; url: string | null } | null>(null);

  useEffect(() => {
    if (!id) return;
    let active = true;
    void getWallpaperImageUrl(id).then((url) => {
      if (active) setLoaded({ id, url });
    });
    return () => {
      active = false;
    };
  }, [id]);

  return id && loaded?.id === id ? loaded.url : null;
}
