// Variantes de la cuña: cuadrado macizo con dos cortes que dejan leer una S. Hoja para votar.
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
const T = 1024, M = 100;
function loseta(fill, n = 4.6) {
  const a = (T - 2 * M) / 2, c = T / 2, pts = [];
  for (let i = 0; i < 360; i++) { const t = (i / 360) * 2 * Math.PI, co = Math.cos(t), si = Math.sin(t);
    pts.push(`${(c + a * Math.sign(co) * Math.abs(co) ** (2 / n)).toFixed(1)} ${(c + a * Math.sign(si) * Math.abs(si) ** (2 / n)).toFixed(1)}`); }
  return `<path d="M${pts.join("L")}Z" fill="${fill}"/>`;
}
const caja = (inner, k = 3.9) => `<g transform="translate(${T / 2 - 50 * k} ${T / 2 - 50 * k}) scale(${k})">${inner}</g>`;
const svg = (b) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${T} ${T}" width="${T}" height="${T}">${b}</svg>`;
const forma = (d, t) => `<path d="${d}" fill="${t}" fill-rule="evenodd"/>`;
const SQ = "M0 0H100V100H0Z";
const v = {
  base: SQ + "M100 24L36 42L100 50Z M0 50L64 58L0 76Z",
  honda: SQ + "M100 26L18 40L100 46Z M0 54L82 60L0 74Z",
  fina: SQ + "M100 30L30 40L100 42Z M0 58L70 60L0 70Z",
  recta: SQ + "M100 28H32L100 46Z M0 72H68L0 54Z",
  chaflan: "M22 0H100V78L78 100H0V22Z" + "M100 26L34 42L100 50Z M0 50L66 58L0 74Z",
  alta: "M12 0H88V100H12Z" + "M88 24L36 42L88 50Z M12 50L64 58L12 76Z",
  cruzada: SQ + "M100 20L26 46L100 46Z M0 54L74 54L0 80Z",
  escalon: SQ + "M100 26H40L28 38H100Z M0 74H60L72 62H0Z",
};
const borne = (d, t) => `<mask id="m"><rect x="-1" y="-1" width="102" height="102" fill="#fff"/><circle cx="36" cy="42" r="7"/><circle cx="64" cy="58" r="7"/></mask><path d="${d}" fill="${t}" fill-rule="evenodd" mask="url(#m)"/>`;
const K = { n: "#0d0d0d", b: "#ffffff", r: "#e2231a", a: "#2443b8", c: "#f1eee4" };
const L = [
  ["1-base", "Base", svg(loseta(K.n) + caja(forma(v.base, K.b)))],
  ["2-honda", "Corte hondo", svg(loseta(K.n) + caja(forma(v.honda, K.b)))],
  ["3-fina", "Cuña fina", svg(loseta(K.n) + caja(forma(v.fina, K.b)))],
  ["4-recta", "Canto recto (ref.)", svg(loseta(K.n) + caja(forma(v.recta, K.b)))],
  ["5-chaflan", "Achaflanada", svg(loseta(K.n) + caja(forma(v.chaflan, K.b)))],
  ["6-bornes", "Con bornes", svg(loseta(K.n) + caja(borne(v.base, K.b)))],
  ["7-alta", "Vertical", svg(loseta(K.n) + caja(forma(v.alta, K.b)))],
  ["8-cruzada", "Cruzada", svg(loseta(K.n) + caja(forma(v.cruzada, K.b)))],
  ["9-escalon", "Escalón", svg(loseta(K.n) + caja(forma(v.escalon, K.b)))],
  ["10-recta-roja", "Canto recto rojo", svg(loseta(K.n) + caja(forma(v.recta, K.r)))],
  ["11-azul", "Base en azul", svg(loseta(K.a) + caja(forma(v.base, K.b)))],
  ["12-plano", "Chaflán en plano", svg(loseta(K.c) + caja(forma(v.chaflan, K.a)))],
];
mkdirSync("assets/marca/votacion/cuna", { recursive: true });
for (const [k, , s] of L) writeFileSync(`assets/marca/votacion/cuna/${k}.svg`, s);
const col = 300, fila = 400, W = col * 4 + 80, H = fila * 3 + 60;
const b64 = (s) => "data:image/svg+xml;base64," + Buffer.from(s).toString("base64");
let h = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#f3f2ee"/>`;
L.forEach(([k, n, s], i) => { const x = 40 + (i % 4) * col, y = 40 + Math.floor(i / 4) * fila;
  h += `<image x="${x}" y="${y}" width="240" height="240" href="${b64(s)}"/><image x="${x + 20}" y="${y + 258}" width="64" height="64" href="${b64(s)}"/><image x="${x + 100}" y="${y + 274}" width="32" height="32" href="${b64(s)}"/><image x="${x + 148}" y="${y + 282}" width="16" height="16" href="${b64(s)}"/><text x="${x + 20}" y="${y + 352}" font-family="Geist" font-weight="700" font-size="22" fill="#111">${k.split("-")[0]} · ${n}</text>`; });
h += "</svg>";
const r = createRequire(import.meta.url)("@resvg/resvg-wasm");
await r.initWasm(readFileSync("assets/resvg.wasm"));
writeFileSync("assets/marca/votacion/cuna/hoja.png", new r.Resvg(h, { font: { fontBuffers: [new Uint8Array(readFileSync("assets/fonts/Geist-700.ttf"))], loadSystemFonts: false } }).render().asPng());
console.log("ok");
