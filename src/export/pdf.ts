// PDF vectorial con pdfkit + svg-to-pdfkit y las fuentes incluidas (incrustadas en el PDF).
import { fontFiles } from "../engine/text";
import type { Bloque, PieDoc } from "./doc";
import { medirFigura, esFormula, PAGINA } from "./maqueta";
import { tramos, pieFigura } from "./doc";

// eslint-disable-next-line @typescript-eslint/no-var-requires
const PDFDocument = require("pdfkit");
// eslint-disable-next-line @typescript-eslint/no-var-requires
const SVGtoPDF = require("svg-to-pdfkit");

const MM = 72 / 25.4;

function registrar(doc: any) {
  for (const f of fontFiles()) doc.registerFont(`${f.family}-${f.weight}`, f.path);
}

/** Cambia font-family+font-weight por el nombre de la fuente registrada con ese peso. */
function fijarFuentes(svg: string): string {
  return svg.replace(/font-family="([^"]+)" font-weight="(\d+)"/g, (_m, lista: string, w) => {
    // «Caveat, Stack Sans Text»: la primera incluida (los signos que le faltan ya van en su <tspan>)
    const fam = lista.split(",").map((f) => f.trim().replace(/^['"]|['"]$/g, "")).find((f) => fontFiles().some((x) => x.family === f));
    const c = fontFiles().filter((f) => f.family === fam);
    const best = (c.length ? c : fontFiles()).reduce((a, b) => (Math.abs(b.weight - Number(w)) < Math.abs(a.weight - Number(w)) ? b : a));
    return `font-family="${best.family}-${best.weight}"`;
  });
}

function fin(doc: any): Promise<Buffer> {
  return new Promise((res) => {
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => res(Buffer.concat(chunks)));
    doc.end();
  });
}

/** Una o varias hojas (cada SVG en su página, a su tamaño real en mm). */
export async function svgToPdf(hojas: { svg: string; w: number; h: number }[]): Promise<Buffer> {
  const doc = new PDFDocument({ autoFirstPage: false, info: { Producer: "Scheme Studio", Creator: "Scheme Studio" } });
  registrar(doc);
  for (const h of hojas) {
    doc.addPage({ size: [h.w * MM, h.h * MM], margin: 0 });
    SVGtoPDF(doc, fijarFuentes(h.svg), 0, 0, { width: h.w * MM, height: h.h * MM, assumePt: false, fontCallback: (f: string) => f });
  }
  return fin(doc);
}

export async function pdfDocumento(bloques: Bloque[], titulo?: string, pie: PieDoc = {}): Promise<Buffer> {
  const M = PAGINA.margen * MM;
  const doc = new PDFDocument({ size: "A4", margin: M, bufferPages: true, info: { Producer: "Scheme Studio", Title: titulo || "Documento" } });
  registrar(doc);
  const ink = "#1e2a55";
  const ancho = () => doc.page.width - 2 * M;
  const abajo = () => doc.page.height - M - 14; // el pie de página ocupa la última franja
  if (titulo) doc.font("Stack Sans Text-300").fontSize(24).fillColor(ink).text(titulo).moveDown(0.6);
  let fig = 0;
  let n = 0;
  let enLista = false;
  for (let k = 0; k < bloques.length; k++) {
    const b = bloques[k];
    const numerada = b.k === "li" && !!b.num;
    n = numerada ? (enLista ? n + 1 : 1) : 0;
    enLista = numerada;
    if (b.k === "h") {
      // un título no se queda solo al final de la página
      if (doc.y + 60 > abajo()) doc.addPage();
      doc.moveDown(0.4).font("Stack Sans Text-500").fontSize([18, 15, 13, 12][b.nivel - 1]).fillColor(ink).text(b.t).moveDown(0.3);
    } else if (b.k === "p" && esFormula(b.t)) {
      doc.moveDown(0.3).font("Stack Sans Text-400").fontSize(13).fillColor(ink).text(b.t, M, doc.y, { width: ancho(), align: "center" }).moveDown(0.6);
    } else if (b.k === "p" || b.k === "li") {
      const marca = b.k === "li" ? (b.num ? `${n}.  ` : "•  ") : "";
      const ts = tramos(marca + b.t);
      doc.fontSize(11).fillColor("#111");
      ts.forEach((r, i) => doc.font(r.b ? "Stack Sans Text-600" : "Stack Sans Text-400").text(r.t, M + (b.k === "li" ? 8 : 0), undefined, { width: ancho() - (b.k === "li" ? 8 : 0), continued: i < ts.length - 1 }));
      doc.moveDown(b.k === "li" ? 0.2 : 0.4);
    } else {
      const m = medirFigura(b.wmm, b.hmm);
      const w = m.wmm * MM, h = m.hmm * MM;
      const altoPie = b.pie ? 22 : 0;
      fig++;
      if (m.orientacion === "horizontal") doc.addPage({ size: "A4", layout: "landscape", margin: M });
      else if (doc.y + h + altoPie > abajo()) doc.addPage({ size: "A4", layout: "portrait", margin: M }); // imagen y pie siempre juntos
      const x = M + (ancho() - w) / 2;
      SVGtoPDF(doc, fijarFuentes(b.svgPdf), x, doc.y, { width: w, height: h, preserveAspectRatio: "xMidYMid meet", fontCallback: (f: string) => f });
      doc.y += h + 4;
      if (b.pie) doc.font("Stack Sans Text-400").fontSize(9).fillColor(ink).text(pieFigura(fig, b.pie), M, doc.y, { width: ancho(), align: "center" });
      doc.moveDown(0.8);
      doc.x = M;
      if (m.orientacion === "horizontal" && k < bloques.length - 1) doc.addPage({ size: "A4", layout: "portrait", margin: M });
    }
  }
  // pie de página en todas: autor y centro a la izquierda, «Página X de Y» a la derecha
  const quien = [pie.autor, pie.centro].filter(Boolean).join(" · ");
  const r = doc.bufferedPageRange();
  for (let i = r.start; i < r.start + r.count; i++) {
    doc.switchToPage(i);
    const y = doc.page.height - M + 4;
    const ab = doc.page.margins.bottom;
    doc.page.margins.bottom = 0; // escribir en el margen sin que pdfkit abra otra página
    doc.font("Stack Sans Text-400").fontSize(8).fillColor("#6a7180");
    if (quien) doc.text(quien, M, y, { width: ancho() / 2, lineBreak: false });
    doc.text(`Página ${i - r.start + 1} de ${r.count}`, M + ancho() / 2, y, { width: ancho() / 2, align: "right", lineBreak: false });
    doc.page.margins.bottom = ab;
  }
  return fin(doc);
}
