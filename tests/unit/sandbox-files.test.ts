import { describe, expect, it } from "vitest";
import {
  buildProjectZipFileName,
  compileProjectFilesToSource,
  exportProjectToZipBytes,
  extractFilesFromLegacySource,
  importProjectFromEntries,
  importProjectFromZipBytes,
  MAX_SANDBOX_FILES_TOTAL_LENGTH,
  resolveProjectFiles,
  SandboxFileImportError,
} from "@/modules/sandbox/sandbox-files";

describe("sandbox-files", () => {
  it("extracts inline style, script, and body markup from legacy html_css_js source", () => {
    const legacy = `<!doctype html>
<html>
  <head>
    <style>
      body { color: red; }
    </style>
  </head>
  <body>
    <h1>Olá Codit</h1>
    <script>
      console.log("ok");
    </script>
  </body>
</html>`;

    const files = extractFilesFromLegacySource("html_css_js", legacy);
    expect(files["index.html"]).toContain("<h1>Olá Codit</h1>");
    expect(files["styles.css"]).toContain("body { color: red; }");
    expect(files["script.js"]).toContain('console.log("ok");');
  });

  it("compiles 3 files into standalone HTML while escaping closing style/script tags", () => {
    const compiled = compileProjectFilesToSource("html_css_js", {
      "index.html": "<main>Teste</main>",
      "styles.css": "main { color: blue; }</style>",
      "script.js": 'console.log("</script>");',
    });

    expect(compiled).toContain("<main>Teste</main>");
    expect(compiled).toContain("\\3c/style>");
    expect(compiled).toContain("<\\/script>");
  });

  it("preserves persisted files when available and falls back to legacy source otherwise", () => {
    const persisted = resolveProjectFiles("html_css_js", "<p>old</p>", {
      "index.html": "<p>new</p>",
      "styles.css": "p { margin: 0; }",
      "script.js": "console.log(1);",
    });
    expect(persisted["index.html"]).toBe("<p>new</p>");

    const legacyJs = resolveProjectFiles("javascript", "console.log(42);", null);
    expect(legacyJs["script.js"]).toBe("console.log(42);");
    expect(compileProjectFilesToSource("javascript", legacyJs)).toBe(
      "console.log(42);",
    );
  });

  it("round-trips multi-file web project via zip export and reimport identically", () => {
    const originalFiles = {
      "index.html": "<section><h1>Olá Zip</h1></section>",
      "styles.css": "h1 { color: #f59e0b; }",
      "script.js": 'console.log("roundtrip");',
    };
    const originalSource = compileProjectFilesToSource(
      "html_css_js",
      originalFiles,
    );

    const zipBytes = exportProjectToZipBytes({
      language: "html_css_js",
      sourceCode: originalSource,
      files: originalFiles,
    });
    const reimported = importProjectFromZipBytes(zipBytes, {
      currentLanguage: "html_css_js",
    });

    expect(reimported.language).toBe("html_css_js");
    expect(reimported.files).toEqual(originalFiles);
    expect(reimported.sourceCode).toBe(originalSource);
    expect(buildProjectZipFileName("Calculadora de IMC!")).toBe(
      "calculadora-de-imc.zip",
    );
  });

  it("round-trips python project via zip export and reimport identically", () => {
    const pySource = 'def soma(a, b):\n    return a + b\n\nprint(soma(2, 3))\n';
    const zipBytes = exportProjectToZipBytes({
      language: "python",
      sourceCode: pySource,
    });
    const reimported = importProjectFromZipBytes(zipBytes);

    expect(reimported.language).toBe("python");
    expect(reimported.files).toBeNull();
    expect(reimported.sourceCode).toBe(pySource);
  });

  it("enforces file count, extension, mixing, and total size limits on import", () => {
    expect(() =>
      importProjectFromEntries([
        { name: "a.html", content: "<p>1</p>" },
        { name: "b.css", content: "p{}" },
        { name: "c.js", content: "1;" },
        { name: "d.js", content: "2;" },
      ]),
    ).toThrow(SandboxFileImportError);

    expect(() =>
      importProjectFromEntries([{ name: "notes.txt", content: "hello" }]),
    ).toThrow(SandboxFileImportError);

    expect(() =>
      importProjectFromEntries([
        { name: "main.py", content: "print(1)" },
        { name: "index.html", content: "<p>x</p>" },
      ]),
    ).toThrow(SandboxFileImportError);

    expect(() =>
      importProjectFromEntries([
        {
          name: "main.py",
          content: "a".repeat(MAX_SANDBOX_FILES_TOTAL_LENGTH + 1),
        },
      ]),
    ).toThrow(SandboxFileImportError);
  });
});
