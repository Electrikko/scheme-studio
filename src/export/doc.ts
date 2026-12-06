// Documentos con texto y esquemas entre medias: Markdown de entrada → DOCX, PDF o Markdown + imágenes.
// Un esquema va en un bloque ```cajetin con su JSON (el mismo que acepta dibujar_esquema),
// o como {"ref": "nombre"} si ya se dibujó antes en la misma llamada.
import { writeFileSync, mkdirSync, readFileSync } from "node:fs";
import { join, basename, dirname } from "node:path";
import { dibujar, Esquema } from "../engine/index";
import { svgToPng } from "./png";
import { svgToPdf, pdfDocumento } from "./pdf";
import { fontFor } from "../engine/text";
import { medirFigura, esFormula, PAGINA } from "./maqueta";

export type Bloque =
  | { k: "h"; nivel: number; t: string }
  | { k: "p"; t: string }
  | { k: "li"; t: string; num?: boolean }
  | { k: "img"; png: Buffer; svg: string; svgPdf: string; wmm: number; hmm: number; pie?: string; nombre: string };

export async function leerMarkdown(md: string, esquemas: Record<string, Esquema> = {}, ajustar: (e: Esquema) => Esquema = (e) => e): Promise<Bloque[]> {
  const out: Bloque[] = [];
  const lines = md.replace(/\r/g, "").split("\n");
  let para: string[] = [];
  let n = 0;
  const flush = () => {
    if (para.length) out.push({ k: "p", t: para.join(" ") });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const fence = l.match(/^```\s*(cajetin|esquema)\s*$/i);
    if (fence) {
      flush();
      const body: string[] = [];
      for (i++; i < lines.length && !/^```\s*$/.test(lines[i]); i++) body.push(lines[i]);
      let spec: any;
      try {
        spec = JSON.parse(body.join("\n"));
      } catch (e) {
        throw new Error(`El bloque de esquema nº ${n + 1} no es JSON válido: ${(e as Error).message}`);
      }
      if (spec.ref && esquemas[spec.ref]) spec = { ...esquemas[spec.ref], ...spec };
      const pie = spec.pie;
      // dentro de un documento: solo el dibujo, ajustado, sin marco, retícula ni rótulos (el pie de figura ya lo nombra),
      // salvo que el bloque pida otra hoja
      const e: Esquema = { compacto: true, ...ajustar(spec), hoja: { formato: "ajustada", marco: "ninguno", reticula: "no", ...(spec.hoja || {}) } };
      // sin grano: el ruido del papel multiplica el peso del PNG por 20 dentro de un documento
      const sh = dibujar(e, { grano: false });
      const png = await svgToPng(sh.svg, sh.w, 220);
      n++;
      out.push({ k: "img", png, svg: sh.svg, svgPdf: sh.svg, wmm: sh.w, hmm: sh.h, pie, nombre: `esquema-${n}` });
      continue;
    }
    const h = l.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      flush();
      out.push({ k: "h", nivel: h[1].length, t: h[2] });
      continue;
    }
    const li = l.match(/^\s*([-*]|\d+[.)])\s+(.*)$/);
    if (li) {
      flush();
      out.push({ k: "li", t: li[2], num: /\d/.test(li[1]) });
      continue;
    }
    if (!l.trim()) {
      flush();
      continue;
    }
    para.push(l.trim());
  }
  flush();
  return out;
}

/** «Figura 2. …», sin repetir si el pie ya empieza por «Figura 2:» */
export function pieFigura(n: number, pie: string): string {
  return /^\s*fig(ura)?\.?\s*\d+/i.test(pie) ? pie.trim() : `Figura ${n}. ${pie}`;
}

/** **negrita** → tramos */
export function tramos(t: string): { t: string; b: boolean }[] {
  return t.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((s) => (s.startsWith("**") ? { t: s.slice(2, -2), b: true } : { t: s, b: false }));
}

const ES = { value: "es-ES", eastAsia: "es-ES", bidirectional: "es-ES" };

/** Datos del pie de página: autor y centro (los de la app). */
export interface PieDoc { autor?: string; centro?: string }

export async function docx(bloques: Bloque[], titulo?: string, pie: PieDoc = {}): Promise<Buffer> {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const D = require("docx");
  const ink = "1E2A55";
  const F = "Stack Sans Text";
  const run = (t: string, o: any = {}) => new D.TextRun({ language: ES, text: t, font: F, ...o });
  const mm = (v: number) => Math.round((v / 25.4) * 96); // px a 96 ppp, como pide ImageRun
  // cada página horizontal es una sección aparte; el resto va en secciones verticales
  const secciones: { horizontal: boolean; children: any[] }[] = [{ horizontal: false, children: [] }];
  const actual = () => secciones[secciones.length - 1];
  const nueva = (horizontal: boolean) => { if (actual().children.length || actual().horizontal !== horizontal) secciones.push({ horizontal, children: [] }); };
  if (titulo) actual().children.push(new D.Paragraph({ keepNext: true, children: [run(titulo, { size: 40, color: ink })], spacing: { after: 240 } }));
  let fig = 0;
  let lista = 0; // cada lista numerada empieza en 1
  let enLista = false;
  for (const b of bloques) {
    const numerada = b.k === "li" && !!b.num;
    if (numerada && !enLista) lista++;
    enLista = numerada;
    const c = actual().children;
    if (b.k === "h") c.push(new D.Paragraph({ keepNext: true, heading: [D.HeadingLevel.HEADING_1, D.HeadingLevel.HEADING_2, D.HeadingLevel.HEADING_3, D.HeadingLevel.HEADING_4][b.nivel - 1], children: [run(b.t, { color: ink })] }));
    else if (b.k === "p" && esFormula(b.t)) c.push(new D.Paragraph({ alignment: D.AlignmentType.CENTER, spacing: { before: 120, after: 200 }, children: [run(b.t, { size: 26, color: ink })] }));
    else if (b.k === "p") c.push(new D.Paragraph({ children: tramos(b.t).map((r) => run(r.t, { bold: r.b })), spacing: { after: 120 } }));
    else if (b.k === "li")
      c.push(new D.Paragraph({
        ...(b.num ? { numbering: { reference: "numeros", level: 0, instance: lista } } : { bullet: { level: 0 } }),
        spacing: { after: 60 },
        children: tramos(b.t).map((r) => run(r.t, { bold: r.b })),
      }));
    else if (b.k === "img") {
      const m = medirFigura(b.wmm, b.hmm);
      fig++;
      if (m.orientacion === "horizontal") nueva(true);
      const dst = actual().children;
      dst.push(new D.Paragraph({
        alignment: D.AlignmentType.CENTER,
        keepNext: !!b.pie, // la imagen no se separa de su pie
        keepLines: true,
        spacing: { before: 120, after: 80 },
        children: [new D.ImageRun({ type: "png", data: b.png, transformation: { width: mm(m.wmm), height: mm(m.hmm) }, altText: { title: b.nombre, description: b.pie || b.nombre, name: b.nombre } })],
      }));
      if (b.pie) dst.push(new D.Paragraph({ alignment: D.AlignmentType.CENTER, children: [run(pieFigura(fig, b.pie), { italics: true, size: 18, color: ink })], spacing: { after: 240 } }));
      if (m.orientacion === "horizontal") nueva(false);
    }
  }
  // pie de página: autor y centro a la izquierda, «Página X de Y» a la derecha
  const quien = [pie.autor, pie.centro].filter(Boolean).join(" · ");
  const piePagina = () =>
    new D.Footer({
      children: [new D.Paragraph({
        tabStops: [{ type: D.TabStopType.RIGHT, position: D.TabStopPosition.MAX }],
        children: [
          run(quien, { size: 16, color: "6A7180" }),
          run("\tPágina ", { size: 16, color: "6A7180" }),
          new D.TextRun({ language: ES, font: F, size: 16, color: "6A7180", children: [D.PageNumber.CURRENT] }),
          run(" de ", { size: 16, color: "6A7180" }),
          new D.TextRun({ language: ES, font: F, size: 16, color: "6A7180", children: [D.PageNumber.TOTAL_PAGES] }),
        ],
      })],
    });
  // en español de España: si no, Word lo marca como inglés y subraya todo
  const fonts = [{ name: F, data: readFileSync(fontFor(F, 400).path), bold: readFileSync(fontFor(F, 700).path) }];
  const margen = Math.round((PAGINA.margen / 25.4) * 1440);
  const doc = new D.Document({
    fonts,
    numbering: { config: [{ reference: "numeros", levels: [{ level: 0, format: D.LevelFormat.DECIMAL, text: "%1.", alignment: D.AlignmentType.LEFT, style: { paragraph: { indent: { left: 400, hanging: 300 } } } }] }] },
    styles: {
      default: {
        document: { run: { font: F, size: 22, language: ES } },
        ...Object.fromEntries(["heading1", "heading2", "heading3", "heading4", "title"].map((h) => [h, { run: { language: ES } }])),
      },
    },
    sections: secciones
      .filter((x) => x.children.length)
      .map((x) => ({
        properties: { page: { size: { orientation: x.horizontal ? D.PageOrientation.LANDSCAPE : D.PageOrientation.PORTRAIT, width: 11906, height: 16838 }, margin: { top: margen, bottom: margen, left: margen, right: margen } } },
        footers: { default: piePagina() },
        children: x.children,
      })),
  });
  return D.Packer.toBuffer(doc);
}

export async function guardarDocumento(md: string, salida: string, o: { titulo?: string; esquemas?: Record<string, Esquema>; ajustar?: (e: Esquema) => Esquema; pie?: PieDoc } = {}): Promise<string[]> {
  const bloques = await leerMarkdown(md, o.esquemas, o.ajustar);
  mkdirSync(dirname(salida), { recursive: true });
  const ext = salida.toLowerCase().split(".").pop();
  if (ext === "docx") {
    writeFileSync(salida, await docx(bloques, o.titulo, o.pie));
    return [salida];
  }
  if (ext === "pdf") {
    writeFileSync(salida, await pdfDocumento(bloques, o.titulo, o.pie));
    return [salida];
  }
  if (ext === "md") {
    // Markdown con las imágenes en una carpeta al lado
    const dir = salida.replace(/\.md$/i, "") + "-imagenes";
    mkdirSync(dir, { recursive: true });
    const files: string[] = [salida];
    const txt: string[] = o.titulo ? [`# ${o.titulo}`, ""] : [];
    for (const b of bloques) {
      if (b.k === "h") txt.push("#".repeat(b.nivel) + " " + b.t, "");
      else if (b.k === "p") txt.push(b.t, "");
      else if (b.k === "li") txt.push((b.num ? "1. " : "- ") + b.t); // Markdown renumera solo
      else {
        const f = join(dir, b.nombre + ".png");
        writeFileSync(f, b.png);
        writeFileSync(f.replace(/\.png$/, ".svg"), b.svg);
        files.push(f);
        txt.push("", `![${b.pie || b.nombre}](${basename(dir)}/${b.nombre}.png)`, "");
      }
    }
    writeFileSync(salida, txt.join("\n"));
    return files;
  }
  throw new Error("Formato de documento no admitido: usa .docx, .pdf o .md");
}

export { svgToPdf };
