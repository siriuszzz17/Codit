import type { CSSProperties, ReactNode } from "react";

import styles from "@/components/learning/scenes/scenes.module.css";

export type SceneStatus = "idle" | "running" | "fail" | "success";

/** Estado já resolvido que cada ilustração usa para escolher a animação. */
export interface SceneView {
  /** Resultado positivo: testes passaram ou o laboratório devolveu "ligado". */
  on: boolean;
  /** Todos os testes passaram (comemoração completa). */
  win: boolean;
  /** A última execução falhou. */
  fail: boolean;
  busy: boolean;
  /** Intensidade 0..1 (medidores, crescimento, nível de água). */
  level: number;
  /** Valor devolvido pela função no laboratório, quando houver. */
  text: string | null;
  /** Fração de testes aprovados na última execução (0..1). */
  progress: number;
}

export interface SceneArtProps {
  view: SceneView;
}

export { styles };

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

export function SceneSvg({
  view,
  className,
  children,
}: {
  view: SceneView;
  className?: string;
  children: ReactNode;
}) {
  return (
    <svg
      viewBox="0 0 320 180"
      aria-hidden="true"
      focusable="false"
      className={cx(
        styles.scene,
        view.on && styles.on,
        view.win && styles.win,
        view.fail && styles.fail,
        view.busy && styles.busy,
        className,
      )}
      style={{ "--level": view.level } as CSSProperties}
    >
      {children}
    </svg>
  );
}

/** Texto curto para displays das cenas (cabe em ~12 caracteres). */
export function displayText(text: string | null, fallback: string): string {
  const value = text ?? fallback;
  return value.length > 12 ? `${value.slice(0, 11)}…` : value;
}
