/**
 * Helpers puros e testáveis da Edge Function `code-runner`.
 * Compatível com Deno (Supabase Edge Functions) e Vitest (Node).
 */

export const REMOTE_ALLOWED_LANGUAGES = [
  "nodejs",
  "java",
  "csharp",
  "cpp",
  "go",
  "rust",
  "php",
] as const;

export type RemoteSandboxLanguage = (typeof REMOTE_ALLOWED_LANGUAGES)[number];

export type SandboxProviderType = "judge0" | "piston";

export const CODE_RUNNER_MAX_PAYLOAD_BYTES = 48 * 1024;
export const CODE_RUNNER_MAX_CODE_BYTES = 32 * 1024;
export const CODE_RUNNER_MAX_STDIN_BYTES = 4 * 1024;
export const CODE_RUNNER_MAX_OUTPUT_BYTES = 16 * 1024;
export const CODE_RUNNER_CPU_TIME_LIMIT_S = 5;
export const CODE_RUNNER_WALL_TIME_LIMIT_S = 10;
export const CODE_RUNNER_MEMORY_LIMIT_KB = 128 * 1024;
export const CODE_RUNNER_REQUEST_TIMEOUT_MS = 15_000;

export const CODE_RUNNER_RATE_LIMIT_MAX_REQUESTS = 10;
export const CODE_RUNNER_RATE_LIMIT_WINDOW_MS = 60_000;
export const CODE_RUNNER_RATE_LIMIT_COOLDOWN_MS = 3_000;
export const CODE_RUNNER_RATE_LIMIT_RPC_TIMEOUT_MS = 3_000;

/**
 * Limites degradados aplicados localmente quando o RPC persistente no banco falha.
 * Tradeoff: reduz o risco de contorno em instâncias distribuídas (30% do limite global
 * e cooldown mais longo) sem derrubar totalmente a disponibilidade durante falha transitória.
 */
export const CODE_RUNNER_FALLBACK_MAX_REQUESTS = 3;
export const CODE_RUNNER_FALLBACK_COOLDOWN_MS = 10_000;

export type CodeRunnerErrorCode =
  | "service_not_configured"
  | "service_unavailable"
  | "rate_limited"
  | "timeout"
  | "unauthorized"
  | "validation_error"
  | "server_error";

export interface CodeRunnerInput {
  language: RemoteSandboxLanguage;
  code: string;
  stdin: string;
}

export interface CodeRunnerResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  executionMs: number;
  truncated: boolean;
  timedOut: boolean;
  statusLabel: string;
}

export interface SandboxProviderConfig {
  provider: SandboxProviderType;
  apiUrl: string;
  apiKey: string;
}

/**
 * IDs padrão do Judge0 CE v1.13+ (também compatível com RapidAPI Judge0 CE).
 */
export const JUDGE0_LANGUAGE_IDS: Record<RemoteSandboxLanguage, number> = {
  nodejs: 93, // JavaScript (Node.js 18.15.0)
  java: 91, // Java (JDK 17.0.6)
  csharp: 51, // C# (Mono 6.6.0.161)
  cpp: 54, // C++ (GCC 9.2.0)
  go: 95, // Go (1.18.5)
  rust: 73, // Rust (1.40.0)
  php: 98, // PHP (8.3.11)
};

export const PISTON_LANGUAGE_SPEC: Record<
  RemoteSandboxLanguage,
  { language: string; version: string; fileName: string }
> = {
  nodejs: { language: "javascript", version: "*", fileName: "main.mjs" },
  java: { language: "java", version: "*", fileName: "Main.java" },
  csharp: { language: "csharp", version: "*", fileName: "Program.cs" },
  cpp: { language: "c++", version: "*", fileName: "main.cpp" },
  go: { language: "go", version: "*", fileName: "main.go" },
  rust: { language: "rust", version: "*", fileName: "main.rs" },
  php: { language: "php", version: "*", fileName: "index.php" },
};

export function isRemoteAllowedLanguage(
  value: unknown,
): value is RemoteSandboxLanguage {
  return (
    typeof value === "string" &&
    (REMOTE_ALLOWED_LANGUAGES as readonly string[]).includes(value)
  );
}

export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

export function truncateUtf8(
  value: string,
  maxBytes: number = CODE_RUNNER_MAX_OUTPUT_BYTES,
): { text: string; truncated: boolean } {
  const encoder = new TextEncoder();
  const encoded = encoder.encode(value);
  if (encoded.byteLength <= maxBytes) {
    return { text: value, truncated: false };
  }
  const decoder = new TextDecoder("utf-8", { fatal: false });
  return {
    text: decoder.decode(encoded.slice(0, maxBytes)),
    truncated: true,
  };
}

export function validateCodeRunnerInput(
  raw: unknown,
): { ok: true; data: CodeRunnerInput } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Corpo da requisição inválido." };
  }

  const obj = raw as Record<string, unknown>;
  if (!isRemoteAllowedLanguage(obj.language)) {
    return {
      ok: false,
      error: "Linguagem não permitida para execução remota.",
    };
  }

  if (typeof obj.code !== "string" || !obj.code.trim()) {
    return {
      ok: false,
      error: "Informe o código-fonte antes de executar.",
    };
  }

  if (utf8ByteLength(obj.code) > CODE_RUNNER_MAX_CODE_BYTES) {
    return {
      ok: false,
      error: `Código excede o limite de ${Math.round(CODE_RUNNER_MAX_CODE_BYTES / 1024)} KB.`,
    };
  }

  const stdin = typeof obj.stdin === "string" ? obj.stdin : "";
  if (utf8ByteLength(stdin) > CODE_RUNNER_MAX_STDIN_BYTES) {
    return {
      ok: false,
      error: `Entrada (stdin) excede o limite de ${Math.round(CODE_RUNNER_MAX_STDIN_BYTES / 1024)} KB.`,
    };
  }

  return {
    ok: true,
    data: {
      language: obj.language,
      code: obj.code,
      stdin,
    },
  };
}

export function resolveSandboxProviderConfig(
  getEnv: (name: string) => string | undefined,
): SandboxProviderConfig | null {
  const apiUrl = (getEnv("SANDBOX_API_URL") ?? "").trim().replace(/\/+$/, "");
  if (!apiUrl) {
    return null;
  }

  const rawProvider = (getEnv("SANDBOX_PROVIDER") ?? "judge0")
    .trim()
    .toLowerCase();
  const provider: SandboxProviderType =
    rawProvider === "piston" ? "piston" : "judge0";
  const apiKey = (getEnv("SANDBOX_API_KEY") ?? "").trim();

  return { provider, apiUrl, apiKey };
}

export function encodeBase64Utf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary);
}

export function decodeBase64Utf8(value: string | null | undefined): string {
  if (!value || typeof value !== "string") return "";
  try {
    const cleaned = value.replace(/\s+/g, "");
    const binary = atob(cleaned);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  } catch {
    return value;
  }
}

export function buildJudge0Request(
  config: SandboxProviderConfig,
  input: CodeRunnerInput,
): { url: string; headers: Record<string, string>; body: Record<string, unknown> } {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (config.apiKey) {
    if (config.apiUrl.toLowerCase().includes("rapidapi.com")) {
      headers["X-RapidAPI-Key"] = config.apiKey;
      try {
        headers["X-RapidAPI-Host"] = new URL(config.apiUrl).host;
      } catch {
        // Ignora URL malformada
      }
    } else {
      headers["X-Auth-Token"] = config.apiKey;
      headers["Authorization"] = `Bearer ${config.apiKey}`;
    }
  }

  return {
    url: `${config.apiUrl}/submissions?base64_encoded=true&wait=true`,
    headers,
    body: {
      language_id: JUDGE0_LANGUAGE_IDS[input.language],
      source_code: encodeBase64Utf8(input.code),
      stdin: encodeBase64Utf8(input.stdin),
      cpu_time_limit: CODE_RUNNER_CPU_TIME_LIMIT_S,
      wall_time_limit: CODE_RUNNER_WALL_TIME_LIMIT_S,
      memory_limit: CODE_RUNNER_MEMORY_LIMIT_KB,
      max_file_size: 1024,
    },
  };
}

export function parseJudge0Response(payload: unknown): CodeRunnerResult {
  const obj = (payload && typeof payload === "object" ? payload : {}) as {
    stdout?: string | null;
    stderr?: string | null;
    compile_output?: string | null;
    message?: string | null;
    exit_code?: number | null;
    time?: string | number | null;
    status?: { id?: number; description?: string } | null;
  };

  const rawStdout = decodeBase64Utf8(obj.stdout);
  const rawStderrParts = [
    decodeBase64Utf8(obj.compile_output),
    decodeBase64Utf8(obj.stderr),
    decodeBase64Utf8(obj.message),
  ].filter((part) => part.trim().length > 0);
  const rawStderr = rawStderrParts.join("\n");

  const stdoutCap = truncateUtf8(rawStdout, CODE_RUNNER_MAX_OUTPUT_BYTES);
  const stderrCap = truncateUtf8(rawStderr, CODE_RUNNER_MAX_OUTPUT_BYTES);

  const statusId = typeof obj.status?.id === "number" ? obj.status.id : 0;
  const timedOut = statusId === 5; // Judge0 status 5 = Time Limit Exceeded
  const executionSec = Number(obj.time ?? 0);
  const executionMs =
    Number.isFinite(executionSec) && executionSec > 0
      ? Math.round(executionSec * 1000)
      : 0;

  let exitCode: number | null =
    typeof obj.exit_code === "number" && Number.isFinite(obj.exit_code)
      ? obj.exit_code
      : null;
  if (exitCode === null) {
    if (statusId === 3) exitCode = 0;
    else if (statusId > 3) exitCode = 1;
  }

  return {
    stdout: stdoutCap.text,
    stderr: timedOut
      ? stderrCap.text || `Tempo limite excedido (${CODE_RUNNER_CPU_TIME_LIMIT_S}s).`
      : stderrCap.text,
    exitCode,
    executionMs,
    truncated: stdoutCap.truncated || stderrCap.truncated,
    timedOut,
    statusLabel:
      typeof obj.status?.description === "string" && obj.status.description.trim()
        ? obj.status.description.trim()
        : timedOut
          ? "Tempo limite excedido"
          : exitCode === 0
            ? "Concluído"
            : "Erro de execução",
  };
}

export function buildPistonRequest(
  config: SandboxProviderConfig,
  input: CodeRunnerInput,
): { url: string; headers: Record<string, string>; body: Record<string, unknown> } {
  const spec = PISTON_LANGUAGE_SPEC[input.language];
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (config.apiKey) {
    headers["Authorization"] = `Bearer ${config.apiKey}`;
  }

  const endpoint = config.apiUrl.endsWith("/execute")
    ? config.apiUrl
    : `${config.apiUrl}/api/v2/execute`;

  return {
    url: endpoint,
    headers,
    body: {
      language: spec.language,
      version: spec.version,
      files: [{ name: spec.fileName, content: input.code }],
      stdin: input.stdin,
      compile_timeout: CODE_RUNNER_WALL_TIME_LIMIT_S * 1000,
      run_timeout: CODE_RUNNER_CPU_TIME_LIMIT_S * 1000,
      compile_memory_limit: CODE_RUNNER_MEMORY_LIMIT_KB * 1024,
      run_memory_limit: CODE_RUNNER_MEMORY_LIMIT_KB * 1024,
    },
  };
}

export function parsePistonResponse(
  payload: unknown,
  elapsedMs: number,
): CodeRunnerResult {
  const obj = (payload && typeof payload === "object" ? payload : {}) as {
    compile?: { stdout?: string; stderr?: string; code?: number | null; signal?: string | null };
    run?: { stdout?: string; stderr?: string; code?: number | null; signal?: string | null };
  };

  const compileErr = (obj.compile?.stderr ?? "").trim();
  const runStdout = obj.run?.stdout ?? "";
  const runStderr = obj.run?.stderr ?? "";
  const combinedStderr = [compileErr, runStderr].filter(Boolean).join("\n");

  const stdoutCap = truncateUtf8(runStdout, CODE_RUNNER_MAX_OUTPUT_BYTES);
  const stderrCap = truncateUtf8(combinedStderr, CODE_RUNNER_MAX_OUTPUT_BYTES);

  const signal = obj.run?.signal ?? obj.compile?.signal ?? null;
  const timedOut = signal === "SIGKILL" || signal === "SIGXCPU";
  const exitCode =
    typeof obj.run?.code === "number"
      ? obj.run.code
      : typeof obj.compile?.code === "number"
        ? obj.compile.code
        : null;

  return {
    stdout: stdoutCap.text,
    stderr: timedOut
      ? stderrCap.text || `Tempo limite excedido (${CODE_RUNNER_CPU_TIME_LIMIT_S}s).`
      : stderrCap.text,
    exitCode,
    executionMs: Math.max(0, Math.round(elapsedMs)),
    truncated: stdoutCap.truncated || stderrCap.truncated,
    timedOut,
    statusLabel: timedOut
      ? "Tempo limite excedido"
      : exitCode === 0
        ? "Concluído"
        : "Erro de execução",
  };
}

/**
 * Fallback in-memory para rate limit quando o RPC persistente estiver indisponível.
 */
export class CodeRunnerRateLimiter {
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly cooldownMs: number;
  private readonly entries = new Map<
    string,
    { timestamps: number[]; lastAt: number }
  >();

  constructor(options?: {
    maxRequests?: number;
    windowMs?: number;
    cooldownMs?: number;
  }) {
    this.maxRequests =
      options?.maxRequests ?? CODE_RUNNER_RATE_LIMIT_MAX_REQUESTS;
    this.windowMs = options?.windowMs ?? CODE_RUNNER_RATE_LIMIT_WINDOW_MS;
    this.cooldownMs = options?.cooldownMs ?? CODE_RUNNER_RATE_LIMIT_COOLDOWN_MS;
  }

  checkAndConsume(
    userId: string,
    now: number = Date.now(),
  ): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
    const existing = this.entries.get(userId);
    if (!existing) {
      this.entries.set(userId, { timestamps: [now], lastAt: now });
      return { allowed: true };
    }

    const sinceLast = now - existing.lastAt;
    if (sinceLast < this.cooldownMs) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((this.cooldownMs - sinceLast) / 1000),
        ),
      };
    }

    const windowStart = now - this.windowMs;
    const recent = existing.timestamps.filter((ts) => ts > windowStart);

    if (recent.length >= this.maxRequests) {
      const oldest = recent[0] ?? now;
      return {
        allowed: false,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((oldest + this.windowMs - now) / 1000),
        ),
      };
    }

    recent.push(now);
    this.entries.set(userId, { timestamps: recent, lastAt: now });
    return { allowed: true };
  }
}
