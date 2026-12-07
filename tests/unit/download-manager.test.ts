import { afterEach, describe, expect, it, vi } from "vitest";

const platform = vi.hoisted(() => ({
  saveFile: vi.fn(async () => "saved" as "saved" | "cancelled"),
}));

vi.mock("@/lib/codit-native-bridge", () => ({ saveFile: platform.saveFile }));
vi.mock("@/lib/desktop-updater", () => ({ isTauriDesktop: () => false }));
vi.mock("react", () => ({ useSyncExternalStore: vi.fn() }));

import {
  cancelDownload,
  downloadFromUrl,
  resetDownloadsForTest,
  saveFile,
  useDownloads,
} from "@/modules/downloads/download-manager";
import { useSyncExternalStore } from "react";

function readDownloads() {
  let snapshot: unknown;
  vi.mocked(useSyncExternalStore).mockImplementationOnce(
    (_subscribe, getSnapshot) => (snapshot = getSnapshot()),
  );
  // React está simulado: só lê o snapshot da store.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  useDownloads();
  return snapshot as ReturnType<typeof useDownloads>;
}

function streamResponse(chunks: Uint8Array[], headers: Record<string, string>) {
  return new Response(
    new ReadableStream({
      start(controller) {
        chunks.forEach((chunk) => controller.enqueue(chunk));
        controller.close();
      },
    }),
    { headers },
  );
}

describe("download-manager", () => {
  afterEach(() => {
    resetDownloadsForTest();
    vi.unstubAllGlobals();
    platform.saveFile.mockClear();
  });

  it("baixa a URL inteira antes de salvar, para não só abrir no navegador", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        streamResponse([new Uint8Array(3), new Uint8Array(2)], {
          "content-length": "5",
          "content-type": "application/pdf",
        }),
      ),
    );

    await downloadFromUrl("https://storage/x.pdf?token=1", "relatorio.pdf");

    const [name, blob] = platform.saveFile.mock.calls[0] as unknown as [string, Blob];
    expect(name).toBe("relatorio.pdf");
    expect(blob.size).toBe(5);
    expect(blob.type).toBe("application/pdf");
    expect(readDownloads()[0]).toMatchObject({ status: "done", received: 5, total: 5 });
  });

  it("mostra erro quando o link expirou, sem lançar", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 400 })));
    await downloadFromUrl("https://storage/x", "a.txt");
    expect(readDownloads()[0]).toMatchObject({
      status: "error",
      error: "Arquivo indisponível ou link expirado.",
    });
    expect(platform.saveFile).not.toHaveBeenCalled();
  });

  it("cancela um download em andamento", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_, reject) =>
            init.signal?.addEventListener("abort", () =>
              reject(new DOMException("aborted", "AbortError")),
            ),
          ),
      ),
    );
    const pending = downloadFromUrl("https://storage/x", "a.zip");
    cancelDownload(readDownloads()[0]!.id);
    await pending;
    expect(readDownloads()[0]?.status).toBe("cancelled");
  });

  it("registra exportações geradas no app e repassa o cancelamento do seletor", async () => {
    platform.saveFile.mockResolvedValueOnce("cancelled");
    const result = await saveFile("codit-dados.json", new Blob(["{}"]));
    expect(result).toBe("cancelled");
    expect(readDownloads()[0]).toMatchObject({ fileName: "codit-dados.json", status: "cancelled" });
  });
});
