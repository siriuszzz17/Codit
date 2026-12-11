import { describe, expect, it } from "vitest";
import {
  detectSnippetSyntax,
  prepareSnippet,
  snippetLanguageLabel,
  tokenizeCode,
  tokenizeCodeFlat,
} from "@/lib/share/code-tokenizer";

const kinds = (code: string, syntax: Parameters<typeof tokenizeCode>[1]) =>
  tokenizeCodeFlat(code, syntax).map((t) => `${t.kind}:${t.text}`);

describe("code tokenizer", () => {
  it("detects syntax and label from the extension", () => {
    expect(detectSnippetSyntax("main.py")).toBe("python");
    expect(detectSnippetSyntax("a.TS")).toBe("clike");
    expect(detectSnippetSyntax("README")).toBe("plain");
    expect(snippetLanguageLabel("x.unknown")).toBe("Código");
  });

  it("highlights keywords, strings, numbers and comments", () => {
    const out = kinds('const n = 42; // hi\nlet s = "a";', "clike");
    expect(out).toContain("keyword:const");
    expect(out).toContain("number:42");
    expect(out.some((t) => t.startsWith("comment:// hi"))).toBe(true);
    expect(out).toContain('string:"a"');
  });

  it("never loses characters", () => {
    const code = 'def f(x):\n    return x + 1  # soma\nprint("ok")';
    expect(tokenizeCodeFlat(code, "python").map((t) => t.text).join("")).toBe(code);
    expect(tokenizeCode(code, "python").map((l) => l.map((t) => t.text).join("")).join("\n")).toBe(code);
  });

  it("splits tokens by line", () => {
    expect(tokenizeCode("a\nb\nc", "plain")).toHaveLength(3);
    expect(tokenizeCode("", "clike")).toEqual([[]]);
  });

  it("prepares snippets: dedent, trim blank edges, cap lines", () => {
    const result = prepareSnippet("\n\n    a\n      b\n    c\n\n", 2);
    expect(result.code).toBe("a\n  b");
    expect(result.truncated).toBe(true);
    expect(prepareSnippet("x").truncated).toBe(false);
  });
});
