// Ajustes de la app como valores por defecto de un esquema. Función pura (no lee archivos ni usa Electron):
// la usan el servidor MCP (aplicarAjustes) y la app (vista previa, visor de Markdown, miniaturas).
import type { Esquema } from "./index";
import type { Hoja } from "./sheet";
import { TEMAS } from "./theme";

/** Valores que aceptan los ajustes (y limpiarAjustes). */
export const MODOS = ["normal", "explicativo", "minimalista", "blueprint"] as const;
export const COLORES = ["uno", "conductores"] as const;
export const TRAZOS = ["limpio", "mano"] as const;
export const GROSORES = ["fino", "normal", "grueso"] as const;
export const CAJETINES = ["completo", "minimo", "sin"] as const;
export const FORMATOS = ["A4", "A3"] as const;
export const ORIENTACIONES = ["horizontal", "vertical"] as const;

const de = <T extends string>(v: unknown, ok: readonly T[]): T | undefined => (typeof v === "string" && (ok as readonly string[]).includes(v) ? (v as T) : undefined);

/** Aplica los ajustes a un esquema solo en lo que el esquema no trae: si la IA pide otra cosa en un esquema, manda el esquema.
 *  Ajustes (como los deja limpiarAjustes): tema, colores, modo, autor, centro, trazo, grosor, estiloCajetin,
 *  hoja {formato: A4|A3, orientacion: horizontal|vertical} y marco (true: letras y números en el borde; false: sin ellos). */
export function conAjustes(e: Esquema, a: Record<string, unknown>): Esquema {
  const out: Esquema = { ...e };
  // el modo de la app solo decide cuando la IA no lo dice; «normal» no quita notas que la IA haya puesto
  const modo = de(a.modo, MODOS);
  if (!out.modo && modo && modo !== "normal") out.modo = modo;
  // en blueprint el tema es el cianotipo (lo pone aplicarModo), no el guardado; si la IA pide un tema, manda el suyo
  if (!out.tema && out.modo !== "blueprint" && typeof a.tema === "string" && Object.hasOwn(TEMAS, a.tema)) out.tema = a.tema;
  const colores = de(a.colores, COLORES);
  if (!out.colores && colores) out.colores = colores;
  const autor = typeof a.autor === "string" ? a.autor : "", centro = typeof a.centro === "string" ? a.centro : "";
  if (autor || centro) out.cajetin = { autor: autor || undefined, centro: centro || undefined, ...(e.cajetin || {}) };
  const trazo = de(a.trazo, TRAZOS);
  if (!out.trazo && trazo) out.trazo = trazo;
  const grosor = de(a.grosor, GROSORES);
  if (!out.grosor && grosor) out.grosor = grosor;
  const caj = de(a.estiloCajetin, CAJETINES);
  if (!out.estiloCajetin && caj) out.estiloCajetin = caj;
  // hoja: tamaño y orientación; marco con coordenadas = retícula «zonas» o «no». Lo que traiga la hoja del esquema gana.
  const h: Hoja = {};
  const ah = a.hoja && typeof a.hoja === "object" && !Array.isArray(a.hoja) ? (a.hoja as Record<string, unknown>) : {};
  const formato = de(ah.formato, FORMATOS), orientacion = de(ah.orientacion, ORIENTACIONES);
  if (formato) h.formato = formato;
  if (orientacion) h.orientacion = orientacion;
  if (typeof a.marco === "boolean") h.reticula = a.marco ? "zonas" : "no";
  if (Object.keys(h).length) out.hoja = { ...h, ...(e.hoja || {}) };
  return out;
}
