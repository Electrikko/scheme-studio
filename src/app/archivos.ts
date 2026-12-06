// Operaciones con archivos dentro de la carpeta de esquemas: buscar, renombrar, duplicar, mover e importar.
// Sin Electron, para poder probarlas. Todo pasa por rutaDeCarpeta / rutaDeEsquema: nada sale de la carpeta.
import { cpSync, copyFileSync, existsSync, readdirSync, renameSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, extname, join, relative, sep, isAbsolute } from "node:path";
import { rutaDeCarpeta, rutaDeEsquema, nombreDeCarpeta } from "./seguridad";
import { moverComentarios } from "./comentarios";

export const EXT = new Set([".pdf", ".png", ".svg", ".docx", ".md"]);

/** Lo que se mueve, se renombra o va a la papelera: una carpeta (por su ruta relativa) o un esquema (por su ruta). */
export type Ref = { tipo: "carpeta"; rel: string } | { tipo: "archivo"; ruta: string };

export interface Hallazgo { tipo: "carpeta" | "archivo"; nombre: string; rel: string; ruta: string; fecha: number; ext: string }

const plano = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Ruta real de lo que se pide, comprobando que está dentro de la carpeta. La raíz no cuenta. */
export function rutaDe(base: string, r: Ref): string {
  if (r?.tipo === "carpeta") {
    if (!r.rel) throw new Error("La carpeta principal no se puede tocar.");
    return rutaDeCarpeta(base, r.rel);
  }
  if (r?.tipo === "archivo") return rutaDeEsquema(base, r.ruta);
  throw new Error("No sé qué es eso.");
}

/** Un nombre que no exista todavía en la carpeta: «x.pdf», «x (2).pdf», «x (3).pdf»… */
export function nombreLibre(dir: string, nombre: string): string {
  if (!existsSync(join(dir, nombre))) return nombre;
  const ext = statSafe(join(dir, nombre))?.isDirectory() ? "" : extname(nombre);
  const raiz = (ext ? nombre.slice(0, -ext.length) : nombre).replace(/ \(\d+\)$/, "");
  for (let i = 2; i < 1000; i++) {
    const n = `${raiz} (${i})${ext}`;
    if (!existsSync(join(dir, n))) return n;
  }
  throw new Error("Hay demasiadas copias con ese nombre.");
}
const statSafe = (p: string) => { try { return statSync(p); } catch { return null; } };
/** Los comentarios de un esquema van con él; si no se pueden mover, el esquema ya está movido y no se deshace. */
const conComentarios = (origen: string, destino: string) => { try { moverComentarios(origen, destino); } catch { /* sin comentarios */ } };

/**
 * Busca por nombre en toda la carpeta (sin acentos ni mayúsculas; cada palabra tiene que estar).
 * Sin texto devuelve los esquemas más recientes. Primero lo que empieza igual, luego lo más nuevo.
 */
export function buscar(base: string, texto: unknown, max = 40): Hallazgo[] {
  const raiz = rutaDeCarpeta(base, "");
  const palabras = plano(typeof texto === "string" ? texto.slice(0, 120) : "").split(/\s+/).filter(Boolean);
  const out: (Hallazgo & { p: number })[] = [];
  let vistos = 0;
  const recorrer = (dir: string, hondo: number) => {
    if (hondo > 8 || vistos > 20000) return;
    let ents;
    try { ents = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const d of ents) {
      vistos++;
      if (d.name.startsWith(".")) continue;
      const p = join(dir, d.name);
      const esCarpeta = d.isDirectory();
      if (!esCarpeta && !(d.isFile() && EXT.has(extname(d.name).toLowerCase()))) continue;
      const n = plano(d.name);
      const vale = palabras.length ? palabras.every((w) => n.includes(w)) : !esCarpeta;
      if (vale) {
        const st = statSafe(p);
        if (st)
          out.push({
            tipo: esCarpeta ? "carpeta" : "archivo",
            nombre: d.name,
            rel: relative(raiz, esCarpeta ? p : dir),
            ruta: p,
            fecha: st.mtimeMs,
            ext: esCarpeta ? "" : extname(d.name).slice(1).toLowerCase(),
            p: palabras.length && n.startsWith(palabras[0]) ? 1 : 0,
          });
      }
      if (esCarpeta) recorrer(p, hondo + 1);
    }
  };
  recorrer(raiz, 0);
  out.sort((a, b) => b.p - a.p || b.fecha - a.fecha);
  return out.slice(0, palabras.length ? max : 12).map(({ p: _, ...h }) => h);
}

/** Cambia el nombre. A un esquema se le mantiene la extensión aunque se escriba otra. Devuelve la ruta nueva. */
export function renombrar(base: string, r: Ref, nuevo: unknown): string {
  const origen = rutaDe(base, r);
  // los esquemas que guarda la IA pueden tener 80 letras más la extensión
  let n = r.tipo === "archivo" ? nombreDeCarpeta(nuevo, "un esquema", 100) : nombreDeCarpeta(nuevo);
  if (r.tipo === "archivo") {
    const ext = extname(origen);
    if (extname(n).toLowerCase() !== ext.toLowerCase()) n += ext;
    if (n === ext) throw new Error("Falta el nombre.");
  }
  const destino = join(dirname(origen), n);
  if (destino === origen) return origen;
  // solo se deja pasar un nombre que ya existe si es el mismo archivo (cambiar mayúsculas en un disco que no las distingue)
  const ya = statSafe(destino), yo = statSync(origen);
  if (ya && (ya.ino !== yo.ino || ya.dev !== yo.dev)) throw new Error("Ya hay algo con ese nombre.");
  renameSync(origen, destino);
  if (r.tipo === "archivo") conComentarios(origen, destino);
  return destino;
}

/** Copia al lado con «(2)». Devuelve la ruta de la copia. */
export function duplicar(base: string, r: Ref): string {
  const origen = rutaDe(base, r);
  const destino = join(dirname(origen), nombreLibre(dirname(origen), basename(origen)));
  if (r.tipo === "carpeta") cpSync(origen, destino, { recursive: true, errorOnExist: true });
  else copyFileSync(origen, destino);
  return destino;
}

/** Mueve carpetas y esquemas a otra carpeta. Si el nombre ya está, se numera. Devuelve las rutas nuevas. */
export function mover(base: string, refs: unknown, destinoRel: unknown): string[] {
  return moverPares(base, refs, destinoRel).map((p) => p.a);
}

/** Lo movido: de dónde venía y dónde ha quedado, para poder deshacerlo. */
export type Par = { tipo: "carpeta" | "archivo"; de: string; a: string };

export function moverPares(base: string, refs: unknown, destinoRel: unknown): Par[] {
  if (!Array.isArray(refs) || refs.length > 500) throw new Error("No sé qué mover.");
  const destino = rutaDeCarpeta(base, destinoRel);
  const hechas: Par[] = [];
  for (const r of refs as Ref[]) {
    const origen = rutaDe(base, r);
    if (dirname(origen) === destino) continue; // ya está ahí
    const dentro = relative(origen, destino);
    if (r.tipo === "carpeta" && (!dentro || (!dentro.startsWith("..") && !isAbsolute(dentro)))) throw new Error("Una carpeta no puede ir dentro de sí misma.");
    const final = join(destino, nombreLibre(destino, basename(origen)));
    renameSync(origen, final);
    if (r.tipo === "archivo") conComentarios(origen, final);
    hechas.push({ tipo: r.tipo, de: origen, a: final });
  }
  return hechas;
}

/** Deshace un mover: cada cosa vuelve a su carpeta (con «(2)» si ya hay otra con su nombre). Devuelve los pares al revés. */
export function devolver(base: string, pares: unknown): Par[] {
  if (!Array.isArray(pares) || pares.length > 500) throw new Error("No sé qué devolver.");
  const raiz = rutaDeCarpeta(base, "");
  const hechas: Par[] = [];
  for (const p of pares as Par[]) {
    if (!p || (p.tipo !== "carpeta" && p.tipo !== "archivo") || typeof p.de !== "string" || typeof p.a !== "string") continue;
    const ahora = p.tipo === "archivo" ? rutaDeEsquema(base, p.a) : rutaDeCarpeta(base, relative(raiz, p.a));
    if (!existsSync(ahora)) continue;
    const dir = rutaDeCarpeta(base, relative(raiz, dirname(p.de)));
    if (dirname(ahora) === dir) continue;
    const final = join(dir, nombreLibre(dir, basename(p.de)));
    renameSync(ahora, final);
    if (p.tipo === "archivo") conComentarios(ahora, final);
    hechas.push({ tipo: p.tipo, de: ahora, a: final });
  }
  return hechas;
}

/**
 * Archivos que se sueltan desde fuera (gestor de archivos, escritorio): se copian a la carpeta.
 * Si ya estaban dentro de la carpeta de esquemas, se mueven (al arrastrar) o se copian (desde «Copiar esquemas aquí…»).
 * Solo esquemas (PDF, PNG, SVG, DOCX, MD). Lo que no se puede, se salta y se sigue con lo demás.
 */
export function importar(base: string, rutas: unknown, destinoRel: unknown, moverSiDentro = true): { hechas: string[]; saltadas: string[] } {
  if (!Array.isArray(rutas) || rutas.length > 500) throw new Error("No sé qué copiar.");
  const destino = rutaDeCarpeta(base, destinoRel);
  const raiz = rutaDeCarpeta(base, "");
  const hechas: string[] = [];
  const saltadas: string[] = [];
  for (const r of rutas) {
    if (typeof r !== "string" || !r || r.includes("\0") || !isAbsolute(r)) { saltadas.push(String(r)); continue; }
    const st = statSafe(r);
    if (!st) { saltadas.push(basename(r)); continue; }
    const real = realpathSync(r);
    const rel = relative(raiz, real);
    const yaDentro = rel && !rel.startsWith("..") && !isAbsolute(rel) && !rel.split(sep).includes("..");
    if (yaDentro && moverSiDentro) {
      try {
        hechas.push(...mover(base, [st.isDirectory() ? { tipo: "carpeta", rel } : { tipo: "archivo", ruta: real }], destinoRel));
      } catch {
        saltadas.push(basename(r));
      }
      continue;
    }
    if (!st.isFile() || !EXT.has(extname(real).toLowerCase()) || st.size > 200e6) { saltadas.push(basename(r)); continue; }
    const final = join(destino, nombreLibre(destino, basename(real)));
    copyFileSync(real, final);
    hechas.push(final);
  }
  return { hechas, saltadas };
}
