// Un circuito se describe una vez (qué aparatos hay y cómo se encadenan entre fase y neutro)
// y de ahí salen tres vistas: funcional (desarrollado), multifilar (con caja de registro) y unifilar.
import { Scene, emptyScene, Part, Pt, Wire, pins, bodyBox, xf, sym } from "../scene";
import { Aparato, buscarAparato, buscarExacto, CATALOGO, registrarPropios } from "../catalog";

export type Elemento = string | { ref?: string; tipo: string; valor?: string; simbolo?: string } | { paralelo: Elemento[][] };

export interface Circuito {
  /** Conductores de la alimentación. */
  alimentacion?: { fase?: string; neutro?: string; tierra?: boolean; proteccion?: string; tension?: string; seccion?: string };
  /** Ramas entre fase y neutro. Cada rama: aparatos en serie de fase a neutro.
   *  Dos conmutadores seguidos (con cruzamientos entre ellos) se unen solos con dos conductores. */
  ramas: Elemento[][];
}

interface Nodo {
  ap: Aparato;
  ref: string;
  valor?: string;
  simbolo?: string;
}

type Bloque = { k: "nodo"; n: Nodo } | { k: "serie"; b: Bloque[] } | { k: "par"; b: Bloque[] };

// ───────────── lectura ─────────────
export function leerElemento(e: Elemento, cont: Map<string, number>): Bloque {
  if (typeof e === "object" && "paralelo" in e) return { k: "par", b: e.paralelo.map((r) => ({ k: "serie", b: r.map((x) => leerElemento(x, cont)) })) };
  let ref: string | undefined, tipo: string, valor: string | undefined, simbolo: string | undefined;
  if (typeof e === "string") {
    const w = e.trim().split(/\s+/);
    // «S1 conmutador», «E1 lámpara 60 W», «conmutador»
    if (/^[A-Z]{1,3}\d+[a-z]?$/.test(w[0]) || /^[A-Z]{1,3}$/.test(w[0])) {
      ref = w.shift();
    }
    // el tipo es la parte más larga del principio que reconoce el catálogo
    let k = w.length;
    let ap: Aparato | null = null;
    for (; k > 0; k--) {
      ap = buscarExacto(w.slice(0, k).join(" "));
      if (ap) break;
    }
    if (!ap) throw new Error(`No reconozco el aparato «${e}». Tipos: ${CATALOGO.map((a) => a.tipo).join(", ")}`);
    tipo = ap.tipo;
    valor = w.slice(k).join(" ") || undefined;
  } else {
    ({ ref, tipo, valor, simbolo } = e as any);
  }
  const ap = buscarAparato(tipo);
  if (!ap) throw new Error(`No reconozco el aparato «${tipo}». Tipos: ${CATALOGO.map((a) => a.tipo).join(", ")}`);
  if (!ref) {
    const n = (cont.get(ap.letra) || 0) + 1;
    cont.set(ap.letra, n);
    ref = ap.letra + n;
  }
  return { k: "nodo", n: { ap, ref, valor, simbolo } };
}

// ───────────── vista funcional ─────────────
// Ramas verticales entre la fase (arriba) y el neutro (abajo), como en los esquemas de clase.

interface Colocado {
  parts: Part[];
  wires: Wire[];
  /** Bornes libres arriba y abajo (coordenadas absolutas). */
  top: { part: string; pin: number; pos: Pt }[];
  bot: { part: string; pin: number; pos: Pt }[];
  box: [number, number, number, number];
}

const GAP = 22; // largo del conductor entre aparatos en serie

function idOf(n: Nodo, used: Set<string>) {
  let id = n.ref;
  let i = 2;
  while (used.has(id)) id = n.ref + "_" + i++;
  used.add(id);
  return id;
}

function colocarNodo(n: Nodo, x: number, y: number, used: Set<string>, rot180 = false): Colocado {
  const id = idOf(n, used);
  // el primer borne de entrada queda en (x, y)
  const part: Part = { id, sym: n.simbolo || n.ap.des, x: 0, y: 0, ref: n.ref, valor: n.valor, rot: rot180 ? 180 : 0 };
  const ps0 = pins(part);
  const inPins = rot180 ? n.ap.salida : n.ap.entrada;
  const outPins = rot180 ? n.ap.entrada : n.ap.salida;
  // orden de izquierda a derecha
  const sortX = (l: number[]) => [...l].sort((a, b) => ps0[a].pos[0] - ps0[b].pos[0]);
  const ins = sortX(inPins);
  const outs = sortX(outPins);
  const ref0 = ps0[ins[0]].pos;
  part.x = x - ref0[0];
  part.y = y - ref0[1];
  const ps = pins(part);
  const bb = bodyBox(part);
  return {
    parts: [part],
    wires: [],
    top: ins.map((i) => ({ part: id, pin: i, pos: ps[i].pos })),
    bot: outs.map((i) => ({ part: id, pin: i, pos: ps[i].pos })),
    box: bb,
  };
}

function unir(a: Colocado, b: Colocado): Colocado {
  return {
    parts: [...a.parts, ...b.parts],
    wires: [...a.wires, ...b.wires],
    top: a.top,
    bot: b.bot,
    box: [Math.min(a.box[0], b.box[0]), Math.min(a.box[1], b.box[1]), Math.max(a.box[2], b.box[2]), Math.max(a.box[3], b.box[3])],
  };
}

function colocar(b: Bloque, x: number, y: number, used: Set<string>, prevOuts = 1): Colocado {
  if (b.k === "nodo") return colocarNodo(b.n, x, y, used);
  if (b.k === "serie") {
    let acc: Colocado | null = null;
    let cx = x;
    let cy = y;
    let conm = 0; // conmutadores ya puestos en esta serie
    for (const sub of b.b) {
      let c: Colocado;
      if (sub.k === "nodo") {
        // el segundo conmutador de una conmutada va girado: dos bornes arriba, común abajo
        const isConm = sub.n.ap.tipo === "conmutador";
        const rot = isConm && conm % 2 === 1;
        if (isConm) conm++;
        c = colocarNodo(sub.n, cx, cy, used, rot);
        if (acc && acc.bot.length === 2 && c.top.length === 2) {
          // alinear el borne izquierdo con el izquierdo
          const dx = acc.bot[0].pos[0] - c.top[0].pos[0];
          c = desplazar(c, dx, 0);
        }
      } else c = colocar(sub, cx, cy, used);
      if (acc) {
        const n = Math.min(acc.bot.length, c.top.length);
        for (let i = 0; i < n; i++) acc.wires.push({ a: topEnd(acc.bot[i]), b: topEnd(c.top[i]) });
        // un borne de más (p. ej. del común a dos): todos al primero
        for (let i = n; i < c.top.length; i++) acc.wires.push({ a: topEnd(acc.bot[0]), b: topEnd(c.top[i]) });
        for (let i = n; i < acc.bot.length; i++) acc.wires.push({ a: topEnd(acc.bot[i]), b: topEnd(c.top[0]) });
        acc = unir(acc, c);
      } else acc = c;
      cx = acc.bot[0].pos[0];
      cy = acc.bot[0].pos[1] + GAP;
      // que no se monte el siguiente encima del anterior (cuerpos que sobresalen por debajo del borne)
      cy = Math.max(cy, acc.box[3] + 8);
    }
    return acc!;
  }
  // paralelo: ramas una al lado de otra, unidas por arriba y por abajo
  const cols: Colocado[] = [];
  let cx = x;
  const top = y + 12;
  for (const sub of b.b) {
    let c = colocar(sub, cx, top, used);
    const dx = cx - c.top[0].pos[0];
    c = desplazar(c, dx, 0);
    // siguiente columna: a la derecha del cuerpo y del rótulo de la izquierda
    cols.push(c);
    cx = c.box[2] + 60;
  }
  // ajustar para que ninguna columna pise la anterior (los rótulos van a la izquierda)
  for (let i = 1; i < cols.length; i++) {
    const need = cols[i - 1].box[2] + 48 - cols[i].box[0];
    if (need > 0) for (let j = i; j < cols.length; j++) cols[j] = desplazar(cols[j], need, 0);
  }
  const bottom = Math.max(...cols.map((c) => c.bot[0].pos[1])) + 12;
  const wires: Wire[] = [];
  const parts: Part[] = [];
  for (const c of cols) {
    parts.push(...c.parts);
    wires.push(...c.wires);
    wires.push({ a: [c.top[0].pos[0], y], b: topEnd(c.top[0]) });
    wires.push({ a: topEnd(c.bot[0]), b: [c.bot[0].pos[0], bottom] });
  }
  const xs = cols.map((c) => c.top[0].pos[0]);
  wires.push({ a: [Math.min(...xs), y], b: [Math.max(...xs), y] });
  const xb = cols.map((c) => c.bot[0].pos[0]);
  wires.push({ a: [Math.min(...xb), bottom], b: [Math.max(...xb), bottom] });
  const box: [number, number, number, number] = [Math.min(...cols.map((c) => c.box[0])), y, Math.max(...cols.map((c) => c.box[2])), bottom];
  // el bloque paralelo empieza y acaba en un punto (x, y) y (x, bottom)
  const pseudoTop = { part: "", pin: -1, pos: [x, y] as Pt };
  const pseudoBot = { part: "", pin: -1, pos: [xb[0], bottom] as Pt };
  return { parts, wires, top: [pseudoTop], bot: [pseudoBot], box };
}

function topEnd(t: { part: string; pin: number; pos: Pt }) {
  return t.pin < 0 ? t.pos : { part: t.part, pin: t.pin };
}

function desplazar(c: Colocado, dx: number, dy: number): Colocado {
  if (!dx && !dy) return c;
  const mv = (p: Pt): Pt => [p[0] + dx, p[1] + dy];
  return {
    parts: c.parts.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })),
    wires: c.wires.map((w) => ({ ...w, a: Array.isArray(w.a) ? mv(w.a) : w.a, b: Array.isArray(w.b) ? mv(w.b) : w.b, via: w.via?.map(mv) })),
    top: c.top.map((t) => ({ ...t, pos: mv(t.pos) })),
    bot: c.bot.map((t) => ({ ...t, pos: mv(t.pos) })),
    box: [c.box[0] + dx, c.box[1] + dy, c.box[2] + dx, c.box[3] + dy],
  };
}

export function leerCircuito(c: Circuito): Bloque[] {
  registrarPropios();
  const cont = new Map<string, number>();
  if (!c?.ramas?.length) throw new Error("El circuito necesita «ramas»: una lista de ramas, cada una con sus aparatos de fase a neutro.");
  return c.ramas.map((r) => ({ k: "serie", b: r.map((e) => leerElemento(e, cont)) }) as Bloque);
}

const PIA_PN = "10_electric/10_allpole/200_fuses_protective_gears/12_magneto_thermal_circuit_breakers/dis_mag_term_2f-1";
/** ¿Protección de fase y neutro? Un PIA sí, salvo que diga «1P»; fusibles y diferenciales, como hasta ahora. */
export const pdeN = (t: string) => /^\s*(pia|magnetot[eé]rmico|iga)\b/i.test(t) && !/\b1p\b(?!\s*\+)/i.test(t);

export function funcional(c: Circuito): Scene {
  const ramas = leerCircuito(c);
  const used = new Set<string>();
  const sc = emptyScene();
  const fase = c.alimentacion?.fase || "L";
  const neutro = c.alimentacion?.neutro || "N";
  const yL = 0;
  const cols: Colocado[] = [];
  let x = 60;
  for (const r of ramas) {
    let col = colocar(r, x, yL + 30, used);
    col = desplazar(col, x - col.top[0].pos[0], 0);
    if (cols.length) {
      const need = cols[cols.length - 1].box[2] + 50 - col.box[0];
      if (need > 0) col = desplazar(col, need, 0);
    }
    cols.push(col);
    x = col.box[2] + 70;
  }
  const yN = Math.max(...cols.map((k) => Math.max(k.box[3], k.bot[0].pos[1]))) + 30;
  const xEnd = Math.max(...cols.map((k) => k.box[2])) + 30;
  let xStart = 0;
  // protección general: vertical a la izquierda, la fase baja por ella y gira hacia las ramas (como en los libros de FP)
  let faseArriba = false;
  let xN: number | undefined; // si el PIA es de fase y neutro, el neutro baja por su polo
  if (c.alimentacion?.proteccion && pdeN(c.alimentacion.proteccion)) {
    // PIA de fase y neutro (1P+N), el que se monta en vivienda: corta los dos conductores (ITC-BT-22 y 25)
    const valor = c.alimentacion.proteccion.replace(/^\s*(pia|magnetot[eé]rmico|iga)\s*/i, "").replace(/\b(1p\s*\+\s*n|2p|bipolar)\b/i, "").trim() || undefined;
    const p: Part = { id: "F0", sym: PIA_PN, x: 0, y: 0, rot: 0, ref: "Q1", valor, rotulo: "izq" };
    xStart = Math.min(...cols.map((k) => k.box[0])) - 50;
    const ps0 = pins(p);
    // bornes del símbolo: 0 N arriba, 1 L arriba, 2 N abajo, 3 L abajo
    p.x = xStart - ps0[3].pos[0];
    p.y = yL - 16 - ps0[3].pos[1];
    sc.parts.push(p);
    const ps = pins(p);
    const yTop = Math.min(ps[1].pos[1], bodyBox(p)[1]) - 14;
    xN = ps[2].pos[0];
    sc.wires.push({ a: [ps[1].pos[0], yTop], b: { part: "F0", pin: 1 }, fuerte: true, conductor: "fase" });
    sc.wires.push({ a: [ps[0].pos[0], yTop], b: { part: "F0", pin: 0 }, fuerte: true, conductor: "neutro" });
    sc.wires.push({ a: { part: "F0", pin: 3 }, b: [xStart, yL], fuerte: true, conductor: "fase" });
    sc.wires.push({ a: [xStart, yL], b: [Math.max(...cols.map((k) => k.box[2])) + 30, yL], fuerte: true, conductor: "fase" });
    sc.wires.push({ a: { part: "F0", pin: 2 }, b: [xN, yN], fuerte: true, conductor: "neutro" });
    sc.texts.push({ x: ps[1].pos[0], y: yTop - 3, t: fase, anchor: "middle", size: 2.8 });
    sc.texts.push({ x: ps[0].pos[0], y: yTop - 3, t: neutro, anchor: "middle", size: 2.8 });
    faseArriba = true;
  } else if (c.alimentacion?.proteccion) {
    const ap = buscarAparato(c.alimentacion.proteccion) || buscarAparato("pia")!;
    const valor = c.alimentacion.proteccion.replace(/^\s*(pia|magnetot[eé]rmico|fusible|diferencial|iga)\s*/i, "").replace(/\b1p\b/i, "").trim() || undefined;
    const p: Part = { id: "F0", sym: ap.des, x: 0, y: 0, rot: 0, ref: ap.letra + "1", valor, rotulo: "izq" };
    xStart = Math.min(...cols.map((k) => k.box[0])) - 50;
    const o = pins(p)[ap.salida[0]].pos;
    p.x = xStart - o[0];
    p.y = yL - 16 - o[1];
    sc.parts.push(p);
    const e = pins(p)[ap.entrada[0]].pos;
    const yTop = Math.min(e[1], bodyBox(p)[1]) - 14;
    sc.wires.push({ a: [e[0], yTop], b: { part: "F0", pin: ap.entrada[0] }, fuerte: true, conductor: "fase" });
    sc.wires.push({ a: { part: "F0", pin: ap.salida[0] }, b: [xStart, yL], fuerte: true, conductor: "fase" });
    sc.wires.push({ a: [xStart, yL], b: [Math.max(...cols.map((k) => k.box[2])) + 30, yL], fuerte: true, conductor: "fase" });
    sc.texts.push({ x: e[0], y: yTop - 3, t: fase, anchor: "middle", size: 2.8 });
    faseArriba = true;
  } else {
    xStart = Math.min(...cols.map((k) => k.box[0])) - 40;
    sc.wires.push({ a: [xStart, yL], b: [Math.max(...cols.map((k) => k.box[2])) + 30, yL], fuerte: true, conductor: "fase" });
  }
  const xE = Math.max(...cols.map((k) => k.box[2])) + 30;
  sc.wires.push({ a: [xN ?? xStart, yN], b: [xE, yN], fuerte: true, conductor: "neutro" });
  for (const col of cols) {
    sc.parts.push(...col.parts);
    sc.wires.push(...col.wires);
    sc.wires.push({ a: [col.top[0].pos[0], yL], b: topEnd(col.top[0]), conductor: "fase" });
    const b0 = col.bot[0];
    sc.wires.push({ a: topEnd(b0), b: [b0.pos[0], yN], conductor: "neutro" });
    // bornes de salida que no se unieron a nada (p. ej. el neutro de la toma)
    for (const extra of col.bot.slice(1)) sc.wires.push({ a: topEnd(extra), b: [extra.pos[0], yN], conductor: "neutro" });
  }
  // tierra de las tomas
  if (c.alimentacion?.tierra) {
    const yPE = yN + 24;
    const tomas = sc.parts.filter((p) => CATALOGO.find((a) => a.des === p.sym && a.pe !== undefined));
    sc.wires.push({ a: [xStart, yPE], b: [xE, yPE], discontinuo: true, conductor: "pe" });
    for (const t of tomas) {
      const ap = CATALOGO.find((a) => a.des === t.sym)!;
      const q = pins(t)[ap.pe!].pos;
      sc.wires.push({ a: { part: t.id, pin: ap.pe! }, b: [q[0] + 14, yPE], conductor: "pe" });
    }
    sc.texts.push({ x: xStart - 4, y: yPE + 1.5, t: "PE", anchor: "end", size: 2.8 });
  }
  if (!faseArriba) sc.texts.push({ x: xStart - 4, y: yL + 1.5, t: fase, anchor: "end", size: 2.8 });
  if (xN === undefined) sc.texts.push({ x: xStart - 4, y: yN + 1.5, t: neutro, anchor: "end", size: 2.8 });
  return sc;
}

// ───────────── red de conexiones (para multifilar y unifilar) ─────────────
// Se dibuja el funcional en memoria y se sacan los nudos eléctricos (qué bornes van juntos).

export interface Red {
  /** Cada conductor: nombre y bornes que une. */
  nets: { nombre: string; bornes: { part: string; pin: number }[]; tipo: "fase" | "neutro" | "pe" | "retorno" | "puente" }[];
  parts: Part[];
}

export function red(c: Circuito): Red {
  const sc = funcional({ ...c, alimentacion: { ...c.alimentacion, proteccion: undefined } });
  const key = (p: Pt) => `${Math.round(p[0])},${Math.round(p[1])}`;
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let r = k;
    while (parent.get(r) && parent.get(r) !== r) r = parent.get(r)!;
    parent.set(k, r);
    return r;
  };
  const union = (a: string, b: string) => {
    parent.set(a, parent.get(a) || a);
    parent.set(b, parent.get(b) || b);
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };
  const pinPos = new Map<string, Pt>();
  for (const p of sc.parts) pins(p).forEach((q, i) => pinPos.set(`${p.id}#${i}`, q.pos));
  const endKey = (e: Wire["a"]) => (Array.isArray(e) ? key(e) : key(pinPos.get(`${e.part}#${e.pin}`)!));
  const segs: [Pt, Pt][] = [];
  for (const w of sc.wires) {
    union(endKey(w.a), endKey(w.b));
    const A = Array.isArray(w.a) ? w.a : pinPos.get(`${w.a.part}#${w.a.pin}`)!;
    const B = Array.isArray(w.b) ? w.b : pinPos.get(`${w.b.part}#${w.b.pin}`)!;
    segs.push([A, B]);
  }
  // puntos sueltos que caen sobre un tramo recto (barras de fase y neutro) se unen a él
  const allKeys = [...parent.keys()];
  for (const k of allKeys) {
    const [x, y] = k.split(",").map(Number);
    for (const [a, b] of segs) {
      const onH = a[1] === b[1] && y === a[1] && x >= Math.min(a[0], b[0]) && x <= Math.max(a[0], b[0]);
      const onV = a[0] === b[0] && x === a[0] && y >= Math.min(a[1], b[1]) && y <= Math.max(a[1], b[1]);
      if (onH || onV) union(k, key(a));
    }
  }
  const groups = new Map<string, { part: string; pin: number }[]>();
  for (const p of sc.parts)
    pins(p).forEach((q, i) => {
      const k = key(q.pos);
      if (!parent.has(k)) return;
      const r = find(k);
      if (!groups.has(r)) groups.set(r, []);
      groups.get(r)!.push({ part: p.id, pin: i });
    });
  const yL = 0;
  const rootL = parent.has(key([0, yL])) ? null : null;
  void rootL;
  // identificar fase y neutro por las barras
  const faseKey = [...parent.keys()].find((k) => k.endsWith("," + yL) && find(k));
  const ys = [...parent.keys()].map((k) => Number(k.split(",")[1]));
  const yN = Math.max(...ys.filter((y) => y > 0 && sc.wires.some((w) => Array.isArray(w.a) && Array.isArray(w.b) && w.a[1] === y && w.b[1] === y && w.fuerte)));
  const rF = faseKey ? find(faseKey) : "";
  const neutroKey = [...parent.keys()].find((k) => Number(k.split(",")[1]) === yN);
  const rN = neutroKey ? find(neutroKey) : "";
  const nets: Red["nets"] = [];
  let ret = 0;
  for (const [r, bornes] of groups) {
    if (r === rF) nets.push({ nombre: c.alimentacion?.fase || "L", bornes, tipo: "fase" });
    else if (r === rN) nets.push({ nombre: c.alimentacion?.neutro || "N", bornes, tipo: "neutro" });
    else if (bornes.length >= 2) nets.push({ nombre: String(++ret), bornes, tipo: "retorno" });
  }
  // tierra: a todos los aparatos que la llevan
  if (c.alimentacion?.tierra !== false) {
    const pe: { part: string; pin: number }[] = [];
    for (const p of sc.parts) {
      const ap = CATALOGO.find((a) => a.des === p.sym);
      if (ap?.conTierra) pe.push({ part: p.id, pin: ap.pe ?? -1 });
    }
    if (pe.length) nets.push({ nombre: "PE", bornes: pe, tipo: "pe" });
  }
  nets.sort((a, b) => ["fase", "neutro", "retorno", "puente", "pe"].indexOf(a.tipo) - ["fase", "neutro", "retorno", "puente", "pe"].indexOf(b.tipo));
  return { nets, parts: sc.parts };
}

function aparatoDe(p: Part): Aparato {
  return CATALOGO.find((a) => a.des === p.sym) || CATALOGO[0];
}

// ───────────── vista multifilar ─────────────
// Caja de registro en el centro, receptores arriba, mecanismos abajo, alimentación por la izquierda.
// Cada conductor se dibuja entero y se empalma dentro de la caja (punto de unión).

export function multifilar(c: Circuito): Scene {
  const R = red(c);
  const sc = emptyScene();
  const recep = R.parts.filter((p) => aparatoDe(p).clase === "receptor");
  const mando = R.parts.filter((p) => aparatoDe(p).clase !== "receptor");
  const nets = R.nets;
  const pitch = 16;
  const lvl = 9;
  let cajaW = Math.max(120, nets.length * pitch + 50);
  const cajaH = nets.length * lvl + 20;
  const caja = { x: 0, y: 0, w: cajaW, h: cajaH, rotulo: "Caja de registro" };
  sc.boxes.push(caja);
  // cada conductor tiene su nivel dentro de la caja y su empalme (x se reparte al final)
  let jxs: number[] = [];
  const jx = (i: number) => jxs[i];
  const jy = (i: number) => 10 + i * lvl;
  const netOf = (part: string, pin: number) => nets.findIndex((n) => n.bornes.some((b) => b.part === part && b.pin === pin));
  // aparatos girados para que sus bornes salgan de lado y bajen o suban rectos a la caja
  const spacing = 95;
  const colocados: { p: Part; arriba: boolean }[] = [];
  const place = (list: Part[], arriba: boolean) => {
    const w = (list.length - 1) * spacing;
    const x0 = cajaW / 2 - w / 2;
    list.forEach((p, i) => {
      const np: Part = { ...p, x: 0, y: 0, rot: 90, rotulo: arriba ? "arriba" : "abajo" };
      const bb = bodyBox(np);
      np.x = x0 + i * spacing - (bb[0] + bb[2]) / 2;
      np.y = arriba ? -60 - bb[3] : cajaH + 60 - bb[1];
      sc.parts.push(np);
      colocados.push({ p: np, arriba });
    });
  };
  place(recep, true);
  place(mando, false);
  // la caja abarca todas las bajadas; los empalmes se reparten dentro
  const xsAll = sc.parts.flatMap((p) => pins(p).map((q) => q.pos[0] + q.dir[0] * 8));
  const cx0 = Math.min(0, ...xsAll) - 16;
  const cx1 = Math.max(cajaW, ...xsAll) + 16;
  caja.x = cx0;
  caja.w = cajaW = cx1 - cx0;
  jxs = nets.map((_, i) => cx0 + 18 + ((cx1 - cx0 - 36) * (i + 0.5)) / nets.length);
  // alimentación desde la izquierda
  const xin = cx0 - 90;
  sc.texts.push({ x: xin, y: -6, t: "Del cuadro", size: 2.4, peso: 400 });
  nets.forEach((n, i) => {
    if (["fase", "neutro", "pe"].includes(n.tipo)) sc.wires.push({ a: [xin, jy(i)], b: [jx(i), jy(i)], hilo: n.nombre, discontinuo: n.tipo === "pe", conductor: n.tipo });
  });
  const used = new Map<number, number>(); // carriles verticales ocupados por x
  for (const { p, arriba } of colocados) {
    const ps = pins(p);
    const bb = bodyBox(p);
    ps.forEach((q, pi) => {
      const i = netOf(p.id, pi);
      if (i < 0) return;
      // salida lateral y bajada (o subida) recta al nivel del conductor
      let sx = q.pos[0] + q.dir[0] * 8;
      while (used.has(Math.round(sx))) sx += q.dir[0] >= 0 ? 5 : -5;
      used.set(Math.round(sx), 1);
      const via: Pt[] = [[sx, q.pos[1]], [sx, jy(i)]];
      sc.wires.push({ a: { part: p.id, pin: pi }, b: [jx(i), jy(i)], via, hilo: nets[i].nombre, discontinuo: nets[i].tipo === "pe", conductor: nets[i].tipo });
    });
    // tierra de receptores cuyo símbolo no tiene borne de tierra: al cuerpo
    const pe = nets.findIndex((n) => n.tipo === "pe");
    if (pe >= 0 && nets[pe].bornes.some((b) => b.part === p.id && b.pin < 0)) {
      const x = (bb[0] + bb[2]) / 2;
      const y = arriba ? bb[3] : bb[1];
      sc.wires.push({ a: [x, y], b: [jx(pe), jy(pe)], via: [[x, jy(pe)]], hilo: "PE", discontinuo: true, conductor: "pe" });
      sc.dots.push([x, y]);
    }
  }
  nets.forEach((n, i) => sc.dots.push([jx(i), jy(i)]));
  sc.autoDots = false;
  return sc;
}

// ───────────── vista unifilar ─────────────
// Un trazo por canalización, con las marcas del número de conductores, y símbolos de planta.

export function unifilar(c: Circuito): Scene {
  const R = red(c);
  const sc = emptyScene();
  const all = R.parts;
  const conductores = (p: Part) => {
    let n = R.nets.filter((k) => k.tipo !== "pe" && k.bornes.some((b) => b.part === p.id)).length;
    if (R.nets.some((k) => k.tipo === "pe" && k.bornes.some((b) => b.part === p.id))) n++;
    return n;
  };
  // caja de registro (círculo pequeño) en el centro
  const caja: Part = { id: "CR", sym: "10_electric/91_en_60617/en_60617_11/en_60617_11_03/en_60617_11_03_06", x: 0, y: 0, rotulo: "no" };
  void caja;
  const cx = 0;
  const cy = 0;
  const r = 7;
  sc.arcs.push({ cx, cy, r, a0: 0, a1: Math.PI * 2 - 0.0001 });
  sc.callouts.push({ x: cx + r * 0.7, y: cy - r * 0.7, tx: cx + 28, ty: cy - 26, t: "Caja de\nregistro" });
  const recep = all.filter((p) => aparatoDe(p).clase === "receptor");
  const mando = all.filter((p) => aparatoDe(p).clase !== "receptor");
  const spacing = 80;
  const put = (list: Part[], y: number) => {
    const w = (list.length - 1) * spacing;
    list.forEach((p, i) => {
      const ap = aparatoDe(p);
      const np: Part = { id: p.id, sym: ap.uni || ap.des, x: cx - w / 2 + i * spacing, y, ref: p.ref, valor: p.valor, rotulo: "der" };
      // el borne del símbolo de planta, encima del punto
      const q = pins({ ...np, x: 0, y: 0 })[0];
      if (q) {
        np.x -= q.pos[0];
        np.y -= q.pos[1];
      }
      // mecanismos de planta: el borne mira hacia la caja
      if (q && ((y < 0 && q.dir[1] < 0) || (y > 0 && q.dir[1] > 0))) {
        np.rot = 180;
        const q2 = pins({ ...np, x: 0, y: 0, rot: 180 })[0];
        np.x = cx - w / 2 + i * spacing - q2.pos[0];
        np.y = y - q2.pos[1];
      }
      sc.parts.push(np);
      const n = conductores(p);
      // cada línea sale de la caja por su lado
      const qx = pins(np)[0]?.pos[0] ?? cx;
      const dx = Math.abs(qx - cx) < 1 ? 0 : Math.sign(qx - cx) * r * 0.55;
      const st: Pt = [cx + dx, (y < 0 ? -1 : 1) * Math.sqrt(r * r - dx * dx) + cy];
      sc.wires.push({ a: st, b: { part: np.id, pin: 0 }, marcas: n, via: viaUni(st[0], cy, r, np, y) });
    });
  };
  put(recep, -80);
  put(mando, 80);
  // alimentación
  const n0 = 2 + (R.nets.some((k) => k.tipo === "pe") ? 1 : 0);
  sc.wires.push({ a: [cx - 140, cy], b: [cx - r, cy], marcas: n0, fuerte: true, rotulo: c.alimentacion?.seccion ? `${n0}×${c.alimentacion.seccion}` : undefined });
  sc.texts.push({ x: cx - 144, y: cy + 1.2, t: "Del cuadro", anchor: "end", size: 2.4, peso: 400 });
  sc.autoDots = false;
  return sc;
}

function viaUni(cx: number, cy: number, r: number, p: Part, y: number): Pt[] {
  const q = pins(p)[0]?.pos;
  if (!q) return [];
  const mid = y < 0 ? cy - r - 30 : cy + r + 30;
  if (q[0] === cx) return [];
  return [
    [cx, mid],
    [q[0], mid],
  ];
}

export { xf, sym };
