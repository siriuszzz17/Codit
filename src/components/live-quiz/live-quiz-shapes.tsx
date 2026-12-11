/**
 * Alternativas do quiz: cada uma tem forma, letra e cor próprias, então dá para
 * distinguir sem depender de cor (daltonismo, projetor desbotado, tema claro).
 */
export const LIVE_QUIZ_OPTION_STYLES = [
  { shape: "triangle", letter: "A", color: "var(--status-error)" },
  { shape: "diamond", letter: "B", color: "var(--status-voice)" },
  { shape: "circle", letter: "C", color: "var(--status-warning)" },
  { shape: "square", letter: "D", color: "var(--status-success)" },
  { shape: "star", letter: "E", color: "var(--accent-primary)" },
] as const;

function styleAt(index: number) {
  return LIVE_QUIZ_OPTION_STYLES[index % LIVE_QUIZ_OPTION_STYLES.length] ?? LIVE_QUIZ_OPTION_STYLES[0];
}

export type LiveQuizShape = (typeof LIVE_QUIZ_OPTION_STYLES)[number]["shape"];

export function LiveQuizShapeIcon({
  index,
  size = 28,
  className = "",
}: {
  index: number;
  size?: number;
  className?: string;
}) {
  const style = styleAt(index);
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={`shrink-0 ${className}`.trim()}
      style={{ color: style.color }}
    >
      {style.shape === "triangle" ? (
        <path d="M12 3 22 20H2Z" fill="currentColor" />
      ) : style.shape === "diamond" ? (
        <path d="M12 2 22 12 12 22 2 12Z" fill="currentColor" />
      ) : style.shape === "circle" ? (
        <circle cx="12" cy="12" r="9.5" fill="currentColor" />
      ) : style.shape === "square" ? (
        <rect x="3" y="3" width="18" height="18" rx="2" fill="currentColor" />
      ) : (
        <path
          d="M12 2.5 14.9 8.6 21.5 9.3 16.6 13.8 18 20.3 12 17 6 20.3 7.4 13.8 2.5 9.3 9.1 8.6Z"
          fill="currentColor"
        />
      )}
    </svg>
  );
}

/** Rótulo acessível da alternativa: "A, triângulo". */
export function optionShapeKey(index: number): `liveQuiz.shape.${LiveQuizShape}` {
  const style = styleAt(index);
  return `liveQuiz.shape.${style.shape}`;
}

export function optionLetter(index: number): string {
  return styleAt(index).letter;
}
