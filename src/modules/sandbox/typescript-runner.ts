export const TS_TRANSPILE_MAX_SOURCE_BYTES = 128 * 1024;

export interface TranspileResult {
  ok: true;
  code: string;
}

export interface TranspileFailure {
  ok: false;
  error: string;
  line?: number;
  column?: number;
}

export type TypeScriptTranspileOutput = TranspileResult | TranspileFailure;

interface SucraseErrorShape {
  message?: string;
  loc?: {
    line?: number;
    column?: number;
  };
}

function formatTranspileError(err: unknown, languageLabel: string): TranspileFailure {
  const shape = err as SucraseErrorShape | null;
  const rawMessage =
    shape && typeof shape.message === "string" && shape.message.trim()
      ? shape.message.trim()
      : `Erro de sintaxe ao transpilar ${languageLabel}.`;
  const line =
    typeof shape?.loc?.line === "number" && Number.isFinite(shape.loc.line)
      ? shape.loc.line
      : undefined;
  const column =
    typeof shape?.loc?.column === "number" && Number.isFinite(shape.loc.column)
      ? shape.loc.column
      : undefined;

  return {
    ok: false,
    error: rawMessage,
    ...(line !== undefined ? { line } : {}),
    ...(column !== undefined ? { column } : {}),
  };
}

function checkSourceSize(sourceCode: string): TranspileFailure | null {
  const size =
    typeof TextEncoder !== "undefined"
      ? new TextEncoder().encode(sourceCode).byteLength
      : sourceCode.length;
  if (size > TS_TRANSPILE_MAX_SOURCE_BYTES) {
    return {
      ok: false,
      error: `Código excede o limite de ${Math.round(TS_TRANSPILE_MAX_SOURCE_BYTES / 1024)} KB para transpilação no navegador.`,
    };
  }
  return null;
}

/**
 * Transpila TypeScript puro para JavaScript sob demanda usando Sucrase (import() dinâmico).
 */
export async function transpileTypeScript(
  sourceCode: string,
): Promise<TypeScriptTranspileOutput> {
  const sizeErr = checkSourceSize(sourceCode);
  if (sizeErr) return sizeErr;

  try {
    const { transform } = await import("sucrase");
    const result = transform(sourceCode, {
      transforms: ["typescript"],
      disableESTransforms: true,
    });
    return { ok: true, code: result.code };
  } catch (err) {
    return formatTranspileError(err, "TypeScript");
  }
}

/**
 * Remove imports de React e captura o componente exportado para execução no mini-runtime JSX isolado.
 */
function prepareReactSourceForSandbox(sourceCode: string): {
  rewrittenSource: string;
  exportedComponentName: string | null;
} {
  let exportedComponentName: string | null = null;

  const lines = sourceCode.split(/\r?\n/);
  const outputLines: string[] = [];

  for (const line of lines) {
    // Substitui `import ... from "react"` por bindings do runtime global __CoditReact
    const reactImportMatch = line.match(
      /^\s*import\s+(.+?)\s+from\s+["']react["']\s*;?\s*$/,
    );
    if (reactImportMatch && reactImportMatch[1]) {
      const specifiers = reactImportMatch[1].trim();
      const namedMatch = specifiers.match(/\{([^}]+)\}/);
      if (namedMatch && namedMatch[1]) {
        const cleaned = namedMatch[1]
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean)
          .map((item) => item.replace(/\s+as\s+/, ": "))
          .join(", ");
        if (cleaned) {
          outputLines.push(`const { ${cleaned} } = __CoditReact;`);
        }
      }
      continue;
    }

    // Remove outros imports externos não suportados no iframe isolado com erro claro
    if (/^\s*import\s+.+\s+from\s+["'][^"']+["']\s*;?\s*$/.test(line)) {
      outputLines.push(
        `throw new Error("Imports externos não são suportados no preview React isolado (use apenas 'react').");`,
      );
      continue;
    }

    // `export default function Nome(...)`
    const defaultFnMatch = line.match(
      /^\s*export\s+default\s+function\s+([A-Za-z_$][\w$]*)/,
    );
    if (defaultFnMatch && defaultFnMatch[1]) {
      exportedComponentName = defaultFnMatch[1];
      outputLines.push(line.replace(/^\s*export\s+default\s+/, ""));
      continue;
    }

    // `export function Nome(...)`
    const namedFnMatch = line.match(
      /^\s*export\s+function\s+([A-Za-z_$][\w$]*)/,
    );
    if (namedFnMatch && namedFnMatch[1]) {
      if (!exportedComponentName) {
        exportedComponentName = namedFnMatch[1];
      }
      outputLines.push(line.replace(/^\s*export\s+/, ""));
      continue;
    }

    // `export const Nome = ...`
    const namedConstMatch = line.match(
      /^\s*export\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)/,
    );
    if (namedConstMatch && namedConstMatch[1]) {
      if (!exportedComponentName) {
        exportedComponentName = namedConstMatch[1];
      }
      outputLines.push(line.replace(/^\s*export\s+/, ""));
      continue;
    }

    // `export default Nome;`
    const defaultIdentMatch = line.match(
      /^\s*export\s+default\s+([A-Za-z_$][\w$]*)\s*;?\s*$/,
    );
    if (defaultIdentMatch && defaultIdentMatch[1]) {
      exportedComponentName = defaultIdentMatch[1];
      continue;
    }

    outputLines.push(line);
  }

  return {
    rewrittenSource: outputLines.join("\n"),
    exportedComponentName,
  };
}

/**
 * Transpila React JSX/TSX para JavaScript sob demanda usando Sucrase (classic pragma `__CoditReact.createElement`).
 */
export async function transpileReactJsx(
  sourceCode: string,
): Promise<TypeScriptTranspileOutput> {
  const sizeErr = checkSourceSize(sourceCode);
  if (sizeErr) return sizeErr;

  try {
    const { rewrittenSource, exportedComponentName } =
      prepareReactSourceForSandbox(sourceCode);
    const { transform } = await import("sucrase");
    const result = transform(rewrittenSource, {
      transforms: ["typescript", "jsx"],
      jsxRuntime: "classic",
      jsxPragma: "__CoditReact.createElement",
      jsxFragmentPragma: "__CoditReact.Fragment",
      disableESTransforms: true,
    });

    const mountCode = exportedComponentName
      ? `\nif (typeof ${exportedComponentName} === "function") { __CoditReact.mount(${exportedComponentName}); }`
      : `\nif (typeof App === "function") { __CoditReact.mount(App); }`;

    return {
      ok: true,
      code: `${result.code}${mountCode}`,
    };
  } catch (err) {
    return formatTranspileError(err, "React JSX");
  }
}
