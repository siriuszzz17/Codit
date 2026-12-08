// Reduz GIFs de perfil no próprio aparelho: o canvas sozinho perderia a
// animação, então os quadros são lidos com `ImageDecoder` (WebCodecs),
// redimensionados e regravados como GIF com `gifenc`. Onde o navegador não tem
// `ImageDecoder`, o chamador cai no envio do arquivo original com limite de pixels.

import { GIFEncoder, applyPalette, quantize } from "gifenc";

/** Quadros acima disso são amostrados (as pausas dos quadros pulados são somadas). */
export const GIF_MAX_FRAMES = 120;
/** GIFs abaixo disso e dentro do tamanho do espaço sobem como vieram. */
export const GIF_RECOMPRESS_THRESHOLD_BYTES = 256 * 1024;
/** Navegadores tratam pausas menores que 20 ms como 100 ms; mantemos o ritmo original. */
const MIN_FRAME_DELAY_MS = 20;

export interface GifBox {
  width: number;
  height: number;
}

export interface TranscodedGif {
  blob: Blob;
  width: number;
  height: number;
  frameCount: number;
}

/** Escala para caber na caixa, sem ampliar e mantendo a proporção. */
export function fitWithinBox(width: number, height: number, box: GifBox): GifBox {
  const scale = Math.min(1, box.width / width, box.height / height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Escolhe quais quadros manter. Cada quadro mantido carrega a soma das pausas
 * dos quadros pulados depois dele, então a duração total da animação não muda.
 */
export function planGifFrames(
  delaysMs: readonly number[],
  maxFrames: number = GIF_MAX_FRAMES,
): { index: number; delayMs: number }[] {
  const total = delaysMs.length;
  if (total === 0) return [];
  const keep = Math.min(total, Math.max(1, maxFrames));
  const plan: { index: number; delayMs: number }[] = [];
  for (let k = 0; k < keep; k += 1) {
    const start = Math.floor((k * total) / keep);
    const end = Math.floor(((k + 1) * total) / keep);
    let delay = 0;
    for (let i = start; i < end; i += 1) delay += Math.max(0, delaysMs[i] ?? 0);
    plan.push({ index: start, delayMs: Math.max(MIN_FRAME_DELAY_MS, Math.round(delay)) });
  }
  return plan;
}

export function canTranscodeGif(): boolean {
  return (
    typeof ImageDecoder !== "undefined" &&
    typeof document !== "undefined" &&
    typeof ImageDecoder.isTypeSupported === "function"
  );
}

export async function transcodeGif(file: Blob, box: GifBox): Promise<TranscodedGif> {
  if (!canTranscodeGif() || !(await ImageDecoder.isTypeSupported("image/gif"))) {
    throw new Error("ImageDecoder indisponível para GIF.");
  }

  const decoder = new ImageDecoder({ data: await file.arrayBuffer(), type: "image/gif" });
  try {
    await decoder.tracks.ready;
    const track = decoder.tracks.selectedTrack;
    const frameCount = Math.max(1, track?.frameCount ?? 1);

    // Primeira passada: só as durações, para planejar a amostragem.
    const delays: number[] = [];
    let sourceWidth = 0;
    let sourceHeight = 0;
    for (let i = 0; i < frameCount; i += 1) {
      const { image } = await decoder.decode({ frameIndex: i });
      if (i === 0) {
        sourceWidth = image.displayWidth;
        sourceHeight = image.displayHeight;
      }
      delays.push((image.duration ?? 100_000) / 1000);
      image.close();
    }

    const size = fitWithinBox(sourceWidth, sourceHeight, box);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Canvas 2D indisponível.");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    const plan = planGifFrames(delays);
    const encoder = GIFEncoder();
    for (const step of plan) {
      const { image } = await decoder.decode({ frameIndex: step.index });
      ctx.clearRect(0, 0, size.width, size.height);
      ctx.drawImage(image, 0, 0, size.width, size.height);
      image.close();

      const { data } = ctx.getImageData(0, 0, size.width, size.height);
      const palette = quantize(data, 256, { format: "rgba4444", oneBitAlpha: true });
      const indexed = applyPalette(data, palette, "rgba4444");
      const transparentIndex = palette.findIndex((color) => color[3] === 0);
      encoder.writeFrame(indexed, size.width, size.height, {
        palette,
        delay: step.delayMs,
        repeat: 0,
        // Quadros já vêm compostos; com transparência, limpa antes do próximo.
        transparent: transparentIndex >= 0,
        transparentIndex: Math.max(0, transparentIndex),
        dispose: transparentIndex >= 0 ? 2 : 1,
      });
    }
    encoder.finish();

    return {
      blob: new Blob([encoder.bytes()], { type: "image/gif" }),
      width: size.width,
      height: size.height,
      frameCount: plan.length,
    };
  } finally {
    decoder.close();
  }
}
