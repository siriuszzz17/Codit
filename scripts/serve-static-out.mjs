import { existsSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

export function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_TYPES[ext] ?? "application/octet-stream";
}

function isWithinRoot(rootDir, candidatePath) {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedCandidate = path.resolve(candidatePath);
  const relative = path.relative(resolvedRoot, resolvedCandidate);
  return (
    relative === "" ||
    (!relative.startsWith("..") && !path.isAbsolute(relative))
  );
}

function isFile(filePath) {
  try {
    return existsSync(filePath) && statSync(filePath).isFile();
  } catch {
    return false;
  }
}

/**
 * Resolve a request URL pathname to a file inside `rootDir`.
 * Returns `{ status: 200 | 404 | 400, filePath: string | null }`.
 */
export function resolveStaticFilePath(rootDir, rawPathname) {
  const resolvedRoot = path.resolve(rootDir);
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(rawPathname || "/");
  } catch {
    return { status: 400, filePath: null };
  }

  if (decodedPath.includes("\0")) {
    return { status: 400, filePath: null };
  }

  const normalizedUrlPath = decodedPath.replace(/\\/g, "/");
  const relativeSegments = normalizedUrlPath.replace(/^\/+/, "");
  const directCandidate = path.resolve(resolvedRoot, relativeSegments);

  if (!isWithinRoot(resolvedRoot, directCandidate)) {
    return { status: 400, filePath: null };
  }

  if (normalizedUrlPath === "/" || normalizedUrlPath === "") {
    const indexPath = path.join(resolvedRoot, "index.html");
    return isFile(indexPath)
      ? { status: 200, filePath: indexPath }
      : { status: 404, filePath: null };
  }

  if (isFile(directCandidate)) {
    return { status: 200, filePath: directCandidate };
  }

  const trimmed = relativeSegments.replace(/\/+$/, "");
  const htmlCandidate = path.resolve(resolvedRoot, `${trimmed}.html`);
  if (isWithinRoot(resolvedRoot, htmlCandidate) && isFile(htmlCandidate)) {
    return { status: 200, filePath: htmlCandidate };
  }

  const dirIndexCandidate = path.resolve(resolvedRoot, trimmed, "index.html");
  if (
    isWithinRoot(resolvedRoot, dirIndexCandidate) &&
    isFile(dirIndexCandidate)
  ) {
    return { status: 200, filePath: dirIndexCandidate };
  }

  const notFoundCandidate = path.join(resolvedRoot, "404.html");
  if (isFile(notFoundCandidate)) {
    return { status: 404, filePath: notFoundCandidate };
  }

  return { status: 404, filePath: null };
}

export function createStaticServer(rootDir) {
  const resolvedRoot = path.resolve(rootDir);

  return http.createServer(async (req, res) => {
    const method = (req.method || "GET").toUpperCase();
    if (method !== "GET" && method !== "HEAD") {
      res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Method Not Allowed");
      return;
    }

    let pathname = "/";
    try {
      const parsed = new URL(req.url || "/", "http://127.0.0.1");
      pathname = parsed.pathname;
    } catch {
      res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Bad Request");
      return;
    }

    const resolved = resolveStaticFilePath(resolvedRoot, pathname);
    if (!resolved.filePath) {
      res.writeHead(resolved.status, {
        "Content-Type": "text/plain; charset=utf-8",
      });
      res.end(resolved.status === 400 ? "Bad Request" : "Not Found");
      return;
    }

    try {
      const content = await readFile(resolved.filePath);
      res.writeHead(resolved.status, {
        "Content-Type": getMimeType(resolved.filePath),
        "Content-Length": String(content.byteLength),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      if (method === "HEAD") {
        res.end();
        return;
      }
      res.end(content);
    } catch {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Internal Server Error");
    }
  });
}

const isEntrypoint =
  typeof process.argv[1] === "string" &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const outDir = path.resolve(
    process.env.E2E_OUT_DIR || path.join(__dirname, "..", "out"),
  );
  const host = "127.0.0.1";
  const port = Number.parseInt(process.env.E2E_PORT || process.env.PORT || "3000", 10);

  if (!existsSync(outDir)) {
    console.error(`Static output directory not found: ${outDir}`);
    process.exit(1);
  }

  const server = createStaticServer(outDir);
  server.listen(port, host, () => {
    console.log(`Codit static E2E server listening on http://${host}:${port} (${outDir})`);
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
