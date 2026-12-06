// Guardar un esquema suelto según la extensión: .svg, .png o .pdf.
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { dibujar, Esquema } from "../engine/index";
import { svgToPng } from "./png";
import { svgToPdf } from "./pdf";

export async function guardarEsquema(e: Esquema, salida: string, o: { dpi?: number } = {}): Promise<{ archivo: string; w: number; h: number; escala?: string }> {
  mkdirSync(dirname(salida), { recursive: true });
  const ext = salida.toLowerCase().split(".").pop();
  if (ext === "pdf") {
    const sh = dibujar(e, { grano: false });
    writeFileSync(salida, await svgToPdf([sh]));
    return { archivo: salida, w: sh.w, h: sh.h, escala: sh.escala };
  }
  const sh = dibujar(e);
  if (ext === "svg") writeFileSync(salida, sh.svg);
  else if (ext === "png") writeFileSync(salida, await svgToPng(sh.svg, sh.w, o.dpi ?? 200));
  else throw new Error("Formato no admitido: usa .svg, .png o .pdf (o .docx/.md con «documento»).");
  return { archivo: salida, w: sh.w, h: sh.h, escala: sh.escala };
}

/** Varias hojas en un PDF. */
export async function guardarPdf(es: Esquema[], salida: string): Promise<string> {
  mkdirSync(dirname(salida), { recursive: true });
  writeFileSync(salida, await svgToPdf(es.map((e) => dibujar(e, { grano: false }))));
  return salida;
}
