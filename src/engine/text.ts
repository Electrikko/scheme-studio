// Medidas de texto con las fuentes incluidas (fontkit), para maquetar sin adivinar anchos.
import { join } from "node:path";
import { readdirSync } from "node:fs";
import { assetsDir } from "./paths";

// eslint-disable-next-line @typescript-eslint/no-var-requires
const fontkit = require("fontkit");

export interface FontFile {
  family: string;
  weight: number;
  path: string;
}

let files: FontFile[] | null = null;
const opened = new Map<string, any>();

/** Fuentes incluidas: assets/fonts/<Familia sin espacios>-<peso>.ttf */
export function fontFiles(): FontFile[] {
  if (!files) {
    const dir = join(assetsDir(), "fonts");
    const fam: Record<string, string> = { StackSansText: "Stack Sans Text", Jost: "Jost", IBMPlexSansCondensed: "IBM Plex Sans Condensed", IBMPlexMono: "IBM Plex Mono" };
    files = readdirSync(dir)
      .filter((f) => f.endsWith(".ttf"))
      .map((f) => {
        const m = f.match(/^(.+)-(\d{3})\.ttf$/);
        if (!m) return null;
        return { family: fam[m[1]] || m[1], weight: Number(m[2]), path: join(dir, f) };
      })
      .filter(Boolean) as FontFile[];
  }
  return files;
}

export function fontFor(family: string, weight: number): FontFile {
  const c = fontFiles().filter((f) => f.family === family);
  const pool = c.length ? c : fontFiles().filter((f) => f.family === "Stack Sans Text");
  return pool.reduce((a, b) => (Math.abs(b.weight - weight) < Math.abs(a.weight - weight) ? b : a));
}

function abrir(ff: FontFile): any {
  let f = opened.get(ff.path);
  if (!f) {
    f = fontkit.openSync(ff.path);
    opened.set(ff.path, f);
  }
  return f;
}

/** Letras que se dibujan mayores que su tamaño nominal para que sus mayúsculas midan lo mismo que las de Stack Sans
 *  (Caveat es pequeña: 610 frente a 710 milésimas). textWidth ya mide con esa escala. */
const ESCALA: Record<string, number> = { Caveat: 1.16 };
/** Letra de respaldo para los signos que no trae (a Caveat le faltan Ω, Δ, φ, √ y →). */
const RESPALDO: Record<string, string> = { Caveat: "Stack Sans Text" };
export const escalaLetra = (family: string) => ESCALA[family] ?? 1;
/** Valor de font-family: la letra y, si la tiene, su respaldo («Caveat, Stack Sans Text»). */
export const familiaCss = (family: string) => (RESPALDO[family] ? `${family}, ${RESPALDO[family]}` : family);

/** Trozos del texto con la letra que los dibuja: los signos que la letra no trae van con su respaldo. */
export function tramosLetra(text: string, family: string, weight: number): [string, string][] {
  const resp = RESPALDO[family];
  if (!resp) return [[text, family]];
  const f = abrir(fontFor(family, weight));
  const out: [string, string][] = [];
  for (const ch of text) {
    const fam = /\s/.test(ch) || f.hasGlyphForCodePoint(ch.codePointAt(0)!) ? family : resp;
    if (out.length && out[out.length - 1][1] === fam) out[out.length - 1][0] += ch;
    else out.push([ch, fam]);
  }
  return out;
}

const f2 = (n: number) => (Math.round(n * 100) / 100).toString();

/** Contenido de un <text>: el texto escapado, con <tspan> en la letra de respaldo para los signos que falten
 *  (resvg cambiaría la línea entera de letra y pdfkit pintaría cuadros vacíos). */
export function textoSvg(t: string, size: number, family: string, weight: number): string {
  const tr = tramosLetra(t, family, weight);
  if (tr.length === 1 && tr[0][1] === family) return esc(t);
  return tr.map(([s, fam]) => (fam === family ? esc(s) : `<tspan font-family="${fam}" font-weight="${weight}" font-size="${f2(size * escalaLetra(fam))}">${esc(s)}</tspan>`)).join("");
}

export function textWidth(text: string, size: number, family = "Stack Sans Text", weight = 500, tracking = 0): number {
  let w = 0;
  for (const [t, fam] of tramosLetra(text, family, weight)) {
    const f = abrir(fontFor(fam, weight));
    w += (f.layout(t).advanceWidth / f.unitsPerEm) * size * escalaLetra(fam);
  }
  return w + tracking * size * Math.max(0, text.length - 1);
}

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Rótulos del plano: en mayúsculas, como en la referencia (las unidades se respetan: mm², kW, mA…). */
export function upper(s: string): string {
  return s
    .split(/(\s+)/)
    .map((w) => (/^\d[\d.,]*\s*(mm²|mm2|mm|cm|kW|kVA|mA|Hz|m)$/.test(w) || /^(mm²|mm|cm|kW|kVA|mA|Hz|Ω|µF|m)[.,;:)]?$/.test(w) ? w : w.toUpperCase()))
    .join("");
}
