// Comentarios para la IA sobre un esquema o documento: se guardan al lado, en una carpeta oculta «.comentarios»,
// para que los lea tanto la app como el servidor MCP (la herramienta leer_comentarios). Sin paso de «enviar»: cada
// comentario está para la IA en cuanto se guarda y pasa solo de nuevo a leído y a hecho (seguimiento.ts). Sin Electron.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, watch, writeFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { estado, type Estado, type Seguimiento } from "./seguimiento";

export { estado, type Estado, type Seguimiento } from "./seguimiento";

export interface Comentario extends Seguimiento {
  /** Fijo aunque cambie el número (lo pone la interfaz al crearlo). */
  id: string;
  n: number;
  texto: string;
  /** Página (1, 2…). */
  pagina: number;
  /** Dónde, de 0 a 1 sobre la página: x desde la izquierda, y desde arriba. */
  x: number;
  y: number;
  /** Texto que había cerca del punto (rótulo del esquema o frase del documento), si se encontró. */
  cerca?: string;
  /** Lo que contesta la IA cuando no lo ha hecho o no hacía falta (resolver_comentarios con «motivo»). */
  respuesta?: string;
}
export interface Comentarios {
  /** Comentario sobre todo el documento o esquema. */
  general: string;
  seguimientoGeneral?: Seguimiento;
  lista: Comentario[];
  /** Imágenes de las páginas con los puntos marcados, al lado del JSON. */
  imagenes?: string[];
}

const DIR = ".comentarios";
export const rutaComentarios = (archivo: string) => join(dirname(archivo), DIR, basename(archivo) + ".json");

const limpiarTexto = (t: unknown, max: number) => (typeof t === "string" ? t.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, max) : "");
const num01 = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
const ms = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined);
/** Sin claves vacías: el JSON y las comparaciones quedan limpios. */
const seg = (t?: number, leido?: number, hecho?: number): Seguimiento => ({ ...(t ? { t } : {}), ...(leido ? { leido } : {}), ...(hecho ? { hecho } : {}) });
const resumen = (s: string) => {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 0).toString(36);
};

/** Lo que llega de la interfaz, con forma y límites. Con «guardado», también el estado (solo lo que ya está en disco). */
export function limpiarComentarios(c: unknown, guardado = false): Comentarios {
  const o = (c && typeof c === "object" ? c : {}) as Record<string, any>;
  // los de antes de los estados: un mismo «enviado» y «leido» para todos
  const antes = seg(ms(o.enviado) ?? 1, ms(o.leido));
  const estadoDe = (x: any): Seguimiento => (!guardado ? {} : ms(x?.t) ? seg(x.t, ms(x.leido), ms(x.hecho)) : antes);
  const usados = new Set<string>();
  const lista = (Array.isArray(o.lista) ? o.lista : []).slice(0, 200).filter((x) => limpiarTexto(x?.texto, 4000)).map((x, i) => {
    const texto = limpiarTexto(x.texto, 4000);
    const cerca = limpiarTexto(x.cerca, 200);
    const pagina = Math.max(1, Math.min(9999, Math.round(Number(x.pagina) || 1)));
    // sin id (de antes, o de fuera): uno fijo sacado del propio comentario
    let id = typeof x.id === "string" && /^[\w-]{1,40}$/.test(x.id) ? x.id : "c" + resumen(`${texto}|${pagina}|${x.x}|${x.y}`);
    if (usados.has(id)) id = `${id.slice(0, 30)}-${i + 1}`;
    usados.add(id);
    const respuesta = guardado ? limpiarTexto(x.respuesta, 1000) : "";
    return { id, n: i + 1, texto, pagina, x: num01(x.x), y: num01(x.y), ...(cerca ? { cerca } : {}), ...(respuesta ? { respuesta } : {}), ...estadoDe(x) };
  });
  const general = limpiarTexto(o.general, 8000);
  return { general, ...(guardado && general ? { seguimientoGeneral: ms(o.seguimientoGeneral?.t) ? estadoDe(o.seguimientoGeneral) : antes } : {}), lista };
}

export function leerComentarios(archivo: string): Comentarios | null {
  try {
    const c = JSON.parse(readFileSync(rutaComentarios(archivo), "utf8"));
    // las imágenes son nombres sueltos al lado del JSON: nada de rutas que salgan de «.comentarios»
    const imagenes = (Array.isArray(c.imagenes) ? c.imagenes : []).filter((n: unknown) => typeof n === "string" && n === basename(n) && /^[^/\\]+\.png$/i.test(n)).slice(0, 20);
    return { ...limpiarComentarios(c, true), imagenes };
  } catch {
    return null;
  }
}

/** Escribe entero o nada: la app y el servidor MCP leen y escriben el mismo JSON desde dos procesos. */
function escribir(p: string, datos: string | Buffer) {
  const tmp = `${p}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, datos);
    renameSync(tmp, p);
  } catch {
    try { unlinkSync(tmp); } catch { /* no llegó a crearse */ }
    writeFileSync(p, datos);
  }
}
const escribirJson = (archivo: string, c: Comentarios) => escribir(rutaComentarios(archivo), JSON.stringify(c, null, 2));

/** Las páginas marcadas (PNG en base64): las que llegan sustituyen a las de antes. */
function guardarImagenes(archivo: string, imagenes: unknown[]): string[] {
  const dir = dirname(rutaComentarios(archivo));
  const nombres: string[] = [];
  for (const [i, im] of imagenes.slice(0, 20).entries()) {
    const m = typeof (im as any)?.png === "string" ? /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec((im as any).png) : null;
    if (!m || m[1].length > 30e6) continue;
    const n = `${basename(archivo)}-p${Math.round(Number((im as any).pagina)) || i + 1}.png`;
    escribir(join(dir, n), Buffer.from(m[1], "base64"));
    nombres.push(n);
  }
  for (const p of piezasComentarios(archivo)) if (p.endsWith(".png") && !nombres.includes(basename(p))) try { unlinkSync(p); } catch { /* ya no está */ }
  return nombres;
}

/**
 * Guarda lo que hay en el visor: desde ese momento la IA lo tiene. Lo que no cambió de texto sigue como estaba
 * (nuevo, leído o hecho); lo nuevo o cambiado vuelve a ser nuevo. Con «imagenes», cambian también las páginas marcadas.
 * Sin ningún comentario, se borra todo.
 */
export function guardarComentarios(archivo: string, c: unknown, imagenes?: unknown): Comentarios {
  const previo = leerComentarios(archivo);
  const nuevo = limpiarComentarios(c);
  const ahora = Date.now();
  const antes = new Map(previo?.lista.map((x) => [x.id, x]));
  const lista = nuevo.lista.map((x) => {
    const p = antes.get(x.id);
    return { ...x, ...(p && p.texto === x.texto ? { ...seg(p.t, p.leido, p.hecho), ...(p.respuesta ? { respuesta: p.respuesta } : {}) } : seg(ahora)) };
  });
  const g = previo && previo.general === nuevo.general ? previo.seguimientoGeneral : seg(ahora);
  const final: Comentarios = { general: nuevo.general, ...(nuevo.general ? { seguimientoGeneral: g } : {}), lista, imagenes: previo?.imagenes ?? [] };
  if (!final.general && !lista.length) {
    for (const p of piezasComentarios(archivo)) try { unlinkSync(p); } catch { /* ya no está */ }
    return { ...final, imagenes: [] };
  }
  mkdirSync(dirname(rutaComentarios(archivo)), { recursive: true });
  if (Array.isArray(imagenes)) final.imagenes = guardarImagenes(archivo, imagenes);
  escribirJson(archivo, final);
  return final;
}

/** Cambia el estado de algunos (los que dice «cuales») y lo guarda si cambió algo. Devuelve los números tocados (0: el general). */
function marcar(archivo: string, cuales: (s: Seguimiento, n: number) => boolean, cambio: (s: Seguimiento) => Seguimiento): number[] {
  const c = leerComentarios(archivo);
  if (!c) return [];
  const tocados: number[] = [];
  const lista = c.lista.map((x) => (cuales(x, x.n) ? (tocados.push(x.n), { ...x, ...cambio(x) }) : x));
  let g = c.seguimientoGeneral;
  if (c.general && cuales(g || {}, 0)) { tocados.unshift(0); g = { ...g, ...cambio(g || {}) }; }
  if (tocados.length) escribirJson(archivo, { ...c, lista, ...(c.general ? { seguimientoGeneral: g } : {}) });
  return tocados;
}

/** La IA ya los tiene (los nuevos, o los que se digan por número; 0 es el general). */
export function marcarLeidos(archivo: string, numeros?: number[]): number[] {
  const ahora = Date.now();
  return marcar(archivo, (s, n) => (numeros ? numeros.includes(n) : estado(s) === "nuevo"), () => ({ leido: ahora }));
}

/** Hechos a mano (resolver_comentarios): los que se digan por número, o todos los que no lo están. */
export function resolverComentarios(archivo: string, numeros?: number[], motivo?: string): number[] {
  const ahora = Date.now();
  const r = limpiarTexto(motivo, 1000);
  // con motivo vale también para los que ya quedaron hechos al guardar: así el usuario ve por qué uno no se hizo
  return marcar(
    archivo,
    (s, n) => (r && numeros ? numeros.includes(n) : estado(s) !== "hecho" && (!numeros || numeros.includes(n))),
    (s) => ({ leido: s.leido || ahora, hecho: ahora, ...(r ? { respuesta: r } : {}) }) as Seguimiento,
  );
}

/**
 * El archivo se volvió a guardar después de que la IA leyera sus comentarios: esos quedan hechos solos. Lo llaman
 * el servidor al guardar y la app al ver el cambio (por si la IA lo escribió sin pasar por Scheme Studio).
 */
export function ponerAlDia(archivo: string): Comentarios | null {
  let fecha: number;
  try { fecha = statSync(archivo).mtimeMs; } catch { return leerComentarios(archivo); }
  marcar(archivo, (s) => estado(s) === "leido" && (s.leido || 0) < fecha, () => ({ hecho: fecha }));
  return leerComentarios(archivo);
}

/** El JSON y las imágenes de los comentarios de un archivo. */
export function piezasComentarios(archivo: string): string[] {
  const dir = join(dirname(archivo), DIR);
  const b = basename(archivo);
  let ents: string[];
  try { ents = readdirSync(dir); } catch { return []; }
  return ents.filter((f) => f === b + ".json" || (f.startsWith(b) && /^-p\d+\.png$/.test(f.slice(b.length)))).map((f) => join(dir, f));
}

/** Al renombrar o mover un esquema, sus comentarios se van con él (y no se quedan pegados a otro con el mismo nombre). */
export function moverComentarios(origen: string, destino: string) {
  const piezas = piezasComentarios(origen);
  if (!piezas.length) return;
  const dir = join(dirname(destino), DIR);
  mkdirSync(dir, { recursive: true });
  const bo = basename(origen), bd = basename(destino);
  const nuevos: Record<string, string> = {};
  for (const p of piezas) {
    const f = basename(p), n = bd + f.slice(bo.length);
    renameSync(p, join(dir, n));
    nuevos[f] = n;
  }
  const j = rutaComentarios(destino);
  try {
    const c = JSON.parse(readFileSync(j, "utf8"));
    if (Array.isArray(c.imagenes)) c.imagenes = c.imagenes.map((x: unknown) => (typeof x === "string" && nuevos[x]) || x);
    escribir(j, JSON.stringify(c, null, 2));
  } catch {
    /* sin JSON */
  }
}

export interface Pendiente { archivo: string; rel: string; c: Comentarios }

/** Cuántos nuevos (sin leer) tiene. */
export const nuevos = (c: Comentarios) => c.lista.filter((x) => estado(x) === "nuevo").length + (c.general && estado(c.seguimientoGeneral) === "nuevo" ? 1 : 0);
const ultimo = (c: Comentarios) => Math.max(0, c.seguimientoGeneral?.t || 0, ...c.lista.map((x) => x.t || 0));

/** Archivos con comentarios nuevos (con «todos», con cualquier comentario), en toda la carpeta y lo último primero. */
export function pendientes(base: string, todos = false): Pendiente[] {
  const out: Pendiente[] = [];
  const recorrer = (dir: string, hondo: number) => {
    if (hondo > 8) return;
    let ents;
    try { ents = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const d of ents) {
      if (d.isDirectory() && d.name === DIR) {
        let fs: string[] = [];
        try { fs = readdirSync(join(dir, d.name)); } catch { /* se borró */ }
        for (const f of fs) {
          if (!f.endsWith(".json")) continue;
          const archivo = join(dir, f.slice(0, -5));
          if (!existsSync(archivo)) continue;
          const c = leerComentarios(archivo);
          if (c && (todos ? c.general || c.lista.length : nuevos(c))) out.push({ archivo, rel: relative(base, archivo), c });
        }
      } else if (d.isDirectory() && !d.name.startsWith(".")) recorrer(join(dir, d.name), hondo + 1);
    }
  };
  recorrer(base, 0);
  return out.sort((a, b) => ultimo(b.c) - ultimo(a.c));
}

const queEs = (archivo: string) => (/\.(docx|md)$/i.test(archivo) ? "el documento" : "el esquema");

/** La línea que se añade a lo que devuelve cada herramienta (y lo que se empuja a Claude Code) si hay comentarios nuevos. */
export function avisoPendientes(lista: Pendiente[]): string | null {
  const conNuevos = lista.filter((p) => nuevos(p.c));
  if (!conNuevos.length) return null;
  const n = conNuevos.reduce((s, p) => s + nuevos(p.c), 0);
  const nombres = conNuevos.slice(0, 3).map((p) => `«${p.rel}»`);
  const sobre = nombres.length > 1 ? `${nombres.slice(0, -1).join(", ")} y ${nombres.at(-1)}` : nombres[0];
  const mas = conNuevos.length > 3 ? ` y ${conNuevos.length - 3} más` : "";
  const que = conNuevos.length > 1 ? "cada uno" : queEs(conNuevos[0].archivo);
  return `Hay ${n === 1 ? "un comentario nuevo" : `${n} comentarios nuevos`} del usuario sobre ${sobre}${mas}. Si es trabajo de esta conversación, léelos con leer_comentarios y corrige ${que}; si no, acaba lo que estás haciendo y pregunta al usuario en una frase si quiere que los corrijas (sin leerlos antes).`;
}

/** Texto para la IA: cada punto con su página, su posición y lo que tenía cerca (de los que digan «estados»). */
export function textoComentarios(p: Pendiente, anchoMm?: number, altoMm?: number, estados: Estado[] = ["nuevo", "leido"]): string {
  const l = [`Comentarios sobre «${p.rel}» (${p.archivo}):`];
  const marca = (s: Seguimiento | undefined) => (estado(s) === "leido" ? " (ya lo habías leído)" : estado(s) === "hecho" ? " (hecho)" : "");
  if (p.c.general && estados.includes(estado(p.c.seguimientoGeneral))) l.push(`Sobre todo ${queEs(p.archivo) === "el documento" ? "el documento" : "el esquema"}${marca(p.c.seguimientoGeneral)}: ${p.c.general}`);
  for (const c of p.c.lista) {
    if (!estados.includes(estado(c))) continue;
    const donde = `página ${c.pagina}, a un ${Math.round(c.x * 100)} % del ancho y un ${Math.round(c.y * 100)} % del alto desde arriba${anchoMm && altoMm ? ` (unos ${Math.round(c.x * anchoMm)} × ${Math.round(c.y * altoMm)} mm)` : ""}`;
    l.push(`${c.n}. ${c.texto}${marca(c)}\n   Dónde: ${donde}${c.cerca ? `. Cerca de: «${c.cerca}»` : ""}.`);
  }
  if (p.c.imagenes?.length) l.push(`Van ${p.c.imagenes.length === 1 ? "una imagen" : `${p.c.imagenes.length} imágenes`} con los puntos numerados.`);
  return l.join("\n");
}

/**
 * Vigila la carpeta y llama a «avisar» cuando aparecen comentarios nuevos (o cambiados) que aún no se avisaron, cuando
 * el usuario deja de tocarlos durante «espera» ms. Devuelve la función para parar. La usa el servidor MCP (canales de Claude Code).
 */
export function vigilarComentarios(base: string, espera: number, avisar: (texto: string) => void): () => void {
  const avisados = new Set<string>();
  let t: ReturnType<typeof setTimeout> | undefined;
  let cada: ReturnType<typeof setInterval> | undefined;
  let vigia: ReturnType<typeof watch> | null = null;
  let parado = false;
  const revisar = () => {
    if (parado) return;
    const lista = pendientes(base);
    const claves = lista.flatMap((p) => [
      ...p.c.lista.filter((x) => estado(x) === "nuevo").map((x) => `${p.archivo}#${x.id}@${x.t}`),
      ...(p.c.general && estado(p.c.seguimientoGeneral) === "nuevo" ? [`${p.archivo}#general@${p.c.seguimientoGeneral?.t}`] : []),
    ]);
    if (!claves.some((k) => !avisados.has(k))) return;
    claves.forEach((k) => avisados.add(k));
    const texto = avisoPendientes(lista);
    if (texto) avisar(texto);
  };
  const luego = () => {
    clearTimeout(t);
    t = setTimeout(revisar, espera);
    t.unref?.();
  };
  try {
    mkdirSync(base, { recursive: true });
    vigia = watch(base, { recursive: true }, (_e, f) => { if (!f || String(f).includes(DIR)) luego(); });
    vigia.unref?.();
    // la carpeta se borró o no se puede vigilar: se mira cada rato
    vigia.on("error", () => { vigia?.close(); vigia = null; if (!parado && !cada) { cada = setInterval(revisar, Math.max(espera, 3000)); cada.unref?.(); } });
  } catch {
    cada = setInterval(revisar, Math.max(espera, 3000));
    cada.unref?.();
  }
  // red por debajo: el fs.watch recursivo de Node 22 en Linux no siempre ve las carpetas creadas después
  const red = setInterval(revisar, Math.max(espera * 10, 2000));
  red.unref?.();
  luego(); // los que ya estaban sin leer
  return () => { parado = true; clearTimeout(t); clearInterval(cada); clearInterval(red); vigia?.close(); };
}
