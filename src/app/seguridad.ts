// Lo que llega de la ventana no se cree a ciegas: ajustes con lista blanca y rutas solo dentro de la carpeta.
// Sin Electron, para que lo prueben los tests.
import { resolve, relative, isAbsolute, extname, sep } from "node:path";
import { realpathSync, existsSync, statSync } from "node:fs";
import { TEMAS } from "../engine/theme";
import { MODOS, COLORES, TRAZOS, GROSORES, CAJETINES, FORMATOS, ORIENTACIONES } from "../engine/ajustes";

const es = (v: unknown, ok: readonly string[]): v is string => typeof v === "string" && ok.includes(v);
const USOS = new Set(["estudiar", "clase", "trabajo", "otro"]);
const texto = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max) : undefined);

/** Solo las claves que conoce la app, con su tipo. Lo demás se descarta. */
export function limpiarAjustes(a: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!a || typeof a !== "object" || Array.isArray(a)) return out;
  const o = a as Record<string, unknown>;
  if (typeof o.tema === "string" && Object.hasOwn(TEMAS, o.tema)) out.tema = o.tema;
  if (es(o.modo, MODOS)) out.modo = o.modo;
  if (es(o.colores, COLORES)) out.colores = o.colores;
  if (es(o.trazo, TRAZOS)) out.trazo = o.trazo;
  if (es(o.grosor, GROSORES)) out.grosor = o.grosor;
  if (es(o.estiloCajetin, CAJETINES)) out.estiloCajetin = o.estiloCajetin;
  if (o.hoja && typeof o.hoja === "object" && !Array.isArray(o.hoja)) {
    const h = o.hoja as Record<string, unknown>;
    const hoja: Record<string, string> = {};
    if (es(h.formato, FORMATOS)) hoja.formato = h.formato;
    if (es(h.orientacion, ORIENTACIONES)) hoja.orientacion = h.orientacion;
    if (Object.keys(hoja).length) out.hoja = hoja;
  }
  if (typeof o.marco === "boolean") out.marco = o.marco;
  if (typeof o.uso === "string" && USOS.has(o.uso)) out.uso = o.uso;
  if (o.apariencia === "oscuro" || o.apariencia === "claro") out.apariencia = o.apariencia;
  if (typeof o.onboarding === "boolean") out.onboarding = o.onboarding;
  for (const k of ["autor", "centro"] as const) if (o[k] !== undefined) out[k] = texto(o[k], 80) ?? "";
  if (Array.isArray(o.ias)) out.ias = o.ias.filter((x): x is string => typeof x === "string" && /^[a-z0-9-]{1,24}$/.test(x)).slice(0, 20);
  return out;
}

const EXT = new Set([".pdf", ".png", ".svg", ".docx", ".md"]);

/** La ruta real (sin «..» ni enlaces) si está dentro de la carpeta y es un esquema; si no, error. */
export function rutaDeEsquema(carpeta: string, p: unknown): string {
  if (typeof p !== "string" || !p || p.includes("\0")) throw new Error("Ruta no válida");
  if (!EXT.has(extname(p).toLowerCase())) throw new Error("Solo abro esquemas (PDF, PNG, SVG, DOCX o MD).");
  const base = existsSync(carpeta) ? realpathSync(carpeta) : resolve(carpeta);
  const r = existsSync(p) ? realpathSync(p) : resolve(p);
  const rel = relative(base, r);
  if (!rel || rel.startsWith("..") || isAbsolute(rel) || rel.split(sep).includes("..")) throw new Error("Solo abro archivos de la carpeta de Scheme Studio.");
  if (!EXT.has(extname(r).toLowerCase())) throw new Error("Solo abro esquemas (PDF, PNG, SVG, DOCX o MD).");
  return r;
}

/** Una carpeta dentro de la de Scheme Studio («» es la raíz), con su ruta real; si sale de ella o no es carpeta, error. */
export function rutaDeCarpeta(carpeta: string, rel: unknown): string {
  if (typeof rel !== "string" || rel.includes("\0") || rel.length > 1024) throw new Error("Ruta no válida");
  const base = realpathSync(carpeta);
  const pedida = resolve(base, rel);
  if (!existsSync(pedida)) throw new Error("Esa carpeta ya no existe.");
  const r = realpathSync(pedida);
  const d = relative(base, r);
  if (d.startsWith("..") || isAbsolute(d) || d.split(sep).includes("..")) throw new Error("Solo abro carpetas de Scheme Studio.");
  if (!statSync(r).isDirectory()) throw new Error("No es una carpeta.");
  return r;
}

/** Nombre de carpeta nueva: sin barras, puntos al principio ni caracteres que Windows no acepta. */
export function nombreDeCarpeta(n: unknown, para = "una carpeta", max = 80): string {
  const t = typeof n === "string" ? n.replace(/[\u0000-\u001f\u007f]/g, "").trim() : "";
  if (!t || t.length > max || /[\\/:*?"<>|]/.test(t) || t.startsWith(".") || /[. ]$/.test(t)) throw new Error(`Ese nombre no vale para ${para}.`);
  return t;
}

/** Enlaces que la app puede abrir en el navegador. */
const HOSTS = new Set(["claude.ai", "claude.com", "support.claude.com", "docs.claude.com", "code.claude.com", "github.com", "qelectrotech.org", "cursor.com", "code.visualstudio.com", "windsurf.com", "lmstudio.ai"]);
export function enlacePermitido(u: unknown): boolean {
  if (typeof u !== "string") return false;
  try {
    const url = new URL(u);
    return url.protocol === "https:" && !url.username && !url.password && !url.port && HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}
