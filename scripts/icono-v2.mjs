// Icono v2: la S de dos piezas (la de referencia) en metal sobre una loseta con relieve y retícula de plano.
// Cinco variantes para votar → assets/marca/v2/
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";

// pieza superior trazada de la referencia; la inferior es la misma girada 180° (centro 206, 212)
const A = [[281, 40], [64, 161], [64, 245], [135, 284], [216, 237], [157, 199], [281, 117]];
const C = [206, 212];
const B = A.map(([x, y]) => [2 * C[0] - x, 2 * C[1] - y]);
const T = 1024;
const esc = 480 / 344; // la S ocupa 560 px de alto dentro de la loseta
const tr = ([x, y]) => [(x - C[0]) * esc + T / 2, (y - C[1]) * esc + T / 2];
const pieza = (P) => "M" + P.map(tr).map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L") + "Z";
const S = pieza(A) + pieza(B);

function loseta(a, fill, n = 4.6, extra = "") {
  const c = T / 2, pts = [];
  for (let i = 0; i < 360; i++) {
    const t = (i / 360) * 2 * Math.PI, co = Math.cos(t), si = Math.sin(t);
    pts.push(`${(c + a * Math.sign(co) * Math.abs(co) ** (2 / n)).toFixed(1)} ${(c + a * Math.sign(si) * Math.abs(si) ** (2 / n)).toFixed(1)}`);
  }
  return `<path d="M${pts.join("L")}Z" fill="${fill}" ${extra}/>`;
}

function reticula(color, op, paso = 40) {
  let fino = "", grueso = "";
  for (let v = 0; v <= T; v += paso) {
    const g = (v / paso) % 4 === 0;
    const d = `M${v} 0V${T}M0 ${v}H${T}`;
    g ? (grueso += d) : (fino += d);
  }
  return `<path d="${fino}" stroke="${color}" stroke-opacity="${op}" stroke-width="2"/><path d="${grueso}" stroke="${color}" stroke-opacity="${op * 1.9}" stroke-width="3"/>`;
}

/** v: {borde, cara: [arriba, abajo], rejilla: [color, opacidad], metal: [paradas], sombra} */
function icono(v) {
  const a = T * 0.4023, ai = a - 30;
  const metal = v.metal.map((c, i) => `<stop offset="${(i / (v.metal.length - 1)).toFixed(2)}" stop-color="${c}"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${T} ${T}" width="${T}" height="${T}">
<defs>
  <linearGradient id="cara" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${v.cara[0]}"/><stop offset="1" stop-color="${v.cara[1]}"/></linearGradient>
  <linearGradient id="metal" x1="0.15" y1="0.05" x2="0.85" y2="0.95">${metal}</linearGradient>
  <linearGradient id="brillo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="0.45" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <clipPath id="clip">${loseta(ai, "#000")}</clipPath>
  <filter id="sombraLoseta" x="-20%" y="-20%" width="140%" height="150%"><feGaussianBlur in="SourceAlpha" stdDeviation="22"/><feOffset dy="26"/><feComponentTransfer><feFuncA type="linear" slope="${v.sombra}"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  <filter id="sombraS" x="-30%" y="-30%" width="160%" height="170%"><feGaussianBlur in="SourceAlpha" stdDeviation="16"/><feOffset dx="6" dy="22"/><feComponentTransfer><feFuncA type="linear" slope="0.6"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>
<g filter="url(#sombraLoseta)">${loseta(a, v.borde)}</g>
${loseta(ai, "url(#cara)")}
<g clip-path="url(#clip)">${reticula(v.rejilla[0], v.rejilla[1])}</g>
${loseta(ai, "none", 4.6, `stroke="#fff" stroke-opacity="${v.filo ?? 0.06}" stroke-width="3"`)}
<g filter="url(#sombraS)"><path d="${S}" fill="url(#metal)" stroke="url(#metal)" stroke-width="10" stroke-linejoin="round"/></g>
<path d="${S}" fill="url(#brillo)" stroke="none" opacity="0.5"/>
</svg>`;
}

export const VARIANTES = {
  "1-grafito": { borde: "#050505", cara: ["#262626", "#141414"], rejilla: ["#5b8def", 0.1], metal: ["#fbfbfb", "#d4d4d4", "#ffffff", "#b9b9b9", "#8e8e8e"], sombra: 0.32 },
  "2-negro-rojo": { borde: "#000000", cara: ["#1d1d1d", "#0c0c0c"], rejilla: ["#ffffff", 0.06], metal: ["#ff6a5c", "#e2231a", "#ff4a3d", "#b3150e", "#7d0c07"], sombra: 0.32 },
  "3-blueprint": { borde: "#0d2257", cara: ["#2a56b8", "#173a8a"], rejilla: ["#ffffff", 0.12], metal: ["#ffffff", "#e3e9f5", "#ffffff", "#c6d2ea", "#9fb1d6"], sombra: 0.3, filo: 0.12 },
  "4-claro": { borde: "#c9c9c9", cara: ["#fbfbfb", "#e6e6e6"], rejilla: ["#2443b8", 0.08], metal: ["#4a4a4a", "#1a1a1a", "#3a3a3a", "#0a0a0a", "#000000"], sombra: 0.22, filo: 0.5 },
  "5-rojo": { borde: "#8e0f0a", cara: ["#ec3328", "#c11a12"], rejilla: ["#ffffff", 0.1], metal: ["#fbfbfb", "#d4d4d4", "#ffffff", "#b9b9b9", "#8e8e8e"], sombra: 0.3, filo: 0.15 },
};

const require = createRequire(import.meta.url);
const r = require("@resvg/resvg-wasm");
await r.initWasm(readFileSync("assets/resvg.wasm"));
const png = (svg, w) => new r.Resvg(svg, { fitTo: { mode: "width", value: w } }).render().asPng();
mkdirSync("assets/marca/v2", { recursive: true });
const celdas = [];
for (const [k, v] of Object.entries(VARIANTES)) {
  const svg = icono(v);
  writeFileSync(`assets/marca/v2/${k}.svg`, svg);
  writeFileSync(`assets/marca/v2/${k}.png`, png(svg, 512));
  celdas.push([k, svg]);
}
// hoja de votación: las cinco en grande y en tamaños de escritorio
const W = 5 * 360, H = 560;
const hoja = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#f2f2f2"/>
${celdas.map(([k, svg], i) => {
  const x = i * 360;
  const dentro = svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");
  return `<g transform="translate(${x + 30} 30) scale(${300 / T})">${dentro.replace(/id="(\w+)"/g, `id="$1${i}"`).replace(/url\(#(\w+)\)/g, `url(#$1${i})`)}</g>
  <g transform="translate(${x + 60} 380) scale(${96 / T})">${dentro.replace(/id="(\w+)"/g, `id="$1b${i}"`).replace(/url\(#(\w+)\)/g, `url(#$1b${i})`)}</g>
  <g transform="translate(${x + 180} 404) scale(${48 / T})">${dentro.replace(/id="(\w+)"/g, `id="$1c${i}"`).replace(/url\(#(\w+)\)/g, `url(#$1c${i})`)}</g>
  <g transform="translate(${x + 250} 416) scale(${24 / T})">${dentro.replace(/id="(\w+)"/g, `id="$1d${i}"`).replace(/url\(#(\w+)\)/g, `url(#$1d${i})`)}</g>
  <text x="${x + 180}" y="530" font-family="Geist" font-weight="600" font-size="26" text-anchor="middle" fill="#111">${k.replace("-", " · ")}</text>`;
}).join("\n")}</svg>`;
const fuentes = [readFileSync("assets/fonts/Geist-600.ttf")];
writeFileSync("assets/marca/v2/hoja.png", new r.Resvg(hoja, { font: { fontBuffers: fuentes, defaultFontFamily: "Geist", loadSystemFonts: false } }).render().asPng());
console.log("iconos v2 listos");
