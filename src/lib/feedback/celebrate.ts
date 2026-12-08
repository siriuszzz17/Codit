// Celebração proporcional: uma explosão curta de partículas nas cores do tema.
// Sem biblioteca: elementos DOM animados pela Web Animations API, removidos ao fim.
// Respeita "Reduzir animações" (do sistema e de Configurações).

export type CelebrationSize = "small" | "large";

export interface CelebrateOptions {
  /** Elemento de onde as partículas saem. Sem ele, saem do topo central. */
  origin?: Element | null;
  size?: CelebrationSize;
}

const PARTICLE_COUNT: Record<CelebrationSize, number> = {
  small: 18,
  large: 46,
};

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") {
    return true;
  }
  if (document.documentElement.getAttribute("data-reduce-motion") === "true") {
    return true;
  }
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function themeColors(): string[] {
  const styles = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string) =>
    styles.getPropertyValue(name).trim() || fallback;
  return [
    read("--accent-primary", "#7c5cff"),
    read("--status-success", "#22c55e"),
    read("--status-warning", "#f59e0b"),
    read("--text-primary", "#ffffff"),
  ];
}

export function celebrate(options: CelebrateOptions = {}): void {
  if (typeof window === "undefined" || prefersReducedMotion()) {
    return;
  }
  if (typeof Element.prototype.animate !== "function") {
    return;
  }

  const size = options.size ?? "small";
  const rect = options.origin?.getBoundingClientRect();
  const originX = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
  const originY = rect ? rect.top + rect.height / 2 : window.innerHeight * 0.28;
  const colors = themeColors();

  const layer = document.createElement("div");
  layer.className = "codit-celebrate-layer";
  layer.setAttribute("aria-hidden", "true");
  document.body.appendChild(layer);

  const count = PARTICLE_COUNT[size];
  const spread = size === "large" ? 1 : 0.6;
  let pending = count;

  for (let index = 0; index < count; index += 1) {
    const particle = document.createElement("span");
    const isStrip = index % 3 === 0;
    const width = isStrip ? 4 : 6;
    const height = isStrip ? 10 : 6;
    particle.style.cssText = [
      "position:absolute",
      `left:${originX - width / 2}px`,
      `top:${originY - height / 2}px`,
      `width:${width}px`,
      `height:${height}px`,
      `border-radius:${isStrip ? "1px" : "9999px"}`,
      `background:${colors[index % colors.length]}`,
      "will-change:transform,opacity",
    ].join(";");
    layer.appendChild(particle);

    // Leque para cima com gravidade: sobe, abre e cai.
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.1 * spread;
    const velocity = (size === "large" ? 220 : 140) + Math.random() * 120;
    const dx = Math.cos(angle) * velocity;
    const dy = Math.sin(angle) * velocity;
    const fall = 160 + Math.random() * 140;
    const spin = (Math.random() - 0.5) * 720;
    const duration = 900 + Math.random() * 500;

    const animation = particle.animate(
      [
        { transform: "translate(0, 0) rotate(0deg) scale(0.6)", opacity: 1 },
        {
          transform: `translate(${dx * 0.75}px, ${dy * 0.75}px) rotate(${spin * 0.5}deg) scale(1)`,
          opacity: 1,
          offset: 0.35,
        },
        {
          transform: `translate(${dx}px, ${dy + fall}px) rotate(${spin}deg) scale(0.9)`,
          opacity: 0,
        },
      ],
      {
        duration,
        easing: "cubic-bezier(0.16, 1, 0.3, 1)",
        delay: Math.random() * 60,
        fill: "forwards",
      },
    );
    animation.onfinish = () => {
      pending -= 1;
      if (pending <= 0) {
        layer.remove();
      }
    };
  }

  // Garantia: remove a camada mesmo se alguma animação for cancelada.
  window.setTimeout(() => layer.remove(), 2200);
}
