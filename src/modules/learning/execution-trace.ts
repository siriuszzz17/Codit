// Execução passo a passo das lições: instrumenta o código do aluno, roda no mesmo
// isolamento dos testes (Web Worker para JS/TS, Pyodide para Python) e devolve a
// linha, a pilha de chamadas e as variáveis visíveis a cada passo.
import { javascriptLanguage } from "@codemirror/lang-javascript";

type SyntaxNode = ReturnType<typeof javascriptLanguage.parser.parse>["topNode"];

export const TRACE_MAX_STEPS = 1000;
export const TRACE_TIMEOUT_MS = 4000;
export const JS_TRACE_SOURCE = "codit-js-trace";
const MAX_NAMES_PER_SCOPE = 20;

export type TraceLanguage = "javascript" | "typescript" | "python";

export interface TraceStep {
  line: number;
  stack: string[];
  vars: Record<string, string>;
  outLength: number;
}

export interface ExecutionTrace {
  language: TraceLanguage;
  expression: string;
  steps: TraceStep[];
  output: string;
  result: string | null;
  error: { message: string; line: number | null } | null;
  limitReached: boolean;
  timedOut: boolean;
  executionMs: number;
}

export function isTraceSupported(language: string): language is TraceLanguage {
  return (
    language === "javascript" ||
    language === "typescript" ||
    language === "python"
  );
}

// ---------------------------------------------------------------------------
// Instrumentação JavaScript
// ---------------------------------------------------------------------------

const STATEMENT_NODES = new Set([
  "ExpressionStatement",
  "VariableDeclaration",
  "ReturnStatement",
  "IfStatement",
  "ForStatement",
  "WhileStatement",
  "DoStatement",
  "BreakStatement",
  "ContinueStatement",
  "ThrowStatement",
  "TryStatement",
  "SwitchStatement",
  "LabeledStatement",
]);

const STATEMENT_PARENTS = new Set(["Script", "Block", "SwitchBody"]);

const FUNCTION_NODES = new Set([
  "FunctionDeclaration",
  "FunctionExpression",
  "ArrowFunction",
  "MethodDeclaration",
]);

function isFunctionNode(node: SyntaxNode): boolean {
  if (FUNCTION_NODES.has(node.name)) return true;
  // Método abreviado em objeto literal: `{ soma(a, b) { ... } }`.
  return (
    node.name === "Property" &&
    node.getChild("ParamList") !== null &&
    node.getChild("Block") !== null
  );
}

function children(node: SyntaxNode): SyntaxNode[] {
  const list: SyntaxNode[] = [];
  for (let child = node.firstChild; child; child = child.nextSibling) {
    list.push(child);
  }
  return list;
}

function findError(node: SyntaxNode): SyntaxNode | null {
  if (node.type.isError) return node;
  for (const child of children(node)) {
    const found = findError(child);
    if (found) return found;
  }
  return null;
}

/** Nomes declarados no escopo de uma função (ou do script), sem descer em funções internas. */
function collectScopeNames(scope: SyntaxNode, source: string): string[] {
  const names: string[] = [];
  const add = (node: SyntaxNode) => {
    const name = source.slice(node.from, node.to);
    if (
      /^[A-Za-z_$][\w$]*$/.test(name) &&
      !name.startsWith("__") &&
      !names.includes(name) &&
      names.length < MAX_NAMES_PER_SCOPE
    ) {
      names.push(name);
    }
  };
  const visit = (node: SyntaxNode, isScopeRoot: boolean) => {
    for (const child of children(node)) {
      if (child.name === "VariableDefinition") {
        // O nome da própria função pertence ao escopo de fora.
        const ownName =
          isScopeRoot &&
          (node.name === "FunctionDeclaration" ||
            node.name === "FunctionExpression");
        if (!ownName) add(child);
        continue;
      }
      if (isFunctionNode(child)) {
        if (child.name === "FunctionDeclaration") {
          const fnName = child.getChild("VariableDefinition");
          if (fnName) add(fnName);
        }
        continue;
      }
      visit(child, false);
    }
  };
  visit(scope, true);
  return names;
}

function functionDisplayName(node: SyntaxNode, source: string): string {
  const text = (n: SyntaxNode | null) =>
    n ? source.slice(n.from, n.to) : null;
  if (node.name === "FunctionDeclaration" || node.name === "FunctionExpression") {
    return text(node.getChild("VariableDefinition")) ?? "anônima";
  }
  if (node.name === "MethodDeclaration" || node.name === "Property") {
    return text(node.getChild("PropertyDefinition")) ?? "método";
  }
  const parent = node.parent;
  if (parent?.name === "VariableDeclaration") {
    let prev = node.prevSibling;
    while (prev && prev.name !== "VariableDefinition") prev = prev.prevSibling;
    return text(prev) ?? "anônima";
  }
  return "anônima";
}

interface Insertion {
  pos: number;
  /** 0 = fechamento, 1 = abertura, 2 = marcador de passo. */
  priority: number;
  depth: number;
  text: string;
}

function lineStarts(source: string): number[] {
  const starts = [0];
  for (let i = 0; i < source.length; i += 1) {
    if (source.charCodeAt(i) === 10) starts.push(i + 1);
  }
  return starts;
}

function lineAt(starts: number[], pos: number): number {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if ((starts[mid] ?? Infinity) <= pos) low = mid;
    else high = mid - 1;
  }
  return low + 1;
}

function captureClosure(names: readonly string[]): string {
  const body = names
    .map((name) => `try{__o[${JSON.stringify(name)}]=${name}}catch(__e){}`)
    .join("");
  return `function(){var __o={};${body}return __o}`;
}

export type InstrumentResult =
  | { ok: true; code: string; lineCount: number }
  | { ok: false; error: string; line: number };

/**
 * Insere `__cs(linha, captura)` antes de cada comando e `__ce/__cx` em volta do corpo
 * das funções. Nenhuma inserção contém quebra de linha: as linhas do aluno se mantêm.
 */
export function instrumentJavaScript(source: string): InstrumentResult {
  const tree = javascriptLanguage.parser.parse(source);
  const starts = lineStarts(source);
  const errorNode = findError(tree.topNode);
  if (errorNode) {
    return {
      ok: false,
      error: "Erro de sintaxe: corrija o código antes de depurar.",
      line: lineAt(starts, errorNode.from),
    };
  }

  const insertions: Insertion[] = [];
  const scopeStack: string[][] = [collectScopeNames(tree.topNode, source)];

  const visibleNames = () => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (let i = scopeStack.length - 1; i >= 0; i -= 1) {
      for (const name of scopeStack[i] ?? []) {
        if (!seen.has(name)) {
          seen.add(name);
          list.push(name);
        }
      }
    }
    return list;
  };

  const walk = (node: SyntaxNode, depth: number) => {
    if (
      STATEMENT_NODES.has(node.name) &&
      node.parent &&
      STATEMENT_PARENTS.has(node.parent.name)
    ) {
      const line = lineAt(starts, node.from);
      insertions.push({
        pos: node.from,
        priority: 2,
        depth,
        text: `;__cs(${line},${captureClosure(visibleNames())});`,
      });
    }

    if (isFunctionNode(node)) {
      const name = JSON.stringify(functionDisplayName(node, source));
      scopeStack.push(collectScopeNames(node, source));
      const block = node.getChild("Block");
      if (block && source[block.to - 1] === "}") {
        insertions.push({
          pos: block.from + 1,
          priority: 1,
          depth,
          text: `__ce(${name});try{`,
        });
        insertions.push({
          pos: block.to - 1,
          priority: 0,
          depth,
          text: "}finally{__cx()}",
        });
      } else if (node.name === "ArrowFunction") {
        const body = node.lastChild;
        if (body && body.name !== "Arrow") {
          insertions.push({
            pos: body.from,
            priority: 1,
            depth,
            text: `{__ce(${name});try{return (`,
          });
          insertions.push({
            pos: body.to,
            priority: 0,
            depth,
            text: ")}finally{__cx()}}",
          });
        }
      }
      for (const child of children(node)) walk(child, depth + 1);
      scopeStack.pop();
      return;
    }

    for (const child of children(node)) walk(child, depth + 1);
  };

  for (const child of children(tree.topNode)) walk(child, 1);

  insertions.sort((a, b) => {
    if (a.pos !== b.pos) return a.pos - b.pos;
    if (a.priority !== b.priority) return a.priority - b.priority;
    // Fechamentos: o mais interno primeiro. Aberturas e passos: o mais externo primeiro.
    return a.priority === 0 ? b.depth - a.depth : a.depth - b.depth;
  });

  let output = "";
  let cursor = 0;
  for (const insertion of insertions) {
    output += source.slice(cursor, insertion.pos) + insertion.text;
    cursor = insertion.pos;
  }
  output += source.slice(cursor);

  return { ok: true, code: output, lineCount: starts.length };
}

/** Script completo do Worker: harness, código instrumentado e a expressão do caso. */
export function buildJsTraceWorkerScript(
  instrumentedCode: string,
  expression: string,
  runId: string,
): string {
  const trimmedExpression = expression.trim();
  const returnExpression = trimmedExpression
    ? `(${trimmedExpression.replace(/;+\s*$/, "")})`
    : "undefined";
  return `
var __RUN_ID=${JSON.stringify(runId)},__steps=[],__stack=["global"],__out="",__MAX=${TRACE_MAX_STEPS},__limit=false;
function __CoditLimit(){}
function __fmt(v,d){try{
if(v===undefined)return "undefined";if(v===null)return "null";var t=typeof v;
if(t==="string"){var s=JSON.stringify(v);return s.length>62?s.slice(0,58)+"…\\"":s;}
if(t==="number"||t==="boolean"||t==="bigint")return String(v);
if(t==="function")return "função "+(v.name||"anônima");
if(t==="symbol")return String(v);
if(Array.isArray(v)){if(d>1)return "[…]";var a=[];for(var i=0;i<v.length&&i<8;i++)a.push(__fmt(v[i],d+1));if(v.length>8)a.push("…+"+(v.length-8));return "["+a.join(", ")+"]";}
if(v instanceof Map){return "Map("+v.size+")";}if(v instanceof Set){return "Set("+v.size+")";}
if(t==="object"){if(d>1)return "{…}";var k=Object.keys(v),p=[];for(var j=0;j<k.length&&j<6;j++)p.push(k[j]+": "+__fmt(v[k[j]],d+1));if(k.length>6)p.push("…");return "{"+p.join(", ")+"}";}
return String(v);}catch(e){return "?";}}
function __cut(s){return s.length>140?s.slice(0,137)+"…":s;}
function __cs(line,cap){if(__steps.length>=__MAX){__limit=true;throw new __CoditLimit();}var o,vars={};try{o=cap();}catch(e){o={};}
for(var k in o){if(Object.prototype.hasOwnProperty.call(o,k)&&typeof o[k]!=="function")vars[k]=__cut(__fmt(o[k],0));}
__steps.push({line:line,stack:__stack.slice(),vars:vars,outLength:__out.length});}
function __ce(n){__stack.push(n);if(__stack.length>120)throw new RangeError("A pilha passou de 120 chamadas (recursão sem caso base?).");}
function __cx(){if(__stack.length>1)__stack.pop();}
function __log(){var parts=[];for(var i=0;i<arguments.length;i++){parts.push(typeof arguments[i]==="string"?arguments[i]:__fmt(arguments[i],0));}if(__out.length<8000)__out+=parts.join(" ")+"\\n";}
var __cc={log:__log,info:__log,warn:__log,error:__log,debug:__log};
var __result,__error=null,__errLine=null,__t0=Date.now();
try{__result=(function(){var console=__cc;
${instrumentedCode}
;return ${returnExpression};
})();}catch(e){if(!(e instanceof __CoditLimit)){__error=(e&&e.name?e.name+": ":"")+(e&&e.message?e.message:String(e));__errLine=__steps.length?__steps[__steps.length-1].line:null;}}
self.postMessage({source:${JSON.stringify(JS_TRACE_SOURCE)},runId:__RUN_ID,steps:__steps,output:__out,result:(__error||__limit)?null:__cut(__fmt(__result,0)),error:__error?{message:__error,line:__errLine}:null,limitReached:__limit,executionMs:Date.now()-__t0});
`;
}

// ---------------------------------------------------------------------------
// Normalização e execução
// ---------------------------------------------------------------------------

function createRunId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `trace_${globalThis.crypto.randomUUID()}`;
  }
  return `trace_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function emptyTrace(
  language: TraceLanguage,
  expression: string,
  overrides: Partial<ExecutionTrace>,
): ExecutionTrace {
  return {
    language,
    expression,
    steps: [],
    output: "",
    result: null,
    error: null,
    limitReached: false,
    timedOut: false,
    executionMs: 0,
    ...overrides,
  };
}

function toStringRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const record: Record<string, string> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (typeof raw === "string") record[key] = raw.slice(0, 160);
  }
  return record;
}

/** Aceita o payload do Worker (JS ou Python) e descarta qualquer campo fora do contrato. */
export function normalizeTracePayload(
  payload: unknown,
  language: TraceLanguage,
  expression: string,
): ExecutionTrace {
  const data = (payload && typeof payload === "object" ? payload : {}) as Record<
    string,
    unknown
  >;
  const rawSteps = Array.isArray(data.steps) ? data.steps : [];
  const steps: TraceStep[] = [];
  for (const raw of rawSteps.slice(0, TRACE_MAX_STEPS)) {
    if (!raw || typeof raw !== "object") continue;
    const step = raw as Record<string, unknown>;
    const line = Number(step.line);
    if (!Number.isInteger(line) || line < 1) continue;
    steps.push({
      line,
      stack: Array.isArray(step.stack)
        ? step.stack.filter((s): s is string => typeof s === "string").slice(-20)
        : [],
      vars: toStringRecord(step.vars),
      outLength: Math.max(0, Number(step.outLength) || 0),
    });
  }
  const rawError = data.error as { message?: unknown; line?: unknown } | null;
  const errorLine = Number(rawError?.line);
  return {
    language,
    expression,
    steps,
    output: typeof data.output === "string" ? data.output.slice(0, 16_000) : "",
    result: typeof data.result === "string" ? data.result : null,
    error:
      rawError && typeof rawError.message === "string"
        ? {
            message: rawError.message.slice(0, 400),
            line: Number.isInteger(errorLine) && errorLine > 0 ? errorLine : null,
          }
        : null,
    limitReached: data.limitReached === true,
    timedOut: false,
    executionMs: Math.max(0, Math.round(Number(data.executionMs) || 0)),
  };
}

function runJavaScriptTraceInWorker(
  instrumentedCode: string,
  expression: string,
  language: TraceLanguage,
  timeoutMs: number,
): Promise<ExecutionTrace> {
  const runId = createRunId();
  return new Promise((resolve) => {
    const script = buildJsTraceWorkerScript(instrumentedCode, expression, runId);
    const url = URL.createObjectURL(
      new Blob([script], { type: "application/javascript" }),
    );
    const worker = new Worker(url);
    let settled = false;
    const finish = (trace: ExecutionTrace) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve(trace);
    };
    const timer = setTimeout(
      () =>
        finish(
          emptyTrace(language, expression, {
            timedOut: true,
            executionMs: timeoutMs,
            error: {
              message: `Tempo limite de ${Math.round(timeoutMs / 1000)}s excedido. Procure um laço que nunca termina.`,
              line: null,
            },
          }),
        ),
      timeoutMs,
    );
    worker.onmessage = (event: MessageEvent) => {
      const data = event.data as { source?: unknown; runId?: unknown } | null;
      if (!data || data.source !== JS_TRACE_SOURCE || data.runId !== runId) return;
      finish(normalizeTracePayload(data, language, expression));
    };
    worker.onerror = (event: ErrorEvent) => {
      event.preventDefault();
      finish(
        emptyTrace(language, expression, {
          error: {
            message: event.message || "Erro ao executar o código.",
            line: null,
          },
        }),
      );
    };
  });
}

/** Roda a lição passo a passo para um caso de teste (expressão) específico. */
export async function runExecutionTrace(
  rawLanguage: string,
  code: string,
  expression: string,
  timeoutMs: number = TRACE_TIMEOUT_MS,
): Promise<ExecutionTrace> {
  const language = (
    isTraceSupported(rawLanguage) ? rawLanguage : "javascript"
  ) as TraceLanguage;

  if (typeof window === "undefined" || typeof Worker === "undefined") {
    return emptyTrace(language, expression, {
      error: { message: "Execução passo a passo indisponível aqui.", line: null },
    });
  }

  if (language === "python") {
    const { runPythonTrace } = await import("@/modules/sandbox/pyodide-runner");
    const raw = await runPythonTrace(code, expression);
    if (raw.timedOut || raw.failure) {
      return emptyTrace(language, expression, {
        timedOut: raw.timedOut,
        executionMs: raw.executionMs,
        error: { message: raw.failure ?? "Falha ao executar Python.", line: null },
      });
    }
    return normalizeTracePayload(raw.payload, language, expression);
  }

  let source = code;
  if (language === "typescript") {
    const { transpileTypeScript } = await import(
      "@/modules/sandbox/typescript-runner"
    );
    const transpiled = await transpileTypeScript(code);
    if (!transpiled.ok) {
      return emptyTrace(language, expression, {
        error: { message: transpiled.error, line: transpiled.line ?? null },
      });
    }
    source = transpiled.code;
  }

  const instrumented = instrumentJavaScript(source);
  if (!instrumented.ok) {
    return emptyTrace(language, expression, {
      error: { message: instrumented.error, line: instrumented.line },
    });
  }
  return runJavaScriptTraceInWorker(
    instrumented.code,
    expression,
    language,
    timeoutMs,
  );
}

// ---------------------------------------------------------------------------
// Análise do trace
// ---------------------------------------------------------------------------

/** Quantas vezes cada linha foi executada. */
export function computeLineHits(trace: ExecutionTrace): Map<number, number> {
  const hits = new Map<number, number>();
  for (const step of trace.steps) {
    hits.set(step.line, (hits.get(step.line) ?? 0) + 1);
  }
  return hits;
}

/** Variáveis que mudaram (ou surgiram) no passo `index` em relação ao anterior. */
export function changedVariables(
  trace: ExecutionTrace,
  index: number,
): Set<string> {
  const current = trace.steps[index];
  const previous = index > 0 ? trace.steps[index - 1] : null;
  const changed = new Set<string>();
  if (!current) return changed;
  for (const [name, value] of Object.entries(current.vars)) {
    if (!previous || previous.vars[name] !== value) changed.add(name);
  }
  return changed;
}

function formatStep(step: TraceStep): string {
  const where = step.stack.length > 1 ? step.stack[step.stack.length - 1] : "global";
  const vars = Object.entries(step.vars)
    .slice(0, 6)
    .map(([name, value]) => `${name}=${value}`)
    .join(", ");
  return `L${step.line} [${where}] ${vars}`.trim();
}

/**
 * Resumo compacto (até ~1.500 caracteres) para o Octopy: resultado, erro, linhas mais
 * executadas e os últimos passos antes do fim.
 */
export function summarizeTraceForTutor(
  trace: ExecutionTrace,
  expected?: string,
): string {
  const lines: string[] = [`Caso: ${trace.expression || "(execução do arquivo)"}`];
  if (trace.error) {
    lines.push(
      `Erro: ${trace.error.message}${trace.error.line ? ` (linha ${trace.error.line})` : ""}`,
    );
  } else if (trace.timedOut) {
    lines.push("Tempo limite excedido.");
  } else {
    lines.push(
      `Resultado: ${trace.result ?? "-"}${expected ? ` | esperado: ${expected}` : ""}`,
    );
  }
  if (trace.limitReached) {
    lines.push(`Parou no limite de ${TRACE_MAX_STEPS} passos (laço longo ou infinito).`);
  }
  lines.push(`Passos: ${trace.steps.length}`);

  const hot = [...computeLineHits(trace).entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([line, count]) => `L${line}×${count}`)
    .join(", ");
  if (hot) lines.push(`Linhas mais executadas: ${hot}`);

  const tail = trace.steps.slice(-6).map(formatStep);
  if (tail.length > 0) {
    lines.push("Últimos passos:");
    lines.push(...tail);
  }

  const summary = lines.join("\n");
  return summary.length > 1500 ? `${summary.slice(0, 1497)}…` : summary;
}
