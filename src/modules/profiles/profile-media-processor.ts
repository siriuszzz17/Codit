export type ProfileMediaSlot = "avatar" | "banner" | "background" | "nameplate";

export type AllowedProfileImageMime =
  | "image/png"
  | "image/jpeg"
  | "image/webp"
  | "image/gif";

export const ALLOWED_PROFILE_IMAGE_MIMES: readonly AllowedProfileImageMime[] = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
] as const;

/** Maior GIF aceito na entrada (protege a memória ao decodificar os quadros). */
export const PROFILE_GIF_MAX_DIMENSION = 2048;

export const PROFILE_MEDIA_MAX_BYTES: Record<ProfileMediaSlot, number> = {
  avatar: 3 * 1024 * 1024, // 3 MB
  banner: 3 * 1024 * 1024, // 3 MB
  background: 3 * 1024 * 1024, // 3 MB
  nameplate: 3 * 1024 * 1024, // 3 MB
};

export const PROFILE_MEDIA_TARGET_DIMENSIONS: Record<
  ProfileMediaSlot,
  { width: number; height: number; aspectRatio: number | null }
> = {
  avatar: { width: 512, height: 512, aspectRatio: 1 },
  banner: { width: 1200, height: 400, aspectRatio: 3 },
  background: { width: 1600, height: 900, aspectRatio: null },
  nameplate: { width: 900, height: 240, aspectRatio: 3.75 },
};

export interface ProfileCropRect {
  /** Normalized crop offset X (0..1) relative to source image width */
  x: number;
  /** Normalized crop offset Y (0..1) relative to source image height */
  y: number;
  /** Normalized crop width (0..1) relative to source image width */
  width: number;
  /** Normalized crop height (0..1) relative to source image height */
  height: number;
}

export interface ProcessedProfileImage {
  blob: Blob;
  mimeType: AllowedProfileImageMime;
  extension: "png" | "jpg" | "webp" | "gif";
  width: number;
  height: number;
  sizeBytes: number;
}

export class ProfileMediaValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProfileMediaValidationError";
  }
}

export function isAllowedProfileImageMime(
  value: string,
): value is AllowedProfileImageMime {
  return (ALLOWED_PROFILE_IMAGE_MIMES as readonly string[]).includes(
    value.toLowerCase(),
  );
}

/**
 * Inspects file header magic bytes to reject spoofed MIME types and SVG payloads.
 */
export function detectImageMimeFromBytes(
  bytes: Uint8Array,
): AllowedProfileImageMime | null {
  if (bytes.length < 12) {
    return null;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }

  // GIF87a / GIF89a
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return "image/gif";
  }

  return null;
}

export function extensionForMime(
  mime: AllowedProfileImageMime,
): "png" | "jpg" | "webp" | "gif" {
  if (mime === "image/gif") return "gif";
  if (mime === "image/png") return "png";
  if (mime === "image/jpeg") return "jpg";
  return "webp";
}

const UNREADABLE_IMAGE_MESSAGE =
  "Não foi possível ler a imagem. Escolha o arquivo novamente (se ele estiver na nuvem ou em outro app, salve-o no aparelho antes).";

/**
 * Lê o arquivo e converte falhas de leitura (ex.: NotReadableError quando o
 * Android/WebView invalida a referência do seletor de arquivos) em um erro
 * de validação com mensagem amigável.
 */
async function readFileBuffer(
  file: Pick<File, "arrayBuffer">,
): Promise<ArrayBuffer> {
  try {
    return await file.arrayBuffer();
  } catch {
    throw new ProfileMediaValidationError(UNREADABLE_IMAGE_MESSAGE);
  }
}

export async function validateProfileImageFile(
  file: Pick<File, "type" | "size" | "arrayBuffer" | "name">,
  slot: ProfileMediaSlot,
): Promise<AllowedProfileImageMime> {
  const maxBytes = PROFILE_MEDIA_MAX_BYTES[slot];
  const maxMb = Math.round(maxBytes / (1024 * 1024));

  if (file.size <= 0) {
    throw new ProfileMediaValidationError("O arquivo selecionado está vazio.");
  }

  if (file.size > maxBytes) {
    throw new ProfileMediaValidationError(
      `A imagem excede o limite máximo de ${maxMb} MB.`,
    );
  }

  const normalizedType = (file.type || "").toLowerCase();
  if (normalizedType === "image/svg+xml" || /\.svg$/i.test(file.name || "")) {
    throw new ProfileMediaValidationError(
      "Arquivos SVG não são permitidos. Envie PNG, JPEG, WebP ou GIF.",
    );
  }

  if (normalizedType && !isAllowedProfileImageMime(normalizedType)) {
    throw new ProfileMediaValidationError(
      "Formato não suportado. Use apenas PNG, JPEG, WebP ou GIF.",
    );
  }

  const buffer = await readFileBuffer(file);
  const headerBytes = new Uint8Array(buffer.slice(0, 16));
  const detectedMime = detectImageMimeFromBytes(headerBytes);

  if (!detectedMime) {
    throw new ProfileMediaValidationError(
      "O conteúdo do arquivo não corresponde a uma imagem PNG, JPEG, WebP ou GIF válida.",
    );
  }

  return detectedMime;
}

/**
 * Valida a imagem e devolve uma CÓPIA em memória do arquivo.
 *
 * Arquivos vindos do seletor (principalmente no Android) são apenas uma
 * referência ao arquivo original e podem deixar de ser legíveis depois da
 * seleção (NotReadableError). Copiar os bytes logo na seleção garante que o
 * recorte e o envio usem sempre os mesmos dados, sem reler o original.
 */
export async function snapshotProfileImageFile(
  file: File,
  slot: ProfileMediaSlot,
): Promise<File> {
  const mime = await validateProfileImageFile(file, slot);
  const buffer = await readFileBuffer(file);
  return new File([buffer], file.name || `imagem.${extensionForMime(mime)}`, {
    type: mime,
    lastModified: file.lastModified,
  });
}

export function computeCenteredCropRect(
  sourceWidth: number,
  sourceHeight: number,
  targetAspectRatio: number,
): ProfileCropRect {
  if (sourceWidth <= 0 || sourceHeight <= 0 || targetAspectRatio <= 0) {
    return { x: 0, y: 0, width: 1, height: 1 };
  }

  const sourceAspect = sourceWidth / sourceHeight;
  if (Math.abs(sourceAspect - targetAspectRatio) < 0.001) {
    return { x: 0, y: 0, width: 1, height: 1 };
  }

  if (sourceAspect > targetAspectRatio) {
    const croppedWidth = (sourceHeight * targetAspectRatio) / sourceWidth;
    return {
      x: (1 - croppedWidth) / 2,
      y: 0,
      width: croppedWidth,
      height: 1,
    };
  }

  const croppedHeight = sourceWidth / targetAspectRatio / sourceHeight;
  return {
    x: 0,
    y: (1 - croppedHeight) / 2,
    width: 1,
    height: croppedHeight,
  };
}

function clampNormalizedCrop(rect: ProfileCropRect): ProfileCropRect {
  const width = Math.min(1, Math.max(0.05, rect.width));
  const height = Math.min(1, Math.max(0.05, rect.height));
  const x = Math.min(1 - width, Math.max(0, rect.x));
  const y = Math.min(1 - height, Math.max(0, rect.y));
  return { x, y, width, height };
}

async function decodeImageSource(
  file: Blob,
): Promise<{ source: CanvasImageSource; width: number; height: number; cleanup: () => void }> {
  if (typeof createImageBitmap === "function") {
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      throw new ProfileMediaValidationError(UNREADABLE_IMAGE_MESSAGE);
    }
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => bitmap.close(),
    };
  }

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => URL.revokeObjectURL(url),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new ProfileMediaValidationError("Não foi possível decodificar a imagem."));
    };
    img.src = url;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: AllowedProfileImageMime,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Re-encodes the image via Canvas 2D, which crops/resizes to target dimensions
 * and strips all EXIF/IPTC/XMP metadata before uploading to Supabase Storage.
 */
export async function processProfileImage(
  file: File,
  slot: ProfileMediaSlot,
  cropRect?: ProfileCropRect,
): Promise<ProcessedProfileImage> {
  const sourceMime = await validateProfileImageFile(file, slot);

  if (sourceMime === "image/gif") {
    return processProfileGif(file, slot);
  }

  const decoded = await decodeImageSource(file);
  try {
    const spec = PROFILE_MEDIA_TARGET_DIMENSIONS[slot];
    const normalizedCrop = cropRect
      ? clampNormalizedCrop(cropRect)
      : spec.aspectRatio
        ? computeCenteredCropRect(decoded.width, decoded.height, spec.aspectRatio)
        : { x: 0, y: 0, width: 1, height: 1 };

    const sx = Math.round(normalizedCrop.x * decoded.width);
    const sy = Math.round(normalizedCrop.y * decoded.height);
    const sw = Math.max(1, Math.round(normalizedCrop.width * decoded.width));
    const sh = Math.max(1, Math.round(normalizedCrop.height * decoded.height));

    let targetWidth = spec.width;
    let targetHeight = spec.height;
    if (slot === "background") {
      const scale = Math.min(1, spec.width / sw, spec.height / sh);
      targetWidth = Math.max(1, Math.round(sw * scale));
      targetHeight = Math.max(1, Math.round(sh * scale));
    }

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new ProfileMediaValidationError(
        "Não foi possível inicializar o editor de imagem neste navegador.",
      );
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(decoded.source, sx, sy, sw, sh, 0, 0, targetWidth, targetHeight);

    const maxBytes = PROFILE_MEDIA_MAX_BYTES[slot];
    const preferredMimes: AllowedProfileImageMime[] = ["image/webp", "image/jpeg", "image/png"];
    const qualities = [0.88, 0.78, 0.68];

    for (const mime of preferredMimes) {
      for (const quality of qualities) {
        const blob = await canvasToBlob(canvas, mime, quality);
        if (blob && blob.size > 0 && blob.size <= maxBytes && isAllowedProfileImageMime(blob.type)) {
          const finalMime = blob.type as AllowedProfileImageMime;
          return {
            blob,
            mimeType: finalMime,
            extension: extensionForMime(finalMime),
            width: targetWidth,
            height: targetHeight,
            sizeBytes: blob.size,
          };
        }
        if (mime === "image/png") {
          break;
        }
      }
    }

    throw new ProfileMediaValidationError(
      `Não foi possível comprimir a imagem para caber no limite de ${Math.round(maxBytes / (1024 * 1024))} MB.`,
    );
  } finally {
    decoded.cleanup();
  }
}

/**
 * GIF: reduz ao tamanho em que o espaço é exibido (avatar 512 px, banner
 * 1200×400 etc.) e regrava os quadros, o que costuma cortar o arquivo várias
 * vezes. Sem `ImageDecoder` no navegador, o arquivo sobe como veio, desde que
 * já caiba no tamanho do espaço.
 */
async function processProfileGif(
  file: File,
  slot: ProfileMediaSlot,
): Promise<ProcessedProfileImage> {
  const header = new DataView((await readFileBuffer(file)).slice(0, 10));
  const width = header.getUint16(6, true);
  const height = header.getUint16(8, true);
  if (
    width < 1 ||
    height < 1 ||
    width > PROFILE_GIF_MAX_DIMENSION ||
    height > PROFILE_GIF_MAX_DIMENSION
  ) {
    throw new ProfileMediaValidationError(
      `O GIF deve ter no máximo ${PROFILE_GIF_MAX_DIMENSION} × ${PROFILE_GIF_MAX_DIMENSION} pixels.`,
    );
  }

  const box = PROFILE_MEDIA_TARGET_DIMENSIONS[slot];
  const fitsBox = width <= box.width && height <= box.height;
  const original: ProcessedProfileImage = {
    blob: file,
    mimeType: "image/gif",
    extension: "gif",
    width,
    height,
    sizeBytes: file.size,
  };

  const { canTranscodeGif, transcodeGif, GIF_RECOMPRESS_THRESHOLD_BYTES } = await import(
    "@/modules/profiles/gif-transcoder"
  );
  const worthTranscoding = !fitsBox || file.size > GIF_RECOMPRESS_THRESHOLD_BYTES;

  if (worthTranscoding && canTranscodeGif()) {
    try {
      const result = await transcodeGif(file, box);
      if (!fitsBox || result.blob.size < file.size) {
        return {
          blob: result.blob,
          mimeType: "image/gif",
          extension: "gif",
          width: result.width,
          height: result.height,
          sizeBytes: result.blob.size,
        };
      }
      return original;
    } catch {
      // Cai na regra de pixels abaixo.
    }
  }

  if (!fitsBox) {
    throw new ProfileMediaValidationError(
      `Neste navegador, o GIF deste espaço deve ter no máximo ${box.width} × ${box.height} pixels.`,
    );
  }
  return original;
}
