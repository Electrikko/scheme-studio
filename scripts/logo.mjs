// Logo de Scheme Studio: wordmark en dos líneas (Geist Bold, apretada) y un bloque achaflanado
// con una S recortada que es un conductor enrutado en ángulo recto, con sus dos bornes.
// Texto pasado a trazados: el logo no depende de tener la fuente instalada.
import * as fontkit from "fontkit";
import { writeFileSync, mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";

const font = fontkit.openSync("assets/fonts/Geist-700.ttf");
const upm = font.unitsPerEm;

function texto(t, size, x, yBase, tracking = -0.04) {
  const run = font.layout(t);
  const k = size / upm;
  let cx = 0;
  const ds = [];
  run.glyphs.forEach((g, i) => {
    const p = g.path.scale(k, -k).translate(x + cx, yBase);
    ds.push(p.toSVG());
    cx += run.positions[i].xAdvance * k + tracking * size;
  });
  return { d: ds.join(""), w: cx - tracking * size };
}

// marca: la S de dos piezas (icono 4e: pieza de arriba en la tinta, la de abajo en rojo)
const ROJO = "#e2231a";
const ICONO = readFileSync("assets/marca/v4/4e-rojo-blanco.svg", "utf8");
const [PA, PB] = [...ICONO.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]).slice(-2);
const nums = (PA + PB).match(/-?\d+(\.\d+)?/g).map(Number);
const xs = nums.filter((_, i) => i % 2 === 0), ys = nums.filter((_, i) => i % 2 === 1);
const BX = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
/** la S en un cuadro de alto s*100 con su esquina en (x, y) */
function simbolo(x, y, s, tinta, rojo = ROJO) {
  const h = BX[3] - BX[1], k = (s * 100) / h;
  return `<g transform="translate(${x} ${y}) scale(${k}) translate(${-BX[0]} ${-BX[1]})"><path d="${PA}" fill="${tinta}"/><path d="${PB}" fill="${rojo}"/></g>`;
}
const anchoSimbolo = (s) => ((BX[2] - BX[0]) / (BX[3] - BX[1])) * s * 100;

// loseta superelipse (n = 4,6) con lados algo abombados, en la rejilla de iconos de macOS (824 de 1024)
function loseta(T, fill, n = 4.6) {
  const a = T * 0.4023, c = T / 2, pts = [];
  for (let i = 0; i < 360; i++) {
    const t = (i / 360) * 2 * Math.PI, co = Math.cos(t), si = Math.sin(t);
    pts.push(`${(c + a * Math.sign(co) * Math.abs(co) ** (2 / n)).toFixed(1)} ${(c + a * Math.sign(si) * Math.abs(si) ** (2 / n)).toFixed(1)}`);
  }
  return `<path d="M${pts.join("L")}Z" fill="${fill}"/>`;
}

function logo(tinta, fondo, conFondo = true, recortado = false, marca = ROJO) {
  const H = 300;
  const size = 92;
  const l1 = texto("Scheme", size, 0, 0);
  const l2 = texto("Studio", size, 0, 0);
  const tw = Math.max(l1.w, l2.w);
  const m = recortado ? 0 : 70;
  const gap = 26;
  const sh = 156; // alto del símbolo = de la altura de mayúscula de «Scheme» a la línea base de «Studio»
  const capTop = 120 - size * 0.71;
  const a = texto("Scheme", size, m, 120);
  const b = texto("Studio", size, m, 120 + size * 0.98);
  const sx = m + tw + gap;
  const W = sx + anchoSimbolo(sh / 100) + m;
  const vb = recortado ? `0 ${(capTop - 4).toFixed(1)} ${W.toFixed(1)} ${sh + 8}` : `0 0 ${W.toFixed(0)} ${H}`;
  const [, , vw, vh] = vb.split(" ");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${Math.round(vw)}" height="${Math.round(vh)}">
${conFondo ? `<rect width="100%" height="100%" fill="${fondo}"/>` : ""}
<path d="${a.d}${b.d}" fill="${tinta}"/>
${simbolo(sx, capTop, sh / 100, tinta, marca)}
</svg>`;
}

// el icono es el 4e tal cual (loseta negra con retícula, S blanca y roja)
function icono() {
  return ICONO;
}

mkdirSync("assets/marca", { recursive: true });
const variantes = {
  "logo-negro": logo("#ffffff", "#000000"),
  "logo-blanco": logo("#000000", "#ffffff"),
  "logo-plano": logo("#2443b8", "#f1eee4", true, false, "#2443b8"),
  "logo-transparente-blanco": logo("#ffffff", "", false, true),
  "logo-transparente-negro": logo("#000000", "", false, true),
  "simbolo-negro": icono(),
};
for (const [k, v] of Object.entries(variantes)) writeFileSync(`assets/marca/${k}.svg`, v);
writeFileSync("build-res/icono.svg", icono());

const require = createRequire(import.meta.url);
const r = require("@resvg/resvg-wasm");
await r.initWasm(readFileSync("assets/resvg.wasm"));
const png = (svg, w) => new r.Resvg(svg, { fitTo: { mode: "width", value: w } }).render().asPng();
writeFileSync("build-res/icono.png", png(icono(), 1024));
writeFileSync("build-res/icono-512.png", png(icono(), 512));
writeFileSync("build-res/icono-256.png", png(icono(), 256));
for (const k of ["logo-negro", "logo-blanco", "logo-plano"]) writeFileSync(`assets/marca/${k}.png`, png(variantes[k], 1400));
console.log("logo listo");

// iconos de Linux en todos los tamaños de hicolor (el .deb los instala y GNOME los encuentra)
mkdirSync("build-res/iconos", { recursive: true });
for (const n of [16, 24, 32, 48, 64, 128, 256, 512]) writeFileSync(`build-res/iconos/${n}x${n}.png`, png(icono(), n));
console.log("iconos de Linux listos");
