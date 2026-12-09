import fs from "node:fs";
import { buildCsp } from "../../csp.config.mjs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  extractSafeAvatarOrigin,
  reportAvatarLoadFailure,
} from "@/components/social/user-avatar";
import {
  resetErrorReporterStateForTests,
  setErrorReporterTransportForTests,
  type SanitizedErrorPayload,
} from "@/lib/telemetry/error-reporter";
import { updateProfileSchema } from "@/modules/profiles/profile-service";

// PRIV-02: relatórios só saem com opt-in; estes testes cobrem o envio já autorizado.
const telemetryConsent = vi.hoisted(() => ({ allowed: true }));
vi.mock("@/modules/settings/privacy-settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/settings/privacy-settings")>()),
  isErrorTelemetryAllowed: () => telemetryConsent.allowed,
}));


function readRepoFile(relativePath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relativePath), "utf8");
}

function extractImgSrc(csp: string): string {
  const match = csp.match(/img-src\s+([^;]+)/i);
  return match?.[1] ?? "";
}

afterEach(() => {
  resetErrorReporterStateForTests();
});

describe("C1: CSP de fotos de perfil do Google e telemetria de fallback", () => {
  it("libera https://*.googleusercontent.com https://*.giphy.com https://media.tenor.com https://c.tenor.com em img-src no vercel.json, next.config.ts, tauri.conf.json (csp/devCsp) e MainActivity.java", () => {
    const vercel = JSON.parse(readRepoFile("vercel.json")) as {
      headers: Array<{
        source: string;
        headers: Array<{ key: string; value: string }>;
      }>;
    };
    const rootRule = vercel.headers.find((h) => h.source === "/(.*)");
    const vercelCsp =
      rootRule?.headers.find((h) => h.key === "Content-Security-Policy")
        ?.value ?? "";
    expect(extractImgSrc(vercelCsp)).toContain("https://*.googleusercontent.com https://*.giphy.com https://media.tenor.com https://c.tenor.com");
    expect(extractImgSrc(vercelCsp)).not.toContain("lh3.googleusercontent.com");

    // next.config.ts gera a CSP a partir de csp.config.mjs (PLAT-01).
    const nextDevCsp = buildCsp({ target: "web", dev: true });
    expect(extractImgSrc(nextDevCsp)).toContain("https://*.googleusercontent.com https://*.giphy.com https://media.tenor.com https://c.tenor.com");
    expect(nextDevCsp).not.toContain("lh3.googleusercontent.com");

    const tauriConf = JSON.parse(
      readRepoFile("src-tauri/tauri.conf.json"),
    ) as {
      app: { security: { csp: string; devCsp: string } };
    };
    expect(extractImgSrc(tauriConf.app.security.csp)).toContain(
      "https://*.googleusercontent.com https://*.giphy.com https://media.tenor.com https://c.tenor.com",
    );
    expect(extractImgSrc(tauriConf.app.security.csp)).not.toContain(
      "lh3.googleusercontent.com",
    );
    expect(extractImgSrc(tauriConf.app.security.devCsp)).toContain(
      "https://*.googleusercontent.com https://*.giphy.com https://media.tenor.com https://c.tenor.com",
    );
    expect(extractImgSrc(tauriConf.app.security.devCsp)).not.toContain(
      "lh3.googleusercontent.com",
    );

    const mainActivitySource = readRepoFile(
      "android/app/src/main/java/com/codit/app/MainActivity.java",
    );
    expect(mainActivitySource).toContain("https://*.googleusercontent.com https://*.giphy.com https://media.tenor.com https://c.tenor.com");
    expect(mainActivitySource).not.toContain("lh3.googleusercontent.com");

    const notifAvatarSource = readRepoFile(
      "android/app/src/main/java/com/codit/app/NotificationAvatarLoader.java",
    );
    expect(notifAvatarSource).toContain(".googleusercontent.com");
    expect(notifAvatarSource).not.toContain("lh3.googleusercontent.com");
  });

  it("libera https://yirtthdqdttxufoxvvml.supabase.co em media-src no vercel.json, tauri.conf.json e MainActivity.java (notas de voz)", () => {
    const extractMediaSrc = (csp: string) =>
      csp.match(/media-src\s+([^;"]+)/i)?.[1] ?? "";

    const vercelSource = readRepoFile("vercel.json");
    expect(extractMediaSrc(vercelSource)).toContain("https://yirtthdqdttxufoxvvml.supabase.co");

    const tauriConf = JSON.parse(
      readRepoFile("src-tauri/tauri.conf.json"),
    ) as { app: { security: { csp: string } } };
    expect(extractMediaSrc(tauriConf.app.security.csp)).toContain(
      "https://yirtthdqdttxufoxvvml.supabase.co",
    );

    const mainActivitySource = readRepoFile(
      "android/app/src/main/java/com/codit/app/MainActivity.java",
    );
    expect(extractMediaSrc(mainActivitySource)).toContain(
      "https://yirtthdqdttxufoxvvml.supabase.co",
    );
  });

  it("aceita URLs de subdomínios *.googleusercontent.com (lh4, lh5, lh6) na validação de avatar do perfil", () => {
    const parsed = updateProfileSchema.safeParse({
      fullName: "Aluno Google",
      avatarUrl: "https://lh5.googleusercontent.com/a/ACg8ocSamplePhoto=s96-c",
    });
    expect(parsed.success).toBe(true);
  });

  it("registra na telemetria apenas a origem do endereço que falhou, sem vazar path, query ou PII", async () => {
    const captured: SanitizedErrorPayload[] = [];
    setErrorReporterTransportForTests((payload) => {
      captured.push(payload);
    });

    const sensitiveUrl =
      "https://lh6.googleusercontent.com/a/user-secret-id-123?token=abc&email=user@example.com";

    expect(extractSafeAvatarOrigin(sensitiveUrl)).toBe(
      "https://lh6.googleusercontent.com",
    );

    reportAvatarLoadFailure(sensitiveUrl);
    await Promise.resolve();

    expect(captured).toHaveLength(1);
    expect(captured[0]?.metadata).toEqual({
      kind: "avatar_load_failed",
      origin: "https://lh6.googleusercontent.com",
    });
    expect(captured[0]?.message).toContain("https://lh6.googleusercontent.com");
    expect(captured[0]?.message).not.toContain("user-secret-id-123");
    expect(captured[0]?.message).not.toContain("user@example.com");
  });
});
