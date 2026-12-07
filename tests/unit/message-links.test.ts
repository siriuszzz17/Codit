import { describe, expect, it } from "vitest";
import { splitLinks } from "@/components/messaging/workspace/links";

describe("splitLinks", () => {
  it("separa URLs http(s) e www do texto", () => {
    expect(splitLinks("veja https://codit.dev/a?b=1 e www.site.com.")).toEqual([
      { text: "veja " },
      { text: "https://codit.dev/a?b=1", href: "https://codit.dev/a?b=1" },
      { text: " e " },
      { text: "www.site.com", href: "https://www.site.com/" },
      { text: "." },
    ]);
  });

  it("mantém parênteses do link e tira o que fecha a frase", () => {
    expect(splitLinks("(https://pt.wikipedia.org/wiki/C_(linguagem))")[1]).toEqual({
      text: "https://pt.wikipedia.org/wiki/C_(linguagem)",
      href: "https://pt.wikipedia.org/wiki/C_(linguagem)",
    });
  });

  it("não cria link para outros esquemas", () => {
    expect(splitLinks("javascript:alert(1) data:text/html,x")).toEqual([
      { text: "javascript:alert(1) data:text/html,x" },
    ]);
  });
});
