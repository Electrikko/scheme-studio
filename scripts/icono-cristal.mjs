// Icono v3: la S en cristal (estilo Liquid Glass de Apple) sobre loseta negra con retícula, variantes de la 2 negro-rojo.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";

const T = 1024;
const A0 = [[281, 40], [64, 161], [64, 245], [135, 284], [216, 237], [157, 199], [281, 117]];
const C = [206, 212];
const esc = 470 / 344;
const tr = ([x, y]) => [(x - C[0]) * esc + T / 2, (y - C[1]) * esc + T / 2];
const A = A0.map(tr);
const B = A0.map(([x, y]) => tr([2 * C[0] - x, 2 * C[1] - y]));

/** polígono con esquinas redondeadas (radio r, recortado a media arista) */
function redondo(P, r) {
  const n = P.length;
  let d = "";
  for (let i = 0; i < n; i++) {
    const p0 = P[(i - 1 + n) % n], p = P[i], p1 = P[(i + 1) % n];
    const u = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / L, (b[1] - a[1]) / L, L]; };
    const [ax, ay, la] = u(p, p0), [bx, by, lb] = u(p, p1);
    const rr = Math.min(r, la / 2.2, lb / 2.2);
    const s = [p[0] + ax * rr, p[1] + ay * rr], e = [p[0] + bx * rr, p[1] + by * rr];
    d += (i ? "L" : "M") + s.map((v) => v.toFixed(1)).join(" ") + "Q" + p.map((v) => v.toFixed(1)).join(" ") + " " + e.map((v) => v.toFixed(1)).join(" ");
  }
  return d + "Z";
}
const PA = redondo(A, 16), PB = redondo(B, 16), S = PA + PB;

function loseta(a, n = 4.6) {
  const c = T / 2, pts = [];
  for (let i = 0; i < 360; i++) {
    const t = (i / 360) * 2 * Math.PI, co = Math.cos(t), si = Math.sin(t);
    pts.push(`${(c + a * Math.sign(co) * Math.abs(co) ** (2 / n)).toFixed(1)} ${(c + a * Math.sign(si) * Math.abs(si) ** (2 / n)).toFixed(1)}`);
  }
  return `M${pts.join("L")}Z`;
}
const LA = T * 0.4023, LI = LA - 12;
function rejilla(color, op, paso = 40) {
  let f = "", g = "";
  for (let v = 0; v <= T; v += paso) ((v / paso) % 4 ? (f += `M${v} 0V${T}M0 ${v}H${T}`) : (g += `M${v} 0V${T}M0 ${v}H${T}`));
  return `<path d="${f}" stroke="${color}" stroke-opacity="${op}" stroke-width="2"/><path d="${g}" stroke="${color}" stroke-opacity="${op * 2}" stroke-width="3"/>`;
}

/** Una pieza de cristal: resplandor de color, fondo muy desenfocado (lo que hay detrás, con su luz), tinte,
 *  borde inferior teñido por la luz que atraviesa, brillo especular y filo de luz arriba a la izquierda. */
function cristal(id, d, o) {
  return `
<clipPath id="c${id}"><path d="${d}"/></clipPath>
<g filter="url(#resplandor${id})"><path d="${d}" fill="${o.brillo}" opacity="${o.resplandor}"/></g>
<g clip-path="url(#c${id})">
  <g filter="url(#fondoCristal)"><rect width="${T}" height="${T}" fill="${o.fondoCara}"/><rect width="${T}" height="${T}" fill="url(#luzCara)"/>${rejilla(o.rejilla, 0.08)}</g>
  <path d="${d}" fill="url(#tinte${id})"/>
  <path d="${d}" fill="none" stroke="${o.borde}" stroke-opacity="${o.bordeOp}" stroke-width="30" transform="translate(0 -12)" filter="url(#difuso)"/>
  <ellipse cx="${T * 0.4}" cy="${T * 0.3}" rx="${T * 0.3}" ry="${T * 0.13}" fill="url(#especular)" opacity="${o.especular}" transform="rotate(-28 ${T * 0.4} ${T * 0.3})"/>
  <path d="${d}" fill="none" stroke="url(#filo)" stroke-width="${o.filo}" filter="url(#suave)"/>
</g>
<path d="${d}" fill="none" stroke="#000" stroke-opacity="0.45" stroke-width="3"/>
<path d="${d}" fill="none" stroke="url(#filo)" stroke-opacity="${o.contorno}" stroke-width="1.6"/>
<defs>
  <linearGradient id="tinte${id}" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="${o.tinte[0]}" stop-opacity="${o.opacidad[0]}"/><stop offset="1" stop-color="${o.tinte[1]}" stop-opacity="${o.opacidad[1]}"/></linearGradient>
  <filter id="resplandor${id}" x="-40%" y="-40%" width="180%" height="190%"><feGaussianBlur stdDeviation="${o.radioResplandor}"/><feOffset dy="24"/></filter>
</defs>`;
}

function icono(v) {
  const piezas = v.piezas.map(([d, o], i) => cristal(i, d, { fondoCara: v.cara[1], rejilla: v.rejilla, ...o })).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${T} ${T}" width="${T}" height="${T}">
<defs>
  <linearGradient id="cara" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${v.cara[0]}"/><stop offset="1" stop-color="${v.cara[1]}"/></linearGradient>
  <linearGradient id="filo" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset="0.35" stop-color="#fff" stop-opacity="0.25"/><stop offset="0.7" stop-color="#fff" stop-opacity="0.04"/><stop offset="1" stop-color="#fff" stop-opacity="0.45"/></linearGradient>
  <radialGradient id="especular" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fff" stop-opacity="0.6"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
  <radialGradient id="luzCara" cx="0.5" cy="0.62" r="0.55"><stop offset="0" stop-color="${v.luz}" stop-opacity="${v.luzOp}"/><stop offset="1" stop-color="${v.luz}" stop-opacity="0"/></radialGradient>
  <clipPath id="clipCara"><path d="${loseta(LI)}"/></clipPath>
  <filter id="fondoCristal" x="0" y="0" width="100%" height="100%"><feGaussianBlur stdDeviation="22"/><feComponentTransfer><feFuncR type="linear" slope="1.5" intercept="0.04"/><feFuncG type="linear" slope="1.5" intercept="0.04"/><feFuncB type="linear" slope="1.5" intercept="0.04"/></feComponentTransfer></filter>
  <filter id="difuso" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="9"/></filter>
  <filter id="suave" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="2.2"/></filter>
  <filter id="sombraLoseta" x="-20%" y="-20%" width="140%" height="150%"><feGaussianBlur in="SourceAlpha" stdDeviation="22"/><feOffset dy="26"/><feComponentTransfer><feFuncA type="linear" slope="0.35"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>
<g filter="url(#sombraLoseta)"><path d="${loseta(LA)}" fill="${v.borde}"/></g>
<path d="${loseta(LI)}" fill="url(#cara)"/>
<g clip-path="url(#clipCara)">${rejilla(v.rejilla, v.rejillaOp)}<rect width="${T}" height="${T}" fill="url(#luzCara)"/>
${piezas}
</g>
<path d="${loseta(LI)}" fill="none" stroke="#fff" stroke-opacity="0.08" stroke-width="3"/>
</svg>`;
}

const ROJO = { tinte: ["#ff6a5e", "#c0170f"], opacidad: [0.55, 0.85], brillo: "#e2231a", resplandor: 0.55, radioResplandor: 40, especular: 0.5, filo: 6, borde: "#ff8a7a", bordeOp: 0.55, contorno: 0.9 };
const CLARO = { tinte: ["#ffffff", "#ffffff"], opacidad: [0.16, 0.04], brillo: "#e2231a", resplandor: 0.75, radioResplandor: 44, especular: 0.55, filo: 7, borde: "#ff5040", bordeOp: 0.85, contorno: 1 };
const HUMO = { tinte: ["#2a2a2a", "#050505"], opacidad: [0.5, 0.8], brillo: "#e2231a", resplandor: 0.9, radioResplandor: 30, especular: 0.3, filo: 5, borde: "#ff3b2f", bordeOp: 0.9, contorno: 0.8 };
const base = { borde: "#000", cara: ["#1c1c1c", "#0a0a0a"], rejilla: "#ffffff", rejillaOp: 0.05, luz: "#e2231a", luzOp: 0.15 };

export const VARIANTES = {
  "2a-cristal-rojo": { ...base, piezas: [[S, ROJO]] },
  "2b-cristal-rojo-luz": { ...base, luzOp: 0.35, piezas: [[S, { ...ROJO, opacidad: [0.65, 0.8], especular: 0.75 }]] },
  "2c-cristal-claro-brasa": { ...base, luzOp: 0.55, piezas: [[S, CLARO]] },
  "2d-rojo-y-cristal": { ...base, luzOp: 0.2, piezas: [[PB, { ...ROJO, opacidad: [0.95, 1] }], [PA, CLARO]] },
  "2e-humo-borde-rojo": { ...base, luzOp: 0.15, piezas: [[S, HUMO]] },
  "2f-cara-cristal": { ...base, cara: ["#2a0a08", "#0b0b0b"], luzOp: 0.6, rejillaOp: 0.07, piezas: [[S, { ...ROJO, tinte: ["#ff7a70", "#d01a12"], opacidad: [0.7, 0.85], especular: 0.8, filo: 14 }]] },
};

const require = createRequire(import.meta.url);
const r = require("@resvg/resvg-wasm");
await r.initWasm(readFileSync("assets/resvg.wasm"));
mkdirSync("assets/marca/v3", { recursive: true });
const ks = Object.keys(VARIANTES);
const svgs = ks.map((k) => icono(VARIANTES[k]));
ks.forEach((k, i) => {
  writeFileSync(`assets/marca/v3/${k}.svg`, svgs[i]);
  writeFileSync(`assets/marca/v3/${k}.png`, new r.Resvg(svgs[i], { fitTo: { mode: "width", value: 512 } }).render().asPng());
});
// hoja: cada variante a 300 px y a tamaños de escritorio (64, 32), sobre gris claro
const { createCanvas } = await import("node:module").then(() => ({ createCanvas: null }));
const W = 6 * 340, H = 470;
const parte = (i, x, y, tam) => `<image x="${x}" y="${y}" width="${tam}" height="${tam}" href="data:image/png;base64,${Buffer.from(new r.Resvg(svgs[i], { fitTo: { mode: "width", value: tam * 2 } }).render().asPng()).toString("base64")}"/>`;
const hoja = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#efefef"/>
${ks.map((k, i) => `${parte(i, i * 340 + 20, 20, 300)}${parte(i, i * 340 + 110, 345, 64)}${parte(i, i * 340 + 200, 361, 32)}<text x="${i * 340 + 170}" y="450" font-family="Geist" font-weight="600" font-size="22" text-anchor="middle" fill="#111">${k}</text>`).join("")}</svg>`;
writeFileSync("assets/marca/v3/hoja.png", new r.Resvg(hoja, { font: { fontBuffers: [readFileSync("assets/fonts/Geist-600.ttf")], defaultFontFamily: "Geist", loadSystemFonts: false } }).render().asPng());
console.log("iconos de cristal listos");
