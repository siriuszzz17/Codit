import { describe, expect, it } from "vitest";
import type { PublicProjectRpcRow } from "@/lib/supabase/database.types";
import {
  buildPublicProfileHref,
  buildPublicProjectPath,
  buildPublicProjectSignupHref,
  buildPublicProjectUrl,
  CODIT_PUBLIC_WEB_ORIGIN,
  isPubliclyLinkableVisibility,
  normalizePublicProjectRow,
  parsePublicProjectId,
  resolveShareOrigin,
  selectPublicRunner,
} from "@/modules/social/public-project-link";

const ID = "6f1c2a7e-3b4d-4e5f-8a9b-0c1d2e3f4a5b";

describe("public project link", () => {
  it("builds the /p path with the encoded id", () => {
    expect(buildPublicProjectPath(ID)).toBe(`/p?id=${ID}`);
  });

  it("uses the current web origin and strips trailing slashes", () => {
    expect(buildPublicProjectUrl(ID, "https://codit.example.com/")).toBe(
      `https://codit.example.com/p?id=${ID}`,
    );
    expect(buildPublicProjectUrl(ID, "http://localhost:3000")).toBe(
      `http://localhost:3000/p?id=${ID}`,
    );
  });

  it("falls back to the public web origin inside native shells", () => {
    for (const origin of [
      "https://localhost", // Capacitor
      "tauri://localhost",
      "http://tauri.localhost",
      "",
      null,
      "not a url",
    ]) {
      expect(buildPublicProjectUrl(ID, origin)).toBe(
        `${CODIT_PUBLIC_WEB_ORIGIN}/p?id=${ID}`,
      );
    }
  });

  it("rejects invalid ids", () => {
    expect(() => buildPublicProjectPath("abc")).toThrow();
    expect(parsePublicProjectId("?id=abc")).toBeNull();
    expect(parsePublicProjectId("")).toBeNull();
    expect(parsePublicProjectId(`?id=${ID}`)).toBe(ID);
    expect(parsePublicProjectId(`?id=${ID.toUpperCase()}`)).toBe(ID);
  });

  it("only public_portfolio and unlisted are linkable", () => {
    expect(isPubliclyLinkableVisibility("public_portfolio")).toBe(true);
    expect(isPubliclyLinkableVisibility("unlisted")).toBe(true);
    expect(isPubliclyLinkableVisibility("friends")).toBe(false);
    expect(isPubliclyLinkableVisibility("private")).toBe(false);
  });

  it("sends visitors to signup with next back to the public page", () => {
    const href = buildPublicProjectSignupHref(ID);
    expect(href.startsWith("/auth?mode=signup&next=")).toBe(true);
    const next = new URLSearchParams(href.split("?")[1]).get("next");
    expect(next).toBe(`/p?id=${ID}`);
  });

  it("builds the profile link by username, falling back to id", () => {
    expect(buildPublicProfileHref({ id: ID, username: "ana_dev" })).toBe(
      "/comunidade/perfil?u=ana_dev",
    );
    expect(buildPublicProfileHref({ id: ID, username: null })).toBe(
      `/comunidade/perfil?id=${ID}`,
    );
  });
});

describe("resolveShareOrigin (R4: links de duelo e lição no chat)", () => {
  it("usa a origem pública quando o app roda em host nativo", () => {
    expect(resolveShareOrigin("https://localhost")).toBe(CODIT_PUBLIC_WEB_ORIGIN);
    expect(resolveShareOrigin("http://tauri.localhost")).toBe(CODIT_PUBLIC_WEB_ORIGIN);
    expect(resolveShareOrigin("tauri://localhost")).toBe(CODIT_PUBLIC_WEB_ORIGIN);
    expect(resolveShareOrigin(null)).toBe(CODIT_PUBLIC_WEB_ORIGIN);
  });

  it("mantém a origem web real", () => {
    expect(resolveShareOrigin("https://meu-codit.example")).toBe("https://meu-codit.example");
  });
});

describe("selectPublicRunner", () => {
  it("runs web languages in the sandboxed iframe", () => {
    for (const lang of ["html_css_js", "html", "css", "javascript", "typescript", "react"]) {
      expect(selectPublicRunner(lang)).toBe("iframe");
    }
  });

  it("runs Python in Pyodide and SQL in sql.js", () => {
    expect(selectPublicRunner("python")).toBe("pyodide");
    expect(selectPublicRunner("sql")).toBe("sql");
  });

  it("never selects the remote runner for compiled languages", () => {
    for (const lang of ["nodejs", "java", "csharp", "cpp", "go", "rust", "php"]) {
      expect(selectPublicRunner(lang)).toBe("open_in_codit");
    }
  });

  it("treats unknown languages as not runnable", () => {
    expect(selectPublicRunner("cobol")).toBe("open_in_codit");
  });
});

describe("normalizePublicProjectRow", () => {
  const base: PublicProjectRpcRow = {
    id: ID,
    title: "Calculadora",
    description: null,
    primary_language: "python",
    // Dados vindos do banco podem ter chaves inválidas: o normalizador as descarta.
    files: { "main.py": "print(1)", "../evil.py": "x", "notes.md": 1 } as unknown as Record<string, string>,
    entry_file: "main.py",
    source_code: "print(1)",
    tags: null,
    visibility: "public_portfolio",
    updated_at: "2026-12-10T10:00:00Z",
    author_id: "11111111-2222-4333-8444-555555555555",
    author_username: "ana_dev",
    author_full_name: "Ana",
    author_avatar_url: null,
    author_avatar_path: null,
  };

  it("keeps valid files and maps the author", () => {
    const view = normalizePublicProjectRow(base);
    expect(view.language).toBe("python");
    expect(Object.keys(view.files)).toEqual(["main.py"]);
    expect(view.entryFile).toBe("main.py");
    expect(view.tags).toEqual([]);
    expect(view.author?.username).toBe("ana_dev");
  });

  it("falls back to the legacy source when files are missing", () => {
    const view = normalizePublicProjectRow({ ...base, files: null });
    expect(view.files).toEqual({ "main.py": "print(1)" });
  });

  it("has no author when the profile is missing", () => {
    const view = normalizePublicProjectRow({ ...base, author_id: null });
    expect(view.author).toBeNull();
  });

  it("coerces unknown languages to the web default", () => {
    const view = normalizePublicProjectRow({ ...base, primary_language: "cobol" });
    expect(view.language).toBe("html_css_js");
  });
});
