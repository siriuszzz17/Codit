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
async function withHat(file, out, place, fromDir = ICONS, toDir = OUT) {
  const base = sharp(join(fromDir, file));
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
    .toFile(join(toDir, out));
}

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "santa-hat.svg"), hatSvg());
// Cristal de neve usado como máscara (a cor vem do token --seasonal-snow).
writeFileSync(
  join(OUT, "snowflake.svg"),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -6 12 12"><g stroke="#000" stroke-width="1.7" stroke-linecap="round"><path d="M0-4.8V4.8"/><path d="M0-4.8V4.8" transform="rotate(60)"/><path d="M0-4.8V4.8" transform="rotate(120)"/></g></svg>\n`,
);

// Neve acumulada (tile horizontal): montinhos em cima, pingentes embaixo.
const SNOWCAP_PATH =
  "M0 9C20 3 40 4 58 7C70 2 96 1 112 6C124 3 146 4 160 8C176 2 204 3 220 6C228 4 236 6 240 9V14C226 14 214 14 210 16C207 18 207 22 203 22C199 22 200 17 196 15.5C188 14 160 14 140 14.5C134 15 133 17 130 17.5C127 17.6 127 15.5 122 14.8C104 13.5 80 14 60 14.5C54 15 52 17 51 19.5C50 22.5 44 22.5 43.5 19.5C43 16 38 14 28 14C16 14 8 14 0 14Z";
writeFileSync(
  join(OUT, "snowcap.svg"),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 24" width="240" height="24"><path transform="translate(0 1.8)" fill="#A7D8F0" d="${SNOWCAP_PATH}"/><path fill="#F2FBFF" d="${SNOWCAP_PATH}"/><path d="M10 7.5C22 4.5 34 4.6 46 6.4M74 4.2C84 2.6 96 2.4 106 4.6M170 5.2C182 3.4 196 3.6 210 5" fill="none" stroke="#FFFFFF" stroke-width="1.2" stroke-linecap="round"/></svg>\n`,
);
// Banco de neve sobre a barra inferior (onda contínua, base reta).
const SNOWBANK_PATH =
  "M0 10C30 2 60 2 90 8C110 12 130 12 150 7C175 1 210 2 240 10V20H0Z";
writeFileSync(
  join(OUT, "snowbank.svg"),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 20" width="240" height="20"><path transform="translate(0 -1.4)" fill="#A7D8F0" d="${SNOWBANK_PATH}"/><path fill="#F2FBFF" d="${SNOWBANK_PATH}"/></svg>\n`,
);
// Pisca-pisca: fio com duas curvas e quatro lâmpadas; o brilho fica num tile à parte.
const BULBS = [
  { x: 12, y: 6.4, color: "#E5484D" },
  { x: 36, y: 6.4, color: "#F5B83D" },
  { x: 60, y: 6.4, color: "#3DBE7A" },
  { x: 84, y: 6.4, color: "#4CA8F0" },
];
const bulbShapes = BULBS.map(
  (b) =>
    `<rect x="${b.x - 1.2}" y="${b.y - 0.6}" width="2.4" height="2" rx=".4" fill="#8A90A0"/><ellipse cx="${b.x}" cy="${b.y + 4}" rx="2.3" ry="3.1" fill="${b.color}"/><ellipse cx="${b.x - 0.7}" cy="${b.y + 3}" rx=".6" ry="1" fill="#FFFFFF" opacity=".55"/>`,
).join("");
writeFileSync(
  join(OUT, "garland.svg"),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 16" width="96" height="16"><path d="M0 3Q24 12 48 3Q72 12 96 3" fill="none" stroke="#6B7282" stroke-width="1.2"/>${bulbShapes}</svg>\n`,
);
const glow = (indexes) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 16" width="96" height="16"><defs><filter id="g" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="1.8"/></filter></defs><g filter="url(#g)">${indexes
    .map((i) => BULBS[i])
    .map((b) => `<circle cx="${b.x}" cy="${b.y + 4}" r="3.6" fill="${b.color}"/>`)
    .join("")}</g></svg>\n`;
writeFileSync(join(OUT, "garland-glow-a.svg"), glow([0, 2]));
writeFileSync(join(OUT, "garland-glow-b.svg"), glow([1, 3]));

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

// Android: ícones do alias LauncherChristmas (os ic_launcher originais ficam intactos).
const RES = join(ROOT, "android", "app", "src", "main", "res");
// O foreground adaptativo tem 108dp; a arte ocupa o quadrado central (16,2%..83,8%).
const ART_INSET = 70 / 432;
const ART_SIZE = 1 - 2 * ART_INSET;
const FOREGROUND_HAT = {
  left: ART_INSET + ART_SIZE * APP_ICON_HAT.left,
  top: ART_INSET + ART_SIZE * APP_ICON_HAT.top,
  width: ART_SIZE * APP_ICON_HAT.width,
};
const ROUND_HAT = { left: 0.22, top: 0.08, width: 0.52 };
for (const density of ["mdpi", "hdpi", "xhdpi", "xxhdpi", "xxxhdpi"]) {
  const dir = join(RES, `mipmap-${density}`);
  await withHat("ic_launcher.png", "ic_launcher_christmas.png", APP_ICON_HAT, dir, dir);
  await withHat("ic_launcher_round.png", "ic_launcher_christmas_round.png", ROUND_HAT, dir, dir);
  await withHat(
    "ic_launcher_foreground.png",
    "ic_launcher_christmas_foreground.png",
    FOREGROUND_HAT,
    dir,
    dir,
  );
}
const adaptive = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_christmas_foreground"/>
</adaptive-icon>
`;
writeFileSync(join(RES, "mipmap-anydpi-v26", "ic_launcher_christmas.xml"), adaptive);
writeFileSync(join(RES, "mipmap-anydpi-v26", "ic_launcher_christmas_round.xml"), adaptive);

console.log(`seasonal icons -> ${OUT} + android mipmaps`);
