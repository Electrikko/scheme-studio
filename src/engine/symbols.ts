// Biblioteca de símbolos: la colección de QElectroTech (CC-BY 3.0) convertida por scripts/build_symbols.py.
// Cada símbolo se redibuja con el trazo y el color del tema; forma y bornes son los originales.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { assetsDir } from "./paths";

export type Prim =
  | ["l", number, number, number, number, number, number, string, string]
  | ["r", number, number, number, number, number, number, number, number]
  | ["e", number, number, number, number, number, number, number]
  | ["p", number, [number, number][], number, number, number]
  | ["a", string, number, number]
  | ["t", number, number, number, string, number];

export interface QetSymbol {
  id: string;
  n: Record<string, string>;
  b: [number, number, number, number];
  p: Prim[];
  t: [number, number, string, string][];
  i?: string;
}

let cache: Map<string, QetSymbol> | null = null;
const extra = new Map<string, QetSymbol>();

export function library(): Map<string, QetSymbol> {
  if (!cache) {
    const raw = JSON.parse(readFileSync(join(assetsDir(), "symbols", "qet.json"), "utf8")) as QetSymbol[];
    cache = new Map(raw.map((s) => [s.id, s]));
    for (const [k, v] of extra) cache.set(k, v);
  }
  return cache;
}

/** Añade símbolos de fuera (colecciones de QElectroTech del propio usuario, o dibujados aquí). */
export function addSymbol(s: QetSymbol) {
  extra.set(s.id, s);
  if (cache) cache.set(s.id, s);
}

export function getSymbol(id: string): QetSymbol {
  const s = library().get(id);
  if (!s) throw new Error(`No existe el símbolo «${id}». Búscalo con buscar_simbolos.`);
  return s;
}

const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

// Lo que se busca en clase de FP → el símbolo que se espera primero (la traducción de QElectroTech confunde a veces).
const R = "10_electric/10_allpole/310_relays_contactors_contacts/";
const PREFERIDOS: Record<string, string[]> = {
  contactor: [R + "01_coils/bobine3", R + "02_contacts_cross_referencing/02_power_contacts/com_puiss4", R + "02_contacts_cross_referencing/01_auxiliary_contacts/con_simple", R + "02_contacts_cross_referencing/01_auxiliary_contacts/con_simple_nf"],
  "bobina contactor": [R + "01_coils/bobine3"],
  "contactos de potencia": [R + "02_contacts_cross_referencing/02_power_contacts/com_puiss4"],
  "rele termico": ["10_electric/10_allpole/200_fuses_protective_gears/30_thermal_relays/relais_therm4", R + "02_contacts_cross_referencing/15_protection_contacts/act_thermique_nf_esclave"],
  temporizador: [R + "01_coils/bobine_tempo_travail", R + "01_coils/bobine_tempo_repos"],
};

export function searchSymbols(q: string, limit = 20) {
  const words = norm(q).split(" ").filter(Boolean);
  const out: { id: string; nombre: string; bornes: number; puntos: number }[] = [];
  for (const s of library().values()) {
    const hay = norm(Object.values(s.n).join(" ") + " " + s.id + " " + (s.i || ""));
    let score = 0;
    for (const w of words) if (hay.includes(w)) score += hay.includes(" " + w) || hay.startsWith(w) ? 2 : 1;
    if (score >= words.length) {
      if (s.n.es && words.every((w) => norm(s.n.es).includes(w))) score += 3;
      out.push({ id: s.id, nombre: s.n.es || s.n.en || s.n.fr || s.id, bornes: s.t.length, puntos: score });
    }
  }
  const pref = PREFERIDOS[words.join(" ")] || [];
  for (const o of out) {
    const k = pref.indexOf(o.id);
    if (k >= 0) o.puntos += 100 - k;
  }
  for (const id of pref)
    if (!out.some((o) => o.id === id) && library().has(id)) {
      const s = library().get(id)!;
      out.push({ id, nombre: s.n.es || s.n.en || id, bornes: s.t.length, puntos: 100 - pref.indexOf(id) });
    }
  return out.sort((a, b) => b.puntos - a.puntos || a.id.length - b.id.length).slice(0, limit);
}
