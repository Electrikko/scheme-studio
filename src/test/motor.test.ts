// Pruebas del motor: todos los ejemplos se dibujan y exportan sin errores.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, mkdtempSync, statSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { dibujar, escena } from "../engine/index";
import { guardarEsquema } from "../export/index";
import { guardarDocumento } from "../export/doc";
import { searchSymbols } from "../engine/symbols";
import { guia } from "../mcp/guia";
import { revisar } from "../engine/revision";
import { pdeN } from "../engine/layouts/circuito";

const raiz = join(__dirname, "../..");
const ejemplos = readdirSync(join(raiz, "ejemplos")).filter((f) => f.endsWith(".json"));
const tmp = mkdtempSync(join(tmpdir(), "cajetin-"));

for (const f of ejemplos)
  test(`dibuja ${f}`, async () => {
    const e = JSON.parse(readFileSync(join(raiz, "ejemplos", f), "utf8"));
    const sh = dibujar(e);
    assert.match(sh.svg, /^<svg/);
    assert.ok(sh.w > 50 && sh.h > 50);
    for (const ext of ["svg", "png", "pdf"]) {
      const r = await guardarEsquema(e, join(tmp, `${f}.${ext}`));
      assert.ok(statSync(r.archivo).size > 1000, `${ext} vacío`);
    }
  });

test("documento con esquemas en DOCX, PDF y MD", async () => {
  const md = readFileSync(join(raiz, "ejemplos/punto-de-luz-conmutado.md"), "utf8");
  for (const ext of ["docx", "pdf", "md"]) {
    const fs = await guardarDocumento(md, join(tmp, `doc.${ext}`));
    assert.ok(statSync(fs[0]).size > 500);
  }
});

test("las tres vistas del mismo circuito", () => {
  const e = JSON.parse(readFileSync(join(raiz, "ejemplos/conmutada-funcional.json"), "utf8"));
  for (const tipo of ["funcional", "multifilar", "unifilar"]) assert.ok(dibujar({ ...e, tipo }).svg.length > 2000);
});

test("errores claros", () => {
  assert.throws(() => dibujar({ tipo: "funcional" } as any), /circuito/);
  assert.throws(() => dibujar({ tipo: "funcional", circuito: { ramas: [["S1 cafetera"]] } } as any), /No reconozco/);
});

test("buscar símbolos y guía", () => {
  assert.ok(searchSymbols("contactor", 5).length > 0);
  assert.ok(guia().includes("cajetin"));
});

test("arranques de motor: directo, inversión y estrella-triángulo", () => {
  for (const arranque of ["directo", "inversion", "estrella-triangulo"] as const) {
    for (const vista of ["potencia", "mando", "ambos"] as const) {
      const r = dibujar({ tipo: "motor", motor: { arranque, vista } } as any);
      assert.ok(r.svg.includes("<svg"), `${arranque} ${vista}`);
    }
  }
  const et = dibujar({ tipo: "motor", motor: { arranque: "estrella-triangulo" } } as any).svg;
  for (const ref of ["KM1", "KM2", "KM3", "KT1", "M1"]) assert.ok(et.includes(ref), ref);
});

test("colores de conductores, notas y cuestionario en la guía", () => {
  const base = JSON.parse(readFileSync("ejemplos/conmutada-multifilar.json", "utf8"));
  const svg = dibujar({ ...base, colores: "conductores", notas: [{ ref: "S1", texto: "Común a la fase" }] }).svg;
  assert.ok(svg.includes("#8a4b1f") && svg.includes("#1d8fe3") && svg.includes("#e9c418"), "colores L, N y PE");
  assert.ok(svg.includes("COMÚN A LA FASE") || svg.includes("Común a la fase"), "texto de la nota");
  assert.ok(!dibujar(base).svg.includes("#8a4b1f"), "un solo color por defecto");
  assert.throws(() => dibujar({ ...base, notas: [{ ref: "KM9", texto: "x" }] }), /KM9/);
  const g = guia();
  assert.ok(g.includes("preguntas de diagnóstico") && g.includes("colores"));
});

test("revisión eléctrica del cuadro", () => {
  const bien = JSON.parse(readFileSync(join(raiz, "ejemplos/cuadro-vivienda.json"), "utf8"));
  assert.deepEqual(revisar(bien), []);
  const mal = {
    tipo: "cuadro",
    cuadro: {
      acometida: ["ICP 40 A"], general: "IGA 25 A",
      diferenciales: [{ valor: "25 A 300 mA", circuitos: [
        { nombre: "Alumbrado", pia: "16 A", seccion: "1,5 mm²" },
        { nombre: "Horno", pia: "32 A", seccion: "6 mm²" },
        { nombre: "Raro", pia: "10 A", seccion: "3 mm²" },
        { nombre: "Sin datos" },
      ] }, { valor: "20 A", circuitos: [{ nombre: "Tomas", pia: "16 A", seccion: "2,5 mm²" }] }],
    },
  } as any;
  const av = revisar(mal).join("\n");
  for (const t of [/ICP \(40 A\) es mayor que el IGA/, /300 mA no protege/, /«Alumbrado»: PIA de 16 A con cable de 1.5 mm²/, /«Horno»: el PIA \(32 A\) es mayor que el IGA/, /«Raro»: 3 mm² no es una sección normalizada/, /«Sin datos»: falta el calibre/, /«Sin datos»: falta la sección/, /Diferencial 2 \(20 A\): falta la sensibilidad/, /Diferencial 2 \(20 A\): su calibre \(20 A\) es menor que el del IGA/])
    assert.match(av, t);
});

test("vivienda: el PIA de la alimentación es 1P+N salvo que se pida 1P", async () => {

  assert.ok(pdeN("PIA 10 A") && pdeN("PIA 1P+N 16 A") && pdeN("magnetotérmico 2P 10 A"));
  assert.ok(!pdeN("PIA 1P 10 A") && !pdeN("fusible 10 A"));
  const base = { tipo: "funcional", circuito: { alimentacion: { proteccion: "PIA 10 A" }, ramas: [["S1 interruptor", "E1 lámpara"]] } };
  const pn = await dibujar(base as any);
  const uno = await dibujar({ ...base, circuito: { ...base.circuito, alimentacion: { proteccion: "PIA 1P 10 A" } } } as any);
  assert.match(pn.svg, /N/);
  assert.notEqual(pn.svg.length, uno.svg.length);
});

test("cuadro con un solo diferencial y un circuito (barra de longitud cero)", () => {
  const e = { tipo: "cuadro", cuadro: { acometida: ["CGP 63 A", "contador"], general: "IGA 25 A", diferenciales: [{ valor: "40 A 30 mA", circuitos: [{ ref: "C1", nombre: "Alumbrado", pia: "10 A", seccion: "1,5 mm²" }] }] } };
  assert.ok(dibujar(e as any).svg.includes("ALUMBRADO"));
});

test("planta: escala normalizada según quepa, en el cajetín, y puerta hacia fuera de la estancia", () => {
  const base = { tipo: "planta", planta: { estancias: [{ nombre: "Cocina", x: 0, y: 0, ancho: 4, largo: 3 }], puertas: [{ x: 1, y: 3, ancho: 0.8, pared: "h", abre: "fuera" }], elementos: [{ ref: "E1", tipo: "lampara", x: 2, y: 1.5 }] } };
  assert.match(dibujar(base as any).svg, />1:(20|25|50)</);
  const casa = { ...base, planta: { ...base.planta, estancias: [{ nombre: "Casa", x: 0, y: 0, ancho: 14, largo: 9 }] } };
  assert.match(dibujar(casa as any).svg, />1:(75|100)</);
  assert.match(dibujar({ ...base, cajetin: { escala: "1:10" } } as any).svg, />1:10</);
  // sin retícula el cajetín (y la escala) sigue saliendo
  assert.match(dibujar({ ...base, hoja: { reticula: "no" } } as any).svg, />1:(20|25|50)</);
  // la estancia de dentro se descuenta del área de la de fuera
  const enL = { ...base, planta: { ...base.planta, estancias: [{ nombre: "Estudio", x: 0, y: 0, ancho: 6, largo: 4 }, { nombre: "Baño", x: 4, y: 2, ancho: 2, largo: 2 }] } };
  assert.ok(escena(enL as any, 50).texts.some((t) => t.t.includes("20,0 m²")));
  // hoja de la puerta: en la pared de abajo, «fuera» va hacia +y (debajo de la pared)
  const sc = escena(base as any, 50);
  const hoja = sc.polys.find((q) => q.grosor === 0.25)!;
  assert.ok(hoja.pts[1][1] > hoja.pts[0][1]);
});
