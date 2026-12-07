#!/usr/bin/env node
// Gera o instalador Windows personalizado (Octopy) da versão atual do package.json.
//
//   node scripts/build-windows-release.mjs            # compila e deixa o setup.exe em release-out/
//   TAURI_SIGNING_PRIVATE_KEY_PASSWORD=... node scripts/build-windows-release.mjs --sign
//
// O Octopy embute o codit.exe compactado. O updater do Tauri baixa o arquivo apontado
// pelo latest.json e confere o .sig, então o .sig precisa ser do arquivo publicado.
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const outDir = join(root, "release-out");
const sign = process.argv.includes("--sign");
const isWindows = process.platform === "win32";

function run(command, args, cwd = root) {
  console.log(`> ${command} ${args.join(" ")}`);
  const result = spawnSync(isWindows ? process.env.ComSpec || "cmd.exe" : command, isWindows ? ["/d", "/s", "/c", command, ...args] : args, {
    cwd,
    stdio: "inherit",
  });
  if (result.status !== 0) {
    console.error(`Falhou: ${command} ${args.join(" ")}`);
    process.exit(result.status ?? 1);
  }
}

run("npx", ["tauri", "build", "--no-bundle"]);

const payload = gzipSync(readFileSync(join(root, "src-tauri", "target", "release", "codit.exe")), { level: 9 });
writeFileSync(join(root, "installer", "src-tauri", "payload", "codit.exe.gz"), payload);

run("npm", ["run", "tauri:build", "--", "--no-bundle"], join(root, "installer"));

mkdirSync(outDir, { recursive: true });
const setup = join(outDir, `Codit_${version}_x64-setup.exe`);
copyFileSync(join(root, "installer", "src-tauri", "target", "release", "codit-installer.exe"), setup);
console.log(`Instalador: ${setup}`);

if (sign) {
  const keyPath = process.env.TAURI_SIGNING_PRIVATE_KEY_PATH || join(homedir(), ".tauri", "codit.key");
  run("npx", ["tauri", "signer", "sign", "-f", keyPath, setup]);
  console.log(`Assinatura: ${setup}.sig`);
} else {
  console.log("Sem --sign: gere o .sig antes de publicar (npx tauri signer sign -f ~/.tauri/codit.key <arquivo>).");
}
