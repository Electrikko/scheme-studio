// Estado de cada comentario para la IA, sin nada de Node ni de Electron (lo usan la app, su interfaz y el servidor MCP).
// nuevo: la IA aún no lo ha leído · leído: lo leyó con leer_comentarios · hecho: volvió a guardar el archivo o lo marcó.

export interface Seguimiento {
  /** Cuándo se escribió o se cambió por última vez (ms). */
  t?: number;
  /** Cuándo lo leyó la IA (ms). Si es anterior a «t», se cambió después y vuelve a ser nuevo. */
  leido?: number;
  /** Cuándo quedó hecho (ms). */
  hecho?: number;
}
export type Estado = "nuevo" | "leido" | "hecho";

export const estado = (s: Seguimiento | undefined): Estado =>
  s?.hecho && s.hecho >= (s.t || 0) ? "hecho" : s?.leido && s.leido >= (s.t || 0) ? "leido" : "nuevo";

interface ConLista<C> { general: string; seguimientoGeneral?: Seguimiento; lista: C[] }

/** Cuántos hay en cada estado, con el general si tiene texto. */
export function cuenta(c: ConLista<Seguimiento>): Record<Estado, number> {
  const r: Record<Estado, number> = { nuevo: 0, leido: 0, hecho: 0 };
  for (const x of c.lista) r[estado(x)]++;
  if (c.general.trim()) r[estado(c.seguimientoGeneral)]++;
  return r;
}

const mismo = (a: Seguimiento | undefined, b: Seguimiento | undefined) => a?.t === b?.t && a?.leido === b?.leido && a?.hecho === b?.hecho;
const solo = (s: Seguimiento | undefined): Seguimiento => ({ t: s?.t, leido: s?.leido, hecho: s?.hecho });

/**
 * Lo que hay en pantalla con el estado que tiene en disco (la IA lo cambia desde otro proceso). Los textos y la lista
 * son los de pantalla, que pueden tener cambios sin guardar; del disco solo se toma el estado. Sin cambios, el mismo objeto.
 */
export function conSeguimiento<C extends Seguimiento & { id?: string; texto: string }, T extends ConLista<C>>(local: T, disco: ConLista<C> | null): T {
  if (!disco) return local;
  const porId = new Map(disco.lista.map((x) => [x.id, x]));
  let cambia = false;
  const lista = local.lista.map((x) => {
    const d = x.id ? porId.get(x.id) : undefined;
    if (!d || d.texto !== x.texto || mismo(x, d)) return x;
    cambia = true;
    return { ...x, ...solo(d) };
  });
  let seguimientoGeneral = local.seguimientoGeneral;
  if (disco.general === local.general && !mismo(local.seguimientoGeneral, disco.seguimientoGeneral)) {
    seguimientoGeneral = disco.seguimientoGeneral;
    cambia = true;
  }
  return cambia ? { ...local, lista, seguimientoGeneral } : local;
}
