// Gera os recursos do tema natalino em public/icons/seasonal/.
// Os ícones originais (public/icons/*) não são alterados: o gorro é composto
// sobre cópias. Rode de novo só se o desenho do gorro mudar:
//   node scripts/generate-seasonal-icons.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ICONS = join(ROOT, "public", "icons");
const OUT = join(ICONS, "seasonal");

// o contorno · r vermelho · h brilho · d sombra · w pelo · s sombra do pelo
const HAT = [
  "........oooo........",
  "......oorrrroo......",
  ".....orhrrrrrdo.....",
  "....orhrrrrrrrdoo...",
  "....orhrrrrrrrrddo..",
  "...orhrrrrrrrrrrddo.",
  "...orrrrrrrrooorrdo.",
  "..orhrrrrrrroddoddo.",
  "..orrrrrrrrrodowwwo.",
  ".orhrrrrrrrrodowwswo",
  ".orrrrrrrrrrrooosso.",
  "orrrrrrrrrrrrrooooo.",
  "owwwwwwwwwwwwwwwo...",
  "owwwwwwwwwwwwwwso...",
  "osswwwwwwwwwwssso...",
  ".ooooooooooooooo....",
];

const COLORS = {
  o: "#090614",
  r: "#D9363E",
  h: "#F06B6B",
  d: "#9E1F2B",
  w: "#F7F3EE",
  s: "#C9C2D6",
};

const HAT_W = HAT[0].length;
const HAT_H = HAT.length;

function hatPaths() {
  const byColor = {};
  HAT.forEach((row, y) => {
    [...row].forEach((c, x) => {
      if (c !== ".") (byColor[c] ??= []).push(`M${x} ${y}h1v1h-1z`);
    });
  });
  return Object.entries(byColor)
    .map(([c, d]) => `<path fill="${COLORS[c]}" d="${d.join("")}"/>`)
    .join("");
}

function hatSvg(scale = 1) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${HAT_W} ${HAT_H}" width="${HAT_W * scale}" height="${HAT_H * scale}" shape-rendering="crispEdges">${hatPaths()}</svg>\n`;
}

async function hatPng(width) {
  const scale = Math.max(1, Math.ceil(width / HAT_W));
  const big = await sharp(Buffer.from(hatSvg(scale))).png().toBuffer();
  return sharp(big).resize({ width, kernel: "nearest" }).png().toBuffer();
}

/** Gorro posicionado em frações do lado do ícone (left/top/width). */
async function withHat(file, out, place) {
  const base = sharp(join(ICONS, file));
  const { width: size } = await base.metadata();
  const hat = await hatPng(Math.round(place.width * size));
  await base
    .composite([
      {
        input: hat,
        left: Math.round(place.left * size),
        top: Math.round(place.top * size),
      },
    ])
    .png()
    .toFile(join(OUT, out));
}

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "santa-hat.svg"), hatSvg());
// Cristal de neve usado como máscara (a cor vem do token --seasonal-snow).
writeFileSync(
  join(OUT, "snowflake.svg"),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -6 12 12"><g stroke="#000" stroke-width="1.7" stroke-linecap="round"><path d="M0-4.8V4.8"/><path d="M0-4.8V4.8" transform="rotate(60)"/><path d="M0-4.8V4.8" transform="rotate(120)"/></g></svg>\n`,
);

// Ícone do app: o Octopy espia de baixo; o gorro senta no topo da cabeça.
const APP_ICON_HAT = { left: 0.2, top: 0.06, width: 0.56 };
await withHat("icon-192x192.png", "icon-192x192.png", APP_ICON_HAT);
await withHat("icon-512x512.png", "icon-512x512.png", APP_ICON_HAT);
await withHat("apple-touch-icon.png", "apple-touch-icon.png", APP_ICON_HAT);

// Favicon vetorial: a marca original intacta + o gorro aninhado.
const mark = readFileSync(join(ICONS, "octopy-mark.svg"), "utf8");
const hatW = 11;
const hatH = (hatW * HAT_H) / HAT_W;
const nested = `  <svg x="6" y="-0.4" width="${hatW}" height="${hatH}" viewBox="0 0 ${HAT_W} ${HAT_H}" shape-rendering="crispEdges">${hatPaths()}</svg>\n</svg>`;
writeFileSync(
  join(OUT, "octopy-mark.svg"),
  mark.replace(/<\/svg>\s*$/, nested) + "\n",
);

console.log(`seasonal icons -> ${OUT}`);
