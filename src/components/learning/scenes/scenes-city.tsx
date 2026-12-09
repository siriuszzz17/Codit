import {
  cx,
  displayText,
  SceneSvg,
  styles,
  type SceneArtProps,
  type SceneView,
} from "@/components/learning/scenes/scene-base";

type TrafficLight = "red" | "yellow" | "green";

/** Lê "verde", "amarelo" ou "vermelho" do valor devolvido; senão usa o estado da execução. */
export function resolveTrafficLight(view: SceneView): TrafficLight {
  const text = (view.text ?? "").toLowerCase();
  if (/verde|green|siga|livre/.test(text)) return "green";
  if (/amarel|yellow|aten/.test(text)) return "yellow";
  if (/vermel|red|pare/.test(text)) return "red";
  if (view.busy) return "yellow";
  return view.on ? "green" : "red";
}

/** Semáforo e carro que atravessa (ou freia na faixa). */
export function TrafficScene({ view }: SceneArtProps) {
  const light = resolveTrafficLight(view);
  const stopped = light === "red" && (view.fail || view.text !== null);
  return (
    <SceneSvg
      view={view}
      className={cx(light === "green" && !view.busy && styles.carGo, stopped && styles.carStop)}
    >
      <rect x="0" y="112" width="320" height="48" fill="var(--scene-line)" />
      <line x1="0" y1="136" x2="320" y2="136" className={styles.roadDash} />
      {[0, 1, 2, 3, 4].map((i) => (
        <rect key={i} x={198} y={114 + i * 9} width="30" height="5" fill="var(--scene-cream)" opacity="0.7" />
      ))}

      {/* Semáforo */}
      <rect x="262" y="70" width="6" height="42" fill="var(--scene-metal-dark)" />
      <rect x="248" y="8" width="34" height="70" rx="8" fill="var(--scene-metal-dark)" />
      <circle cx="265" cy="22" r="8" fill="var(--scene-red)" style={{ color: "var(--scene-red)" }} className={cx(styles.trafficLamp, light === "red" && styles.lit)} />
      <circle cx="265" cy="43" r="8" fill="var(--scene-light)" style={{ color: "var(--scene-light)" }} className={cx(styles.trafficLamp, light === "yellow" && styles.lit)} />
      <circle cx="265" cy="64" r="8" fill="var(--scene-green)" style={{ color: "var(--scene-green)" }} className={cx(styles.trafficLamp, light === "green" && styles.lit)} />

      {/* Carro */}
      <g className={styles.trafficCar}>
        <path d="M20 120 h70 a6 6 0 0 1 6 6 v10 h-82 v-10 a6 6 0 0 1 6 -6 Z" fill="var(--scene-water)" />
        <path d="M34 120 l10 -14 h30 l10 14 Z" fill="var(--scene-water-deep)" />
        <rect x="48" y="109" width="12" height="9" rx="1" fill="var(--scene-sky)" />
        <rect x="64" y="109" width="12" height="9" rx="1" fill="var(--scene-sky)" />
        <circle cx="36" cy="137" r="7" fill="var(--bg-code)" stroke="var(--scene-metal)" strokeWidth="2" />
        <circle cx="78" cy="137" r="7" fill="var(--bg-code)" stroke="var(--scene-metal)" strokeWidth="2" />
        <rect x="90" y="124" width="6" height="4" rx="1" fill="var(--scene-glow)" />
      </g>
    </SceneSvg>
  );
}

/** Ponte que ganha uma tábua a cada teste aprovado. */
export function BridgeScene({ view }: SceneArtProps) {
  const planks = 6;
  const placed = view.on ? planks : Math.round(view.progress * planks);
  return (
    <SceneSvg view={view}>
      <rect x="0" y="0" width="320" height="180" fill="var(--scene-sky)" opacity="0.5" />
      <path d="M0 110 H92 V180 H0 Z" fill="var(--scene-soil)" />
      <path d="M0 106 H92 V114 H0 Z" fill="var(--scene-leaf-deep)" />
      <path d="M228 110 H320 V180 H228 Z" fill="var(--scene-soil)" />
      <path d="M228 106 H320 V114 H228 Z" fill="var(--scene-leaf-deep)" />
      <rect x="92" y="150" width="136" height="30" fill="var(--scene-water-deep)" />
      <path d="M96 158 q8 -6 16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0" className={styles.wave} />
      <path d="M100 170 q8 -6 16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0" className={styles.wave} />

      {Array.from({ length: planks }, (_, i) => (
        <rect
          key={i}
          x={92 + i * 22.6 + 1}
          y="106"
          width="20.6"
          height="8"
          rx="1.5"
          className={cx(
            styles.plank,
            i < placed && styles.placed,
            view.fail && i === placed && styles.falling,
          )}
        />
      ))}

      <g className={styles.bridgeCar}>
        <g className={styles.failShake}>
          <path d="M22 88 h50 a5 5 0 0 1 5 5 v9 h-60 v-9 a5 5 0 0 1 5 -5 Z" fill="var(--scene-fire)" />
          <path d="M32 88 l8 -11 h20 l8 11 Z" fill="var(--scene-wood)" />
          <circle cx="32" cy="103" r="5.5" fill="var(--bg-code)" stroke="var(--scene-metal)" strokeWidth="2" />
          <circle cx="66" cy="103" r="5.5" fill="var(--bg-code)" stroke="var(--scene-metal)" strokeWidth="2" />
        </g>
      </g>
    </SceneSvg>
  );
}

/** Caixa registradora com display e gaveta de troco. */
export function RegisterScene({ view }: SceneArtProps) {
  return (
    <SceneSvg view={view}>
      <line x1="10" y1="164" x2="310" y2="164" className={styles.ink} />
      <g className={styles.failShake}>
        <rect x="112" y="20" width="110" height="36" rx="6" fill="var(--scene-metal-dark)" />
        <rect x="120" y="27" width="94" height="22" rx="3" fill="var(--bg-code)" />
        <text x="167" y="39" className={styles.display}>
          {displayText(view.text, view.fail ? "ERRO" : view.on ? "PAGO" : "R$ 0,00")}
        </text>
        <rect x="160" y="56" width="14" height="12" fill="var(--scene-metal-dark)" />
        <path d="M84 68 H250 L264 130 H70 Z" fill="var(--scene-metal)" />
        {[0, 1, 2].map((row) =>
          [0, 1, 2, 3, 4].map((col) => (
            <rect
              key={`${row}-${col}`}
              x={108 + col * 24}
              y={78 + row * 16}
              width="18"
              height="11"
              rx="2"
              fill={row === 2 && col === 4 ? "var(--scene-green)" : "var(--scene-metal-dark)"}
            />
          )),
        )}
        <circle cx="232" cy="84" r="4" className={styles.led} />
      </g>
      <g className={styles.registerDrawer}>
        <rect x="70" y="130" width="194" height="26" rx="4" fill="var(--scene-metal-dark)" />
        <rect x="150" y="140" width="34" height="5" rx="2" fill="var(--scene-metal)" />
      </g>
      <g>
        <circle cx="110" cy="126" r="7" className={styles.coin} />
        <circle cx="140" cy="122" r="7" className={cx(styles.coin, styles.d2)} />
        <circle cx="196" cy="124" r="7" className={cx(styles.coin, styles.d3)} />
        <circle cx="226" cy="126" r="7" className={cx(styles.coin, styles.d5)} />
      </g>
      <rect x="30" y="118" width="26" height="40" rx="3" fill="var(--scene-cream)" opacity="0.85" />
      <line x1="36" y1="128" x2="50" y2="128" stroke="var(--scene-metal-dark)" strokeWidth="2" />
      <line x1="36" y1="136" x2="50" y2="136" stroke="var(--scene-metal-dark)" strokeWidth="2" />
      <line x1="36" y1="144" x2="46" y2="144" stroke="var(--scene-metal-dark)" strokeWidth="2" />
    </SceneSvg>
  );
}

/** Esteira de pacotes separando para o cesto certo. */
export function ConveyorScene({ view }: SceneArtProps) {
  return (
    <SceneSvg view={view}>
      <line x1="10" y1="168" x2="310" y2="168" className={styles.ink} />
      <rect x="16" y="104" width="220" height="16" rx="8" fill="var(--scene-metal-dark)" />
      <line x1="24" y1="104" x2="228" y2="104" className={styles.belt} />
      {[28, 70, 112, 154, 196, 224].map((x) => (
        <circle key={x} cx={x} cy="112" r="5" fill="var(--scene-metal)" />
      ))}
      <rect x="34" y="120" width="8" height="48" fill="var(--scene-metal-dark)" />
      <rect x="210" y="120" width="8" height="48" fill="var(--scene-metal-dark)" />

      {/* Cesto */}
      <path d="M246 124 H306 L298 166 H254 Z" fill="var(--scene-leaf-deep)" />
      <circle cx="276" cy="112" r="5" className={styles.led} />

      <g className={styles.boxGroup}>
        <rect x="30" y="80" width="26" height="24" rx="2" className={styles.box} />
        <line x1="30" y1="90" x2="56" y2="90" stroke="var(--scene-soil)" strokeWidth="1.5" />
      </g>
      <g className={cx(styles.boxGroup, styles.d3)}>
        <rect x="80" y="84" width="22" height="20" rx="2" className={styles.box} />
      </g>
      <g className={cx(styles.boxGroup, styles.boxDrop, styles.d6)}>
        <rect x="124" y="78" width="28" height="26" rx="2" className={styles.box} />
        <line x1="124" y1="88" x2="152" y2="88" stroke="var(--scene-soil)" strokeWidth="1.5" />
      </g>
      <text x="276" y="150" className={styles.display} style={{ fontSize: 11 }}>
        {view.text !== null ? displayText(view.text, "") : ""}
      </text>
    </SceneSvg>
  );
}
