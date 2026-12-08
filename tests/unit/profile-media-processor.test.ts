import { describe, expect, it } from "vitest";
import { canTranscodeGif, fitWithinBox, planGifFrames } from "@/modules/profiles/gif-transcoder";
import {
  computeCenteredCropRect,
  detectImageMimeFromBytes,
  processProfileImage,
  PROFILE_MEDIA_MAX_BYTES,
  ProfileMediaValidationError,
  validateProfileImageFile,
} from "@/modules/profiles/profile-media-processor";

function makeFakeFile(
  bytes: Uint8Array,
  type: string,
  name: string,
  sizeOverride?: number,
) {
  return {
    type,
    name,
    size: sizeOverride ?? bytes.byteLength,
    arrayBuffer: async (): Promise<ArrayBuffer> => {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      return copy.buffer;
    },
  };
}

const PNG_MAGIC = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const JPEG_MAGIC = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);
const WEBP_MAGIC = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);
const SVG_BYTES = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>");

describe("profile-media-processor", () => {
  it("detects PNG, JPEG, and WebP from magic bytes and rejects SVG/text", () => {
    expect(detectImageMimeFromBytes(PNG_MAGIC)).toBe("image/png");
    expect(detectImageMimeFromBytes(JPEG_MAGIC)).toBe("image/jpeg");
    expect(detectImageMimeFromBytes(WEBP_MAGIC)).toBe("image/webp");
    expect(detectImageMimeFromBytes(SVG_BYTES)).toBeNull();
    expect(detectImageMimeFromBytes(new Uint8Array([1, 2, 3]))).toBeNull();
  });

  it("validates valid PNG/JPEG/WebP files within slot size limits", async () => {
    await expect(
      validateProfileImageFile(makeFakeFile(PNG_MAGIC, "image/png", "a.png"), "avatar"),
    ).resolves.toBe("image/png");

    await expect(
      validateProfileImageFile(makeFakeFile(JPEG_MAGIC, "image/jpeg", "b.jpg"), "banner"),
    ).resolves.toBe("image/jpeg");

    await expect(
      validateProfileImageFile(makeFakeFile(WEBP_MAGIC, "image/webp", "bg.webp"), "background"),
    ).resolves.toBe("image/webp");
  });

  it("rejects SVG, spoofed MIME, empty files, and oversized files", async () => {
    await expect(
      validateProfileImageFile(
        makeFakeFile(SVG_BYTES, "image/svg+xml", "bad.svg"),
        "avatar",
      ),
    ).rejects.toThrow(ProfileMediaValidationError);

    // SVG disguised as image/png
    await expect(
      validateProfileImageFile(
        makeFakeFile(SVG_BYTES, "image/png", "fake.png"),
        "avatar",
      ),
    ).rejects.toThrow(ProfileMediaValidationError);

    // Avatar > 3 MB
    await expect(
      validateProfileImageFile(
        makeFakeFile(PNG_MAGIC, "image/png", "big.png", PROFILE_MEDIA_MAX_BYTES.avatar + 1),
        "avatar",
      ),
    ).rejects.toThrow(/3 MB/);

    // Banner > 3 MB
    await expect(
      validateProfileImageFile(
        makeFakeFile(PNG_MAGIC, "image/png", "big.png", PROFILE_MEDIA_MAX_BYTES.banner + 1),
        "banner",
      ),
    ).rejects.toThrow(/3 MB/);

    // Empty file
    await expect(
      validateProfileImageFile(
        makeFakeFile(new Uint8Array(), "image/png", "empty.png", 0),
        "avatar",
      ),
    ).rejects.toThrow(ProfileMediaValidationError);
  });

  it("computes centered crop rects for 1:1 and 3:1 aspect ratios", () => {
    const squareFromLandscape = computeCenteredCropRect(2000, 1000, 1);
    expect(squareFromLandscape.width).toBeCloseTo(0.5);
    expect(squareFromLandscape.height).toBeCloseTo(1);
    expect(squareFromLandscape.x).toBeCloseTo(0.25);

    const bannerFromSquare = computeCenteredCropRect(1200, 1200, 3);
    expect(bannerFromSquare.width).toBeCloseTo(1);
    expect(bannerFromSquare.height).toBeCloseTo(1 / 3);
    expect(bannerFromSquare.y).toBeCloseTo(1 / 3);
  });
});

describe("GIF no perfil", () => {
  // Cabeçalho GIF89a com tela lógica de 320×180.
  const gif = (width: number) =>
    new File(
      [new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, width & 255, width >> 8, 180, 0, 0, 0])],
      "anim.gif",
      { type: "image/gif" },
    );

  it("envia os bytes originais, preservando a animação", async () => {
    const file = gif(320);
    const processed = await processProfileImage(file, "banner");
    expect(processed.blob).toBe(file);
    expect(processed).toMatchObject({ extension: "gif", width: 320, height: 180 });
  });

  it("recusa GIF com dimensões grandes demais", async () => {
    await expect(processProfileImage(gif(5000), "avatar")).rejects.toThrow(/2048/);
  });

  it("sem ImageDecoder, exige que o GIF caiba no tamanho do espaço", async () => {
    // 1000×180 passa no limite geral, mas não na caixa do avatar (512×512).
    await expect(processProfileImage(gif(1000), "avatar")).rejects.toThrow(/512 × 512/);
    // No banner (1200×400) o mesmo GIF cabe e sobe como veio.
    const processed = await processProfileImage(gif(1000), "banner");
    expect(processed.width).toBe(1000);
  });
});

describe("gif-transcoder", () => {
  it("reduz para caber na caixa sem ampliar e mantendo a proporção", () => {
    expect(fitWithinBox(1024, 512, { width: 512, height: 512 })).toEqual({ width: 512, height: 256 });
    expect(fitWithinBox(300, 200, { width: 1200, height: 400 })).toEqual({ width: 300, height: 200 });
    expect(fitWithinBox(2048, 2048, { width: 1200, height: 400 })).toEqual({ width: 400, height: 400 });
  });

  it("amostra quadros preservando a duração total", () => {
    const delays = Array.from({ length: 300 }, () => 40);
    const plan = planGifFrames(delays, 120);
    expect(plan).toHaveLength(120);
    expect(plan.reduce((sum, step) => sum + step.delayMs, 0)).toBe(12_000);
    expect(plan[0]?.index).toBe(0);
    expect(new Set(plan.map((step) => step.index)).size).toBe(120);
  });

  it("mantém todos os quadros quando já está abaixo do teto", () => {
    const plan = planGifFrames([100, 0, 50], 120);
    expect(plan.map((step) => step.index)).toEqual([0, 1, 2]);
    expect(plan.map((step) => step.delayMs)).toEqual([100, 20, 50]);
  });

  it("não tenta recodificar fora do navegador", () => {
    expect(canTranscodeGif()).toBe(false);
  });
});
