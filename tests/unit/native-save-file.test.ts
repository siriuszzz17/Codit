import { afterEach, describe, expect, it, vi } from "vitest";
import { saveFile } from "@/lib/codit-native-bridge";

const RESULT_EVENT = "codit:native-file-save-result";

function stubNativeWindow(status: string) {
  const target = new EventTarget();
  const nativeSave = vi.fn(
    (...[requestId]: [string, string, string, string]) => {
      queueMicrotask(() => {
        target.dispatchEvent(
          Object.assign(new Event(RESULT_EVENT), {
            detail: { requestId, status },
          }),
        );
      });
    },
  );
  vi.stubGlobal(
    "window",
    Object.assign(target, { CoditNative: { saveFile: nativeSave } }),
  );
  return nativeSave;
}

describe("saveFile", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends the file to the Android bridge as base64 and reports it as saved", async () => {
    const nativeSave = stubNativeWindow("saved");

    const result = await saveFile(
      "projeto.txt",
      new Blob(["olá"], { type: "text/plain;charset=utf-8" }),
    );

    expect(result).toBe("saved");
    const [, name, mime, data] = nativeSave.mock.calls[0]!;
    expect(name).toBe("projeto.txt");
    expect(mime).toBe("text/plain");
    expect(Buffer.from(data, "base64").toString("utf-8")).toBe("olá");
  });

  it("reports a dismissed system picker as cancelled", async () => {
    stubNativeWindow("cancelled");

    await expect(saveFile("a.zip", new Blob(["x"]))).resolves.toBe("cancelled");
  });

  it("rejects when Android cannot write the file", async () => {
    stubNativeWindow("error");

    await expect(saveFile("a.zip", new Blob(["x"]))).rejects.toThrow(
      "Não foi possível salvar o arquivo no aparelho.",
    );
  });

  it("downloads through an anchor outside the Android app", async () => {
    const anchor = { href: "", download: "", click: vi.fn(), remove: vi.fn() };
    vi.stubGlobal("window", Object.assign(new EventTarget(), { setTimeout }));
    vi.stubGlobal("document", {
      createElement: () => anchor,
      body: { appendChild: vi.fn() },
    });

    await expect(saveFile("a.zip", new Blob(["x"]))).resolves.toBe("saved");
    expect(anchor.download).toBe("a.zip");
    expect(anchor.click).toHaveBeenCalledOnce();
  });
});
