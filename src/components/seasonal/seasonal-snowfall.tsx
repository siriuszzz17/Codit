"use client";

import type { CSSProperties } from "react";
import { useChristmasThemeActive } from "@/modules/settings/seasonal-settings";

interface Flake {
  className: string;
  style: CSSProperties;
}

const FLAKE_COUNT = 24;

// Sequência fixa (mulberry32): a mesma distribuição em toda visita, sem Math.random no render.
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FLAKES: Flake[] = (() => {
  const rand = seeded(1225);
  return Array.from({ length: FLAKE_COUNT }, (_, index) => {
    const crystal = index % 4 === 1;
    const near = !crystal && index % 5 === 3;
    // Flocos próximos caem mais rápido e maiores; os distantes, devagar.
    const duration = near ? 11 + rand() * 5 : 16 + rand() * 14;
    const size = crystal
      ? 9 + rand() * 4
      : near
        ? 7 + rand() * 2
        : 3 + rand() * 3;
    return {
      className: crystal
        ? "codit-snowflake-shape codit-snowflake-shape--crystal"
        : near
          ? "codit-snowflake-shape codit-snowflake-shape--near"
          : "codit-snowflake-shape",
      style: {
        "--flake-x": `${((index + rand() * 0.8) / FLAKE_COUNT) * 100}%`,
        "--flake-rest-y": `${8 + rand() * 84}vh`,
        "--flake-size": `${size.toFixed(1)}px`,
        "--flake-opacity": (0.5 + rand() * 0.4).toFixed(2),
        "--flake-sway": `${(8 + rand() * 18).toFixed(0)}px`,
        "--flake-sway-duration": `${(3.5 + rand() * 3).toFixed(1)}s`,
        "--flake-duration": `${duration.toFixed(1)}s`,
        "--flake-delay": `${(-rand() * duration).toFixed(1)}s`,
      } as CSSProperties,
    };
  });
})();

/** Neve discreta sobre todas as abas; some com o tema natalino desligado. */
export function SeasonalSnowfall() {
  const active = useChristmasThemeActive();
  if (!active) return null;

  return (
    <div className="codit-snowfall" aria-hidden="true">
      {FLAKES.map((flake, index) => (
        <span key={index} className="codit-snowflake" style={flake.style}>
          <span className={flake.className} />
        </span>
      ))}
    </div>
  );
}
