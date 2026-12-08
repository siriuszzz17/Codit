import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import packageJson from "./package.json";

function buildGlobalCsp(isDev: boolean): string {
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob: https://cdn.jsdelivr.net/pyodide/v0.27.4/full/${isDev ? " 'unsafe-eval'" : ""}`,
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data: https://yirtthdqdttxufoxvvml.supabase.co https://*.googleusercontent.com https://*.giphy.com https://media.tenor.com https://c.tenor.com https://avatars.githubusercontent.com",
    "font-src 'self' data:",
    "media-src 'self' blob: https://yirtthdqdttxufoxvvml.supabase.co",
    `connect-src 'self' https://yirtthdqdttxufoxvvml.supabase.co wss://yirtthdqdttxufoxvvml.supabase.co https://cdn.jsdelivr.net/pyodide/v0.27.4/full/${isDev ? " ws: wss:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ];

  return directives.join("; ");
}

function createSecurityHeaders(
  isDev: boolean,
): NonNullable<NextConfig["headers"]> {
  const globalHeaders = [
    {
      key: "X-Content-Type-Options",
      value: "nosniff",
    },
    {
      key: "X-Frame-Options",
      value: "DENY",
    },
    {
      key: "Referrer-Policy",
      value: "strict-origin-when-cross-origin",
    },
    {
      key: "Permissions-Policy",
      value: "camera=(self), microphone=(self), display-capture=(self), geolocation=()",
    },
    {
      key: "Content-Security-Policy",
      value: buildGlobalCsp(isDev),
    },
    ...(isDev
      ? []
      : [
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
        ]),
  ];

  return async () => [
    {
      source: "/(.*)",
      headers: globalHeaders,
    },
    {
      source: "/sw.js",
      headers: [
        {
          key: "Content-Type",
          value: "application/javascript; charset=utf-8",
        },
        {
          key: "Cache-Control",
          value: "no-cache, no-store, must-revalidate",
        },
        {
          key: "Service-Worker-Allowed",
          value: "/",
        },
        {
          key: "Content-Security-Policy",
          value: "default-src 'self'; script-src 'self'",
        },
      ],
    },
    {
      source: "/manifest.webmanifest",
      headers: [
        {
          key: "Content-Type",
          value: "application/manifest+json; charset=utf-8",
        },
        {
          key: "Cache-Control",
          value: "public, max-age=0, must-revalidate",
        },
      ],
    },
  ];
}

export default function createNextConfig(phase: string): NextConfig {
  const isDev = phase === PHASE_DEVELOPMENT_SERVER;
  const isServerBuild = process.env.CODIT_BUILD_TARGET === "server";
  const useStaticExport = !isDev && !isServerBuild;
  // Mesma regra de scripts/copy-pyodide.mjs: só o build web (Vercel) serve o Pyodide localmente.
  const selfHostPyodideFlag = process.env.CODIT_SELF_HOST_PYODIDE;
  const selfHostPyodide =
    useStaticExport &&
    (selfHostPyodideFlag === "1" ||
      (selfHostPyodideFlag !== "0" && process.env.VERCEL === "1"));

  return {
    reactStrictMode: true,
    poweredByHeader: false,
    env: {
      NEXT_PUBLIC_APP_VERSION: packageJson.version,
      NEXT_PUBLIC_PYODIDE_SELF_HOSTED: selfHostPyodide ? "1" : "",
    },
    images: {
      unoptimized: true,
    },
    ...(useStaticExport ? { output: "export" as const } : {}),
    ...(useStaticExport ? {} : { headers: createSecurityHeaders(isDev) }),
  };
}
