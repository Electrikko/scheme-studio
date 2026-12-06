// Plano de planta: estancias con sus paredes, puertas, cotas y aparatos con símbolo de planta.
// Cada estancia lleva su caja de registro junto a la puerta; las cajas se unen pasando por las puertas hasta el
// cuadro (CGMP) de la entrada, y de cada caja salen canalizaciones curvas a sus aparatos con las marcas de conductores.
// La IA puede dar coordenadas o solo la estancia (y la pared): entonces Scheme Studio coloca los mecanismos junto a
// la puerta, por el lado de la manilla, reparte las tomas por las paredes libres y los puntos de luz por el techo.
import { Scene, emptyScene, Part, Pt, Wire, pins, xf, sym, bodyBox, partBox } from "../scene";
import { textWidth, upper } from "../text";
import { Aparato, buscarAparato, registrarPropios } from "../catalog";

export type Lado = "arriba" | "derecha" | "abajo" | "izquierda";

export interface Planta {
  estancias: { nombre: string; x: number; y: number; ancho: number; largo: number }[];
  /** Huecos de puerta: centro en metros y pared horizontal o vertical, o «estancia» + «pared» (arriba, derecha…) + «a» (metros desde el principio de esa pared). */
  puertas?: { x?: number; y?: number; ancho?: number; pared?: "h" | "v" | Lado; abre?: "dentro" | "fuera"; estancia?: string; a?: number }[];
  /** Ventanas, igual que las puertas: «estancia» + «pared» + «a» (centro), o x, y y pared; 1,2 m de ancho si no se dice. */
  ventanas?: { x?: number; y?: number; ancho?: number; pared?: "h" | "v" | Lado; estancia?: string; a?: number }[];
  /** Grosor de los muros en metros: 0,25 los exteriores y 0,10 los tabiques si no se dice. «false»: paredes de una línea. */
  muros?: { exterior?: number; interior?: number } | false;
  /** Aparatos: tipo del catálogo y posición en metros, o la estancia (y la pared, y «a») y el sitio lo pone Scheme Studio. */
  elementos: { ref?: string; tipo: string; x?: number; y?: number; valor?: string; giro?: number; estancia?: string; pared?: Lado; a?: number }[];
  /** Caja de registro (metros). Sin ella, una por estancia junto a su puerta. */
  caja?: { x: number; y: number };
  cajas?: { x: number; y: number }[];
  /** Cuadro general (CGMP) junto a la puerta de entrada: sale solo cuando hay varias estancias con caja. */
  cuadro?: boolean;
  /** Canalizaciones a mano: [desde, hasta, conductores]. «caja» es la caja de la estancia; «caja Cocina», la de esa; «cuadro», el CGMP. */
  lineas?: [string, string, number?][];
  /** Cotas de las estancias (sí por defecto). */
  cotas?: boolean;
  /** Leyenda de los símbolos a la derecha del plano (sí por defecto). */
  leyenda?: boolean;
}

type Est = Planta["estancias"][number];
type El = Planta["elementos"][number];

// mecanismos de pared: su símbolo de planta tiene la palanca al revés que la toma; se giran para que, con el mismo «giro», la palanca entre en la habitación
const MECANISMOS = new Set(["interruptor", "conmutador", "cruzamiento", "pulsador", "pulsador_nc", "regulador"]);
const DE_PARED = (t: string) => t === "toma" || t === "toma_tv" || MECANISMOS.has(t);
const CONDUCTORES: Record<string, number> = { lampara: 3, fluorescente: 3, interruptor: 2, conmutador: 3, cruzamiento: 4, pulsador: 2, toma: 3, timbre: 2, detector: 3, regulador: 2, motor: 3, piloto: 2 };
const LADOS: Lado[] = ["arriba", "derecha", "abajo", "izquierda"]; // giro = índice × 90
const PARED_DE = ["de arriba", "de la derecha", "de abajo", "de la izquierda"];
/** Tamaño de los símbolos en planta: como los bloques de un plano de CAD, una luz de unos 6 mm en el papel. */
const KS = 0.65;

const gNorm = (g?: number) => (((Math.round((g || 0) / 90) * 90) % 360) + 360) % 360;
/** Hacia dentro de la estancia desde una pared con ese giro. */
const normal = (g: number): Pt => (g === 0 ? [0, 1] : g === 90 ? [-1, 0] : g === 180 ? [0, -1] : [1, 0]);
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const m = (v: number) => `${(Math.round(v * 100) / 100).toLocaleString("es-ES")} m`;

/** Una pared de la estancia: dónde empieza (izquierda o arriba), hacia dónde va y cuánto mide. */
function tramo(e: Est, g: number): { o: Pt; d: Pt; L: number } {
  if (g === 0) return { o: [e.x, e.y], d: [1, 0], L: e.ancho };
  if (g === 90) return { o: [e.x + e.ancho, e.y], d: [0, 1], L: e.largo };
  if (g === 180) return { o: [e.x, e.y + e.largo], d: [1, 0], L: e.ancho };
  return { o: [e.x, e.y], d: [0, 1], L: e.largo };
}

function estanciaPorNombre(estancias: Est[], n: string): number {
  const k = norm(n);
  let i = estancias.findIndex((e) => norm(e.nombre) === k);
  if (i < 0) i = estancias.findIndex((e) => norm(e.nombre).startsWith(k) || k.startsWith(norm(e.nombre)));
  if (i < 0) throw new Error(`No hay ninguna estancia «${n}». Las estancias son: ${estancias.map((e) => e.nombre).join(", ")}.`);
  return i;
}

type Rect = { x: number; y: number; ancho: number; largo: number };
/** ¿o cabe entera dentro de e (y no es la misma)? */
function contiene(e: Rect, o: Rect) {
  const t = 0.01;
  return o.x >= e.x - t && o.y >= e.y - t && o.x + o.ancho <= e.x + e.ancho + t && o.y + o.largo <= e.y + e.largo + t && o.ancho * o.largo < e.ancho * e.largo - t;
}
/** ¿Se pisan por dentro sin que una contenga a la otra? (compartir pared no cuenta) */
function solapan(a: Rect, b: Rect) {
  const t = 0.05;
  const sx = Math.min(a.x + a.ancho, b.x + b.ancho) - Math.max(a.x, b.x);
  const sy = Math.min(a.y + a.largo, b.y + b.largo) - Math.max(a.y, b.y);
  return sx > t && sy > t && !contiene(a, b) && !contiene(b, a);
}
/** Índice de la estancia más pequeña que tiene el punto (con una dentro de otra, la de dentro); −1 si ninguna. */
function enEstancia(estancias: Rect[], x: number, y: number, t = 0): number {
  let mejor = -1;
  estancias.forEach((e, i) => {
    if (x >= e.x - t && x <= e.x + e.ancho + t && y >= e.y - t && y <= e.y + e.largo + t && (mejor < 0 || e.ancho * e.largo < estancias[mejor].ancho * estancias[mejor].largo)) mejor = i;
  });
  return mejor;
}

// ── puertas ──────────────────────────────────────────────────────────────────────────────────────────────
interface Puerta { x: number; y: number; ancho: number; h: boolean; abre?: "dentro" | "fuera"; lados: [number, number] }
type Hueco = { x?: number; y?: number; ancho?: number; pared?: "h" | "v" | Lado; estancia?: string; a?: number };

/** Centro de un hueco (puerta o ventana) y si su pared es horizontal, con las estancias a cada lado (−1: fuera). */
function situar(p: Planta, d: Hueco, que: "puerta" | "ventana"): { x: number; y: number; h: boolean; lados: [number, number] } {
  let x: number, y: number, h: boolean;
  if (d.estancia && d.pared && (LADOS as string[]).includes(d.pared)) {
    const e = p.estancias[estanciaPorNombre(p.estancias, d.estancia)];
    const t = tramo(e, LADOS.indexOf(d.pared as Lado) * 90);
    const a = d.a ?? t.L / 2;
    [x, y, h] = [t.o[0] + t.d[0] * a, t.o[1] + t.d[1] * a, t.d[0] === 1];
  } else {
    if (!Number.isFinite(d.x) || !Number.isFinite(d.y))
      throw new Error(`Cada ${que} necesita «x» e «y» (el centro del hueco, en metros) o «estancia», «pared» (arriba, derecha, abajo o izquierda) y «a» (metros desde el principio de esa pared: la esquina de la izquierda o la de arriba).`);
    [x, y, h] = [d.x!, d.y!, !(d.pared === "v" || d.pared === "derecha" || d.pared === "izquierda")];
  }
  const s = 0.15;
  const lados: [number, number] = h ? [enEstancia(p.estancias, x, y - s), enEstancia(p.estancias, x, y + s)] : [enEstancia(p.estancias, x - s, y), enEstancia(p.estancias, x + s, y)];
  return { x, y, h, lados };
}

function puertasAbs(p: Planta): Puerta[] {
  return (p.puertas || []).map((d) => {
    const q = situar(p, d, "puerta");
    // la de la calle, de 0,9 m; las de dentro, de 0,8
    return { ...q, ancho: d.ancho ?? (q.lados.includes(-1) ? 0.9 : 0.8), abre: d.abre };
  });
}

function ventanasAbs(p: Planta) {
  return (p.ventanas || []).map((d) => ({ ...situar(p, d, "ventana"), ancho: d.ancho ?? 1.2 }));
}

/** La estancia en cuya pared está la puerta: la pared en su línea y el hueco dentro del tramo; la más pequeña si hay varias. */
function estanciaDePuerta(estancias: Est[], d: { x: number; y: number; h: boolean }): Est | undefined {
  const cerca = (a: number, b: number) => Math.abs(a - b) < 0.05;
  return estancias
    .filter((e) =>
      d.h ? (cerca(d.y, e.y) || cerca(d.y, e.y + e.largo)) && d.x >= e.x - 0.05 && d.x <= e.x + e.ancho + 0.05 : (cerca(d.x, e.x) || cerca(d.x, e.x + e.ancho)) && d.y >= e.y - 0.05 && d.y <= e.y + e.largo + 0.05,
    )
    .sort((a, b) => a.ancho * a.largo - b.ancho * b.largo)[0];
}
/** Hacia dónde barre la hoja en el eje perpendicular a la pared (+1: hacia +y o +x), igual que al dibujarla. */
function barre(estancias: Est[], d: Puerta): number {
  const est = estanciaDePuerta(estancias, d);
  const hd = !est ? 1 : d.h ? (Math.abs(d.y - est.y) < 0.05 ? 1 : -1) : Math.abs(d.x - est.x) < 0.05 ? 1 : -1;
  return d.abre === "fuera" ? -hd : hd;
}

// ── muros ────────────────────────────────────────────────────────────────────────────────────────────────
/** Un tramo de pared seguido: horizontal (h) en y = c, o vertical en x = c, de «a» a «b». En los exteriores, «fuera» es
 *  el lado de la calle (+1: hacia +y o +x). Las cotas de las estancias van al eje de los tabiques y a la cara interior
 *  de los muros de fachada, que crecen hacia fuera. */
interface Tramo { h: boolean; c: number; a: number; b: number; ext: boolean; fuera: number }

function paredes(E: Rect[]): Tramo[] {
  const out: Tramo[] = [];
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  for (const h of [true, false]) {
    const lineas = new Map<number, [number, number][]>();
    for (const e of E) {
      const [c0, c1, a, b] = h ? [e.y, e.y + e.largo, e.x, e.x + e.ancho] : [e.x, e.x + e.ancho, e.y, e.y + e.largo];
      for (const c of [r3(c0), r3(c1)]) {
        if (!lineas.has(c)) lineas.set(c, []);
        lineas.get(c)!.push([a, b]);
      }
    }
    for (const [c, segs] of lineas) {
      const cortes = [...new Set(segs.flat().map(r3))].sort((u, v) => u - v);
      let cur: Tramo | null = null;
      for (let k = 1; k < cortes.length; k++) {
        const [u, v] = [cortes[k - 1], cortes[k]];
        const mid = (u + v) / 2;
        const s = 0.02;
        const [m, p] = h ? [enEstancia(E, mid, c - s), enEstancia(E, mid, c + s)] : [enEstancia(E, c - s, mid), enEstancia(E, c + s, mid)];
        if (!segs.some(([a, b]) => a <= mid && mid <= b) || m === p) {
          cur = null;
          continue;
        }
        const ext = m < 0 || p < 0;
        const fuera = m < 0 ? -1 : p < 0 ? 1 : 0;
        if (cur && cur.ext === ext && cur.fuera === fuera && Math.abs(cur.b - u) < 1e-6) cur.b = v;
        else out.push((cur = { h, c, a: u, b: v, ext, fuera }));
      }
    }
  }
  return out;
}

/** Lo que ocupa el muro a cada lado de su línea (metros, en el eje perpendicular): el de fachada, todo hacia fuera. */
const banda = (ext: boolean, fuera: number, te: number, ti: number): [number, number] => (ext ? (fuera > 0 ? [0, te] : [-te, 0]) : [-ti / 2, ti / 2]);
const bandaHueco = (lados: [number, number], te: number, ti: number) => banda(lados.includes(-1), lados[0] < 0 ? -1 : 1, te, ti);

/** Los muros en rectángulos [x0, y0, x1, y1] (metros), con los huecos de puertas y ventanas ya abiertos. */
function muros(E: Rect[], huecos: { x: number; y: number; h: boolean; ancho: number }[], te: number, ti: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  for (const t of paredes(E)) {
    const [lo, hi] = banda(t.ext, t.fuera, te, ti);
    let [a, b] = [t.a, t.b];
    if (t.ext) {
      // en la esquina que sale, el muro sigue hasta cerrarla; en la que entra no, que se metería en la estancia
      const calle = (u: number) => (t.h ? enEstancia(E, u, t.c + (t.fuera * te) / 2) : enEstancia(E, t.c + (t.fuera * te) / 2, u)) < 0;
      if (calle(a - te / 2)) a -= te;
      if (calle(b + te / 2)) b += te;
    } else [a, b] = [a - ti / 2, b + ti / 2];
    const caja = (u0: number, u1: number): [number, number, number, number] => (t.h ? [u0, t.c + lo, u1, t.c + hi] : [t.c + lo, u0, t.c + hi, u1]);
    const gaps = huecos
      .filter((d) => d.h === t.h && Math.abs((t.h ? d.y : d.x) - t.c) < 0.03)
      .map((d) => [(t.h ? d.x : d.y) - d.ancho / 2, (t.h ? d.x : d.y) + d.ancho / 2])
      .filter(([g0, g1]) => g1 > a && g0 < b)
      .sort((p, q) => p[0] - q[0]);
    let u = a;
    for (const [g0, g1] of gaps) {
      if (g0 > u + 1e-6) out.push(caja(u, g0));
      u = Math.max(u, g1);
    }
    if (b > u + 1e-6) out.push(caja(u, b));
  }
  return out;
}

// ── colocación ───────────────────────────────────────────────────────────────────────────────────────────
interface Colocado {
  i: number;
  ref: string;
  ap: Aparato;
  el: El; // con x, y y giro ya puestos
  est: number; // estancia (−1: fuera)
  como?: "puerta" | "enfrente" | "pared" | "repartida" | "techo" | "pegado" | "girado" | "suelto";
}
export interface Resuelto {
  puertas: Puerta[];
  els: Colocado[];
  cajas: (Pt | null)[]; // por estancia, en metros
  paso: Pt[]; // cajas de paso en la estancia de la que cuelgan otras, junto a sus puertas
  sueltos: Set<string>; // con «lineas» a mano, los aparatos que no salen en ninguna: van de serie
  troncal: { a: Pt; b: Pt; via: Pt[] }[];
  cuadro?: { x: number; y: number; g: number };
  raiz: number;
}

/** Tomas y mecanismos a menos de 0,35 m de una pared se pegan a ella con su giro. Si el punto está en un tabique
 *  (vale para las dos estancias), manda el giro que dio la IA o la estancia que nombró. */
function aLaPared(el: El, estancias: Est[], pref: number): { el: El; est: number } {
  let mejor: { d: number; x: number; y: number; giro: number; est: number } | null = null;
  const pedido = el.giro === undefined ? undefined : gNorm(el.giro);
  estancias.forEach((e, ri) => {
    if (pref >= 0 && ri !== pref) return;
    const [x0, y0, x1, y1] = [e.x, e.y, e.x + e.ancho, e.y + e.largo];
    if (el.x! < x0 - 0.05 || el.x! > x1 + 0.05 || el.y! < y0 - 0.05 || el.y! > y1 + 0.05) return;
    const cand = [
      { d: Math.abs(el.y! - y0), x: el.x!, y: y0, giro: 0, est: ri },
      { d: Math.abs(x1 - el.x!), x: x1, y: el.y!, giro: 90, est: ri },
      { d: Math.abs(y1 - el.y!), x: el.x!, y: y1, giro: 180, est: ri },
      { d: Math.abs(el.x! - x0), x: x0, y: el.y!, giro: 270, est: ri },
    ];
    for (const c of cand) {
      if (c.d > 0.35) continue;
      const empate = mejor && Math.abs(c.d - mejor.d) < 0.02;
      if (!mejor || (!empate && c.d < mejor.d) || (empate && c.giro === pedido && mejor.giro !== pedido)) mejor = c;
    }
  });
  const r = mejor as { d: number; x: number; y: number; giro: number; est: number } | null;
  if (!r) return { el, est: enEstancia(estancias, el.x!, el.y!, 0.05) };
  return { el: { ...el, x: r.x, y: r.y, giro: r.giro }, est: r.est };
}

export function resolver(p: Planta, escala = 50): Resuelto {
  if (!p?.estancias?.length) throw new Error("La planta necesita «estancias» con nombre, x, y, ancho y largo en metros.");
  const E = p.estancias;
  const puertas = puertasAbs(p);
  const ocupados: { p: Pt; est: number }[] = []; // aparatos de pared ya puestos
  // los símbolos miden lo mismo en el papel a cualquier escala: en metros, más cuanto más pequeña es la escala
  const u = escala / 2000; // metros por unidad de dibujo (0,5 mm de papel)
  const SEP = Math.max(0.45, 20 * u); // entre tomas y aparatos de pared que reparte Scheme Studio
  const SEPM = Math.max(0.25, 12 * u); // entre mecanismos junto a una puerta
  const borde = Math.max(0.4, 16 * u); // a las esquinas: dos tomas en paredes que se tocan no se pisan
  // a cada lado de un tabique hay sitio: dos cajas de mecanismo espalda con espalda no se tapan en el plano
  const libre = (x: number, y: number, sep = SEP, ri = -2) => ocupados.every((o) => (ri !== -2 && o.est !== ri) || Math.hypot(o.p[0] - x, o.p[1] - y) >= sep - 1e-6);
  /** Fuera del rótulo de la estancia (abajo a la izquierda, por dentro). */
  const sinRotulo = (x: number, y: number, ri: number) => {
    const e = E[ri];
    return !(x < e.x + Math.max(1.0, (10 + 3 * e.nombre.length) * u) && y > e.y + e.largo - Math.max(0.75, 26 * u));
  };
  /** ¿Hay pared de esa estancia en ese punto, mirando hacia dentro con ese giro? */
  const hayPared = (x: number, y: number, g: number, ri: number) => {
    const [nx, ny] = normal(g);
    return enEstancia(E, x + nx * 0.1, y + ny * 0.1) === ri && enEstancia(E, x - nx * 0.1, y - ny * 0.1) !== ri;
  };
  const ventanas = ventanasAbs(p);
  /** Fuera de las ventanas: ni un mecanismo ni una toma encima de la carpintería. */
  const sinVentana = (x: number, y: number, g: number) =>
    ventanas.every((v) => {
      const h = g === 0 || g === 180;
      if (h !== v.h || Math.abs(h ? v.y - y : v.x - x) > 0.05) return true;
      return Math.abs((h ? x : y) - (h ? v.x : v.y)) > v.ancho / 2 + Math.max(0.12, 8 * u);
    });
  /** Fuera de los huecos de puerta (con margen), de las ventanas y de donde queda la hoja abierta contra la pared. */
  const sinPuerta = (x: number, y: number, g: number, ri: number) =>
    sinVentana(x, y, g) &&
    puertas.every((d) => {
      const h = g === 0 || g === 180;
      if (h !== d.h || Math.abs(h ? d.y - y : d.x - x) > 0.05) return true;
      const u = h ? x : y;
      const c = h ? d.x : d.y;
      const hw = d.ancho / 2;
      if (u > c - hw - 0.25 && u < c + hw + 0.25) return false;
      const haciaE = g === 0 || g === 270 ? 1 : -1;
      if (barre(E, d) === haciaE && d.lados.includes(ri) && u > c - hw - d.ancho - 0.1 && u <= c - hw) return false;
      return true;
    });

  // ── grafo de estancias por las puertas, desde la entrada ──
  const entrada = puertas.findIndex((d) => d.lados.includes(-1) && d.lados.some((l) => l >= 0));
  const raiz = entrada >= 0 ? d0(puertas[entrada]) : 0;
  function d0(d: Puerta) {
    return d.lados.find((l) => l >= 0)!;
  }
  const padre = new Map<number, { est: number; puerta: number }>();
  const orden = [raiz];
  const vista = new Set([raiz]);
  for (let k = 0; k < orden.length; k++) {
    const r = orden[k];
    puertas.forEach((d, di) => {
      if (!d.lados.includes(r)) return;
      const o = d.lados[0] === r ? d.lados[1] : d.lados[0];
      if (o < 0 || vista.has(o)) return;
      vista.add(o);
      padre.set(o, { est: r, puerta: di });
      orden.push(o);
    });
  }
  /** La puerta principal de la estancia: la que lleva hacia la entrada (en la de entrada, la de la calle). */
  const principal = (ri: number) => (padre.has(ri) ? padre.get(ri)!.puerta : ri === raiz && entrada >= 0 ? entrada : puertas.findIndex((d) => d.lados.includes(ri)));
  /** La pared (giro, visto desde la estancia) de una puerta. */
  const paredDe = (d: Puerta, ri: number) => (d.h ? (d.lados[1] === ri ? 0 : 180) : d.lados[1] === ri ? 270 : 90);

  // ── referencias, en el orden en que vienen ──
  const cont: Record<string, number> = {};
  const base = (p.elementos || []).map((el, i) => {
    const ap = buscarAparato(el.tipo);
    if (!ap) throw new Error(`No reconozco el aparato «${el.tipo}» del plano.`);
    cont[ap.letra] = (cont[ap.letra] || 0) + 1;
    const est = el.estancia ? estanciaPorNombre(E, el.estancia) : -1;
    return { i, ap, el, ref: el.ref || ap.letra + cont[ap.letra], est };
  });
  const els: Colocado[] = new Array(base.length);
  const poner = (b: (typeof base)[number], el: El, est: number, como: Colocado["como"]) => {
    els[b.i] = { i: b.i, ref: b.ref, ap: b.ap, el, est, como };
    if (DE_PARED(b.ap.tipo)) ocupados.push({ p: [el.x!, el.y!], est });
  };
  const conXY = (b: (typeof base)[number]) => Number.isFinite(b.el.x) && Number.isFinite(b.el.y);

  // 1. con coordenadas, o con pared y «a»
  for (const b of base) {
    if (conXY(b)) {
      if (DE_PARED(b.ap.tipo)) {
        const r = aLaPared(b.el, E, b.est);
        const pegado = r.el.x !== b.el.x || r.el.y !== b.el.y;
        const girado = !pegado && r.el !== b.el && b.el.giro !== undefined && gNorm(b.el.giro) !== r.el.giro;
        poner(b, r.el, r.est, pegado ? "pegado" : girado ? "girado" : r.el === b.el ? "suelto" : undefined);
      } else poner(b, b.el, b.est >= 0 ? b.est : enEstancia(E, b.el.x!, b.el.y!, 0.05), undefined);
    } else if (b.el.pared && Number.isFinite(b.el.a)) {
      if (b.est < 0) throw new Error(`${b.ref}: con «pared» y «a» hace falta «estancia».`);
      const g = LADOS.indexOf(b.el.pared) * 90;
      if (g < 0) throw new Error(`${b.ref}: «pared» es arriba, derecha, abajo o izquierda.`);
      const t = tramo(E[b.est], g);
      const a = Math.min(Math.max(b.el.a!, 0), t.L);
      poner(b, { ...b.el, x: t.o[0] + t.d[0] * a, y: t.o[1] + t.d[1] * a, giro: g }, b.est, "pared");
    } else if (b.est < 0) throw new Error(`${b.ref} (${b.ap.tipo}) no tiene sitio: pon «x» e «y» en metros, o «estancia» (y si quieres «pared» y «a»).`);
  }

  // 2. mecanismos sin sitio: junto a una puerta de su estancia, por el lado de la manilla
  const junto = (ri: number, di: number): Pt & { g?: number } | null => {
    const d = puertas[di];
    const g = paredDe(d, ri);
    const haciaE = g === 0 || g === 270 ? 1 : -1;
    const hojaDentro = barre(E, d) === haciaE;
    const c = d.h ? d.x : d.y;
    const hw = d.ancho / 2;
    // primero el lado de la manilla; el de las bisagras solo si la hoja abre hacia la otra estancia, o más allá de la hoja
    const pruebas = [0, 1, 2].map((k) => c + hw + 0.2 + k * SEPM).concat((hojaDentro ? [d.ancho + 0.3, d.ancho + 0.3 + SEPM] : [0.2, 0.2 + SEPM]).map((o) => c - hw - o));
    for (const v of pruebas) {
      const [x, y] = d.h ? [v, d.y] : [d.x, v];
      if (hayPared(x, y, g, ri) && sinVentana(x, y, g) && libre(x, y, SEPM, ri)) return Object.assign([x, y] as Pt, { g });
    }
    return null;
  };
  const enfrente = (ri: number, di: number): (Pt & { g?: number }) | null => {
    // a media pared de enfrente de esa puerta (la cabecera de la cama, el otro extremo del pasillo)
    const e = E[ri];
    const g = di >= 0 ? (paredDe(puertas[di], ri) + 180) % 360 : 180;
    const t = tramo(e, g);
    for (const f of [0.5, 0.35, 0.65, 0.2, 0.8]) {
      const [x, y] = [t.o[0] + t.d[0] * t.L * f, t.o[1] + t.d[1] * t.L * f];
      if (hayPared(x, y, g, ri) && sinPuerta(x, y, g, ri) && libre(x, y, SEP, ri)) return Object.assign([x, y] as Pt, { g });
    }
    return null;
  };
  for (let ri = 0; ri < E.length; ri++) {
    const mios = base.filter((b) => !els[b.i] && b.est === ri && MECANISMOS.has(b.ap.tipo) && !b.el.pared);
    if (!mios.length) continue;
    const prin = principal(ri);
    const suyas = puertas.map((_, di) => di).filter((di) => puertas[di].lados.includes(ri));
    const usadas: number[] = [];
    let conm = 0;
    for (const b of mios) {
      let di = prin;
      if (b.ap.tipo === "conmutador" || b.ap.tipo === "cruzamiento") {
        // la primera en la puerta principal; las siguientes en la puerta más lejos de las ya usadas, o enfrente
        if (conm > 0) {
          const resto = suyas.filter((k) => !usadas.includes(k));
          const lejos = (k: number) => Math.min(...usadas.map((u) => Math.hypot(puertas[k].x - puertas[u].x, puertas[k].y - puertas[u].y)));
          di = resto.length ? resto.sort((a, c) => lejos(c) - lejos(a))[0] : -1;
        }
        conm++;
      }
      const q = di >= 0 ? junto(ri, di) : enfrente(ri, prin);
      const sitio = q || enfrente(ri, prin) || (() => {
        const e = E[ri];
        return Object.assign([e.x + e.ancho / 2, e.y] as Pt, { g: 0 });
      })();
      if (di >= 0) usadas.push(di);
      poner(b, { ...b.el, x: sitio[0], y: sitio[1], giro: sitio.g }, ri, q && di >= 0 ? "puerta" : "enfrente");
    }
  }

  // 3. tomas y mecanismos con pared pero sin «a», y 4. tomas sin pared: repartidas por las paredes libres
  const repartir = (ri: number, gs: number[], n: number): (Pt & { g: number })[] => {
    const e = E[ri];
    const muestras: (Pt & { g: number })[] = [];
    for (const g of gs) {
      const t = tramo(e, g);
      for (let a = borde; a <= t.L - borde + 1e-9; a += 0.05) {
        const [x, y] = [t.o[0] + t.d[0] * a, t.o[1] + t.d[1] * a];
        if (hayPared(x, y, g, ri) && sinPuerta(x, y, g, ri) && sinRotulo(x, y, ri) && libre(x, y, SEP, ri)) muestras.push(Object.assign([x, y] as Pt, { g }));
      }
    }
    if (!muestras.length) {
      const t = tramo(e, gs[0]);
      return Array.from({ length: n }, (_, k) => Object.assign([t.o[0] + t.d[0] * t.L * ((k + 1) / (n + 1)), t.o[1] + t.d[1] * t.L * ((k + 1) / (n + 1))] as Pt, { g: gs[0] }));
    }
    // espaciadas por todo el tramo libre; si dos caen cerca (en una esquina), la segunda busca la muestra libre más próxima
    // y si en el tramo no caben con holgura (una pared corta), de punta a punta: lo más separadas que se pueda
    const elegir = (donde: (k: number) => number) => {
      const elegidas: (Pt & { g: number })[] = [];
      const lejos = (q: Pt) => elegidas.every((o) => Math.hypot(o[0] - q[0], o[1] - q[1]) >= SEP - 1e-6);
      for (let k = 0; k < n; k++) {
        const i0 = Math.max(0, Math.min(muestras.length - 1, Math.round(donde(k))));
        let q: (Pt & { g: number }) | undefined;
        for (let dd = 0; dd < muestras.length && !q; dd++) for (const i of [i0 + dd, i0 - dd]) if (!q && muestras[i] && lejos(muestras[i])) q = muestras[i];
        elegidas.push(q || muestras[i0]);
      }
      return elegidas;
    };
    const minimo = (qs: Pt[]) => Math.min(Infinity, ...qs.flatMap((a, i) => qs.slice(i + 1).map((b) => Math.hypot(a[0] - b[0], a[1] - b[1]))));
    const centradas = elegir((k) => ((k + 0.5) / n) * muestras.length - 0.5);
    if (n < 2 || minimo(centradas) >= SEP - 1e-6) return centradas;
    const puntas = elegir((k) => (k / (n - 1)) * (muestras.length - 1));
    return minimo(puntas) > minimo(centradas) ? puntas : centradas;
  };
  const grupos = new Map<string, (typeof base)[number][]>();
  for (const b of base) {
    if (els[b.i] || !DE_PARED(b.ap.tipo)) continue;
    const k = `${b.est}|${b.el.pared ? LADOS.indexOf(b.el.pared) * 90 : "todas"}`;
    if (b.el.pared && LADOS.indexOf(b.el.pared) < 0) throw new Error(`${b.ref}: «pared» es arriba, derecha, abajo o izquierda.`);
    grupos.set(k, [...(grupos.get(k) || []), b]);
  }
  // primero las de pared fija, que limitan el sitio de las demás
  for (const [k, bs] of [...grupos].sort((a, b) => (a[0].endsWith("todas") ? 1 : 0) - (b[0].endsWith("todas") ? 1 : 0))) {
    const [ri, g] = k.split("|");
    const gs = g === "todas" ? [0, 90, 180, 270] : [Number(g)];
    // todas a la vez, para que queden espaciadas por todo el tramo libre
    const qs = repartir(Number(ri), gs, bs.length);
    bs.forEach((b, j) => poner(b, { ...b.el, x: qs[j][0], y: qs[j][1], giro: qs[j].g }, Number(ri), g === "todas" ? "repartida" : "pared"));
  }

  // 5. luces y lo demás sin sitio: en el techo, repartidos a lo largo de la estancia
  for (let ri = 0; ri < E.length; ri++) {
    const bs = base.filter((b) => !els[b.i] && b.est === ri);
    const e = E[ri];
    const largo = e.ancho >= e.largo;
    // lejos de lo que hay en las paredes (y de su rótulo): en una estancia estrecha un punto de luz frente a una toma se pisan
    const pared = els.filter((c) => c && c.est === ri && DE_PARED(c.ap.tipo)).map((c): Pt => {
      const [nx, ny] = normal(gNorm(c.el.giro));
      return [c.el.x! + nx * 0.25, c.el.y! + ny * 0.25];
    });
    const paso = (largo ? e.ancho : e.largo) / bs.length;
    bs.forEach((b, k) => {
      const f = (k + 0.5) / bs.length;
      let mejor: { q: Pt; h: number } | null = null;
      for (const o of [0, 0.2, -0.2, 0.35, -0.35, 0.5, -0.5]) {
        const Ll = largo ? e.ancho : e.largo;
        const g = Math.min(1 - Math.min(0.45, 0.8 / Ll), Math.max(Math.min(0.45, 0.8 / Ll), f + (o * paso) / Ll)); // nunca pegado a la pared
        const q: Pt = largo ? [e.x + e.ancho * g, e.y + e.largo / 2] : [e.x + e.ancho / 2, e.y + e.largo * g];
        const h = Math.min(Infinity, ...pared.map((w) => Math.hypot(w[0] - q[0], w[1] - q[1])));
        if (!mejor || (mejor.h < Math.max(0.8, 32 * u) && h > mejor.h + 0.05)) mejor = { q, h };
      }
      poner(b, { ...b.el, x: mejor!.q[0], y: mejor!.q[1] }, ri, "techo");
    });
  }

  // ── cajas de registro: una por estancia con aparatos, junto a su puerta principal ──
  /** Dónde se ve cada aparato de la estancia: los de pared, un palmo dentro (su símbolo y su rótulo). */
  const centros = (ri: number) =>
    els
      .filter((c) => c.est === ri)
      .map((c): Pt => {
        if (!DE_PARED(c.ap.tipo)) return [c.el.x!, c.el.y!];
        const [nx, ny] = normal(gNorm(c.el.giro));
        return [c.el.x! + nx * 0.18, c.el.y! + ny * 0.18];
      });
  const cajas: (Pt | null)[] = E.map(() => null);
  const conCaja = new Set<number>();
  // con «lineas» a mano, lo que no sale en ninguna se une de serie (una línea del timbre no deja el resto sin tubos)
  const nombrados = new Set((p.lineas || []).flatMap(([a, b]) => [a, b]));
  const sueltos = new Set(els.filter((c) => c.ap.tipo !== "toma_tv" && !nombrados.has(c.ref)).map((c) => c.ref));
  if (p.lineas?.length) {
    for (const [a, b] of p.lineas)
      for (const [x, y] of [[a, b], [b, a]]) {
        if (norm(x) !== "caja") continue;
        const otro = els.find((c) => c.ref === y);
        if (otro && otro.est >= 0) conCaja.add(otro.est);
      }
  }
  for (const c of els) if (c.est >= 0 && sueltos.has(c.ref)) conCaja.add(c.est);
  // la estancia por la que se pasa a otras con caja (el pasillo, el recibidor) lleva la suya aunque no tenga aparatos:
  // de ella salen los tubos a las demás
  if (sueltos.size)
    for (const ri of [...conCaja]) for (let r = ri; padre.has(r); r = padre.get(r)!.est) conCaja.add(padre.get(r)!.est);
  for (const q of [...(p.cajas || []), ...(p.caja ? [p.caja] : [])]) {
    const ri = enEstancia(E, q.x, q.y, 0.05);
    if (ri >= 0) (cajas[ri] = [q.x, q.y]), conCaja.add(ri);
  }
  for (const ri of conCaja) {
    if (cajas[ri]) continue;
    const e = E[ri];
    const di = principal(ri);
    let sitio: Pt | null = null;
    // lejos de los aparatos de la estancia, para que no pise una toma ni su rótulo
    const mios = centros(ri);
    const holgura = (q: Pt) => Math.min(Infinity, ...mios.map((o) => Math.hypot(o[0] - q[0], o[1] - q[1])));
    const CL = Math.max(0.45, 18 * u);
    const dentro = (x: number, y: number) => enEstancia(E, x, y) === ri && x > e.x + 0.15 && x < e.x + e.ancho - 0.15 && y > e.y + 0.15 && y < e.y + e.largo - 0.15;
    // ni encima del barrido de una hoja (la de la entrada en un recibidor pequeño)
    const barrida = (q: Pt) =>
      puertas.some((d) => {
        if (!estanciaDePuerta(E, d)) return false;
        const a = d.ancho;
        const [u, v] = d.h ? [q[0] - (d.x - a / 2), (q[1] - d.y) * barre(E, d)] : [q[1] - (d.y - a / 2), (q[0] - d.x) * barre(E, d)];
        return u > -0.12 && u < a + 0.12 && v > -0.05 && v < a + 0.12 && Math.hypot(u, v) < a + 0.15;
      });
    if (di >= 0) {
      // por dentro, a medio metro de la pared de la puerta y por el lado de la manilla: encima de su mecanismo
      const d = puertas[di];
      const g = paredDe(d, ri);
      const [nx, ny] = normal(g);
      const c = d.h ? d.x : d.y;
      const fondo = d.h ? e.largo : e.ancho;
      const dentroM = Math.min(0.75, fondo / 2);
      let mejor: { q: Pt; h: number } | null = null;
      for (const prof of [dentroM, dentroM * 0.65, Math.min(1.1, fondo - 0.3)])
        for (const v of [c + d.ancho / 2 + 0.45, c + d.ancho / 2 + 0.8, c - d.ancho / 2 - 0.45, c - d.ancho / 2 - 0.8, c]) {
          const q: Pt = d.h ? [v, d.y + ny * prof] : [d.x + nx * prof, v];
          if (!dentro(q[0], q[1]) || barrida(q)) continue;
          const h = holgura(q);
          if (!mejor || (mejor.h < CL && h > mejor.h)) mejor = { q, h };
        }
      if (mejor) sitio = mejor.q;
    }
    if (!sitio) {
      // estancia pequeña con la hoja de la entrada barriéndola: una esquina o el centro de una pared, fuera del barrido
      let mejor: { q: Pt; h: number } | null = null;
      const [x0, y0, x1, y1] = [e.x + 0.2, e.y + 0.2, e.x + e.ancho - 0.2, e.y + e.largo - 0.2];
      for (const q of [[x0, y0], [x1, y0], [x0, y1], [x1, y1], [(x0 + x1) / 2, y0], [(x0 + x1) / 2, y1], [x0, (y0 + y1) / 2], [x1, (y0 + y1) / 2]] as Pt[]) {
        if (enEstancia(E, q[0], q[1]) !== ri || barrida(q)) continue;
        const h = Math.min(holgura(q), ...els.filter((c) => c && c.est === ri).map((c) => Math.hypot(c.el.x! - q[0], c.el.y! - q[1])));
        if (!mejor || h > mejor.h) mejor = { q, h };
      }
      if (mejor) sitio = mejor.q;
    }
    cajas[ri] = sitio || [e.x + e.ancho / 2, e.y + Math.min(0.6, e.largo / 3)];
  }

  // ── cuadro general junto a la puerta de entrada, y la canalización que une las cajas pasando por las puertas ──
  let cuadro: Resuelto["cuadro"];
  const nCajas = cajas.filter(Boolean).length;
  if (p.cuadro !== false && entrada >= 0 && (p.cuadro === true || nCajas >= 2)) {
    const d = puertas[entrada];
    const e = E[raiz];
    let mejor: { x: number; y: number; g: number; k: number } | null = null;
    for (const g of [0, 90, 180, 270]) {
      const t = tramo(e, g);
      for (let w = 0.35; w <= t.L - 0.35 + 1e-9; w += 0.05) {
        const [x, y] = [t.o[0] + t.d[0] * w, t.o[1] + t.d[1] * w];
        const ok = [-0.25, 0, 0.25].every((o) => hayPared(x + t.d[0] * o, y + t.d[1] * o, g, raiz) && sinPuerta(x + t.d[0] * o, y + t.d[1] * o, g, raiz));
        const k = Math.hypot(x - d.x, y - d.y);
        if (ok && libre(x, y, Math.max(0.45, 16 * u), raiz) && sinRotulo(x, y, raiz) && (!mejor || k < mejor.k)) mejor = { x, y, g, k };
      }
    }
    if (mejor) cuadro = { x: mejor.x, y: mejor.y, g: mejor.g };
  }
  const troncal: Resuelto["troncal"] = [];
  const paso: Pt[] = [];
  const pto = (di: number): Pt => [puertas[di].x, puertas[di].y];
  const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  // la estancia de la que cuelgan otras (el pasillo, el recibidor) lleva una caja de paso junto a cada puerta,
  // y de ahí sale el tubo a la caja de dentro: nada de tubos cruzando estancias desde una sola caja
  const hijos = new Map<number, { ri: number; di: number }[]>();
  for (const ri of orden) {
    const pa = padre.get(ri);
    if (!pa || !cajas[ri] || !cajas[pa.est]) continue;
    hijos.set(pa.est, [...(hijos.get(pa.est) || []), { ri, di: pa.puerta }]);
  }
  const resuelto = new Set<number>();
  const CLp = Math.max(0.45, 18 * u);
  for (const [P, ks] of hijos) {
    const e = E[P];
    const cP = cajas[P]!;
    const ocupado = [...centros(P), cP];
    const nodos: { q: Pt; ks: number[] }[] = [];
    for (const k of ks) {
      const d = puertas[k.di];
      const g = paredDe(d, P);
      const [nx, ny] = normal(g);
      const fondo = d.h ? e.largo : e.ancho;
      const prof = Math.min(0.45, fondo / 2 - 0.05);
      const c = d.h ? d.x : d.y;
      const hacia = d.h ? cajas[k.ri]![0] : cajas[k.ri]![1];
      let mejor: { q: Pt; h: number } | null = null;
      const vs = [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9].map((o) => c + o).sort((a, b) => Math.abs(a - hacia) - Math.abs(b - hacia));
      for (const v of vs) {
        const q: Pt = d.h ? [v, d.y + ny * prof] : [d.x + nx * prof, v];
        if (enEstancia(E, q[0], q[1]) !== P) continue;
        const h = Math.min(Infinity, ...ocupado.map((o) => dist(o, q)), ...nodos.map((n) => dist(n.q, q) + 0.5));
        if (!mejor || (mejor.h < CLp && h > mejor.h)) mejor = { q, h };
        if (h >= CLp) break;
      }
      if (!mejor) continue;
      // cerca de la caja de la estancia o de otra caja de paso: se comparte
      if (dist(mejor.q, cP) < 1.3) {
        troncal.push({ a: cP, b: cajas[k.ri]!, via: [] });
        resuelto.add(k.ri);
        continue;
      }
      const junto = nodos.find((n) => dist(n.q, mejor!.q) < 1.0);
      if (junto) junto.ks.push(k.ri);
      else nodos.push({ q: mejor.q, ks: [k.ri] });
      ocupado.push(mejor.q);
    }
    // las cajas de paso, unidas en árbol desde la caja de la estancia por el camino más corto; en la de entrada,
    // desde el cuadro, y su caja es una más: así no van dos tubos por el mismo pasillo en sentidos contrarios
    const dentro = [cP];
    const quedan = [...nodos];
    if (P === raiz && cuadro) {
      const [nx, ny] = normal(cuadro.g);
      dentro[0] = [cuadro.x + nx * 0.18, cuadro.y + ny * 0.18];
      quedan.push({ q: cP, ks: [] });
      resuelto.add(P);
    }
    while (quedan.length) {
      let best = { i: 0, j: 0, d: Infinity };
      quedan.forEach((n, i) => dentro.forEach((q, j) => dist(n.q, q) < best.d && (best = { i, j, d: dist(n.q, q) })));
      const n = quedan.splice(best.i, 1)[0];
      troncal.push({ a: dentro[best.j], b: n.q, via: [] });
      dentro.push(n.q);
      if (n.q !== cP) paso.push(n.q);
      for (const ri of n.ks) {
        troncal.push({ a: n.q, b: cajas[ri]!, via: [] });
        resuelto.add(ri);
      }
    }
  }
  for (const ri of orden) {
    if (!cajas[ri] || resuelto.has(ri)) continue;
    const via: Pt[] = [];
    let r = ri;
    let destino: Pt | null = null;
    while (padre.has(r)) {
      const pa = padre.get(r)!;
      via.push(pto(pa.puerta));
      r = pa.est;
      if (cajas[r]) {
        destino = cajas[r];
        break;
      }
    }
    if (!destino && cuadro) {
      const [nx, ny] = normal(cuadro.g);
      destino = [cuadro.x + nx * 0.18, cuadro.y + ny * 0.18];
    }
    if (destino) troncal.push({ a: destino, b: cajas[ri]!, via: via.reverse() });
  }
  // estancias sin puerta hasta la entrada: a la caja más cercana
  for (let ri = 0; ri < E.length; ri++) {
    if (!cajas[ri] || vista.has(ri)) continue;
    const otras = cajas.map((c, k) => ({ c, k })).filter((o) => o.c && o.k !== ri && vista.has(o.k));
    if (!otras.length) continue;
    const [cx, cy] = cajas[ri]!;
    const o = otras.sort((a, b) => Math.hypot(a.c![0] - cx, a.c![1] - cy) - Math.hypot(b.c![0] - cx, b.c![1] - cy))[0];
    troncal.push({ a: o.c!, b: cajas[ri]!, via: [] });
  }
  return { puertas, els, cajas, paso, troncal, cuadro, raiz, sueltos };
}

/** «escala»: 50 es 1:50. Los símbolos y la letra no cambian de tamaño en el papel: cambia lo que mide un metro. */
/** «leyenda»: dónde va la leyenda; la hoja prueba a la derecha y debajo antes de bajar de escala. */
export function planta(p: Planta, escala = 50, leyenda: "derecha" | "abajo" = "derecha"): Scene {
  registrarPropios();
  const M = 2000 / escala; // unidades por metro (la hoja dibuja la planta a 0,5 mm por unidad)
  const R = resolver(p, escala);
  const E = p.estancias;
  const sc = emptyScene();
  const W = 0.9; // grosor de pared en mm de papel, cuando las paredes van de una línea
  const gr = p.muros !== false;
  const te = gr ? (p.muros as { exterior?: number })?.exterior ?? 0.25 : 0;
  const ti = gr ? (p.muros as { interior?: number })?.interior ?? 0.1 : 0;
  const ventanas = ventanasAbs(p);
  const bandaDe = (lados: [number, number]): [number, number] => (gr ? bandaHueco(lados, te, ti) : [0, 0]);
  /** Lo que se separa de la línea de la pared la cara de la estancia (metros): media de tabique; nada en fachada. */
  const cara = (x: number, y: number, g: number) => {
    const [nx, ny] = normal(g);
    const tras = enEstancia(E, x - nx * 0.1, y - ny * 0.1);
    return !gr || tras < 0 || tras === enEstancia(E, x + nx * 0.1, y + ny * 0.1) ? 0 : ti / 2;
  };
  if (gr) {
    // muros seccionados, en un gris de tinta y papel: lo eléctrico, en tinta, se lee encima
    for (const [x0, y0, x1, y1] of muros(E, [...R.puertas, ...ventanas], te, ti))
      sc.polys.push({ pts: [[x0 * M, y0 * M], [x1 * M, y0 * M], [x1 * M, y1 * M], [x0 * M, y1 * M]], cerrado: true, relleno: "tenue", sinTrazo: true });
  }
  const rotulos: { e: Est; t: string }[] = [];
  for (const e of E) {
    const x0 = e.x * M;
    const y0 = e.y * M;
    const x1 = (e.x + e.ancho) * M;
    const y1 = (e.y + e.largo) * M;
    if (!gr) sc.polys.push({ pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], cerrado: true, grosor: W });
    // una estancia en L se dibuja como la grande con la pequeña dentro: el área de la grande no cuenta la de dentro
    const dentro = E.filter((o) => o !== e && contiene(e, o)).reduce((s, o) => s + o.ancho * o.largo, 0);
    const area = (e.ancho * e.largo - dentro).toFixed(1).replace(".", ",");
    rotulos.push({ e, t: `${e.nombre}\n${area} m²` });
  }
  // puertas: la hoja abierta desde la cara del muro hacia donde abre, y su giro
  for (const d of R.puertas) {
    const a = d.ancho * M;
    const [cx, cy] = [d.x * M, d.y * M];
    const s = barre(E, d);
    const [lo, hi] = bandaDe(d.lados);
    const f = (s > 0 ? hi : lo) * M;
    if (!gr) sc.polys.push({ pts: d.h ? [[cx - a / 2, cy], [cx + a / 2, cy]] : [[cx, cy - a / 2], [cx, cy + a / 2]], grosor: W * 1.8, papel: true });
    const hinge: Pt = d.h ? [cx - a / 2, cy + f] : [cx + f, cy - a / 2];
    const leaf: Pt = d.h ? [hinge[0], hinge[1] + a * s] : [hinge[0] + a * s, hinge[1]];
    sc.polys.push({ pts: [hinge, leaf], grosor: 0.25 });
    sc.arcs.push(d.h ? { cx: hinge[0], cy: hinge[1], r: a, a0: s > 0 ? 0 : -Math.PI / 2, a1: s > 0 ? Math.PI / 2 : 0 } : { cx: hinge[0], cy: hinge[1], r: a, a0: s > 0 ? 0 : Math.PI / 2, a1: s > 0 ? Math.PI / 2 : Math.PI });
  }
  // ventanas: el hueco con la carpintería (las dos caras) y el vidrio en medio
  for (const v of ventanas) {
    const [lo, hi] = gr ? bandaDe(v.lados) : [-0.04, 0.04];
    const u0 = ((v.h ? v.x : v.y) - v.ancho / 2) * M;
    const u1 = ((v.h ? v.x : v.y) + v.ancho / 2) * M;
    const P = (u: number, w: number): Pt => (v.h ? [u, (v.y + w) * M] : [(v.x + w) * M, u]);
    if (!gr) sc.polys.push({ pts: [P(u0, 0), P(u1, 0)], grosor: W * 1.8, papel: true });
    sc.polys.push({ pts: [P(u0, lo), P(u1, lo), P(u1, hi), P(u0, hi)], cerrado: true, grosor: 0.18 });
    sc.polys.push({ pts: [P(u0, (lo + hi) / 2), P(u1, (lo + hi) / 2)], grosor: 0.18 });
  }
  // cotas exteriores: las de cada estancia y, si hay varias, la total por fuera de los muros
  if (p.cotas !== false) {
    const X0 = Math.min(...E.map((e) => e.x));
    const Y0 = Math.min(...E.map((e) => e.y));
    const X1 = Math.max(...E.map((e) => e.x + e.ancho));
    const Y1 = Math.max(...E.map((e) => e.y + e.largo));
    const o1 = -(te * M + 10);
    const arriba = E.filter((e) => Math.abs(e.y - Y0) < 1e-6);
    const izq = E.filter((e) => Math.abs(e.x - X0) < 1e-6);
    for (const e of arriba) sc.dims.push({ a: [e.x * M, Y0 * M], b: [(e.x + e.ancho) * M, Y0 * M], off: o1, t: fmt(e.ancho) });
    for (const e of izq) sc.dims.push({ a: [X0 * M, (e.y + e.largo) * M], b: [X0 * M, e.y * M], off: o1, t: fmt(e.largo) });
    if (arriba.length > 1 || te > 0) sc.dims.push({ a: [(X0 - te) * M, (Y0 - te) * M], b: [(X1 + te) * M, (Y0 - te) * M], off: -22, t: fmt(X1 - X0 + 2 * te) });
    if (izq.length > 1 || te > 0) sc.dims.push({ a: [(X0 - te) * M, (Y1 + te) * M], b: [(X0 - te) * M, (Y0 - te) * M], off: -22, t: fmt(Y1 - Y0 + 2 * te) });
  }
  // aparatos
  const ids = new Map<string, Part>();
  for (const c of R.els) {
    const { el, ap, ref } = c;
    const g = gNorm(el.giro);
    const part: Part = { id: ref, sym: ap.uni || ap.des, x: el.x! * M, y: el.y! * M, ref, valor: el.valor, rotulo: rotuloDe(el, ap.tipo), rot: ((g + (MECANISMOS.has(ap.tipo) ? 180 : 0)) % 360) as any, k: KS };
    // el borne del símbolo cae justo en el punto pedido
    const q = pins({ ...part, x: 0, y: 0 })[0];
    if (q) {
      part.x -= q.pos[0];
      part.y -= q.pos[1];
    }
    const [nx, ny] = normal(g);
    // y el círculo del mecanismo, que con el giro ha quedado fuera, entra a la cara interior de la pared
    if (MECANISMOS.has(ap.tipo)) {
      const d = (ap.tipo === "conmutador" || ap.tipo === "cruzamiento" ? 10.5 : 8) * KS; // el círculo entero, dentro
      part.x += nx * d;
      part.y += ny * d;
    }
    // contra la cara del tabique, no contra su eje
    if (DE_PARED(ap.tipo)) {
      const o = cara(el.x!, el.y!, g) * M;
      part.x += nx * o;
      part.y += ny * o;
    }
    sc.parts.push(part);
    ids.set(ref, part);
  }
  // cajas de registro
  const cajas: (Pt | null)[] = R.cajas.map((c) => (c ? [c[0] * M, c[1] * M] : null));
  const RC = 4; // radio de la caja en el papel
  for (const c of [...cajas, ...R.paso.map((q): Pt => [q[0] * M, q[1] * M])]) if (c) sc.arcs.push({ cx: c[0], cy: c[1], r: RC, a0: 0, a1: Math.PI * 2 });
  const primera = cajas[R.raiz] || cajas.find(Boolean) || [(E[0].x + E[0].ancho / 2) * M, (E[0].y + 0.6) * M];
  sc.marcas = { caja: primera };
  // cuadro general: rectángulo contra la cara del muro con su diagonal, y el rótulo hacia dentro
  let cuadro: Pt | null = null;
  if (R.cuadro) {
    const { x, y, g } = R.cuadro;
    const [nx, ny] = normal(g);
    const [dx, dy] = g === 0 || g === 180 ? [1, 0] : [0, 1];
    const L = 0.25 * M;
    const H = 0.16 * M;
    const o = cara(x, y, g) * M;
    const P = (u: number, v: number): Pt => [x * M + dx * u + nx * (v + o), y * M + dy * u + ny * (v + o)];
    sc.polys.push({ pts: [P(-L, 0), P(L, 0), P(L, H), P(-L, H)], cerrado: true, grosor: 0.35 });
    sc.polys.push({ pts: [P(-L, H), P(L, 0), P(L, H)], cerrado: true, relleno: true, grosor: 0.35 });
    const t = P(-L, H + 4.2);
    sc.texts.push({ x: t[0] - (g === 90 ? 14 : 0), y: t[1] + (g === 0 ? 2.5 : g === 180 ? -1 : 0), t: "CGMP", size: 2.4, peso: 500 });
    cuadro = P(0, H);
    sc.marcas.cuadro = cuadro;
  }

  // ── lo que se ve de cada extremo, para que las líneas lleguen a su borde y no crucen el símbolo ni la caja ──
  type Fig = { c: Pt; r?: number; hx?: number; hy?: number };
  const deRef = new Map(R.els.map((c) => [c.ref, c]));
  const figDe = (part: Part, tipo: string): Fig => {
    const giro = (part.rot || 0) % 180 !== 0;
    const caja = (x0: number, y0: number, x1: number, y1: number): Fig => {
      const k = part.k ?? 1;
      const [hx, hy] = [((x1 - x0) / 2) * k, ((y1 - y0) / 2) * k];
      return { c: xf(part, (x0 + x1) / 2, (y0 + y1) / 2), hx: giro ? hy : hx, hy: giro ? hx : hy };
    };
    if (tipo === "toma") return caja(-10, -10, 10, 0); // el semicírculo y su raya, sin el trazo que va a la pared
    const s = sym(part).p;
    let e: { x: number; y: number; r: number } | null = null;
    for (const pr of s) if (pr[0] === "e" && (!e || (pr[3] as number) > e.r)) e = { x: pr[1] as number, y: pr[2] as number, r: Math.max(pr[3] as number, pr[4] as number) };
    const r = s.find((pr) => pr[0] === "r");
    if (r && (!e || (r[3] as number) * (r[4] as number) > Math.PI * e.r * e.r)) return caja(r[1] as number, r[2] as number, (r[1] as number) + (r[3] as number), (r[2] as number) + (r[4] as number));
    if (e) return { c: xf(part, e.x, e.y), r: e.r * (part.k ?? 1) };
    const b = bodyBox(part);
    return { c: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], hx: (b[2] - b[0]) / 2, hy: (b[3] - b[1]) / 2 };
  };
  const borde = (f: Fig, hacia: Pt): Pt => {
    const [dx, dy] = [hacia[0] - f.c[0], hacia[1] - f.c[1]];
    const L = Math.hypot(dx, dy) || 1;
    const [ux, uy] = [dx / L, dy / L];
    const t = f.r !== undefined ? f.r : Math.min(Math.abs(ux) > 1e-9 ? f.hx! / Math.abs(ux) : Infinity, Math.abs(uy) > 1e-9 ? f.hy! / Math.abs(uy) : Infinity);
    return [f.c[0] + ux * t, f.c[1] + uy * t];
  };
  /** Una curva entre dos figuras: sale y llega por su borde, hacia el punto de control de la curva entre sus centros. */
  const curva = (FA: Fig, FB: Fig, k: number, extra: Partial<Wire>) => {
    const [PA, PB] = [FA.c, FB.c];
    const C: Pt = [(PA[0] + PB[0]) / 2 - (PB[1] - PA[1]) * k, (PA[1] + PB[1]) / 2 + (PB[0] - PA[0]) * k];
    const A = borde(FA, C);
    const B = borde(FB, C);
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (L < 2) return;
    // la curva que dibuja la hoja pone el control en la mediatriz: el que deja las salidas mirando a C
    const kk = ((C[0] - (A[0] + B[0]) / 2) * -(B[1] - A[1]) + (C[1] - (A[1] + B[1]) / 2) * (B[0] - A[0])) / (L * L);
    sc.wires.push({ a: A, b: B, curva: kk, ...extra });
  };

  // la canalización principal: del cuadro a la primera caja y de caja en caja
  const esCaja = (q: Pt) => [...R.cajas, ...R.paso].some((c) => c && Math.abs(c[0] - q[0]) < 1e-9 && Math.abs(c[1] - q[1]) < 1e-9);
  for (const t of R.troncal) {
    const FA: Fig = esCaja(t.a) ? { c: [t.a[0] * M, t.a[1] * M], r: RC } : { c: cuadro || [t.a[0] * M, t.a[1] * M], r: 0 };
    const FB: Fig = { c: [t.b[0] * M, t.b[1] * M], r: RC };
    curva(FA, FB, 0.03, { fuerte: true });
  }

  const cajaDe = (ri: number, cerca: Pt): Pt => {
    if (ri >= 0 && cajas[ri]) return cajas[ri]!;
    const hay = cajas.filter(Boolean) as Pt[];
    return hay.sort((a, b) => Math.hypot(a[0] - cerca[0], a[1] - cerca[1]) - Math.hypot(b[0] - cerca[0], b[1] - cerca[1]))[0] || primera;
  };
  const fig = (k: string, otro: string): Fig => {
    const n = norm(k);
    if (n === "cuadro" || n === "cgmp") {
      if (!cuadro) throw new Error("La línea va al «cuadro», pero el plano no tiene cuadro: hace falta una puerta de entrada (en una pared exterior) o «cuadro»: true.");
      return { c: cuadro, r: 0 };
    }
    if (n === "caja") {
      const o = deRef.get(otro);
      return { c: cajaDe(o ? o.est : -1, o ? [ids.get(o.ref)!.x, ids.get(o.ref)!.y] : primera), r: RC };
    }
    if (n.startsWith("caja ")) {
      const ri = estanciaPorNombre(E, k.slice(5));
      if (!cajas[ri]) throw new Error(`La estancia «${E[ri].nombre}» no tiene caja: dale una con «cajas» o une algún aparato suyo a «caja».`);
      return { c: cajas[ri]!, r: RC };
    }
    const part = ids.get(k);
    if (!part) throw new Error(`La línea va a «${k}», que no está en el plano.`);
    return figDe(part, deRef.get(k)?.ap.tipo || "");
  };
  // «lineas: []» cuenta como sin lineas; con lineas, lo que no sale en ellas va de serie
  const lineas: [string, string, number?][] = [...(p.lineas || []), ...cadenas(R, E).filter(([, b]) => R.sueltos.has(b))];

  // ── tomas unidas entre sí por delante de la pared, como se tiende la canalización: sin cruzar la estancia ──
  const frente = (ref: string) => {
    const c = deRef.get(ref);
    if (!c || c.ap.tipo !== "toma" || c.est < 0 || !ids.has(ref)) return null;
    const g = gNorm(c.el.giro);
    const n = normal(g);
    const F = figDe(ids.get(ref)!, "toma");
    const e = E[c.est];
    // la pared de la toma tiene que ser un lado de su estancia; si no, va con una curva como lo demás
    const lado = g === 0 ? e.y : g === 180 ? e.y + e.largo : g === 90 ? e.x + e.ancho : e.x;
    if (Math.abs((g === 0 || g === 180 ? c.el.y! : c.el.x!) - lado) > 0.06) return null;
    return { F, P: borde(F, [F.c[0] + n[0] * 1e3, F.c[1] + n[1] * 1e3]), n, g, est: c.est, h: g === 0 || g === 180, pared: lado * M };
  };
  // cada circuito de tomas de una estancia, a su distancia de la pared: dos circuitos por la misma pared no se pisan
  const carril = new Map<string, number>();
  for (const c of R.els)
    if (c.ap.tipo === "toma") {
      const k = `${c.est}|${c.el.valor || ""}`;
      if (!carril.has(k)) carril.set(k, [...carril.keys()].filter((o) => o.startsWith(`${c.est}|`)).length);
    }
  /** Esquina redondeada en Q entre P0 y P1. */
  const esquina = (P0: Pt, Q: Pt, P1: Pt): Pt[] => {
    const d0 = Math.hypot(P0[0] - Q[0], P0[1] - Q[1]);
    const d1 = Math.hypot(P1[0] - Q[0], P1[1] - Q[1]);
    const r = Math.min(10, d0 * 0.5, d1 * 0.5);
    if (r < 0.5) return [Q];
    const T0: Pt = [Q[0] + ((P0[0] - Q[0]) / d0) * r, Q[1] + ((P0[1] - Q[1]) / d0) * r];
    const T1: Pt = [Q[0] + ((P1[0] - Q[0]) / d1) * r, Q[1] + ((P1[1] - Q[1]) / d1) * r];
    const out: Pt[] = [T0];
    for (const t of [0.25, 0.5, 0.75]) out.push([(1 - t) ** 2 * T0[0] + 2 * t * (1 - t) * Q[0] + t * t * T1[0], (1 - t) ** 2 * T0[1] + 2 * t * (1 - t) * Q[1] + t * t * T1[1]]);
    out.push(T1);
    return out;
  };
  /** La caja de la estancia de una toma, vista como si estuviera en su pared más cercana (si está cerca de una). */
  const frenteCaja = (rb: string) => {
    const c = deRef.get(rb);
    if (!c || c.est < 0 || !cajas[c.est]) return null;
    const K = cajas[c.est]!;
    const e = E[c.est];
    const [kx, ky] = [K[0] / M, K[1] / M];
    const ds = [ky - e.y, e.x + e.ancho - kx, e.y + e.largo - ky, kx - e.x];
    const gi = ds.indexOf(Math.min(...ds));
    if (ds[gi] > 0.7) return null;
    const g = gi * 90;
    const n = normal(g);
    const F: Fig = { c: K, r: RC };
    const lado = g === 0 ? e.y : g === 180 ? e.y + e.largo : g === 90 ? e.x + e.ancho : e.x;
    return { F, P: borde(F, [K[0] + n[0] * 1e3, K[1] + n[1] * 1e3]), n, g, est: c.est, h: g === 0 || g === 180, pared: lado * M };
  };
  const porPared = (ra: string, rb: string, n: number): boolean => {
    const deCaja = norm(ra) === "caja";
    const a = deCaja ? frenteCaja(rb) : frente(ra);
    const b = frente(rb);
    if (!a || !b || a.est !== b.est) return false;
    if (deCaja && a.g === b.g) return false; // en la misma pared, la curva de siempre
    const hueco = 3 + 3 * (carril.get(`${a.est}|${deRef.get(deCaja ? rb : ra)!.el.valor || ""}`) || 0);
    if (a.g === b.g) {
      // misma pared: un arco bajo, que se separe de la pared lo justo para no confundirse con ella
      const L = Math.hypot(b.F.c[0] - a.F.c[0], b.F.c[1] - a.F.c[1]);
      if (L < 2) return true;
      const nrm: Pt = [-(b.F.c[1] - a.F.c[1]) / L, (b.F.c[0] - a.F.c[0]) / L];
      const lado = Math.sign(nrm[0] * a.n[0] + nrm[1] * a.n[1]) || 1;
      const flecha = (a.h ? a.F.hy! : a.F.hx!) + hueco + Math.min(4, L * 0.02); // de la pared al punto más alto del arco
      curva(a.F, b.F, (lado * 2 * flecha) / L, { marcas: n });
      return true;
    }
    const A: Pt = [a.P[0] + a.n[0] * hueco, a.P[1] + a.n[1] * hueco];
    const B: Pt = [b.P[0] + b.n[0] * hueco, b.P[1] + b.n[1] * hueco];
    let via: Pt[];
    if (a.h !== b.h) {
      // paredes que hacen esquina: por delante de las dos, doblando la esquina
      const Q: Pt = a.h ? [B[0], A[1]] : [A[0], B[1]];
      via = esquina(a.P, Q, b.P);
    } else {
      // paredes enfrentadas: por la pared de un lado, la más corta
      const e = E[a.est];
      const dA = Math.abs((a.h ? A[1] : A[0]) - a.pared);
      const lados = a.h ? [e.x * M + dA, (e.x + e.ancho) * M - dA] : [e.y * M + dA, (e.y + e.largo) * M - dA];
      const s = lados.sort((u, v) => (a.h ? Math.abs(A[0] - u) + Math.abs(B[0] - u) - Math.abs(A[0] - v) - Math.abs(B[0] - v) : Math.abs(A[1] - u) + Math.abs(B[1] - u) - Math.abs(A[1] - v) - Math.abs(B[1] - v)))[0];
      const Q1: Pt = a.h ? [s, A[1]] : [A[0], s];
      const Q2: Pt = a.h ? [s, B[1]] : [B[0], s];
      via = [...esquina(a.P, Q1, Q2), ...esquina(Q1, Q2, b.P)];
    }
    sc.wires.push({ a: a.P, b: b.P, via, marcas: n });
    return true;
  };

  // lo demás se curva hacia el centro de su estancia (nunca hacia la pared ni fuera), con poca flecha
  lineas.forEach(([a, b, n]) => {
    if (porPared(a, b, n ?? 3)) return;
    const FA = fig(a, b);
    const FB = fig(b, a);
    const [PA, PB] = [FA.c, FB.c];
    const mid: Pt = [(PA[0] + PB[0]) / 2, (PA[1] + PB[1]) / 2];
    const ri = enEstancia(E, mid[0] / M, mid[1] / M);
    const est = E[ri >= 0 ? ri : 0];
    const c: Pt = [(est.x + est.ancho / 2) * M, (est.y + est.largo / 2) * M];
    const nrm: Pt = [-(PB[1] - PA[1]), PB[0] - PA[0]];
    const lado = Math.sign((c[0] - mid[0]) * nrm[0] + (c[1] - mid[1]) * nrm[1]) || 1;
    const ea = deRef.get(a)?.el;
    const eb = deRef.get(b)?.el;
    const mismaPared = !!ea && !!eb && DE_PARED(deRef.get(a)!.ap.tipo) && DE_PARED(deRef.get(b)!.ap.tipo) && (Math.abs(ea.x! - eb.x!) < 0.02 || Math.abs(ea.y! - eb.y!) < 0.02);
    curva(FA, FB, lado * (mismaPared ? 0.14 : 0.07), { marcas: n ?? 3 });
  });
  ponRotulos(sc, rotulos, E, M, ti);
  if (p.leyenda !== false && R.els.length) leyendaDe(sc, R, E, M, te, cajas.some(Boolean), !!cuadro, leyenda);
  sc.autoDots = false;
  sc.escalaMax = 0.5;
  sc.escala = `1:${escala}`;
  return sc;
}

/** El nombre y el área de cada estancia, en la esquina (o el hueco) donde no pisa símbolos, rótulos ni líneas:
 *  primero abajo a la izquierda, como se rotula a mano. */
function ponRotulos(sc: Scene, rotulos: { e: Est; t: string }[], E: Est[], M: number, ti: number) {
  const SZ = 4.8; // 2,4 mm de letra
  const LH = SZ * 1.2;
  const cajas: [number, number, number, number][] = sc.parts.map((q) => {
    const b = partBox(q);
    return [b[0] - 11, b[1] - 6, b[2] + 11, b[3] + 6];
  });
  for (const a of sc.arcs) cajas.push([a.cx - a.r - 1, a.cy - a.r - 1, a.cx + a.r + 1, a.cy + a.r + 1]);
  const puntos: Pt[] = [];
  for (const w of sc.wires) {
    if (!Array.isArray(w.a) || !Array.isArray(w.b)) continue;
    const [A, B] = [w.a as Pt, w.b as Pt];
    if (w.via) {
      const ps = [A, ...w.via, B];
      for (let i = 1; i < ps.length; i++) for (let t = 0; t < 1; t += 0.1) puntos.push([ps[i - 1][0] + (ps[i][0] - ps[i - 1][0]) * t, ps[i - 1][1] + (ps[i][1] - ps[i - 1][1]) * t]);
      continue;
    }
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
    const k = w.curva || 0;
    const C: Pt = [(A[0] + B[0]) / 2 - ((B[1] - A[1]) / L) * L * k, (A[1] + B[1]) / 2 + ((B[0] - A[0]) / L) * L * k];
    for (let t = 0; t <= 1; t += 0.04) puntos.push([(1 - t) ** 2 * A[0] + 2 * t * (1 - t) * C[0] + t * t * B[0], (1 - t) ** 2 * A[1] + 2 * t * (1 - t) * C[1] + t * t * B[1]]);
  }
  for (const { e, t } of rotulos) {
    const lineas = t.split("\n").map(upper);
    const tw = Math.max(...lineas.map((l) => textWidth(l, SZ, undefined, 400)));
    const alto = SZ + LH * (lineas.length - 1) + 1.5;
    const pad = 6 + (ti / 2) * M;
    const [x0, y0, x1, y1] = [e.x * M + pad, e.y * M + pad, (e.x + e.ancho) * M - pad, (e.y + e.largo) * M - pad];
    const coste = (x: number, y: number) => {
      const r = [x - 1, y - SZ, x + tw + 1, y - SZ + alto];
      let c = 0;
      for (const b of cajas) {
        const ox = Math.min(r[2], b[2]) - Math.max(r[0], b[0]);
        const oy = Math.min(r[3], b[3]) - Math.max(r[1], b[1]);
        if (ox > 0 && oy > 0) c += 4 + ox * oy * 0.05;
      }
      for (const q of puntos) if (q[0] > r[0] - 1 && q[0] < r[2] + 1 && q[1] > r[1] - 1 && q[1] < r[3] + 1) c += 1;
      return c;
    };
    const izq = x0;
    const der = Math.max(x0, x1 - tw);
    const arr = y0 + SZ;
    const aba = Math.max(arr, y1 - alto + SZ);
    const esquinas: Pt[] = [[izq, aba], [izq, arr], [der, aba], [der, arr]];
    let mejor = { q: esquinas[0], c: coste(izq, aba) };
    for (const q of esquinas.slice(1)) {
      if (mejor.c === 0) break;
      const c = coste(q[0], q[1]);
      if (c < mejor.c) mejor = { q, c };
    }
    if (mejor.c > 0)
      for (let y = arr; y <= aba + 1e-6; y += 4)
        for (let x = izq; x <= der + 1e-6; x += 4) {
          const c = coste(x, y) + 0.02 * (Math.abs(x - izq) + Math.abs(y - aba)) / 4;
          if (c < mejor.c) mejor = { q: [x, y], c };
        }
    sc.texts.push({ x: mejor.q[0], y: mejor.q[1], t, size: 2.4, peso: 400 });
  }
}

/** La leyenda: cada símbolo que sale en el plano con su nombre, la caja, el cuadro y las canalizaciones, en un recuadro
 *  a la derecha de la planta. */
function leyendaDe(sc: Scene, R: Resuelto, E: Est[], M: number, te: number, hayCaja: boolean, hayCuadro: boolean, donde: "derecha" | "abajo") {
  const X0 = Math.min(...E.map((e) => e.x)) - te;
  const X1 = Math.max(...E.map((e) => e.x + e.ancho)) + te;
  const Y0 = Math.min(...E.map((e) => e.y)) - te;
  const Y1 = Math.max(...E.map((e) => e.y + e.largo)) + te;
  const fila = 22;
  const ORDEN = ["lampara", "fluorescente", "interruptor", "conmutador", "cruzamiento", "pulsador", "regulador", "detector", "toma", "toma_tv", "timbre"];
  const vistos = new Map<string, Aparato>();
  for (const c of [...R.els].sort((a, b) => (ORDEN.indexOf(a.ap.tipo) + 1 || 99) - (ORDEN.indexOf(b.ap.tipo) + 1 || 99))) if (!vistos.has(c.ap.tipo)) vistos.set(c.ap.tipo, c.ap);
  const filas: { pinta: (cx: number, cy: number) => void; t: string }[] = [];
  for (const [tipo, ap] of vistos) {
    filas.push({
      t: tipo === "toma" ? "Base de enchufe 16 A" : ap.nombre,
      pinta: (cx, cy) => {
        // derecho o tumbado, como quepa en la fila; si no cabe de ninguna forma, solo el nombre
        const part: Part = { id: `leyenda-${tipo}`, sym: ap.uni || ap.des, x: 0, y: 0, rot: 0 as any, rotulo: "no", k: KS };
        const cabe = (b: number[]) => b[2] - b[0] <= 40 && b[3] - b[1] <= fila - 2;
        let b = partBox(part);
        if (!cabe(b)) {
          part.rot = 90 as any;
          b = partBox(part);
          if (!cabe(b)) return;
        }
        part.x = cx - (b[0] + b[2]) / 2;
        part.y = cy - (b[1] + b[3]) / 2;
        sc.parts.push(part);
      },
    });
  }
  if (hayCaja) filas.push({ t: "Caja de registro", pinta: (cx, cy) => sc.arcs.push({ cx, cy, r: 4, a0: 0, a1: Math.PI * 2 }) });
  if (hayCuadro)
    filas.push({
      t: "Cuadro general (CGMP)",
      pinta: (cx, cy) => {
        const [L, H] = [10, 6.4];
        sc.polys.push({ pts: [[cx - L, cy - H / 2], [cx + L, cy - H / 2], [cx + L, cy + H / 2], [cx - L, cy + H / 2]], cerrado: true, grosor: 0.35 });
        sc.polys.push({ pts: [[cx - L, cy + H / 2], [cx + L, cy - H / 2], [cx + L, cy + H / 2]], cerrado: true, relleno: true, grosor: 0.35 });
      },
    });
  filas.push({ t: "Canalización (n.º de conductores)", pinta: (cx, cy) => sc.wires.push({ a: [cx - 14, cy + 3], b: [cx + 14, cy + 3], curva: 0.12, marcas: 3 }) });
  if (R.troncal.length) filas.push({ t: "Canalización entre cajas", pinta: (cx, cy) => sc.wires.push({ a: [cx - 14, cy], b: [cx + 14, cy], curva: 0, fuerte: true }) });
  // a la derecha, en una columna; debajo, en tantas columnas como quepan a lo ancho de la planta
  const col = 132;
  const cols = donde === "abajo" ? Math.max(1, Math.min(filas.length, Math.floor(((X1 - X0) * M) / col))) : 1;
  const porCol = Math.ceil(filas.length / cols);
  const ancho = cols * col;
  const alto = 16 + porCol * fila;
  const [x0, y0] = donde === "abajo" ? [X0 * M, Y1 * M + 26] : [X1 * M + 34, Y0 * M];
  sc.polys.push({ pts: [[x0, y0], [x0 + ancho, y0], [x0 + ancho, y0 + alto], [x0, y0 + alto]], cerrado: true, grosor: 0.25 });
  sc.texts.push({ x: x0 + 6, y: y0 + 9, t: "LEYENDA", size: 2.6, peso: 500 });
  filas.forEach((f, i) => {
    const [c, r] = [Math.floor(i / porCol), i % porCol];
    const cy = y0 + 16 + r * fila + fila / 2;
    f.pinta(x0 + c * col + 24, cy);
    sc.texts.push({ x: x0 + c * col + 48, y: cy + 1.2, t: f.t, size: 2.4, peso: 400 });
  });
}

const LUCES = new Set(["lampara", "fluorescente"]);
const MANDO = (t: string) => MECANISMOS.has(t) || t === "detector";

/** Las canalizaciones de serie, en cadena como en un plano de obra: de la caja al punto de luz más cercano y de luz en
 *  luz; cada mecanismo a su luz más cercana (o a la caja si la estancia no tiene); las tomas, una tras otra siguiendo
 *  las paredes desde la más cercana a la caja; lo demás, a la caja. La toma de TV no va a la caja eléctrica. */
function cadenas(R: Resuelto, E: Est[]): [string, string, number][] {
  const out: [string, string, number][] = [];
  const d = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const pos = (c: Colocado): Pt => [c.el.x!, c.el.y!];
  const grupos = new Map<number, Colocado[]>();
  for (const c of R.els) {
    if (c.ap.tipo === "toma_tv") continue;
    if (!grupos.has(c.est)) grupos.set(c.est, []);
    grupos.get(c.est)!.push(c);
  }
  for (const [ri, els] of grupos) {
    if (ri < 0 || !R.cajas[ri]) {
      for (const c of els) out.push(["caja", c.ref, CONDUCTORES[c.ap.tipo] ?? 3]);
      continue;
    }
    const caja = R.cajas[ri]!;
    const e = E[ri];
    const luces = els.filter((c) => LUCES.has(c.ap.tipo));
    const tomas = els.filter((c) => c.ap.tipo === "toma");
    let prev: [string, Pt] = ["caja", caja];
    const quedan = [...luces];
    while (quedan.length) {
      quedan.sort((a, b) => d(pos(a), prev[1]) - d(pos(b), prev[1]));
      const c = quedan.shift()!;
      out.push([prev[0], c.ref, 3]);
      prev = [c.ref, pos(c)];
    }
    // cada mando a su luz más cercana; un interruptor prefiere una luz que aún no tenga mando (dos interruptores
    // juntos y dos luces: uno para cada una, no los dos a la misma)
    const cerca = (c: Colocado) => [...luces].sort((a, b) => d(pos(a), pos(c)) - d(pos(b), pos(c)))[0];
    const simple = (c: Colocado) => c.ap.tipo === "interruptor" || c.ap.tipo === "regulador";
    const conMando = new Set<string>();
    for (const c of els.filter((c) => MANDO(c.ap.tipo) && !simple(c))) {
      const luz = cerca(c);
      if (luz) conMando.add(luz.ref);
      out.push([luz ? luz.ref : "caja", c.ref, CONDUCTORES[c.ap.tipo] ?? 2]);
    }
    // los interruptores, a luces distintas con el menor recorrido total (así no se cruzan); las luces que ya tienen
    // conmutadores, solo si no queda otra
    const ints = els.filter((c) => MANDO(c.ap.tipo) && simple(c));
    const libres = luces.filter((l) => !conMando.has(l.ref));
    const opciones = libres.length >= ints.length ? libres : luces;
    let mejor: Colocado[] | null = null;
    if (ints.length && opciones.length >= ints.length && ints.length <= 6 && opciones.length <= 8) {
      let coste = Infinity;
      const prueba = (i: number, va: Colocado[], suma: number) => {
        if (suma >= coste) return;
        if (i === ints.length) return void ((coste = suma), (mejor = [...va]));
        for (const l of opciones) if (!va.includes(l)) prueba(i + 1, [...va, l], suma + d(pos(l), pos(ints[i])));
      };
      prueba(0, [], 0);
    }
    ints.forEach((c, i) => {
      const luz = mejor ? mejor[i] : cerca(c);
      out.push([luz ? luz.ref : "caja", c.ref, CONDUCTORES[c.ap.tipo] ?? 2]);
    });
    // tomas por circuito (su «valor»): cada grupo, en orden por el perímetro y por el lado que da el recorrido más corto
    const per = ([x, y]: Pt) => {
      const [l, r, t, b] = [x - e.x, e.x + e.ancho - x, y - e.y, e.y + e.largo - y];
      const m = Math.min(l, r, t, b);
      return m === t ? l : m === r ? e.ancho + t : m === b ? e.ancho + e.largo + r : 2 * e.ancho + e.largo + b;
    };
    const porValor = new Map<string, Colocado[]>();
    for (const c of tomas) {
      const k = c.el.valor || "";
      if (!porValor.has(k)) porValor.set(k, []);
      porValor.get(k)!.push(c);
    }
    for (const g of porValor.values()) {
      g.sort((a, b) => per(pos(a)) - per(pos(b)));
      const k = g.reduce((m, c, i) => (d(pos(c), caja) < d(pos(g[m]), caja) ? i : m), 0);
      const ida = [...g.slice(k), ...g.slice(0, k)];
      const vuelta = [g[k], ...g.slice(0, k).reverse(), ...g.slice(k + 1).reverse()];
      const largo = (l: Colocado[]) => l.reduce((s, c, i) => s + (i ? d(pos(l[i - 1]), pos(c)) : 0), 0);
      const orden = largo(ida) <= largo(vuelta) ? ida : vuelta;
      orden.forEach((c, i) => out.push([i ? orden[i - 1].ref : "caja", c.ref, 3]));
    }
    for (const c of els) if (!LUCES.has(c.ap.tipo) && !MANDO(c.ap.tipo) && c.ap.tipo !== "toma") out.push(["caja", c.ref, CONDUCTORES[c.ap.tipo] ?? 3]);
  }
  return out;
}

/** Rótulo de un aparato de pared donde no pisa: arriba e izquierda están las cotas, así que hacia dentro;
 *  abajo y a la derecha, fuera si la pared es exterior y dentro si es un tabique entre estancias. */
function rotuloDe(el: El, tipo: string): Part["rotulo"] {
  if (!DE_PARED(tipo)) return "der";
  // siempre hacia dentro de la estancia: hacia fuera el texto cae encima del muro
  return (["abajo", "izq", "arriba", "der"] as const)[gNorm(el.giro) / 90];
}

const fmt = (v: number) => v.toFixed(2).replace(".", ",");

/** «X3, X4, X5» → «X3–X5» cuando van seguidas. */
function rango(refs: string[]) {
  const out: string[] = [];
  let i = 0;
  while (i < refs.length) {
    const [, l, n] = refs[i].match(/^(\D+)(\d+)$/) || [];
    let j = i;
    while (l && j + 1 < refs.length && refs[j + 1] === `${l}${Number(n) + (j + 1 - i)}`) j++;
    out.push(j > i + 1 ? `${refs[i]}–${refs[j]}` : refs.slice(i, j + 1).join(", "));
    i = j + 1;
  }
  return out.join(", ");
}

/**
 * Revisión del plano para la IA: lo que el motor ha colocado o ajustado solo (para que lo sepa y no lo pelee) y lo que
 * está mal y tiene que corregir. No cambia nada: devuelve frases.
 * escala: el denominador (50 en 1:50). En el papel cada símbolo ocupa ~1 cm, así que a 1:50 dos aparatos a menos de 0,4 m se tapan.
 */
export function revisarPlanta(p: Planta, escala = 50): { ajustes: string[]; avisos: string[] } {
  const ajustes: string[] = [];
  const avisos: string[] = [];
  let R: Resuelto;
  try {
    R = resolver(p, escala);
  } catch (e) {
    return { ajustes, avisos: [(e as Error).message] };
  }
  const E = p.estancias;
  E.forEach((e, i) => {
    const de = E.filter((o) => o !== e && contiene(e, o));
    if (de.length) ajustes.push(`${e.nombre}: su área no cuenta ${de.map((o) => o.nombre).join(" ni ")}, que va dentro (estancia en L o con baño).`);
    for (const o of E.slice(i + 1)) if (solapan(e, o)) avisos.push(`${e.nombre} y ${o.nombre} se pisan sin que una quepa en la otra: las estancias van una junto a otra (compartiendo pared) o una dentro de otra.`);
  });
  // lo colocado por Scheme Studio, por estancias
  E.forEach((e, ri) => {
    const de = (como: Colocado["como"]) => rango(R.els.filter((c) => c.est === ri && c.como === como).map((c) => c.ref));
    const partes = [
      de("puerta") && `${de("puerta")} junto a la puerta, por el lado de la manilla`,
      de("enfrente") && `${de("enfrente")} en la pared de enfrente de la puerta (el otro extremo, o la cabecera de la cama)`,
      de("pared") && `${de("pared")} en la pared que dijiste`,
      de("repartida") && `${de("repartida")} repartidas por las paredes libres`,
      de("techo") && `${de("techo")} en el techo`,
    ].filter(Boolean);
    if (partes.length) ajustes.push(`${e.nombre}: ${partes.join("; ")}.`);
  });
  for (const c of R.els) {
    const g = gNorm(c.el.giro);
    if (c.como === "pegado") {
      const o = p.elementos[c.i];
      ajustes.push(`${c.ref} estaba a ${m(Math.hypot(c.el.x! - o.x!, c.el.y! - o.y!))} de la pared ${PARED_DE[g / 90]}${c.est >= 0 ? ` de ${E[c.est].nombre}` : ""}: lo he pegado a ella, mirando hacia dentro.`);
    } else if (c.como === "girado") ajustes.push(`${c.ref}: giro ${p.elementos[c.i].giro} → ${g}, el de la pared ${PARED_DE[g / 90]}${c.est >= 0 ? ` de ${E[c.est].nombre}` : ""}, para que el símbolo mire hacia dentro.`);
    else if (c.como === "suelto" && c.est >= 0) {
      const e = E[c.est];
      const d = Math.min(c.el.y! - e.y, e.x + e.ancho - c.el.x!, e.y + e.largo - c.el.y!, c.el.x! - e.x);
      avisos.push(`${c.ref} (${c.ap.tipo}) está en medio de ${e.nombre}, a ${m(d)} de la pared más cercana: las tomas y los mecanismos van sobre una pared. Lo más fácil: quita «x» e «y» y pon «estancia» y «pared».`);
    }
    if (c.est < 0) avisos.push(`${c.ref} está fuera de las estancias (x ${m(c.el.x!)}, y ${m(c.el.y!)}): (0, 0) es la esquina de arriba a la izquierda y las medidas van en metros. O pon «estancia» y deja que Scheme Studio lo coloque.`);
  }
  const nCajas = R.cajas.filter(Boolean).length;
  if (nCajas > 1) ajustes.push(`Una caja de registro por estancia junto a su puerta (${nCajas}), unidas por las puertas${R.cuadro ? " hasta el cuadro (CGMP) junto a la entrada" : ""}; cada aparato va a la caja de su estancia.`);
  // aparatos encima de otros (en el papel, no en la realidad)
  const minimo = Math.max(0.25, Math.round(0.008 * escala * 20) / 20);
  const pos = R.els.filter((c) => c.est >= 0);
  for (let i = 0; i < pos.length; i++)
    for (let k = i + 1; k < pos.length; k++) {
      // en estancias distintas quedan a cada lado del tabique: no se tapan
      if (pos[i].est !== pos[k].est) continue;
      const d = Math.hypot(pos[i].el.x! - pos[k].el.x!, pos[i].el.y! - pos[k].el.y!);
      // dos mecanismos juntos son pequeños (un interruptor doble se dibuja así)
      const min = MECANISMOS.has(pos[i].ap.tipo) && MECANISMOS.has(pos[k].ap.tipo) ? Math.max(0.2, Math.round(0.006 * escala * 20) / 20) : minimo;
      if (d < min - 0.01) avisos.push(`${pos[i].ref} y ${pos[k].ref} están a ${m(d)}: a 1:${escala} sus símbolos se tapan. Sepáralos al menos ${m(min)}.`);
    }
  // puertas: sobre una pared, y los mecanismos fuera del hueco y del barrido de la hoja
  R.puertas.forEach((d) => {
    const a = d.ancho;
    if (d.lados[0] === d.lados[1] || d.lados.every((l) => l < 0) || !estanciaDePuerta(E, d)) {
      avisos.push(`La puerta de (x ${m(d.x)}, y ${m(d.y)}) no está sobre ninguna pared${d.h ? " horizontal (su «y» debe ser la de una pared)" : " vertical (su «x» debe ser la de una pared)"}.`);
      return;
    }
    const b = barre(E, d);
    for (const q of R.els.filter((c) => MECANISMOS.has(c.ap.tipo))) {
      const g = gNorm(q.el.giro);
      // el mecanismo mira hacia dentro de su estancia: giro 0 → +y, 180 → −y, 90 → −x, 270 → +x
      const mira = d.h ? (g === 0 ? 1 : g === 180 ? -1 : 0) : g === 270 ? 1 : g === 90 ? -1 : 0;
      const a0 = d.h ? d.x - a / 2 : d.y - a / 2; // bisagra: a la izquierda (pared horizontal) o arriba (vertical)
      const u = d.h ? q.el.x! : q.el.y!; // posición a lo largo de la pared
      const sobre = d.h ? Math.abs(q.el.y! - d.y) < 0.15 : Math.abs(q.el.x! - d.x) < 0.15;
      if (!sobre) continue;
      if (u > a0 - 0.05 && u < a0 + a + 0.05) avisos.push(`${q.ref} está en el hueco de la puerta: ponlo en la pared, a unos 0,2 m del hueco por el lado de la manilla (${d.h ? "a la derecha" : "abajo"}), o quita «x» e «y» y Scheme Studio lo pone junto a la puerta.`);
      else if (u < a0 && u > a0 - 0.6 && mira === b) avisos.push(`${q.ref} está junto a las bisagras de la puerta, donde la hoja abierta lo tapa. La bisagra se dibuja ${d.h ? "a la izquierda" : "arriba"} del hueco: ponlo al otro lado, ${d.h ? `x ≈ ${m(d.x + a / 2 + 0.2)}` : `y ≈ ${m(d.y + a / 2 + 0.2)}`}.`);
    }
  });
  for (const q of [...(p.cajas || []), ...(p.caja ? [p.caja] : [])]) if (enEstancia(E, q.x, q.y, 0.05) < 0) avisos.push(`La caja de registro está fuera de las estancias (x ${m(q.x)}, y ${m(q.y)}).`);
  if (Array.isArray(p.lineas) && !p.lineas.length) ajustes.push("«lineas» venía vacío: he tirado una canalización de la caja de cada estancia a sus aparatos.");
  else if (p.lineas?.length && R.sueltos.size) ajustes.push(`${rango([...R.sueltos])} no salen en «lineas»: los he unido de serie (de la caja de su estancia a las luces, cada mando a su luz y las tomas por la pared).`);
  const tipos = R.els.map((c) => c.ap.tipo);
  if (tipos.some((t) => t === "lampara" || t === "fluorescente") && !tipos.some((t) => MECANISMOS.has(t) || t === "detector")) avisos.push("Hay puntos de luz y ningún interruptor, conmutador, pulsador ni detector que los mande.");
  // estancias con luz y sin mando
  E.forEach((e, ri) => {
    const suyos = R.els.filter((c) => c.est === ri).map((c) => c.ap.tipo);
    if (suyos.some((t) => t === "lampara" || t === "fluorescente") && !suyos.some((t) => MECANISMOS.has(t) || t === "detector") && tipos.some((t) => MECANISMOS.has(t)))
      avisos.push(`${e.nombre} tiene punto de luz y ningún mecanismo dentro: si se manda desde fuera, dilo en una nota; si no, añade su interruptor (con «estancia» basta).`);
  });
  avisos.push(...minimosITC25(p, R));
  return { ajustes, avisos };
}

/**
 * Los puntos mínimos por estancia de la Tabla 2 de la ITC-BT-25 (electrificación básica), solo en planos de vivienda
 * (tres estancias o más: un ejercicio de un dormitorio no tiene por qué cumplirlos). Fuente y lagunas: docs/normativa.md.
 * Luces: 1 hasta 10 m², 2 por encima (pasillo: una cada 5 m). Bases C2 en salón y dormitorio: max(3, ⌈S/6⌉).
 * Cocina: 2 C2, 1 C3, 3 C4 y 3 C5. Baño: 1 C5. Vestíbulo: 1 C2. Pasillo: 1 C2 hasta 5 m, 2 si es más largo.
 * Las estancias sin fila en la tabla (lavadero, vestidor, trastero, terraza) no se miran.
 */
function minimosITC25(p: Planta, R: Resuelto): string[] {
  const E = p.estancias;
  if (E.length < 3 || !R.els.length) return [];
  const faltan: string[] = [];
  E.forEach((e, ri) => {
    const n = norm(e.nombre);
    const es = (re: RegExp) => re.test(n);
    const cocina = es(/cocina/);
    const salon = es(/salon|comedor|estar/);
    const dormitorio = es(/dormitorio|habitacion|despacho/) || (es(/^cuarto\b/) && !es(/bano|aseo|lavad|plancha/));
    const bano = es(/bano|aseo/) && !cocina;
    const pasillo = es(/pasillo|distribuidor/);
    const vestibulo = es(/vestibulo|recibidor|hall|entrada/);
    if (!(cocina || salon || dormitorio || bano || pasillo || vestibulo)) return;
    const dentro = E.filter((o) => o !== e && contiene(e, o)).reduce((a, o) => a + o.ancho * o.largo, 0);
    const S = e.ancho * e.largo - dentro;
    const L = Math.max(e.ancho, e.largo);
    const mios = R.els.filter((c) => c.est === ri);
    const luces = mios.filter((c) => LUCES.has(c.ap.tipo)).length;
    const bases = (cir: number) => mios.filter((c) => c.ap.tipo === "toma" && (Number((c.el.valor || "").match(/^C(\d+)/i)?.[1]) || (cir === 2 ? 2 : 0)) === cir).length;
    const pide: string[] = [];
    const luzMin = pasillo ? Math.max(1, Math.ceil(L / 5)) : bano || vestibulo ? 1 : S > 10 ? 2 : 1;
    if (luces < luzMin) pide.push(`${luzMin} punto${luzMin > 1 ? "s" : ""} de luz (hay ${luces})`);
    const c2 = Math.max(salon || dormitorio ? Math.max(3, Math.ceil(S / 6)) : 0, cocina ? 2 : 0, vestibulo ? 1 : 0, pasillo ? (L > 5 ? 2 : 1) : 0);
    if (bases(2) < c2) pide.push(`${c2} bases C2 (hay ${bases(2)})`);
    if (cocina && bases(3) < 1) pide.push("1 base C3 de 25 A para la cocina y el horno");
    if ((cocina || bano) && bases(5) < (cocina ? 3 : 1)) pide.push(cocina ? `3 bases C5 sobre la encimera (hay ${bases(5)})` : "1 base C5");
    if (pide.length) faltan.push(`${e.nombre} (${S.toFixed(1).replace(".", ",")} m²): ${pide.join(", ")}`);
  });
  // las tres del C4 (lavadora, lavavajillas, termo) pueden estar en la cocina o en el lavadero: se cuentan en toda la vivienda
  const c4 = R.els.filter((c) => c.ap.tipo === "toma" && /^C4(?!\d)/i.test(c.el.valor || "")).length;
  if (E.some((e) => /cocina/.test(norm(e.nombre))) && c4 < 3) faltan.push(`3 bases C4 para lavadora, lavavajillas y termo, en la cocina o el lavadero (hay ${c4})`);
  if (!faltan.length) return [];
  return [`Mínimos de la ITC-BT-25 (Tabla 2, electrificación básica) sin cubrir. Si es una vivienda completa, añádelos (con «estancia», y «valor» con el circuito); si es un ejercicio de unos pocos puntos, ignóralo. ${faltan.join(". ")}.`];
}
