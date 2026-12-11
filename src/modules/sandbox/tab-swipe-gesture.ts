// Gesto de deslizar para trocar de arquivo aberto no Estúdio (celular).
// Função pura: o componente só repassa as amostras do pointerdown/pointerup.

export interface SwipeSample {
  x: number;
  y: number;
  /** Instante em ms (`event.timeStamp`). */
  t: number;
  /** `scrollLeft` do contêiner: se mudou, o gesto foi rolagem, não troca. */
  scrollLeft: number;
}

export type SwipeDirection = "next" | "previous";

/** Distância horizontal mínima para contar como troca de arquivo. */
export const SWIPE_MIN_DISTANCE_PX = 56;
/** O deslocamento vertical pode ser no máximo 60% do horizontal. */
export const SWIPE_MAX_OFF_AXIS_RATIO = 0.6;
/** Arrastos lentos são leitura ou seleção, não um "flick". */
export const SWIPE_MAX_DURATION_MS = 700;
/** Tolerância de rolagem (subpixel) do contêiner. */
const SCROLL_JITTER_PX = 2;

export function detectTabSwipe(
  start: SwipeSample,
  end: SwipeSample,
): SwipeDirection | null {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const absX = Math.abs(dx);
  if (absX < SWIPE_MIN_DISTANCE_PX) return null;
  if (Math.abs(dy) > absX * SWIPE_MAX_OFF_AXIS_RATIO) return null;
  if (end.t - start.t > SWIPE_MAX_DURATION_MS) return null;
  if (Math.abs(end.scrollLeft - start.scrollLeft) > SCROLL_JITTER_PX) return null;
  // Dedo para a esquerda traz o próximo arquivo, como virar a página.
  return dx < 0 ? "next" : "previous";
}

export function resolveAdjacentTab(
  tabs: readonly string[],
  active: string,
  direction: SwipeDirection,
): string | null {
  const index = tabs.indexOf(active);
  if (index < 0) return null;
  const target = direction === "next" ? index + 1 : index - 1;
  return tabs[target] ?? null;
}

/**
 * Acompanha um gesto do `pointerdown` ao `pointerup`. A decisão sai já no
 * `pointermove`: ao rolar o `.cm-scroller` o navegador pode mandar `pointercancel`
 * antes de o dedo soltar, e esperar o `pointerup` perderia o gesto. `move` e `up`
 * devolvem a direção UMA vez por gesto (depois disso, null).
 */
export function createSwipeTracker() {
  let origin: SwipeSample | null = null;

  const evaluate = (sample: SwipeSample): SwipeDirection | null => {
    if (!origin) return null;
    const direction = detectTabSwipe(origin, sample);
    if (direction) origin = null;
    return direction;
  };

  return {
    down(sample: SwipeSample) {
      origin = sample;
    },
    move: evaluate,
    up(sample: SwipeSample): SwipeDirection | null {
      const direction = evaluate(sample);
      origin = null;
      return direction;
    },
    cancel() {
      origin = null;
    },
  };
}
