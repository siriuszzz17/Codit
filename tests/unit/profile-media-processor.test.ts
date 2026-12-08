import { describe, expect, it } from "vitest";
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
});
