// Candidatos de icono para votar: misma loseta (superelipse n=4.6, lados algo abombados, como la referencia)
// y distintas marcas dentro. Salida: assets/marca/votacion/*.svg y una hoja comparativa en PNG.
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";

const T = 1024, M = 100; // loseta de 824 en lienzo de 1024 (rejilla de iconos de macOS)
function loseta(fill, n = 4.6) {
  const a = (T - 2 * M) / 2, c = T / 2, pts = [];
  for (let i = 0; i < 360; i++) {
    const t = (i / 360) * 2 * Math.PI, co = Math.cos(t), si = Math.sin(t);
    pts.push(`${(c + a * Math.sign(co) * Math.abs(co) ** (2 / n)).toFixed(1)} ${(c + a * Math.sign(si) * Math.abs(si) ** (2 / n)).toFixed(1)}`);
  }
  return `<path d="M${pts.join("L")}Z" fill="${fill}"/>`;
}
// la marca se dibuja en una caja de 100 × 100 colocada en el centro (ocupa ~50 % de la loseta)
const caja = (inner, k = 4.4) => `<g transform="translate(${T / 2 - 50 * k} ${T / 2 - 50 * k}) scale(${k})">${inner}</g>`;
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${T} ${T}" width="${T}" height="${T}">${body}</svg>`;

// A · conductor: bloque achaflanado con la S enrutada y sus bornes (el logo actual)
const conductor = (tinta, id) => `<mask id="${id}"><rect x="-1" y="-1" width="102" height="102" fill="#fff"/>
<path d="M74 30H34V51H66V72H26" fill="none" stroke="#000" stroke-width="15"/>
<circle cx="76" cy="30" r="11"/><circle cx="24" cy="72" r="11"/></mask>
<path d="M24 0H100V76L76 100H0V24Z" fill="${tinta}" mask="url(#${id})"/>`;

// B/C · escalonada: la S de la referencia roja, tres piezas inclinadas con muescas entre ellas
const escalonada = (tinta) => `<g transform="translate(14 0) skewX(-15)">
<path d="M14 0H100L86 22H22V39H100V100H0L14 78H78V61H0V0Z" fill="${tinta}"/>
<path d="M0 0H14L0 14Z" fill="${tinta}"/></g>`;

// D · cuña: cuadrado macizo con dos cortes en cuña que dejan leer una S (como la R de la referencia)
const cuna = (tinta) => `<path d="M0 0H100V100H0Z M100 24L36 42L100 50Z M0 50L64 58L0 76Z" fill="${tinta}" fill-rule="evenodd"/>`;

// E · contacto: dos bornes y la cuchilla abierta de un interruptor, que dibujan la S
const contacto = (tinta) => `<g fill="none" stroke="${tinta}" stroke-width="13" stroke-linecap="butt">
<path d="M86 14H22"/><path d="M18 20L80 74"/><path d="M78 86H14"/></g>
<circle cx="88" cy="14" r="12" fill="${tinta}"/><circle cx="12" cy="86" r="12" fill="${tinta}"/>`;

const C = { negro: "#0d0d0d", blanco: "#ffffff", rojo: "#e2231a", azul: "#2443b8", crema: "#f1eee4" };
const candidatos = [
  ["A-conductor", "Conductor (logo actual)", svg(loseta(C.negro) + caja(conductor(C.blanco, "a")))],
  ["B-escalonada-roja", "Escalonada roja", svg(loseta(C.negro) + caja(escalonada(C.rojo)))],
  ["C-escalonada-azul", "Escalonada en azul", svg(loseta(C.azul) + caja(escalonada(C.blanco)))],
  ["D-cuna", "Cuña", svg(loseta(C.negro) + caja(cuna(C.blanco), 3.9))],
  ["E-contacto", "Contacto abierto", svg(loseta(C.negro) + caja(contacto(C.blanco)))],
  ["F-conductor-rojo", "Conductor rojo", svg(loseta(C.negro) + caja(conductor(C.rojo, "f")))],
  ["G-contacto-plano", "Contacto en plano", svg(loseta(C.crema) + caja(contacto(C.azul)))],
  ["H-cuna-roja", "Cuña roja sobre blanco", svg(loseta(C.blanco) + caja(cuna(C.rojo), 3.9))],
];

mkdirSync("assets/marca/votacion", { recursive: true });
for (const [k, , s] of candidatos) writeFileSync(`assets/marca/votacion/${k}.svg`, s);

// hoja comparativa: cada icono grande y a 64 y 32 px (lo que se ve en la barra de tareas)
const col = 300, fila = 400, W = col * 4 + 80, H = fila * 2 + 60;
const b64 = (s) => "data:image/svg+xml;base64," + Buffer.from(s).toString("base64");
let hoja = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<rect width="100%" height="100%" fill="#f3f2ee"/>`;
candidatos.forEach(([k, nombre, s], i) => {
  const x = 40 + (i % 4) * col, y = 40 + Math.floor(i / 4) * fila;
  hoja += `<image x="${x}" y="${y}" width="240" height="240" href="${b64(s)}"/>
<image x="${x + 20}" y="${y + 258}" width="64" height="64" href="${b64(s)}"/>
<image x="${x + 100}" y="${y + 274}" width="32" height="32" href="${b64(s)}"/>
<image x="${x + 148}" y="${y + 282}" width="16" height="16" href="${b64(s)}"/>
<text x="${x + 20}" y="${y + 352}" font-family="Geist" font-weight="700" font-size="22" fill="#111">${k[0]} · ${nombre}</text>`;
});
hoja += "</svg>";
const require = createRequire(import.meta.url);
const r = require("@resvg/resvg-wasm");
await r.initWasm(readFileSync("assets/resvg.wasm"));
const fonts = ["Geist-700.ttf"].map((f) => new Uint8Array(readFileSync("assets/fonts/" + f)));
writeFileSync("assets/marca/votacion/hoja.png", new r.Resvg(hoja, { font: { fontBuffers: fonts, loadSystemFonts: false } }).render().asPng());
console.log("ok");
