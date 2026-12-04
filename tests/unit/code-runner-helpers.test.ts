import { describe, expect, it } from "vitest";
import {
  buildJudge0Request,
  buildPistonRequest,
  CODE_RUNNER_FALLBACK_COOLDOWN_MS,
  CODE_RUNNER_FALLBACK_MAX_REQUESTS,
  CODE_RUNNER_MAX_CODE_BYTES,
  CODE_RUNNER_MAX_OUTPUT_BYTES,
  CODE_RUNNER_MAX_STDIN_BYTES,
  CodeRunnerRateLimiter,
  encodeBase64Utf8,
  parseJudge0Response,
  parsePistonResponse,
  REMOTE_ALLOWED_LANGUAGES,
  resolveSandboxProviderConfig,
  validateCodeRunnerInput,
} from "../../supabase/functions/code-runner/helpers";

describe("code-runner Edge Function helpers", () => {
  it("valida apenas linguagens permitidas na allowlist fixa", () => {
    for (const lang of REMOTE_ALLOWED_LANGUAGES) {
      const ok = validateCodeRunnerInput({ language: lang, code: "print(1)", stdin: "" });
      expect(ok.ok).toBe(true);
    }

    const rejected = validateCodeRunnerInput({
      language: "bash",
      code: "rm -rf /",
    });
    expect(rejected.ok).toBe(false);
  });

  it("rejeita código vazio, código > 32 KB e stdin > 4 KB", () => {
    expect(validateCodeRunnerInput({ language: "java", code: "   " }).ok).toBe(false);
    expect(
      validateCodeRunnerInput({
        language: "cpp",
        code: "x".repeat(CODE_RUNNER_MAX_CODE_BYTES + 1),
      }).ok,
    ).toBe(false);
    expect(
      validateCodeRunnerInput({
        language: "go",
        code: "package main",
        stdin: "a".repeat(CODE_RUNNER_MAX_STDIN_BYTES + 1),
      }).ok,
    ).toBe(false);
  });

  it("monta requisição Judge0 CE com base64, limites e header de chave", () => {
    const config = resolveSandboxProviderConfig((k) => {
      if (k === "SANDBOX_API_URL") return "https://judge0.internal.example/";
      if (k === "SANDBOX_API_KEY") return "secret-key";
      return undefined;
    });
    expect(config).toEqual({
      provider: "judge0",
      apiUrl: "https://judge0.internal.example",
      apiKey: "secret-key",
    });

    const req = buildJudge0Request(config!, {
      language: "rust",
      code: 'fn main() { println!("oi"); }',
      stdin: "42",
    });
    expect(req.url).toBe("https://judge0.internal.example/submissions?base64_encoded=true&wait=true");
    expect(req.headers["X-Auth-Token"]).toBe("secret-key");
    expect(req.body.language_id).toBe(73);
    expect(req.body.cpu_time_limit).toBe(5);
    expect(req.body.memory_limit).toBe(128 * 1024);
  });

  it("decodifica resposta Judge0 e trunca saída acima de 16 KB", () => {
    const hugeStdout = "A".repeat(CODE_RUNNER_MAX_OUTPUT_BYTES + 2048);
    const parsed = parseJudge0Response({
      stdout: encodeBase64Utf8(hugeStdout),
      stderr: null,
      exit_code: 0,
      time: "0.045",
      status: { id: 3, description: "Accepted" },
    });

    expect(parsed.truncated).toBe(true);
    expect(parsed.stdout.length).toBeLessThanOrEqual(CODE_RUNNER_MAX_OUTPUT_BYTES);
    expect(parsed.exitCode).toBe(0);
    expect(parsed.executionMs).toBe(45);
    expect(parsed.timedOut).toBe(false);
  });

  it("detecta timeout no Judge0 (status id 5)", () => {
    const parsed = parseJudge0Response({
      stdout: null,
      stderr: null,
      status: { id: 5, description: "Time Limit Exceeded" },
    });
    expect(parsed.timedOut).toBe(true);
    expect(parsed.stderr).toContain("Tempo limite excedido");
  });

  it("monta e interpreta resposta Piston (sucesso e SIGKILL timeout)", () => {
    const config = resolveSandboxProviderConfig((k) => {
      if (k === "SANDBOX_PROVIDER") return "piston";
      if (k === "SANDBOX_API_URL") return "https://piston.internal.example";
      if (k === "SANDBOX_API_KEY") return "piston-token";
      return undefined;
    });
    const req = buildPistonRequest(config!, {
      language: "go",
      code: "package main",
      stdin: "",
    });
    expect(req.url).toBe("https://piston.internal.example/api/v2/execute");
    expect(req.headers["Authorization"]).toBe("Bearer piston-token");

    const ok = parsePistonResponse(
      { run: { stdout: "ola go\n", stderr: "", code: 0, signal: null } },
      88,
    );
    expect(ok.stdout).toBe("ola go\n");
    expect(ok.exitCode).toBe(0);
    expect(ok.timedOut).toBe(false);

    const killed = parsePistonResponse(
      { run: { stdout: "", stderr: "", code: null, signal: "SIGKILL" } },
      5000,
    );
    expect(killed.timedOut).toBe(true);
  });

  it("aplica cooldown e limite de janela no CodeRunnerRateLimiter", () => {
    const limiter = new CodeRunnerRateLimiter();
    const base = 1_000_000;

    expect(limiter.checkAndConsume("user-1", base)).toEqual({ allowed: true });

    // Cooldown de 3s bloqueia chamada imediata
    const cooldownRes = limiter.checkAndConsume("user-1", base + 500);
    expect(cooldownRes.allowed).toBe(false);

    // Consome mais 9 execuções espaçadas em 4s (total = 10 na janela de 60s)
    for (let i = 1; i <= 9; i += 1) {
      expect(limiter.checkAndConsume("user-1", base + i * 4000)).toEqual({
        allowed: true,
      });
    }

    // 11ª dentro da janela de 60s deve ser bloqueada
    const windowBlocked = limiter.checkAndConsume("user-1", base + 40_000);
    expect(windowBlocked.allowed).toBe(false);

    // Após 60s do primeiro evento, volta a permitir
    expect(limiter.checkAndConsume("user-1", base + 61_000)).toEqual({
      allowed: true,
    });
  });

  it("retorna null quando SANDBOX_API_URL não está configurada", () => {
    expect(resolveSandboxProviderConfig(() => undefined)).toBeNull();
    expect(resolveSandboxProviderConfig(() => "   ")).toBeNull();
  });

  it("aplica limite degradado mais restritivo no fallback local quando RPC falha", () => {
    const degraded = new CodeRunnerRateLimiter({
      maxRequests: CODE_RUNNER_FALLBACK_MAX_REQUESTS,
      cooldownMs: CODE_RUNNER_FALLBACK_COOLDOWN_MS,
    });
    const base = 2_000_000;

    expect(degraded.checkAndConsume("user-2", base)).toEqual({ allowed: true });
    // Cooldown degradado de 10s bloqueia em 5s
    expect(degraded.checkAndConsume("user-2", base + 5_000).allowed).toBe(false);

    for (let i = 1; i < CODE_RUNNER_FALLBACK_MAX_REQUESTS; i += 1) {
      expect(
        degraded.checkAndConsume("user-2", base + i * (CODE_RUNNER_FALLBACK_COOLDOWN_MS + 1000)),
      ).toEqual({ allowed: true });
    }

    // Próxima chamada dentro da janela de 60s deve ser bloqueada no modo degradado
    const blocked = degraded.checkAndConsume(
      "user-2",
      base + CODE_RUNNER_FALLBACK_MAX_REQUESTS * (CODE_RUNNER_FALLBACK_COOLDOWN_MS + 1000),
    );
    expect(blocked.allowed).toBe(false);
  });
});
