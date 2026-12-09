import {
  cx,
  displayText,
  SceneSvg,
  styles,
  type SceneArtProps,
  type SceneView,
} from "@/components/learning/scenes/scene-base";

/** Vaso que cresce com os testes aprovados, floresce ou murcha. */
export function PlantScene({ view }: SceneArtProps) {
  return (
    <SceneSvg view={view}>
      <line x1="10" y1="166" x2="310" y2="166" className={styles.ink} />
      <g className={styles.plantSun}>
        <circle cx="276" cy="36" r="16" />
        {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
          <rect key={angle} x="274" y="8" width="4" height="9" rx="2" transform={`rotate(${angle} 276 36)`} />
        ))}
      </g>

      {/* Regador */}
      <g className={styles.plantCan}>
        <path d="M40 46 h40 v30 a6 6 0 0 1 -6 6 h-28 a6 6 0 0 1 -6 -6 Z" fill="var(--scene-water-deep)" />
        <path d="M80 54 L108 42 L110 48 L82 62 Z" fill="var(--scene-water-deep)" />
        <path d="M46 46 q14 -16 28 0" fill="none" stroke="var(--scene-water-deep)" strokeWidth="4" />
      </g>
      <g>
        <circle cx="112" cy="60" r="2.5" className={styles.plantDrop} />
        <circle cx="118" cy="56" r="2.5" className={cx(styles.plantDrop, styles.d3)} />
        <circle cx="114" cy="66" r="2.5" className={cx(styles.plantDrop, styles.d6)} />
      </g>

      <g className={styles.plantBody}>
        <path d="M160 128 C160 104 158 86 160 54" className={styles.plantStem} />
        <g className={styles.plantLeaf}>
          <ellipse cx="146" cy="100" rx="14" ry="7" transform="rotate(-30 146 100)" />
        </g>
        <g className={styles.plantLeaf}>
          <ellipse cx="174" cy="88" rx="14" ry="7" transform="rotate(28 174 88)" />
        </g>
        <g className={styles.plantLeaf}>
          <ellipse cx="148" cy="72" rx="11" ry="5.5" transform="rotate(-24 148 72)" />
        </g>
        <g className={styles.plantFlower}>
          {[0, 72, 144, 216, 288].map((angle) => (
            <ellipse key={angle} cx="160" cy="42" rx="6" ry="10" fill="var(--scene-pink)" transform={`rotate(${angle} 160 52)`} />
          ))}
          <circle cx="160" cy="52" r="6" fill="var(--scene-light)" />
        </g>
      </g>

      <path d="M130 128 H190 L182 164 H138 Z" fill="var(--scene-wood)" />
      <rect x="126" y="122" width="68" height="10" rx="3" fill="var(--scene-wood)" />
      <ellipse cx="160" cy="124" rx="28" ry="3" fill="var(--scene-soil)" />
    </SceneSvg>
  );
}

/** Aquário com nível de água, peixe e bolhas. */
export function AquariumScene({ view }: SceneArtProps) {
  return (
    <SceneSvg view={view}>
      <line x1="10" y1="168" x2="310" y2="168" className={styles.ink} />
      <rect x="60" y="28" width="200" height="132" rx="8" fill="var(--scene-sky)" />
      <rect x="64" y="32" width="192" height="124" rx="6" className={styles.water} />
      <path d="M100 156 q-8 -20 0 -40 q8 -20 0 -40" className={styles.seaweed} />
      <path d="M226 156 q8 -18 0 -34 q-8 -16 0 -30" className={styles.seaweed} />
      <ellipse cx="160" cy="154" rx="70" ry="5" fill="var(--scene-cream)" opacity="0.5" />

      <g className={styles.fish}>
        <path d="M100 110 q20 -16 40 0 q-20 16 -40 0 Z" />
        <path d="M100 110 l-12 -9 v18 Z" />
        <circle cx="130" cy="107" r="2" fill="var(--bg-code)" />
      </g>
      <g>
        <circle cx="150" cy="120" r="3" className={styles.bubble} />
        <circle cx="158" cy="126" r="2" className={styles.bubble} />
        <circle cx="146" cy="130" r="2.5" className={styles.bubble} />
      </g>
      <rect x="60" y="28" width="200" height="132" rx="8" fill="none" stroke="var(--scene-metal)" strokeWidth="3" />
      <rect x="236" y="38" width="16" height="12" rx="2" fill="var(--bg-code)" />
      <circle cx="244" cy="44" r="3" className={styles.led} />
      {view.text !== null ? (
        <text x="160" y="46" className={styles.display}>
          {displayText(view.text, "")}
        </text>
      ) : null}
    </SceneSvg>
  );
}

type Sky = "sun" | "cloud" | "rain" | "snow" | "storm";

export function resolveSky(view: SceneView): Sky {
  const text = (view.text ?? "").toLowerCase();
  if (/tempest|storm|raio/.test(text)) return "storm";
  if (/chuv|rain|guarda/.test(text)) return "rain";
  if (/neve|snow|frio|casaco/.test(text)) return "snow";
  if (/nubl|nuve|cloud|nada/.test(text)) return "cloud";
  if (/sol|sun|limpo|praia|calor/.test(text)) return "sun";
  if (view.fail) return "storm";
  if (view.on) return "sun";
  return "cloud";
}

/** Céu que muda conforme a previsão devolvida pela função. */
export function WeatherScene({ view }: SceneArtProps) {
  const sky = resolveSky(view);
  const skyClass = {
    sun: styles.skySun,
    cloud: styles.skyCloud,
    rain: styles.skyRain,
    snow: styles.skySnow,
    storm: styles.skyStorm,
  }[sky];
  return (
    <SceneSvg view={view} className={skyClass}>
      <rect x="0" y="0" width="320" height="180" rx="8" fill="var(--scene-sky)" />
      <g>
        <path d="M30 170 a130 130 0 0 1 260 0" className={styles.rainbow} stroke="var(--scene-red)" />
        <path d="M40 170 a120 120 0 0 1 240 0" className={styles.rainbow} stroke="var(--scene-light)" />
        <path d="M50 170 a110 110 0 0 1 220 0" className={styles.rainbow} stroke="var(--scene-leaf)" />
        <path d="M60 170 a100 100 0 0 1 200 0" className={styles.rainbow} stroke="var(--scene-water)" />
      </g>
      <g className={styles.sun}>
        <circle cx="96" cy="64" r="24" />
        {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
          <rect key={angle} x="93" y="24" width="6" height="12" rx="3" transform={`rotate(${angle} 96 64)`} />
        ))}
      </g>
      <g className={styles.cloud}>
        <ellipse cx="196" cy="62" rx="44" ry="20" />
        <circle cx="176" cy="52" r="20" />
        <circle cx="208" cy="44" r="24" />
      </g>
      <g className={cx(styles.cloud, styles.d4)}>
        <ellipse cx="96" cy="90" rx="32" ry="13" />
        <circle cx="86" cy="82" r="14" />
      </g>
      <path d="M204 80 l-14 26 h12 l-8 24 l22 -32 h-12 l10 -18 Z" className={styles.bolt} />
      <g>
        {[168, 184, 200, 216, 232, 80, 96, 112].map((x, index) => (
          <line
            key={`r-${x}`}
            x1={x}
            y1={index < 5 ? 88 : 106}
            x2={x - 4}
            y2={index < 5 ? 98 : 116}
            className={cx(styles.rain, styles[`d${(index % 8) + 1}` as keyof typeof styles])}
          />
        ))}
      </g>
      <g>
        {[170, 192, 214, 236, 86, 108].map((x, index) => (
          <circle key={`s-${x}`} cx={x} cy={index < 4 ? 92 : 108} r="3" className={cx(styles.flake, styles[`d${(index % 8) + 1}` as keyof typeof styles])} />
        ))}
      </g>
      <rect x="0" y="150" width="320" height="30" fill="var(--scene-leaf-deep)" opacity="0.6" />
      <text x="262" y="164" className={styles.display} style={{ fontSize: 11 }}>
        {view.text !== null ? displayText(view.text, "") : ""}
      </text>
    </SceneSvg>
  );
}

/** Monitor cardíaco com ECG e frequência. */
export function HeartScene({ view }: SceneArtProps) {
  return (
    <SceneSvg view={view}>
      <rect x="20" y="20" width="280" height="130" rx="12" fill="var(--scene-metal-dark)" />
      <rect x="32" y="32" width="196" height="106" rx="6" fill="var(--bg-code)" />
      {[52, 72, 92, 112].map((y) => (
        <line key={y} x1="32" y1={y} x2="228" y2={y} stroke="var(--scene-line)" strokeWidth="0.8" />
      ))}
      <path
        d="M36 90 H70 l6 -8 l6 8 h8 l6 -44 l8 70 l6 -26 h22 l6 -8 l6 8 h8 l6 -44 l8 70 l6 -26 H226"
        className={styles.ecg}
      />
      <line x1="36" y1="92" x2="226" y2="92" className={styles.flat} />
      <path
        d="M264 70 c-8 -14 -28 -8 -24 8 c3 10 16 18 24 26 c8 -8 21 -16 24 -26 c4 -16 -16 -22 -24 -8 Z"
        className={styles.heartShape}
      />
      <text x="264" y="122" className={styles.display}>
        {displayText(view.text, view.fail ? "0" : view.on ? "72" : "--")}
      </text>
      <text x="264" y="138" className={styles.label} textAnchor="middle">
        bpm
      </text>
      <rect x="120" y="150" width="80" height="14" fill="var(--scene-metal-dark)" />
      <rect x="96" y="162" width="128" height="6" rx="3" fill="var(--scene-metal)" />
    </SceneSvg>
  );
}

/** Foguete com medidor de combustível. */
export function RocketScene({ view }: SceneArtProps) {
  return (
    <SceneSvg view={view}>
      <rect x="0" y="0" width="320" height="180" rx="8" fill="var(--scene-sky)" />
      {[
        [30, 30],
        [80, 60],
        [250, 24],
        [290, 80],
        [210, 50],
        [120, 20],
        [60, 110],
      ].map(([x, y], index) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" className={cx(styles.star, styles[`d${(index % 8) + 1}` as keyof typeof styles])} />
      ))}

      {/* Combustível */}
      <rect x="26" y="70" width="18" height="84" rx="4" fill="var(--scene-line)" />
      <rect x="29" y="73" width="12" height="78" rx="3" className={styles.gaugeFill} />
      <text x="35" y="166" className={styles.label} textAnchor="middle">
        {displayText(view.text, "")}
      </text>

      <rect x="110" y="156" width="100" height="10" rx="2" fill="var(--scene-metal-dark)" />
      <rect x="196" y="96" width="6" height="60" fill="var(--scene-metal-dark)" />
      <g>
        <circle cx="140" cy="152" r="12" className={styles.rocketSmoke} />
        <circle cx="180" cy="152" r="12" className={cx(styles.rocketSmoke, styles.d2)} />
      </g>

      <g className={styles.rocketShip}>
        <path d="M150 140 q-2 22 10 34 q12 -12 10 -34 Z" className={styles.rocketFlame} />
        <path d="M160 46 c16 14 20 40 18 94 h-36 c-2 -54 2 -80 18 -94 Z" fill="var(--scene-cream)" />
        <path d="M160 46 c8 7 13 16 15 26 h-30 c2 -10 7 -19 15 -26 Z" fill="var(--scene-red)" />
        <circle cx="160" cy="92" r="9" fill="var(--scene-water-deep)" stroke="var(--scene-metal)" strokeWidth="3" />
        <path d="M142 112 l-14 26 h14 Z" fill="var(--scene-red)" />
        <path d="M178 112 l14 26 h-14 Z" fill="var(--scene-red)" />
      </g>
    </SceneSvg>
  );
}

/** Cofre com display de senha. */
export function VaultScene({ view }: SceneArtProps) {
  return (
    <SceneSvg view={view}>
      <line x1="10" y1="166" x2="310" y2="166" className={styles.ink} />
      <rect x="80" y="18" width="160" height="140" rx="10" fill="var(--scene-metal-dark)" />
      <rect x="92" y="30" width="136" height="116" rx="6" fill="var(--bg-code)" />
      <g>
        <rect x="112" y="98" width="40" height="16" rx="2" className={styles.vaultGold} />
        <rect x="160" y="98" width="40" height="16" rx="2" className={styles.vaultGold} />
        <rect x="136" y="80" width="40" height="16" rx="2" className={styles.vaultGold} />
      </g>
      <g className={styles.vaultDoor}>
        <rect x="92" y="30" width="136" height="116" rx="6" fill="var(--scene-metal)" />
        <rect x="100" y="38" width="120" height="100" rx="5" fill="none" stroke="var(--scene-metal-dark)" strokeWidth="2" />
        <rect x="112" y="46" width="96" height="22" rx="3" fill="var(--bg-code)" />
        <text x="160" y="58" className={styles.display} style={{ fontSize: 12 }}>
          {displayText(view.text, view.on ? "ABERTO" : "• • • •")}
        </text>
        <g className={styles.vaultDial}>
          <circle cx="160" cy="104" r="22" fill="var(--scene-metal-dark)" />
          <circle cx="160" cy="104" r="16" fill="var(--scene-metal)" />
          <rect x="158" y="84" width="4" height="10" rx="2" fill="var(--scene-red)" />
          <line x1="144" y1="104" x2="176" y2="104" stroke="var(--scene-metal-dark)" strokeWidth="3" />
        </g>
        <circle cx="210" cy="130" r="4" className={styles.led} />
      </g>
      <rect x="92" y="158" width="20" height="8" fill="var(--scene-metal-dark)" />
      <rect x="208" y="158" width="20" height="8" fill="var(--scene-metal-dark)" />
    </SceneSvg>
  );
}

/** Equalizador e notas musicais. */
export function MusicScene({ view }: SceneArtProps) {
  const bars = [0.6, 0.9, 0.5, 1, 0.7, 0.85, 0.45, 0.95, 0.65];
  return (
    <SceneSvg view={view}>
      <rect x="10" y="14" width="300" height="152" rx="12" fill="var(--scene-sky)" />
      <g className={styles.speaker}>
        <circle cx="50" cy="96" r="28" fill="var(--scene-metal-dark)" />
        <circle cx="50" cy="96" r="14" fill="var(--scene-line)" />
      </g>
      <g className={styles.speaker}>
        <circle cx="270" cy="96" r="28" fill="var(--scene-metal-dark)" />
        <circle cx="270" cy="96" r="14" fill="var(--scene-line)" />
      </g>
      {bars.map((height, index) => (
        <rect
          key={index}
          x={98 + index * 14}
          y={150 - height * 90}
          width="10"
          height={height * 90}
          rx="3"
          className={cx(styles.eqBar, styles[`d${(index % 8) + 1}` as keyof typeof styles])}
        />
      ))}
      <g>
        <text x="110" y="48" className={styles.note}>♪</text>
        <text x="160" y="40" className={styles.note}>♫</text>
        <text x="200" y="52" className={styles.note}>♪</text>
      </g>
      <text x="160" y="28" className={styles.display} style={{ fontSize: 12 }}>
        {view.text !== null ? displayText(view.text, "") : ""}
      </text>
    </SceneSvg>
  );
}
