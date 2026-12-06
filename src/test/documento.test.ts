// Pruebas de la maqueta de documentos: tamaño y orientación de figuras, fórmulas, listas numeradas y pie de página.
import { test } from "node:test";
import assert from "node:assert/strict";
import { unzipSync, strFromU8 } from "fflate";
import { medirFigura, esFormula, REDUCCION_MIN } from "../export/maqueta";
import { leerMarkdown, docx } from "../export/doc";
import { pdfDocumento } from "../export/pdf";

test("figuras: tamaño natural si cabe, sin agrandar los circuitos sencillos", () => {
  const m = medirFigura(91, 101); // punto de luz simple
  assert.equal(m.orientacion, "vertical");
  assert.ok(m.hmm <= 150 && m.wmm <= 170, JSON.stringify(m));
  assert.ok(m.escala <= 1.15);
  assert.ok(Math.abs(m.wmm / m.hmm - 91 / 101) < 1e-9, "sin deformar");
});

test("figuras anchas: página horizontal cuando en vertical los rótulos no se leerían", () => {
  const m = medirFigura(273, 196); // arranque estrella-triángulo, potencia y mando
  assert.equal(m.orientacion, "horizontal");
  assert.ok(m.escala >= REDUCCION_MIN && m.wmm <= 257 && m.hmm <= 156, JSON.stringify(m));
  assert.equal(medirFigura(191, 121).orientacion, "vertical"); // toma multifilar: cabe a 0,89
  const alta = medirFigura(120, 400); // muy alta: vertical aunque haya que reducir
  assert.equal(alta.orientacion, "vertical");
  assert.ok(alta.hmm <= 150);
});

test("fórmulas", () => {
  for (const t of ["I = U / R", "P = U · I", "E = P · t", "Rt = R1 + R2"]) assert.ok(esFormula(t), t);
  for (const t of ["Despejando sale U = I · R y R = U / I. Las tres formas son la misma ley.", "La tensión (U) es la diferencia de potencial.", "Soluciones: 1) 0,43 A"]) assert.ok(!esFormula(t), t);
});

const MD = `# Prueba

I = U / R

1. Uno
2. Dos

Texto en medio.

1. Otra lista

- viñeta

\`\`\`cajetin
{"tipo": "motor", "motor": {"arranque": "estrella-triangulo"}, "pie": "Motor"}
\`\`\`

Fin.
`;

test("DOCX: listas numeradas, página horizontal para la figura ancha y pie con páginas", async () => {
  const bloques = await leerMarkdown(MD);
  const z = unzipSync(await docx(bloques, undefined, { autor: "Ana", centro: "IES X" }));
  const d = strFromU8(z["word/document.xml"]);
  const num = strFromU8(z["word/numbering.xml"]);
  assert.match(num, /w:numFmt w:val="decimal"/);
  assert.equal((d.match(/<w:numPr>/g) || []).length, 4, "3 numeradas + 1 viñeta");
  const ids = [...d.matchAll(/<w:numId w:val="(\d+)"\/>/g)].map((m) => m[1]);
  assert.notEqual(ids[0], ids[2], "la segunda lista empieza de nuevo");
  assert.equal(ids[0], ids[1]);
  assert.match(d, /w:orient="landscape"/);
  const pg = [...d.matchAll(/<w:pgSz w:w="(\d+)" w:h="(\d+)"[^>]*w:orient="landscape"/g)][0];
  assert.ok(pg && +pg[1] > +pg[2], "horizontal: más ancha que alta");
  assert.match(d, /<w:jc w:val="center"\/>[\s\S]*?I = U \/ R/);
  assert.match(d, /<w:keepNext\/>[\s\S]*?<w:drawing>/);
  const pies = Object.keys(z).filter((k) => /word\/footer\d*\.xml/.test(k)).map((k) => strFromU8(z[k])).join("");
  assert.match(pies, /Ana · IES X/);
  assert.match(pies, /PAGE/);
  assert.match(pies, /NUMPAGES/);
});

test("PDF: se genera con la página horizontal", async () => {
  const pdf = (await pdfDocumento(await leerMarkdown(MD), "Prueba", { autor: "Ana" })).toString("latin1");
  assert.ok(pdf.startsWith("%PDF"));
  const cajas = [...pdf.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((m) => [+m[1], +m[2]]);
  assert.ok(cajas.some(([w, h]) => w > h), "alguna página horizontal");
  assert.ok(cajas.some(([w, h]) => h > w), "y verticales");
});
