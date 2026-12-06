// Arranques de motores trifásicos: circuito de potencia y de mando a partir de cuatro datos.
// Potencia: polos a 20 unidades (L1, L2, L3), de arriba abajo como en los libros de FP.
// Mando: se describe como un circuito funcional y lo dibuja ese mismo motor.
import { Scene, emptyScene, Part, Pt, pins, bodyBox } from "../scene";
import { Circuito, Elemento, funcional } from "./circuito";

export interface Motor {
  arranque?: "directo" | "inversion" | "estrella-triangulo";
  vista?: "potencia" | "mando" | "ambos";
  proteccion?: "fusibles" | "guardamotor";
  motor?: { ref?: string; valor?: string };
  /** Texto de la red, p. ej. «3 ~ 400 V 50 Hz». */
  red?: string;
  /** Pilotos de marcha (y de giro en la inversión). */
  señalizacion?: boolean;
}

const R = "10_electric/10_allpole/";
const SIM = {
  seccionador: R + "200_fuses_protective_gears/10_fuses/sectionneur_3_fusibles",
  guardamotor: R + "200_fuses_protective_gears/12_magneto_thermal_circuit_breakers/gv2p",
  contactor: R + "310_relays_contactors_contacts/02_contacts_cross_referencing/02_power_contacts/com_puiss4",
  termico: R + "200_fuses_protective_gears/30_thermal_relays/relais_therm4_wide",
  motor: R + "391_consumers_actuators/10_engines/moteur_tri_1",
  motorDe: R + "391_consumers_actuators/10_engines/moteur_tri_de",
};
const PASO = 22;
const FASE = ["L1", "L2", "L3"] as const; // conductor entre aparatos en serie

type Borne = { part: string; pin: number; pos: Pt };

/** Bornes de arriba y de abajo ordenados de izquierda a derecha. */
function bornes(p: Part) {
  const ps = pins(p).map((q, i) => ({ part: p.id, pin: i, pos: q.pos, dir: q.dir }));
  const arriba = ps.filter((q) => q.dir[1] === -1 && q.pos[1] <= Math.min(...ps.map((r) => r.pos[1])) + 0.5).sort((a, b) => a.pos[0] - b.pos[0]);
  const abajo = ps.filter((q) => q.dir[1] === 1).sort((a, b) => a.pos[0] - b.pos[0]);
  return { arriba: arriba as Borne[], abajo: abajo as Borne[], todos: ps };
}

/** Coloca un aparato de tres polos con el polo L1 en (x, y). */
function poner(sc: Scene, id: string, sym: string, x: number, y: number, ref: string, valor?: string): Part {
  const p: Part = { id, sym, x: 0, y: 0, ref, valor, rotulo: "izq" };
  const b = bornes(p).arriba[0].pos;
  p.x = x - b[0];
  p.y = y - b[1];
  sc.parts.push(p);
  return p;
}

const fin = (b: Borne) => ({ part: b.part, pin: b.pin });
const bajo = (p: Part) => Math.max(bornes(p).abajo[0]?.pos[1] ?? -Infinity, bodyBox(p)[3]);

/** Une bornes de abajo de «a» con los de arriba de «b», polo a polo. */
function serie(sc: Scene, a: Part, b: Part) {
  const s = bornes(a).abajo;
  const e = bornes(b).arriba;
  for (let i = 0; i < 3; i++) sc.wires.push({ a: fin(s[i]), b: fin(e[i]), conductor: FASE[i] });
}

function potencia(m: Motor): Scene {
  const sc = emptyScene();
  const arr = m.arranque || "directo";
  const gm = m.proteccion === "guardamotor";
  const x0 = 0;
  let y = 30;
  // red
  const fases = ["L1", "L2", "L3"];
  const q1 = poner(sc, "pQ1", gm ? SIM.guardamotor : SIM.seccionador, x0, y + 10, "Q1", gm ? "Guardamotor" : "Fusibles");
  bornes(q1).arriba.forEach((b, i) => {
    sc.wires.push({ a: [b.pos[0], 0], b: fin(b), conductor: FASE[i] });
    sc.texts.push({ x: b.pos[0], y: -3, t: fases[i], anchor: "middle", size: 2.6 });
  });
  if (m.red) sc.texts.push({ x: x0 + 56, y: -3, t: m.red, size: 2.4, peso: 400 });
  y = bajo(q1) + PASO;
  const termico = (yy: number) => (gm ? null : poner(sc, "pF2", SIM.termico, x0, yy, "F2", "Relé térmico"));
  const ref = m.motor?.ref || "M1";
  const valor = m.motor?.valor;

  if (arr === "directo") {
    const km = poner(sc, "pKM1", SIM.contactor, x0, y, "KM1");
    serie(sc, q1, km);
    y = bajo(km) + PASO;
    const f = termico(y);
    if (f) {
      serie(sc, km, f);
      y = bajo(f) + PASO;
    }
    const mo = poner(sc, "pM1", SIM.motor, x0, y + 6, ref, valor);
    serie(sc, f || km, mo);
    tierra(sc, mo);
    return sc;
  }

  if (arr === "inversion") {
    // reparto: tres barras a distinta altura que llevan cada fase a KM1 (izquierda) y KM2 (derecha)
    const xK1 = x0 - 70;
    const xK2 = x0 + 70;
    const s = bornes(q1).abajo;
    const yb = [y, y + 10, y + 20];
    const yK = y + 20 + PASO + 6;
    const k1 = poner(sc, "pKM1", SIM.contactor, xK1, yK, "KM1", "Derecha");
    const k2 = poner(sc, "pKM2", SIM.contactor, xK2, yK, "KM2", "Izquierda");
    const e1 = bornes(k1).arriba;
    const e2 = bornes(k2).arriba;
    for (let i = 0; i < 3; i++) {
      sc.wires.push({ a: fin(s[i]), b: [s[i].pos[0], yb[i]], conductor: FASE[i] });
      sc.wires.push({ a: [e1[i].pos[0], yb[i]], b: [e2[i].pos[0], yb[i]], conductor: FASE[i] });
      sc.wires.push({ a: [e1[i].pos[0], yb[i]], b: fin(e1[i]), conductor: FASE[i] });
      sc.wires.push({ a: [e2[i].pos[0], yb[i]], b: fin(e2[i]), conductor: FASE[i] });
    }
    // salida: KM2 cruza L1 y L3; dos barras de recogida bajan al térmico
    const yc = bajo(k1) + 14;
    const ycs = [yc, yc + 10, yc + 20];
    const yF = yc + 20 + PASO + 6;
    const f = termico(yF);
    const mo = f ? null : poner(sc, "pM1", SIM.motor, x0, yF + 6, ref, valor);
    const dest = bornes((f || mo)!).arriba;
    const o1 = bornes(k1).abajo;
    const o2 = bornes(k2).abajo;
    const cruce = [2, 1, 0];
    for (let i = 0; i < 3; i++) {
      const j = cruce[i];
      sc.wires.push({ a: fin(o1[i]), b: [o1[i].pos[0], ycs[i]], conductor: FASE[i] });
      sc.wires.push({ a: fin(o2[i]), b: [o2[i].pos[0], ycs[j]], conductor: FASE[i] });
      sc.wires.push({ a: [o1[i].pos[0], ycs[i]], b: [Math.max(o2[cruce.indexOf(i)].pos[0], dest[i].pos[0]), ycs[i]], conductor: FASE[i] });
      sc.wires.push({ a: [dest[i].pos[0], ycs[i]], b: fin(dest[i]), conductor: FASE[i] });
    }
    if (f) {
      const mo2 = poner(sc, "pM1", SIM.motor, x0, bajo(f) + PASO + 6, ref, valor);
      serie(sc, f, mo2);
      tierra(sc, mo2);
    } else tierra(sc, mo!);
    return sc;
  }

  // estrella-triángulo: KM1 de línea, KM2 triángulo, KM3 estrella; motor con sus seis bornes
  const k1 = poner(sc, "pKM1", SIM.contactor, x0, y, "KM1", "Línea");
  serie(sc, q1, k1);
  y = bajo(k1) + PASO;
  const f = termico(y);
  if (f) {
    serie(sc, k1, f);
    y = bajo(f) + PASO;
  }
  const yTap = y; // de aquí sale la alimentación del triángulo
  const yM = y + 56;
  const mo = poner(sc, "pM1", SIM.motorDe, x0, yM, ref, valor);
  const bm = bornes(mo);
  const top = bm.arriba; // U1 V1 W1
  const bot = bm.abajo; // U2 V2 W2
  const ant = bornes(f || k1).abajo;
  const xK2 = x0 + 130;
  const xK3 = x0 + 210;
  const yK = yTap + 30;
  const k2 = poner(sc, "pKM2", SIM.contactor, xK2, yK, "KM2", "Triángulo");
  const e2 = bornes(k2).arriba;
  for (let i = 0; i < 3; i++) {
    sc.wires.push({ a: fin(ant[i]), b: fin(top[i]), conductor: FASE[i] });
    const yy = yTap + i * 6 - 4;
    sc.wires.push({ a: [ant[i].pos[0], yy], b: [e2[i].pos[0], yy], conductor: FASE[i] });
    sc.wires.push({ a: [e2[i].pos[0], yy], b: fin(e2[i]), conductor: FASE[i] });
  }
  // KM2 abajo → W2, U2, V2 (U1-W2, V1-U2, W1-V2); KM3 arriba ← U2, V2, W2 y abajo en puente
  const o2 = bornes(k2).abajo;
  const yB = Math.max(bajo(mo), bajo(k2)) + 16;
  // KM3 debajo de las barras, para entrarle por arriba
  const k3 = poner(sc, "pKM3", SIM.contactor, xK3, yB + 20 + PASO + 6, "KM3", "Estrella");
  const e3 = bornes(k3).arriba;
  const o3 = bornes(k3).abajo;
  const destino = [2, 0, 1];
  for (let i = 0; i < 3; i++) {
    const yy = yB + i * 10;
    // del borne inferior del motor baja a su barra
    sc.wires.push({ a: fin(bot[i]), b: [bot[i].pos[0], yy], conductor: FASE[destino.indexOf(i)] });
    sc.wires.push({ a: [bot[i].pos[0], yy], b: [e3[i].pos[0], yy], conductor: FASE[destino.indexOf(i)] });
    sc.wires.push({ a: [e3[i].pos[0], yy], b: fin(e3[i]), conductor: FASE[destino.indexOf(i)] });
    const k = destino[i];
    sc.wires.push({ a: fin(o2[i]), b: [o2[i].pos[0], yB + k * 10], conductor: FASE[i] });
  }
  const yP = bajo(k3) + 8;
  for (let i = 0; i < 3; i++) sc.wires.push({ a: fin(o3[i]), b: [o3[i].pos[0], yP] });
  sc.wires.push({ a: [o3[0].pos[0], yP], b: [o3[2].pos[0], yP] });
  tierra(sc, mo);
  return sc;
}

function tierra(sc: Scene, mo: Part) {
  const pe = bornes(mo).todos.find((_, i) => pins(mo)[i].name === "PE") || bornes(mo).todos[bornes(mo).todos.length - 1];
  const q = pe.pos;
  sc.wires.push({ a: { part: mo.id, pin: pe.pin }, b: [q[0] + 24, q[1]], conductor: "pe" });
  sc.texts.push({ x: q[0] + 26, y: q[1] + 1, t: "PE", size: 2.6 });
}

// ───────────── mando ─────────────
const ap = (ref: string, tipo: string, valor?: string): Elemento => ({ ref, tipo, valor });

export function mandoCircuito(m: Motor): Circuito {
  const arr = m.arranque || "directo";
  const fT = m.proteccion === "guardamotor" ? ap("Q1", "contacto_aux_nc", "Guardamotor") : ap("F2", "termico");
  const ramas: Elemento[][] = [];
  const pil = m.señalizacion !== false;
  if (arr === "directo") {
    ramas.push([fT, ap("S0", "pulsador_nc", "Paro"), { paralelo: [[ap("S1", "pulsador", "Marcha")], [ap("KM1", "contacto_aux")]] }, ap("KM1", "bobina")]);
    if (pil) ramas.push([ap("KM1", "contacto_aux"), ap("H1", "piloto", "Marcha")]);
  } else if (arr === "inversion") {
    ramas.push([
      fT,
      ap("S0", "pulsador_nc", "Paro"),
      {
        paralelo: [
          [{ paralelo: [[ap("S1", "pulsador", "Derecha")], [ap("KM1", "contacto_aux")]] }, ap("KM2", "contacto_aux_nc"), ap("KM1", "bobina")],
          [{ paralelo: [[ap("S2", "pulsador", "Izquierda")], [ap("KM2", "contacto_aux")]] }, ap("KM1", "contacto_aux_nc"), ap("KM2", "bobina")],
        ],
      },
    ]);
    if (pil) {
      ramas.push([ap("KM1", "contacto_aux"), ap("H1", "piloto", "Derecha")]);
      ramas.push([ap("KM2", "contacto_aux"), ap("H2", "piloto", "Izquierda")]);
    }
  } else {
    ramas.push([
      fT,
      ap("S0", "pulsador_nc", "Paro"),
      { paralelo: [[ap("S1", "pulsador", "Marcha")], [ap("KM1", "contacto_aux")]] },
      {
        paralelo: [
          [ap("KM1", "bobina")],
          [ap("KT1", "temporizador")],
          [ap("KT1", "contacto_temporizado_nc"), ap("KM2", "contacto_aux_nc"), ap("KM3", "bobina")],
          [ap("KT1", "contacto_temporizado"), ap("KM3", "contacto_aux_nc"), ap("KM2", "bobina")],
        ],
      },
    ]);
    if (pil) ramas.push([ap("KM2", "contacto_aux"), ap("H1", "piloto", "Triángulo")]);
  }
  return { alimentacion: { proteccion: "Fusible 2 A", fase: "L1", neutro: "N" }, ramas };
}

// ───────────── juntar ─────────────
function caja(sc: Scene): [number, number, number, number] {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const p of sc.parts) {
    const b = bodyBox(p);
    xs.push(b[0], b[2]);
    ys.push(b[1], b[3]);
  }
  for (const w of sc.wires) for (const e of [w.a, w.b]) if (Array.isArray(e)) (xs.push(e[0]), ys.push(e[1]));
  for (const t of sc.texts) (xs.push(t.x), ys.push(t.y));
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

function mover(sc: Scene, dx: number, dy: number): Scene {
  const mv = (p: Pt): Pt => [p[0] + dx, p[1] + dy];
  return {
    ...sc,
    parts: sc.parts.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })),
    wires: sc.wires.map((w) => ({ ...w, a: Array.isArray(w.a) ? mv(w.a) : w.a, b: Array.isArray(w.b) ? mv(w.b) : w.b, via: w.via?.map(mv) })),
    texts: sc.texts.map((t) => ({ ...t, x: t.x + dx, y: t.y + dy })),
    boxes: sc.boxes.map((b) => ({ ...b, x: b.x + dx, y: b.y + dy })),
  };
}

export function motor(m: Motor): Scene {
  const vista = m.vista || "ambos";
  if (vista === "potencia") return potencia(m);
  if (vista === "mando") return funcional(mandoCircuito(m));
  const a = potencia(m);
  const b = funcional(mandoCircuito(m));
  const ca = caja(a);
  const cb = caja(b);
  const bm = mover(b, ca[2] + 90 - cb[0], ca[1] - cb[1]);
  const sc = emptyScene();
  const t = (k: keyof Scene) => ((sc as any)[k] = [...((a as any)[k] || []), ...((bm as any)[k] || [])]);
  for (const k of Object.keys(sc) as (keyof Scene)[]) if (Array.isArray((sc as any)[k])) t(k);
  sc.texts.push({ x: (ca[0] + ca[2]) / 2, y: ca[1] - 16, t: "Potencia", anchor: "middle", size: 3, peso: 600 });
  const cbm = caja(bm);
  sc.texts.push({ x: (cbm[0] + cbm[2]) / 2, y: ca[1] - 16, t: "Mando", anchor: "middle", size: 3, peso: 600 });
  return sc;
}
