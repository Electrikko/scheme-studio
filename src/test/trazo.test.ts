// Pruebas del trazo «mano» y de las opciones que pueden venir de los ajustes: grosor, cajetín, hoja y marco con coordenadas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { dibujar, Esquema } from "../engine/index";
import { aMano } from "../engine/mano";
import { conAjustes } from "../engine/ajustes";
import { limpiarAjustes } from "../app/seguridad";
import { aplicarAjustes } from "../mcp/server";
import { svgToPng } from "../export/png";
import { svgToPdf } from "../export/pdf";

const raiz = join(__dirname, "../..");
const ej = (f: string) => JSON.parse(readFileSync(join(raiz, "ejemplos", f), "utf8")) as Esquema;
const multi: Esquema = { ...ej("conmutada-funcional.json"), tipo: "multifilar" };
const cuadro = ej("cuadro-vivienda.json");
const textos = (svg: string) => [...svg.matchAll(/>([^<]*)<\/text>/g)].map((m) => m[1]);
const ds = (svg: string) => [...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);

/** Etiquetas bien anidadas y atributos con comillas: lo que necesitan resvg y svg-to-pdfkit. */
function svgValido(svg: string) {
  const pila: string[] = [];
  for (const [tag] of svg.matchAll(/<[^>]+>/g)) {
    assert.doesNotMatch(tag, /=[^"\s>]/, `atributo sin comillas: ${tag.slice(0, 80)}`);
    if (tag.startsWith("</")) assert.equal(pila.pop(), tag.slice(2, -1), "cierre que no toca");
    else if (!tag.endsWith("/>")) pila.push(tag.match(/^<([a-zA-Z]+)/)![1]);
  }
  assert.deepEqual(pila, [], "etiquetas sin cerrar");
  assert.doesNotMatch(svg, /NaN|Infinity|undefined/);
}

test("trazo «limpio» (o sin trazo) sale igual que siempre", () => {
  for (const e of [multi, cuadro, ej("motor-directo-explicado.json"), ej("planta-dormitorio.json")]) {
    const antes = dibujar(e).svg;
    assert.equal(dibujar({ ...e, trazo: "limpio" }).svg, antes);
    assert.doesNotMatch(antes, /Caveat/);
  }
});

test("trazo «mano» es determinista", () => {
  for (const e of [multi, cuadro]) assert.equal(dibujar({ ...e, trazo: "mano" }).svg, dibujar({ ...e, trazo: "mano" }).svg);
  const s = dibujar(multi).svg;
  assert.equal(aMano(s), aMano(s));
});

test("trazo «mano»: otros paths, SVG válido, sin filtros, letra a mano y los mismos textos", () => {
  for (const e of [multi, cuadro, ej("motor-directo-explicado.json"), ej("planta-dormitorio.json")]) {
    const limpio = dibujar(e).svg;
    const mano = dibujar({ ...e, trazo: "mano" }).svg;
    svgValido(mano);
    assert.doesNotMatch(mano, /<line /, "todas las líneas pasan a path");
    assert.equal((mano.match(/<filter/g) || []).length, (limpio.match(/<filter/g) || []).length, "ningún filtro nuevo");
    assert.ok(ds(mano).length > ds(limpio).length);
    const antes = new Set(ds(limpio));
    assert.ok(ds(mano).filter((d) => !antes.has(d)).length > 20, "los paths cambian");
    assert.match(mano, /font-family="Caveat, Stack Sans Text"/);
    // el texto es el mismo (las notas pueden partir las líneas en otro sitio: Caveat es más estrecha)
    const junto = (svg: string) => textos(svg).join(" ").replace(/\s+/g, " ");
    assert.equal(junto(mano), junto(limpio), "el texto no cambia");
  }
});

test("a mano: semilla de la geometría, rellenos intactos, círculos que no cierran", () => {
  const svg = (cuerpo: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="100mm" viewBox="0 0 100 100">${cuerpo}</svg>`;
  const linea = `<line x1="0" y1="0" x2="40" y2="0" stroke-width="0.3"/>`;
  const g = (tf: string, c: string) => `<g transform="${tf}" stroke="#111" fill="none">${c}</g>`;
  const [g1, g2] = aMano(svg(g("translate(10 10)", linea) + g("translate(10 30)", linea))).split("</g>");
  assert.notEqual(ds(g1)[0], ds(g2)[0], "dos líneas iguales en sitios distintos no tiemblan igual");
  const encima = ds(aMano(svg(g("translate(10 10)", linea + linea.replace('stroke-width="0.3"', 'stroke-width="0.3" stroke-dasharray="1 1"')))));
  assert.equal(encima[0], encima[encima.length - 1], "el mismo trazo dos veces (PE verde y amarillo) cae en el mismo sitio");
  const relleno = aMano(svg(`<rect x="5" y="5" width="20" height="10" fill="#ffffff" stroke="#111" stroke-width="0.3"/><polygon points="1,1 3,1 2,3" fill="#111" stroke="#111"/><circle cx="50" cy="50" r="0.6" fill="#111"/>`));
  assert.match(relleno, /<rect x="5" y="5" width="20" height="10" fill="#ffffff" stroke-width="0.3" stroke="none"\/>/, "el relleno se queda");
  assert.match(relleno, /<polygon points="1,1 3,1 2,3" fill="#111" stroke="#111"\/>/, "lo macizo no se toca");
  assert.match(relleno, /<circle cx="50" cy="50" r="0.6" fill="#111"\/>/, "los puntos de unión no se tocan");
  const [c] = ds(aMano(svg(`<circle cx="50" cy="50" r="10" fill="none" stroke="#111"/>`)));
  const n = c.match(/-?[\d.]+/g)!.map(Number);
  assert.ok(Math.hypot(n[0] - n[n.length - 2], n[1] - n[n.length - 1]) > 0.05, "el círculo no cierra justo donde empezó");
  // arcos de los símbolos de QElectroTech: se siguen leyendo
  const [a] = ds(aMano(svg(g("translate(50 50) scale(0.5)", `<path d="M-5.00 5.00A5.00 5.00 0 0 0 5.00 5.00" fill="none" stroke-width="1"/>`))));
  assert.ok(a.split(" ").length > 20 && !/A/.test(a));
});

test("a mano: los signos que Caveat no trae (Ω, Δ, →) van en Stack Sans", () => {
  const e: Esquema = { ...multi, trazo: "mano", datos: [{ k: "Resistencia", v: "10 kΩ" }] };
  assert.match(dibujar(e).svg, /<tspan font-family="Stack Sans Text" font-weight="\d+" font-size="[\d.]+">Ω<\/tspan>/);
});

test("trazo «mano» se pasa a PNG y a PDF", async () => {
  const sh = dibujar({ ...cuadro, trazo: "mano" }, { grano: false });
  const png = await svgToPng(sh.svg, sh.w, 60);
  assert.deepEqual([...png.subarray(1, 4)], [...Buffer.from("PNG")]);
  assert.ok(png.length > 5000);
  const pdf = await svgToPdf([sh]);
  assert.match(pdf.subarray(0, 5).toString(), /%PDF/);
  assert.match(pdf.toString("latin1"), /Caveat/);
});

test("grosor: fino, normal y grueso escalan los trazos", () => {
  const ancho = (g?: "fino" | "normal" | "grueso") => Number(dibujar({ ...multi, grosor: g }).svg.match(/<polyline [^>]*stroke-width="([\d.]+)"/)![1]);
  const n = ancho();
  assert.equal(ancho("normal"), n);
  assert.ok(Math.abs(ancho("grueso") / n - 1.5) < 0.05);
  assert.ok(Math.abs(ancho("fino") / n - 0.7) < 0.05);
});

test("cajetín: completo, mínimo y sin", () => {
  const t = (c?: "completo" | "minimo" | "sin") => textos(dibujar({ ...multi, estiloCajetin: c }).svg).join(" | ");
  assert.equal(t("completo"), t());
  for (const k of ["DIBUJÓ", "CENTRO", "FECHA", "ESCALA", "HOJA"]) assert.ok(t().includes(k), k);
  const min = t("minimo");
  for (const k of ["DIBUJÓ", "FECHA", "TU NOMBRE"]) assert.ok(min.includes(k), k);
  for (const k of ["CENTRO", "ESCALA"]) assert.ok(!min.includes(k), k);
  for (const k of ["DIBUJÓ", "FECHA", "ESCALA"]) assert.ok(!t("sin").includes(k), k);
});

test("hoja: A4 o A3, horizontal o vertical", () => {
  const tam = (hoja: Esquema["hoja"]) => {
    const s = dibujar({ ...multi, hoja });
    return [Math.round(s.w), Math.round(s.h)];
  };
  assert.deepEqual(tam(undefined), [297, 210]);
  assert.deepEqual(tam({ formato: "A3" }), [420, 297]);
  assert.deepEqual(tam({ formato: "A3", orientacion: "vertical" }), [297, 420]);
  assert.deepEqual(tam({ formato: "A4", orientacion: "vertical" }), [210, 297]);
});

test("marco con coordenadas: letras y números en el borde, o nada", () => {
  const zonas = (reticula?: "zonas" | "no") => (dibujar({ ...multi, hoja: { reticula } }).svg.match(/<text stroke="none"/g) || []).length;
  assert.ok(zonas("zonas") >= 8);
  assert.equal(zonas(undefined), zonas("zonas"));
  assert.equal(zonas("no"), 0);
});

test("ajustes nuevos: limpiarAjustes acepta trazo, grosor, estiloCajetin, hoja y marco con su tipo", () => {
  const bien = { trazo: "mano", grosor: "grueso", estiloCajetin: "minimo", hoja: { formato: "A3", orientacion: "horizontal", marco: "x" }, marco: false };
  assert.deepEqual(limpiarAjustes(bien), { trazo: "mano", grosor: "grueso", estiloCajetin: "minimo", hoja: { formato: "A3", orientacion: "horizontal" }, marco: false });
  assert.deepEqual(limpiarAjustes({ trazo: "boli", grosor: 3, estiloCajetin: "grande", hoja: { formato: "A0" }, marco: "si" }), {});
  assert.deepEqual(limpiarAjustes({ hoja: "A3" }), {});
});

test("conAjustes: rellena lo que falta y el esquema manda", () => {
  const a = { tema: "plano", modo: "explicativo", colores: "conductores", autor: "Ana", trazo: "mano", grosor: "grueso", estiloCajetin: "minimo", hoja: { formato: "A3", orientacion: "horizontal" }, marco: false };
  const copia = JSON.parse(JSON.stringify(multi));
  const e = conAjustes(multi, a);
  assert.deepEqual(multi, copia, "no cambia el esquema de entrada");
  assert.equal(e.tema, "plano");
  assert.equal(e.trazo, "mano");
  assert.equal(e.grosor, "grueso");
  assert.equal(e.estiloCajetin, "minimo");
  assert.deepEqual(e.hoja, { formato: "A3", orientacion: "horizontal", reticula: "no" });
  assert.equal(e.cajetin?.autor, "Tu nombre", "el autor del esquema gana al de los ajustes");
  const propio = conAjustes({ ...multi, tema: "tinta", trazo: "limpio", grosor: "fino", estiloCajetin: "sin", hoja: { orientacion: "vertical", reticula: "zonas" } }, a);
  assert.equal(propio.tema, "tinta");
  assert.equal(propio.trazo, "limpio");
  assert.equal(propio.grosor, "fino");
  assert.equal(propio.estiloCajetin, "sin");
  assert.deepEqual(propio.hoja, { formato: "A3", orientacion: "vertical", reticula: "zonas" });
  assert.deepEqual(conAjustes(multi, {}), multi);
  assert.deepEqual(conAjustes(multi, { trazo: "boli", hoja: [1], marco: "si" }), multi);
});

test("aplicarAjustes del servidor lee el archivo de ajustes y usa conAjustes", () => {
  const dir = mkdtempSync(join(tmpdir(), "scheme-ajustes-"));
  const f = join(dir, "ajustes.json");
  writeFileSync(f, JSON.stringify({ trazo: "mano", grosor: "fino", estiloCajetin: "sin", hoja: { formato: "A3" }, marco: true, comando: "x" }));
  const antes = process.env.SCHEME_AJUSTES;
  process.env.SCHEME_AJUSTES = f;
  try {
    const e = aplicarAjustes(multi);
    assert.equal(e.trazo, "mano");
    assert.equal(e.grosor, "fino");
    assert.equal(e.estiloCajetin, "sin");
    assert.deepEqual(e.hoja, { formato: "A3", reticula: "zonas" });
    assert.equal(aplicarAjustes({ ...multi, trazo: "limpio" }).trazo, "limpio");
    const sh = dibujar(e);
    assert.equal(Math.round(sh.w), 420);
    assert.match(sh.svg, /Caveat/);
  } finally {
    if (antes === undefined) delete process.env.SCHEME_AJUSTES;
    else process.env.SCHEME_AJUSTES = antes;
  }
});
