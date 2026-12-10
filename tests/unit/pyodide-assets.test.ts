import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PYODIDE_BOOT_FILES,
  fetchPyodideAssets,
  hasPyodideAssetsInMemory,
  isValidPyodideFile,
  loadPyodideAssets,
  pyodideCacheName,
  resetPyodideAssetsForTests,
} from "@/modules/sandbox/pyodide-assets";
import {
  PYODIDE_WARM_RUN_ID,
  createWarmWorker,
  type PyodideWorkerLike,
} from "@/modules/sandbox/pyodide-runner";
import { PYODIDE_RUNTIME_FILES } from "../../scripts/copy-pyodide.mjs";

const LOCAL = "https://localhost/pyodide/v0.27.4/full/";
const CDN = "https://cdn.jsdelivr.net/pyodide/v0.27.4/full/";

function bytesFor(file: string): ArrayBuffer {
  const body = new Uint8Array(128);
  if (file.endsWith(".wasm")) body.set([0x00, 0x61, 0x73, 0x6d]);
  else if (file.endsWith(".zip")) body.set([0x50, 0x4b, 0x03, 0x04]);
  else body.set(new TextEncoder().encode("var pyodide = 1;"));
  return body.buffer;
}

function fakeFetch(behavior: (url: string) => "ok" | "html" | "404") {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const mode = behavior(url);
    if (mode === "404") return new Response("nope", { status: 404 });
    if (mode === "html") {
      return new Response(new TextEncoder().encode(`<!doctype html>${" ".repeat(100)}`), {
        status: 200,
      });
    }
    return new Response(bytesFor(url.slice(url.lastIndexOf("/") + 1)), { status: 200 });
  }) as unknown as typeof fetch;
}

afterEach(() => {
  resetPyodideAssetsForTests();
  vi.unstubAllGlobals();
});

describe("pyodide-assets", () => {
  it("lists the same files the build copies", () => {
    expect([...PYODIDE_BOOT_FILES].sort()).toEqual([...PYODIDE_RUNTIME_FILES].sort());
    expect(pyodideCacheName("0.27.4")).toBe("pyodide-runtime-v0.27.4");
    expect(pyodideCacheName("0.27.4").startsWith("codit-")).toBe(false);
  });

  it("rejects SPA fallbacks and wrong magic bytes", () => {
    const html = new TextEncoder().encode(`<!doctype html>${" ".repeat(100)}`).buffer;
    expect(isValidPyodideFile("pyodide.js", html)).toBe(false);
    expect(isValidPyodideFile("pyodide.asm.wasm", bytesFor("x.zip"))).toBe(false);
    expect(isValidPyodideFile("pyodide.asm.wasm", bytesFor("x.wasm"))).toBe(true);
    expect(isValidPyodideFile("python_stdlib.zip", bytesFor("x.zip"))).toBe(true);
    expect(isValidPyodideFile("pyodide-lock.json", new ArrayBuffer(4))).toBe(false);
  });

  it("falls back to the CDN when the local copy is missing", async () => {
    const fetchImpl = fakeFetch((url) => (url.startsWith(LOCAL) ? "html" : "ok"));
    const onDownload = vi.fn();
    const bundle = await fetchPyodideAssets({
      version: "0.27.4",
      bases: [LOCAL, CDN],
      fetchImpl,
      onDownload,
    });
    expect(bundle.base).toBe(CDN);
    expect(Object.keys(bundle.files).sort()).toEqual([...PYODIDE_BOOT_FILES].sort());
    expect(onDownload).toHaveBeenCalledTimes(1);
  });

  it("reuses Cache Storage instead of downloading again", async () => {
    const store = new Map<string, Response>();
    vi.stubGlobal("caches", {
      open: async () => ({
        match: async (url: string) => store.get(url)?.clone(),
        put: async (url: string, response: Response) => {
          store.set(url, response);
        },
      }),
    });
    const first = fakeFetch(() => "ok");
    await fetchPyodideAssets({ version: "0.27.4", bases: [LOCAL], fetchImpl: first });
    expect(first).toHaveBeenCalledTimes(PYODIDE_BOOT_FILES.length);

    const second = fakeFetch(() => "404");
    const bundle = await fetchPyodideAssets({ version: "0.27.4", bases: [LOCAL], fetchImpl: second });
    expect(second).not.toHaveBeenCalled();
    expect(bundle.base).toBe(LOCAL);
  });

  it("memoizes the session bundle and resolves null when nothing loads", async () => {
    const failing = fakeFetch(() => "404");
    await expect(
      loadPyodideAssets({ version: "0.27.4", bases: [LOCAL], fetchImpl: failing }),
    ).resolves.toBeNull();
    expect(hasPyodideAssetsInMemory()).toBe(false);

    const ok = fakeFetch(() => "ok");
    const a = await loadPyodideAssets({ version: "0.27.4", bases: [LOCAL], fetchImpl: ok });
    const b = await loadPyodideAssets({ version: "0.27.4", bases: [LOCAL], fetchImpl: ok });
    expect(a).not.toBeNull();
    expect(b).toBe(a);
    expect(hasPyodideAssetsInMemory()).toBe(true);
  });
});

describe("createWarmWorker", () => {
  class RecordingWorker implements PyodideWorkerLike {
    posted: Record<string, unknown>[] = [];
    terminated = false;
    listeners = new Set<(event: MessageEvent | ErrorEvent) => void>();
    postMessage(message: unknown) {
      this.posted.push(message as Record<string, unknown>);
    }
    terminate() {
      this.terminated = true;
    }
    addEventListener(_type: "message" | "error", listener: (event: MessageEvent | ErrorEvent) => void) {
      this.listeners.add(listener);
    }
    removeEventListener(_type: "message" | "error", listener: (event: MessageEvent | ErrorEvent) => void) {
      this.listeners.delete(listener);
    }
  }

  it("sends warm (with the runtime bytes) before any queued run", async () => {
    vi.stubGlobal("fetch", fakeFetch(() => "ok"));
    const inner = new RecordingWorker();
    const worker = createWarmWorker(() => inner);
    const progress = vi.fn();
    worker.addEventListener("message", progress);
    worker.postMessage({ type: "exec", runId: "r1" });
    expect(inner.posted).toHaveLength(0);

    await vi.waitFor(() => expect(inner.posted).toHaveLength(2));
    expect(inner.posted[0]).toMatchObject({ type: "warm", runId: PYODIDE_WARM_RUN_ID });
    expect(inner.posted[0]?.assets).toBeDefined();
    expect(inner.posted[1]).toEqual({ type: "exec", runId: "r1" });
    expect(progress).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ stage: "downloading" }) }),
    );

    worker.removeEventListener("message", progress);
    worker.terminate();
    worker.postMessage({ type: "exec", runId: "r2" });
    expect(inner.terminated).toBe(true);
    expect(inner.posted).toHaveLength(2);
  });

  it("keeps a warm interpreter while a Python screen is open and replaces it after a reset", async () => {
    vi.useFakeTimers();
    const created: RecordingWorker[] = [];
    vi.stubGlobal("window", { location: { origin: "https://localhost" } });
    vi.stubGlobal(
      "Worker",
      class extends RecordingWorker {
        constructor() {
          super();
          created.push(this);
        }
      },
    );
    vi.stubGlobal("fetch", fakeFetch(() => "ok"));
    const { retainPythonRuntime, resetPyodideWorker } = await import(
      "@/modules/sandbox/pyodide-runner"
    );

    const release = retainPythonRuntime();
    await vi.advanceTimersByTimeAsync(500);
    expect(created).toHaveLength(1);

    resetPyodideWorker();
    expect(created[0]?.terminated).toBe(true);
    await vi.advanceTimersByTimeAsync(200);
    expect(created).toHaveLength(2);

    release();
    resetPyodideWorker();
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    expect(created).toHaveLength(2);
    vi.useRealTimers();
  });

  it("still warms (worker downloads on its own) when the app cannot fetch the runtime", async () => {
    vi.stubGlobal("fetch", fakeFetch(() => "404"));
    const inner = new RecordingWorker();
    createWarmWorker(() => inner);
    await vi.waitFor(() => expect(inner.posted).toHaveLength(1));
    expect(inner.posted[0]).toMatchObject({ type: "warm" });
    expect(inner.posted[0]?.assets).toBeUndefined();
  });
});
