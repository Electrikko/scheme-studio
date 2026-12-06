// Icono v4: digital en 2D (como los iconos planos de iOS 27), sin cristal ni relieve. Variantes de la negro-rojo.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";

const T = 1024;
const A0 = [[281, 40], [64, 161], [64, 245], [135, 284], [216, 237], [157, 199], [281, 117]];
const C = [206, 212];
const esc = 480 / 344;
const tr = ([x, y]) => [(x - C[0]) * esc + T / 2, (y - C[1]) * esc + T / 2];
const A = A0.map(tr);
const B = A0.map(([x, y]) => tr([2 * C[0] - x, 2 * C[1] - y]));
function redondo(P, r) {
  const n = P.length;
  let d = "";
  for (let i = 0; i < n; i++) {
    const p0 = P[(i - 1 + n) % n], p = P[i], p1 = P[(i + 1) % n];
    const u = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / L, (b[1] - a[1]) / L, L]; };
    const [ax, ay, la] = u(p, p0), [bx, by, lb] = u(p, p1);
    const rr = Math.min(r, la / 2.2, lb / 2.2);
    const f = (q) => q.map((v) => v.toFixed(1)).join(" ");
    d += (i ? "L" : "M") + f([p[0] + ax * rr, p[1] + ay * rr]) + "Q" + f(p) + " " + f([p[0] + bx * rr, p[1] + by * rr]);
  }
  return d + "Z";
}
const PA = redondo(A, 14), PB = redondo(B, 14);

function loseta(a, n = 4.6) {
  const c = T / 2, pts = [];
  for (let i = 0; i < 360; i++) {
    const t = (i / 360) * 2 * Math.PI, co = Math.cos(t), si = Math.sin(t);
    pts.push(`${(c + a * Math.sign(co) * Math.abs(co) ** (2 / n)).toFixed(1)} ${(c + a * Math.sign(si) * Math.abs(si) ** (2 / n)).toFixed(1)}`);
  }
  return `M${pts.join("L")}Z`;
}
const L = loseta(T * 0.4023);
function rejilla(color, op, paso = 41) {
  let f = "", g = "";
  for (let v = 0; v <= T; v += paso) ((v / paso) % 4 ? (f += `M${v} 0V${T}M0 ${v}H${T}`) : (g += `M${v} 0V${T}M0 ${v}H${T}`));
  return `<path d="${f}" stroke="${color}" stroke-opacity="${op}" stroke-width="2"/><path d="${g}" stroke="${color}" stroke-opacity="${op * 2}" stroke-width="2.5"/>`;
}
const grad = (id, a, b, x2 = 0, y2 = 1) => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;

/** v: {cara: [a, b], rejilla?: [color, op], a: relleno pieza de arriba, b: pieza de abajo, defs?} */
function icono(v) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${T} ${T}" width="${T}" height="${T}">
<defs>${grad("cara", v.cara[0], v.cara[1])}<clipPath id="clip"><path d="${L}"/></clipPath>${v.defs || ""}</defs>
<path d="${L}" fill="url(#cara)"/>
${v.rejilla ? `<g clip-path="url(#clip)">${rejilla(...v.rejilla)}</g>` : ""}
<path d="${PA}" fill="${v.a}"/>
<path d="${PB}" fill="${v.b}"/>
</svg>`;
}

const R = "#e2231a";
export const VARIANTES = {
  "4a-rojo-plano": { cara: ["#161616", "#050505"], rejilla: ["#ffffff", 0.045], a: R, b: R },
  "4b-dos-tonos": { cara: ["#161616", "#050505"], rejilla: ["#ffffff", 0.045], a: "#ff4b3e", b: "#c3160e" },
  "4c-degradado": { cara: ["#1e1e1e", "#000000"], a: "url(#sA)", b: "url(#sB)", defs: grad("sA", "#ff5a4c", "#e2231a", 0.4, 1) + grad("sB", "#e2231a", "#a8120b", 0.4, 1) },
  "4d-rojo-negro": { cara: ["#f0372b", "#c9170f"], rejilla: ["#000000", 0.06], a: "#0d0d0d", b: "#0d0d0d" },
  "4e-rojo-blanco": { cara: ["#161616", "#050505"], rejilla: ["#ffffff", 0.045], a: "#f5f5f5", b: R },
  "4f-sin-reticula": { cara: ["#0d0d0d", "#0d0d0d"], a: R, b: "#ff5a4c" },
};

const require = createRequire(import.meta.url);
const r = require("@resvg/resvg-wasm");
await r.initWasm(readFileSync("assets/resvg.wasm"));
mkdirSync("assets/marca/v4", { recursive: true });
const ks = Object.keys(VARIANTES), svgs = ks.map((k) => icono(VARIANTES[k]));
const png = (svg, w) => new r.Resvg(svg, { fitTo: { mode: "width", value: w } }).render().asPng();
ks.forEach((k, i) => (writeFileSync(`assets/marca/v4/${k}.svg`, svgs[i]), writeFileSync(`assets/marca/v4/${k}.png`, png(svgs[i], 512))));
const W = 6 * 340, H = 470;
const img = (i, x, y, t) => `<image x="${x}" y="${y}" width="${t}" height="${t}" href="data:image/png;base64,${Buffer.from(png(svgs[i], t * 2)).toString("base64")}"/>`;
const hoja = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#efefef"/>
${ks.map((k, i) => `${img(i, i * 340 + 20, 20, 300)}${img(i, i * 340 + 110, 345, 64)}${img(i, i * 340 + 200, 361, 32)}<text x="${i * 340 + 170}" y="450" font-family="Geist" font-weight="600" font-size="22" text-anchor="middle" fill="#111">${k}</text>`).join("")}</svg>`;
writeFileSync("assets/marca/v4/hoja.png", new r.Resvg(hoja, { font: { fontBuffers: [readFileSync("assets/fonts/Geist-600.ttf")], defaultFontFamily: "Geist", loadSystemFonts: false } }).render().asPng());
console.log("iconos planos listos");
