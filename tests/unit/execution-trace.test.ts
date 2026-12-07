import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import {
  buildJsTraceWorkerScript,
  changedVariables,
  computeLineHits,
  instrumentJavaScript,
  normalizeTracePayload,
  summarizeTraceForTutor,
  TRACE_MAX_STEPS,
  type ExecutionTrace,
} from "@/modules/learning/execution-trace";

function runTrace(code: string, expression: string): ExecutionTrace {
  const instrumented = instrumentJavaScript(code);
  if (!instrumented.ok) throw new Error(instrumented.error);
  const script = buildJsTraceWorkerScript(instrumented.code, expression, "run_test");
  let message: unknown = null;
  runInNewContext(script, {
    self: { postMessage: (data: unknown) => (message = data) },
  });
  return normalizeTracePayload(message, "javascript", expression);
}

describe("execution trace: JavaScript instrumentation", () => {
  it("keeps line numbers and records each statement with visible variables", () => {
    const code = [
      "function somar(lista) {",
      "  let total = 0;",
      "  for (const n of lista) {",
      "    total += n;",
      "  }",
      "  return total;",
      "}",
    ].join("\n");
    const instrumented = instrumentJavaScript(code);
    expect(instrumented.ok).toBe(true);
    if (!instrumented.ok) return;
    expect(instrumented.code.split("\n")).toHaveLength(7);

    const trace = runTrace(code, "somar([2, 3])");
    expect(trace.error).toBeNull();
    expect(trace.result).toBe("5");
    expect(trace.steps.map((s) => s.line)).toEqual([2, 3, 4, 4, 6]);
    const lastLoop = trace.steps[3]!;
    expect(lastLoop.stack).toEqual(["global", "somar"]);
    expect(lastLoop.vars.total).toBe("2");
    expect(lastLoop.vars.lista).toBe("[2, 3]");
    expect(computeLineHits(trace).get(4)).toBe(2);
    expect(changedVariables(trace, 4).has("total")).toBe(true);
  });

  it("tracks the call stack through recursion and arrow functions", () => {
    const code = [
      "const dobro = (x) => x * 2;",
      "function fatorial(n) {",
      "  if (n <= 1) return 1;",
      "  return n * fatorial(n - 1);",
      "}",
      "const r = dobro(fatorial(3));",
    ].join("\n");
    const trace = runTrace(code, "r");
    expect(trace.result).toBe("12");
    const deepest = Math.max(...trace.steps.map((s) => s.stack.length));
    expect(deepest).toBe(4);
    expect(trace.steps.some((s) => s.stack.includes("fatorial"))).toBe(true);
  });

  it("captures console output and runtime errors with the last executed line", () => {
    const code = [
      "function f(a) {",
      "  console.log('a =', a);",
      "  return a.length;",
      "}",
    ].join("\n");
    const trace = runTrace(code, "f(null)");
    expect(trace.output).toContain("a = null");
    expect(trace.error?.message).toMatch(/TypeError/);
    expect(trace.error?.line).toBe(3);
    expect(trace.result).toBeNull();
  });

  it("stops infinite loops at the step limit", () => {
    const trace = runTrace("let i = 0;\nwhile (true) {\n  i++;\n}", "");
    expect(trace.limitReached).toBe(true);
    expect(trace.steps).toHaveLength(TRACE_MAX_STEPS);
    expect(trace.error).toBeNull();
  });

  it("instruments object methods, class methods and switch cases", () => {
    const code = [
      "class Conta {",
      "  constructor(s) { this.saldo = s; }",
      "  sacar(v) { this.saldo -= v; return this.saldo; }",
      "}",
      "const util = { tipo(n) { switch (n % 2) { case 0: return 'par'; default: return 'impar'; } } };",
      "const c = new Conta(10);",
    ].join("\n");
    const trace = runTrace(code, "[c.sacar(3), util.tipo(4)]");
    expect(trace.error).toBeNull();
    expect(trace.result).toBe('[7, "par"]');
    expect(trace.steps.some((s) => s.stack.at(-1) === "sacar")).toBe(true);
    expect(trace.steps.some((s) => s.stack.at(-1) === "tipo")).toBe(true);
  });

  it("rejects syntax errors before running", () => {
    const result = instrumentJavaScript("function f( {\n  return 1;\n}");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.line).toBeGreaterThanOrEqual(1);
  });
});

describe("execution trace: normalization and tutor summary", () => {
  it("drops malformed steps and fields outside the contract", () => {
    const trace = normalizeTracePayload(
      {
        steps: [
          { line: 2, stack: ["global", 3], vars: { a: "1", b: 2 }, outLength: 4 },
          { line: 0 },
          "x",
        ],
        output: "ok",
        result: "1",
        error: null,
        limitReached: false,
        injected: "<script>",
      },
      "python",
      "f()",
    );
    expect(trace.steps).toEqual([
      { line: 2, stack: ["global"], vars: { a: "1" }, outLength: 4 },
    ]);
    expect(trace).not.toHaveProperty("injected");
  });

  it("summarizes result, hot lines and the last steps within 1500 chars", () => {
    const trace = runTrace(
      "function soma(l) {\n  let t = 0;\n  for (const x of l) t += x;\n  return t;\n}",
      "soma([1, 2, 3])",
    );
    const summary = summarizeTraceForTutor(trace, "7");
    expect(summary).toContain("Caso: soma([1, 2, 3])");
    expect(summary).toContain("Resultado: 6 | esperado: 7");
    expect(summary).toContain("Linhas mais executadas:");
    expect(summary.length).toBeLessThanOrEqual(1500);
  });
});
