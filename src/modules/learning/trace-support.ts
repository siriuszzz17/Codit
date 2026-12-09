// Fica fora de execution-trace.ts (que traz o parser do CodeMirror) para a
// lição saber se oferece o rastreio sem carregar o parser (PERF-01).
export type TraceLanguage = "javascript" | "typescript" | "python";

export function isTraceSupported(language: string): language is TraceLanguage {
  return (
    language === "javascript" ||
    language === "typescript" ||
    language === "python"
  );
}
