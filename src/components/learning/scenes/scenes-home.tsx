import { useId } from "react";

import {
  cx,
  displayText,
  SceneSvg,
  styles,
  type SceneArtProps,
} from "@/components/learning/scenes/scene-base";

/** Circuito: bateria, interruptor, um cabo partido e a lâmpada. */
export function LampScene({ view }: SceneArtProps) {
  const glowId = useId();
  const wirePath = "M46 86 V40 H104 M138 40 H150 M172 40 H250 V52";
  const returnPath = "M250 124 V150 H46 V150";
  return (
    <SceneSvg view={view}>
      <defs>
        <radialGradient id={glowId}>
          <stop offset="0%" stopColor="var(--scene-glow)" stopOpacity="0.9" />
          <stop offset="100%" stopColor="var(--scene-glow)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <line x1="10" y1="160" x2="310" y2="160" className={styles.ink} />

      <path d={wirePath} className={styles.lampWire} />
      <path d={returnPath} className={styles.lampWire} />
      <path d="M46 86 V40 H104 M138 40 H250 V52 M250 124 V150 H46" className={styles.lampCurrent} />
      <line x1="150" y1="40" x2="172" y2="40" className={styles.lampPatch} />
      <path
        d="M161 28 l4 8 l8 2 l-8 3 l-4 9 l-3 -9 l-8 -3 l8 -2 z"
        className={styles.lampSpark}
      />

      {/* Bateria */}
      <rect x="24" y="92" width="44" height="58" rx="6" fill="var(--scene-metal-dark)" />
      <rect x="24" y="92" width="44" height="18" rx="6" fill="var(--scene-light)" />
      <rect x="38" y="86" width="16" height="6" rx="2" fill="var(--scene-metal)" />
      <text x="46" y="135" className={styles.label} textAnchor="middle">
        9V
      </text>

      {/* Interruptor */}
      <circle cx="104" cy="40" r="4" fill="var(--scene-metal)" />
      <circle cx="138" cy="40" r="4" fill="var(--scene-metal)" />
      <line x1="104" y1="40" x2="136" y2="40" className={styles.lampSwitch} />

      {/* Lâmpada */}
      <circle cx="250" cy="82" r="62" fill={`url(#${glowId})`} className={styles.lampGlow} />
      <g className={styles.lampRays}>
        <line x1="214" y1="62" x2="204" y2="56" />
        <line x1="286" y1="62" x2="296" y2="56" />
        <line x1="208" y1="86" x2="196" y2="88" />
        <line x1="292" y1="86" x2="304" y2="88" />
        <line x1="220" y1="112" x2="211" y2="120" />
        <line x1="280" y1="112" x2="289" y2="120" />
      </g>
      <circle cx="250" cy="80" r="27" className={styles.lampGlass} />
      <path d="M243 104 V88 M257 104 V88 M243 88 q2.3 -7 4.6 0 q2.3 -7 4.6 0 q2.3 -7 4.8 0" className={styles.lampFilament} />
      <rect x="238" y="104" width="24" height="8" rx="2" fill="var(--scene-metal)" />
      <rect x="240" y="112" width="20" height="6" rx="2" fill="var(--scene-metal-dark)" />
      <rect x="243" y="118" width="14" height="6" rx="3" fill="var(--scene-metal)" />
    </SceneSvg>
  );
}

/** Cafeteira enchendo a xícara. */
export function CoffeeScene({ view }: SceneArtProps) {
  const clipId = useId();
  return (
    <SceneSvg view={view}>
      <line x1="10" y1="160" x2="310" y2="160" className={styles.ink} />
      <rect x="70" y="22" width="120" height="30" rx="8" fill="var(--scene-metal-dark)" />
      <rect x="150" y="22" width="40" height="138" rx="8" fill="var(--scene-metal-dark)" />
      <rect x="70" y="150" width="120" height="10" rx="3" fill="var(--scene-metal)" />
      <rect x="104" y="52" width="16" height="10" rx="2" fill="var(--scene-metal)" />
      <circle cx="170" cy="40" r="5" className={styles.led} />
      <rect x="158" y="70" width="24" height="44" rx="4" fill="var(--bg-code)" />
      <text x="170" y="92" className={styles.display} style={{ fontSize: 10 }}>
        {displayText(view.text, view.on ? "OK" : "--")}
      </text>

      <rect x="109" y="62" width="6" height="56" className={styles.coffeeStream} />

      {/* Xícara */}
      <g className={styles.failShake}>
        <path d="M86 112 H138 V140 a12 12 0 0 1 -12 10 H98 a12 12 0 0 1 -12 -10 Z" fill="var(--scene-cream)" />
        <path d="M138 120 h6 a8 8 0 0 1 0 16 h-6" fill="none" stroke="var(--scene-cream)" strokeWidth="4" />
        <clipPath id={clipId}>
          <path d="M89 115 H135 V139 a10 10 0 0 1 -10 8 H99 a10 10 0 0 1 -10 -8 Z" />
        </clipPath>
        <g clipPath={`url(#${clipId})`}>
          <rect x="89" y="115" width="46" height="32" className={styles.coffeeFill} />
        </g>
      </g>
      <g>
        <path d="M100 100 q-5 -8 0 -16 q5 -8 0 -16" className={styles.steam} />
        <path d="M112 100 q-5 -8 0 -16 q5 -8 0 -16" className={styles.steam} />
        <path d="M124 100 q-5 -8 0 -16 q5 -8 0 -16" className={styles.steam} />
      </g>

      {/* Grãos */}
      <g fill="var(--scene-wood)">
        <ellipse cx="236" cy="150" rx="8" ry="5" transform="rotate(-20 236 150)" />
        <ellipse cx="254" cy="153" rx="8" ry="5" transform="rotate(15 254 153)" />
        <ellipse cx="272" cy="149" rx="8" ry="5" transform="rotate(-8 272 149)" />
      </g>
    </SceneSvg>
  );
}

/** Forno com o bolo crescendo (ou queimando). */
export function CakeScene({ view }: SceneArtProps) {
  return (
    <SceneSvg view={view}>
      <line x1="10" y1="164" x2="310" y2="164" className={styles.ink} />
      <rect x="60" y="30" width="200" height="134" rx="10" fill="var(--scene-metal-dark)" />
      <rect x="60" y="30" width="200" height="26" rx="10" fill="var(--scene-line)" />
      <circle cx="84" cy="43" r="6" fill="var(--scene-metal)" />
      <circle cx="104" cy="43" r="6" fill="var(--scene-metal)" />
      <circle cx="240" cy="43" r="4" className={styles.led} />
      <rect x="160" y="36" width="60" height="15" rx="3" fill="var(--bg-code)" />
      <text x="190" y="44" className={styles.display} style={{ fontSize: 10 }}>
        {displayText(view.text, view.busy ? "180°" : view.on ? "PRONTO" : "--:--")}
      </text>

      <rect x="82" y="68" width="156" height="80" rx="6" fill="var(--bg-code)" />
      <rect x="82" y="68" width="156" height="80" rx="6" className={styles.ovenGlow} />
      <line x1="90" y1="132" x2="230" y2="132" stroke="var(--scene-metal)" strokeWidth="2" />

      <g>
        <rect x="124" y="94" width="72" height="38" rx="5" className={styles.cakeBody} />
        <path d="M124 100 q9 8 18 0 q9 8 18 0 q9 8 18 0 q9 8 18 0 V96 H124 Z" className={styles.cakeIcing} />
        <rect x="158" y="78" width="4" height="14" fill="var(--scene-cream)" className={styles.cakeIcing} />
        <path d="M160 66 q5 6 0 12 q-5 -6 0 -12" className={styles.candleFlame} />
      </g>

      <g>
        <circle cx="140" cy="24" r="8" className={styles.smoke} />
        <circle cx="160" cy="20" r="10" className={styles.smoke} />
        <circle cx="180" cy="24" r="8" className={styles.smoke} />
      </g>
    </SceneSvg>
  );
}

/** Robô aspirador desviando da caixa até a base de recarga. */
export function RobotScene({ view }: SceneArtProps) {
  return (
    <SceneSvg view={view}>
      <rect x="14" y="40" width="292" height="122" rx="8" fill="var(--scene-sky)" />
      {[70, 120, 170, 220, 270].map((x) => (
        <line key={x} x1={x} y1="40" x2={x} y2="162" stroke="var(--scene-line)" strokeWidth="1" />
      ))}
      <line x1="14" y1="100" x2="306" y2="100" stroke="var(--scene-line)" strokeWidth="1" />

      {/* Sujeira pelo caminho */}
      <g>
        {[
          [90, 134],
          [132, 86],
          [178, 76],
          [236, 84],
          [252, 136],
        ].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="3" className={styles.dust} />
        ))}
      </g>

      {/* Caixa no meio do caminho */}
      <rect x="170" y="116" width="34" height="30" rx="3" className={styles.box} />
      <line x1="170" y1="126" x2="204" y2="126" stroke="var(--scene-soil)" strokeWidth="1.5" />

      {/* Base de recarga */}
      <rect x="282" y="112" width="18" height="40" rx="4" fill="var(--scene-metal-dark)" />
      <circle cx="291" cy="122" r="3" className={styles.led} />

      <g className={styles.robotBot}>
        <circle cx="40" cy="132" r="16" fill="var(--scene-metal)" />
        <circle cx="40" cy="132" r="10" fill="var(--scene-metal-dark)" />
        <circle cx="46" cy="126" r="3" className={styles.led} />
        <path d="M56 124 L76 116 V148 L56 140 Z" className={styles.robotBeam} />
      </g>
    </SceneSvg>
  );
}

/** Termômetro, painel e ar-condicionado. */
export function ThermostatScene({ view }: SceneArtProps) {
  return (
    <SceneSvg view={view}>
      <line x1="10" y1="164" x2="310" y2="164" className={styles.ink} />
      {/* Termômetro */}
      <rect x="36" y="22" width="22" height="122" rx="11" fill="var(--scene-line)" />
      <circle cx="47" cy="146" r="16" fill="var(--scene-line)" />
      <rect x="42" y="30" width="12" height="114" rx="6" className={styles.thermoFill} />
      <circle cx="47" cy="146" r="11" className={styles.thermoFill} style={{ transform: "none" }} />
      {[40, 64, 88, 112].map((y) => (
        <line key={y} x1="62" y1={y} x2="70" y2={y} stroke="var(--scene-metal)" strokeWidth="2" />
      ))}

      {/* Painel */}
      <g className={styles.failShake}>
        <rect x="100" y="60" width="96" height="70" rx="10" fill="var(--scene-metal-dark)" />
        <rect x="110" y="70" width="76" height="34" rx="5" fill="var(--bg-code)" />
        <text x="148" y="88" className={styles.display}>
          {displayText(view.text, view.on ? "22°C" : "--°C")}
        </text>
        <circle cx="122" cy="117" r="4" className={styles.led} />
        <rect x="134" y="113" width="44" height="8" rx="4" fill="var(--scene-line)" />
      </g>

      {/* Ar-condicionado */}
      <rect x="216" y="24" width="88" height="34" rx="8" fill="var(--scene-metal)" />
      <line x1="224" y1="50" x2="296" y2="50" stroke="var(--scene-metal-dark)" strokeWidth="3" />
      <path d="M232 62 q6 16 0 34" className={styles.air} />
      <path d="M260 62 q6 18 0 40" className={styles.air} />
      <path d="M288 62 q6 16 0 34" className={styles.air} />
      <g>
        <circle cx="244" cy="70" r="2.5" className={cx(styles.snow, styles.d2)} />
        <circle cx="274" cy="72" r="2.5" className={cx(styles.snow, styles.d5)} />
        <circle cx="258" cy="66" r="2" className={cx(styles.snow, styles.d7)} />
      </g>
    </SceneSvg>
  );
}
