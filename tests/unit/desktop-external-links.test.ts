import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("links externos no desktop", () => {
  it("permite ao tauri-plugin-opener abrir os links target=_blank no navegador", () => {
    // O plugin intercepta o clique e chama plugin:opener|open_url; sem a
    // permissão o clique é cancelado sem erro visível.
    const capability = JSON.parse(
      readFileSync(
        path.resolve(process.cwd(), "src-tauri/capabilities/default.json"),
        "utf8",
      ),
    ) as { permissions: string[] };

    expect(capability.permissions).toEqual(
      expect.arrayContaining([
        "opener:allow-open-url",
        "opener:allow-default-urls",
      ]),
    );
  });
});
