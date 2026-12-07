"use client";

// Central de downloads do app: baixa com progresso e entrega o arquivo ao
// destino de cada ambiente (pasta Downloads no desktop, "Salvar como" no
// Android, gerenciador do navegador na Web). A bandeja mostra o andamento.

import { useSyncExternalStore } from "react";
import { saveFile as saveWithPlatform, type SaveFileResult } from "@/lib/codit-native-bridge";
import { isTauriDesktop } from "@/lib/desktop-updater";

export type DownloadStatus = "downloading" | "saving" | "done" | "cancelled" | "error";

export interface DownloadItem {
  id: string;
  fileName: string;
  received: number;
  total: number | null;
  status: DownloadStatus;
  error: string | null;
  /** Caminho no disco; só no app desktop, para "Mostrar na pasta". */
  savedPath: string | null;
}

const AUTO_DISMISS_MS = 8_000;
const EMPTY: readonly DownloadItem[] = [];

let items: readonly DownloadItem[] = EMPTY;
const listeners = new Set<() => void>();
const controllers = new Map<string, AbortController>();
const dismissTimers = new Map<string, ReturnType<typeof setTimeout>>();

function emit() {
  listeners.forEach((listener) => listener());
}

function update(id: string, patch: Partial<DownloadItem>) {
  items = items.map((item) => (item.id === id ? { ...item, ...patch } : item));
  emit();
  const status = patch.status;
  if (status === "done" || status === "cancelled") {
    clearTimeout(dismissTimers.get(id));
    dismissTimers.set(
      id,
      setTimeout(() => dismissDownload(id), AUTO_DISMISS_MS),
    );
  }
}

function add(fileName: string, total: number | null, status: DownloadStatus): string {
  const id =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random()}`;
  items = [
    ...items,
    { id, fileName, received: 0, total, status, error: null, savedPath: null },
  ];
  emit();
  return id;
}

export function dismissDownload(id: string): void {
  controllers.get(id)?.abort();
  controllers.delete(id);
  clearTimeout(dismissTimers.get(id));
  dismissTimers.delete(id);
  items = items.filter((item) => item.id !== id);
  emit();
}

export function cancelDownload(id: string): void {
  const controller = controllers.get(id);
  if (controller) {
    controller.abort();
  }
}

/** Pausa a saída automática enquanto o ponteiro/foco está na bandeja. */
export function holdDownload(id: string): void {
  clearTimeout(dismissTimers.get(id));
  dismissTimers.delete(id);
}

export function releaseDownload(id: string): void {
  const item = items.find((entry) => entry.id === id);
  if (item && (item.status === "done" || item.status === "cancelled")) {
    clearTimeout(dismissTimers.get(id));
    dismissTimers.set(id, setTimeout(() => dismissDownload(id), AUTO_DISMISS_MS));
  }
}

export function useDownloads(): readonly DownloadItem[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => items,
    () => EMPTY,
  );
}

async function deliver(fileName: string, blob: Blob): Promise<{
  result: SaveFileResult;
  savedPath: string | null;
}> {
  if (isTauriDesktop()) {
    const { invoke } = await import("@tauri-apps/api/core");
    const savedPath = await invoke<string>(
      "save_download",
      new Uint8Array(await blob.arrayBuffer()),
      { headers: { "x-file-name": encodeURIComponent(fileName) } },
    );
    return { result: "saved", savedPath };
  }
  return { result: await saveWithPlatform(fileName, blob), savedPath: null };
}

function errorMessage(cause: unknown, fallback: string): string {
  return cause instanceof Error && cause.message ? cause.message : fallback;
}

async function finish(id: string, fileName: string, blob: Blob): Promise<SaveFileResult> {
  update(id, { status: "saving", received: blob.size, total: blob.size });
  try {
    const { result, savedPath } = await deliver(fileName, blob);
    update(id, { status: result === "saved" ? "done" : "cancelled", savedPath });
    return result;
  } catch (cause) {
    update(id, {
      status: "error",
      error: errorMessage(cause, "Não foi possível salvar o arquivo."),
    });
    throw cause;
  }
}

/**
 * Salva um arquivo gerado no app (exportações, projetos) e o mostra na bandeja.
 * Mesmo contrato de `saveFile` da ponte nativa.
 */
export function saveFile(fileName: string, blob: Blob): Promise<SaveFileResult> {
  const id = add(fileName, blob.size, "saving");
  return finish(id, fileName, blob);
}

/**
 * Baixa uma URL (ex.: anexo assinado do Storage) com progresso. Buscar o
 * conteúdo antes evita que o navegador só abra o arquivo, o que acontece com
 * `<a download>` de outra origem. Erros ficam na bandeja; não lança.
 */
export async function downloadFromUrl(url: string, fileName: string): Promise<void> {
  const id = add(fileName, null, "downloading");
  const controller = new AbortController();
  controllers.set(id, controller);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error("Arquivo indisponível ou link expirado.");
    }
    const length = Number(response.headers.get("content-length"));
    const total = Number.isFinite(length) && length > 0 ? length : null;
    update(id, { total });

    const type = response.headers.get("content-type") ?? "application/octet-stream";
    const chunks: BlobPart[] = [];
    let received = 0;
    const reader = response.body?.getReader();
    if (reader) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.byteLength;
        update(id, { received });
      }
    } else {
      chunks.push(await response.blob());
    }
    controllers.delete(id);
    await finish(id, fileName, new Blob(chunks, { type }));
  } catch (cause) {
    controllers.delete(id);
    if (!items.some((item) => item.id === id)) {
      return;
    }
    if (controller.signal.aborted) {
      update(id, { status: "cancelled" });
    } else if (items.find((item) => item.id === id)?.status !== "error") {
      update(id, {
        status: "error",
        error: errorMessage(cause, "Não foi possível baixar o arquivo."),
      });
    }
  }
}

export async function revealDownload(id: string): Promise<void> {
  const item = items.find((entry) => entry.id === id);
  if (!item?.savedPath || !isTauriDesktop()) {
    return;
  }
  const { invoke } = await import("@tauri-apps/api/core");
  try {
    await invoke("reveal_download", { path: item.savedPath });
  } catch (cause) {
    // O arquivo continua salvo; só a pasta não abriu.
    update(id, { error: errorMessage(cause, "Não foi possível abrir a pasta.") });
  }
}

/** Só para testes. */
export function resetDownloadsForTest(): void {
  [...controllers.values()].forEach((controller) => controller.abort());
  controllers.clear();
  dismissTimers.forEach((timer) => clearTimeout(timer));
  dismissTimers.clear();
  items = EMPTY;
  emit();
}
