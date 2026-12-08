import { describe, expect, it } from "vitest";
import { isAllowedStatusGifUrl } from "@/modules/profiles/status-gif";

describe("isAllowedStatusGifUrl", () => {
  it("accepts Giphy and Tenor GIF links", () => {
    expect(isAllowedStatusGifUrl("https://media.giphy.com/media/abc123/giphy.gif")).toBe(true);
    expect(isAllowedStatusGifUrl("https://media2.giphy.com/media/abc/giphy.gif?cid=1")).toBe(true);
    expect(isAllowedStatusGifUrl("https://i.giphy.com/abc.gif")).toBe(true);
    expect(isAllowedStatusGifUrl("https://media.tenor.com/xyz/cat.gif")).toBe(true);
    expect(isAllowedStatusGifUrl("https://c.tenor.com/xyz/cat.gif")).toBe(true);
  });

  it("rejects other hosts, lookalike domains and non-GIF links", () => {
    expect(isAllowedStatusGifUrl("https://exemplo.com/status.gif")).toBe(false);
    expect(isAllowedStatusGifUrl("https://giphy.com.evil.dev/a.gif")).toBe(false);
    expect(isAllowedStatusGifUrl("https://evilgiphy.com/a.gif")).toBe(false);
    expect(isAllowedStatusGifUrl("http://media.giphy.com/media/a/giphy.gif")).toBe(false);
    expect(isAllowedStatusGifUrl("https://media.giphy.com/media/a/giphy.webp")).toBe(false);
    expect(isAllowedStatusGifUrl(null)).toBe(false);
    expect(isAllowedStatusGifUrl("")).toBe(false);
  });
});
