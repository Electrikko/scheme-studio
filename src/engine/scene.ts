// Escena: símbolos colocados, conductores, textos, cajas y cotas, en unidades de QElectroTech (rejilla de 10).
import { getSymbol, QetSymbol } from "./symbols";

export type Pt = [number, number];
export type Rot = 0 | 90 | 180 | 270;
export type Dir = "n" | "s" | "e" | "w";

export interface Part {
  id: string;
  sym: string;
  x: number;
  y: number;
  rot?: Rot;
  flip?: boolean;
  /** Referencia (S1, E1, Q1…). */
  ref?: string;
  /** Valor o descripción corta debajo de la referencia (10 A, 60 W…). */
  valor?: string;
  /** Dónde va el rótulo. Por defecto, a la izquierda si el símbolo es vertical y arriba si es horizontal. */
  rotulo?: "izq" | "der" | "arriba" | "abajo" | "no";
  /** Tamaño del símbolo (1 por defecto): en planta van más pequeños, como los bloques de un plano de CAD. */
  k?: number;
}

export type End = { part: string; pin: number } | Pt;

export interface Wire {
  a: End;
  b: End;
  /** Recorrido a mano (puntos intermedios). Sin él, se enruta solo. */
  via?: Pt[];
  fuerte?: boolean;
  discontinuo?: boolean;
  /** Marcas de número de conductores (unifilar). */
  marcas?: number;
  rotulo?: string;
  /** Curva (planta): arco entre extremos. */
  curva?: number;
  /** Etiqueta de conductor en los extremos (multifilar): L, N, PE, 1, 2… */
  hilo?: string;
  /** Qué conductor es, para pintarlo con su color (UNE / ITC-BT-19) si el esquema lo pide. */
  conductor?: Conductor;
}

export type Conductor = "fase" | "L1" | "L2" | "L3" | "neutro" | "pe" | "retorno" | "puente";

export interface Text {
  x: number;
  y: number;
  t: string;
  size?: number; // en mm de papel
  anchor?: "start" | "middle" | "end";
  peso?: number;
  rot?: number;
  caja?: boolean;
  subrayado?: boolean;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  discontinuo?: boolean;
  fuerte?: boolean;
  rotulo?: string;
  radio?: number;
}

export interface Callout {
  /** Punto señalado. */
  x: number;
  y: number;
  /** Donde va el texto. */
  tx: number;
  ty: number;
  t: string;
  caja?: boolean;
}

export interface Dim {
  a: Pt;
  b: Pt;
  /** Separación de la cota respecto a la línea a-b (signo: lado). */
  off: number;
  t: string;
}

export interface Poly {
  pts: Pt[];
  cerrado?: boolean;
  fuerte?: boolean;
  /** Grosor en mm si se quiere otro. */
  grosor?: number;
  discontinuo?: boolean;
  /** Relleno de tinta; «tenue», mezcla de tinta y papel (muros seccionados en planta). */
  relleno?: boolean | "tenue";
  /** Sin trazo, solo el relleno. */
  sinTrazo?: boolean;
  /** Trazo del color del papel (huecos de puerta). */
  papel?: boolean;
}

export interface Arc {
  cx: number;
  cy: number;
  r: number;
  a0: number;
  a1: number;
}

/** Nota explicativa ya resuelta: ancla en el aparato (su caja) y texto. La coloca render.ts sin pisar nada. */
export interface NotaEsc {
  /** Caja del aparato o punto al que se refiere [x0, y0, x1, y1]. */
  ancla: [number, number, number, number];
  num: number;
  titulo?: string;
  texto: string;
  tipo?: "paso" | "info" | "aviso";
  /** Función del aparato cuando las notas van en color (protección, mando, maniobra, receptor, señalización). */
  grupo?: Grupo;
}

export type Grupo = "proteccion" | "mando" | "maniobra" | "receptor" | "senalizacion" | "otro";

export interface Scene {
  /** Notas explicativas y cómo se ponen: «lista» (números en el dibujo y tarjetas a la derecha) o «llamadas» (tarjetas a los lados con una línea al aparato). */
  notas?: NotaEsc[];
  estiloNotas?: "lista" | "llamadas";
  tituloNotas?: string;
  /** Forma de las líneas de las llamadas. */
  lineaNotas?: "codo" | "curva" | "recta";
  /** Dibujo para ir dentro de un texto: más denso y como mucho ≈ 165 × 105 mm. */
  compacto?: boolean;
  /** Notas compactas (dentro de un documento): sin tarjetas, lista estrecha. */
  notasCompactas?: boolean;
  /** Colorear notas y aparatos por su función. */
  colorNotas?: boolean;
  parts: Part[];
  wires: Wire[];
  texts: Text[];
  boxes: Box[];
  callouts: Callout[];
  /** Pintar cada conductor con su color (marrón, negro, gris, azul, verde-amarillo). */
  colores?: boolean;
  dims: Dim[];
  polys: Poly[];
  arcs: Arc[];
  dots: Pt[];
  /** Puntos donde se ponen puntos de unión automáticamente (true por defecto). */
  autoDots?: boolean;
  /** Mínimo y máximo de mm por unidad de escena (para que un esquema pequeño no salga gigante). */
  escalaMax?: number;
  /** Escala real del dibujo («1:25») para el cajetín, si se dibuja a escalaMax. */
  escala?: string;
  /** Puntos con nombre que no son aparatos (la caja de registro de la planta): una nota puede ir a ellos. */
  marcas?: Record<string, Pt>;
}

export function emptyScene(): Scene {
  return { parts: [], wires: [], texts: [], boxes: [], callouts: [], dims: [], polys: [], arcs: [], dots: [] };
}

const DIRV: Record<Dir, Pt> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };

export function xf(p: Part, x: number, y: number): Pt {
  if (p.flip) x = -x;
  switch (p.rot || 0) {
    case 90:
      [x, y] = [-y, x];
      break;
    case 180:
      [x, y] = [-x, -y];
      break;
    case 270:
      [x, y] = [y, -x];
      break;
  }
  const k = p.k ?? 1;
  return [p.x + x * k, p.y + y * k];
}

function xfDir(p: Part, d: Dir): Pt {
  const v = DIRV[d] || [0, -1];
  const o = xf({ ...p, x: 0, y: 0, k: 1 }, v[0], v[1]);
  return [Math.round(o[0]), Math.round(o[1])];
}

export function sym(p: Part): QetSymbol {
  return getSymbol(p.sym);
}

export function pins(p: Part): { pos: Pt; dir: Pt; name: string }[] {
  return sym(p).t.map(([x, y, o, n]) => ({ pos: xf(p, x, y), dir: xfDir(p, o as Dir), name: n }));
}

export function pin(p: Part, i: number) {
  const ps = pins(p);
  if (i < 0 || i >= ps.length) throw new Error(`«${p.ref || p.id}» no tiene borne ${i + 1} (tiene ${ps.length})`);
  return ps[i];
}

export function partBox(p: Part): [number, number, number, number] {
  const [x0, y0, x1, y1] = sym(p).b;
  const c = [xf(p, x0, y0), xf(p, x1, y0), xf(p, x0, y1), xf(p, x1, y1)];
  return [Math.min(...c.map((q) => q[0])), Math.min(...c.map((q) => q[1])), Math.max(...c.map((q) => q[0])), Math.max(...c.map((q) => q[1]))];
}

/** Caja del cuerpo del símbolo sin los bornes sobresalientes (para no tapar cables que llegan a él). */
/** Puntos de un arco SVG circular «M x1 y1 A r r rot grande sentido x2 y2» (el semicírculo de la base de enchufe),
 *  para que la caja del símbolo lo cuente y el rótulo no lo pise. */
function puntosArco(d: string): [number, number][] {
  const n = d.match(/-?\d*\.?\d+(?:e-?\d+)?/gi)?.map(Number) || [];
  if (n.length < 9) return [];
  const [x1, y1, r0, , , grande, sentido, x2, y2] = n;
  const dx = (x2 - x1) / 2, dy = (y2 - y1) / 2;
  const h = Math.hypot(dx, dy);
  if (!h) return [[x1, y1]];
  const r = Math.max(r0, h);
  const k = Math.sqrt(Math.max(0, r * r - h * h)) / h * (grande === sentido ? -1 : 1);
  const [cx, cy] = [x1 + dx - k * dy, y1 + dy + k * dx];
  let a1 = Math.atan2(y1 - cy, x1 - cx);
  let a2 = Math.atan2(y2 - cy, x2 - cx);
  if (sentido && a2 < a1) a2 += 2 * Math.PI;
  if (!sentido && a2 > a1) a2 -= 2 * Math.PI;
  const out: [number, number][] = [];
  for (let i = 0; i <= 8; i++) {
    const a = a1 + ((a2 - a1) * i) / 8;
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}

export function bodyBox(p: Part): [number, number, number, number] {
  const s = sym(p);
  const xs: number[] = [];
  const ys: number[] = [];
  for (const pr of s.p) {
    if (pr[0] === "l") xs.push(pr[1], pr[3]), ys.push(pr[2], pr[4]);
    else if (pr[0] === "r") xs.push(pr[1], pr[1] + pr[3]), ys.push(pr[2], pr[2] + pr[4]);
    else if (pr[0] === "e") xs.push(pr[1] - pr[3], pr[1] + pr[3]), ys.push(pr[2] - pr[4], pr[2] + pr[4]);
    else if (pr[0] === "p") for (const q of pr[2]) xs.push(q[0]), ys.push(q[1]);
    else if (pr[0] === "a") for (const [x, y] of puntosArco(pr[1])) xs.push(x), ys.push(y);
  }
  if (!xs.length) return partBox(p);
  const c = [xf(p, Math.min(...xs), Math.min(...ys)), xf(p, Math.max(...xs), Math.max(...ys))];
  return [Math.min(c[0][0], c[1][0]), Math.min(c[0][1], c[1][1]), Math.max(c[0][0], c[1][0]), Math.max(c[0][1], c[1][1])];
}

export function endPoint(sc: Scene, e: End): { pos: Pt; dir: Pt | null } {
  if (Array.isArray(e)) return { pos: e, dir: null };
  const p = sc.parts.find((q) => q.id === e.part);
  if (!p) throw new Error(`Conductor a un elemento que no existe: «${e.part}»`);
  const q = pin(p, e.pin);
  return { pos: q.pos, dir: q.dir };
}

// ───────────────────────── Enrutado ortogonal ─────────────────────────
// Como QElectroTech: sale 10 unidades del borne en su dirección y une con tramos rectos en rejilla.
// Si el camino corto atraviesa un símbolo, busca otro con A* (penaliza codos y cruces).

type Rect = [number, number, number, number];

function segHitsRect(a: Pt, b: Pt, r: Rect): boolean {
  const [x0, y0, x1, y1] = r;
  if (a[0] === b[0]) {
    const x = a[0];
    if (x <= x0 || x >= x1) return false;
    const lo = Math.min(a[1], b[1]);
    const hi = Math.max(a[1], b[1]);
    return hi > y0 && lo < y1;
  }
  if (a[1] === b[1]) {
    const y = a[1];
    if (y <= y0 || y >= y1) return false;
    const lo = Math.min(a[0], b[0]);
    const hi = Math.max(a[0], b[0]);
    return hi > x0 && lo < x1;
  }
  return false;
}

function overlapLen(a: Pt, b: Pt, c: Pt, d: Pt): number {
  if (a[0] === b[0] && c[0] === d[0] && a[0] === c[0]) {
    const lo = Math.max(Math.min(a[1], b[1]), Math.min(c[1], d[1]));
    const hi = Math.min(Math.max(a[1], b[1]), Math.max(c[1], d[1]));
    return Math.max(0, hi - lo);
  }
  if (a[1] === b[1] && c[1] === d[1] && a[1] === c[1]) {
    const lo = Math.max(Math.min(a[0], b[0]), Math.min(c[0], d[0]));
    const hi = Math.min(Math.max(a[0], b[0]), Math.max(c[0], d[0]));
    return Math.max(0, hi - lo);
  }
  return 0;
}

export function simplify(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) {
    if (out.length && out[out.length - 1][0] === p[0] && out[out.length - 1][1] === p[1]) continue;
    out.push(p);
    while (out.length >= 3) {
      const [a, b, c] = out.slice(-3);
      if ((a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1])) out.splice(out.length - 2, 1);
      else break;
    }
  }
  return out;
}

function cost(path: Pt[], obst: Rect[], segs: [Pt, Pt][]): number {
  let c = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    c += Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
    for (const r of obst) if (segHitsRect(a, b, r)) c += 5000;
    for (const [s0, s1] of segs) c += overlapLen(a, b, s0, s1) * 40;
  }
  return c + (path.length - 2) * 12;
}

function astar(a: Pt, b: Pt, obst: Rect[], segs: [Pt, Pt][], step = 5): Pt[] | null {
  const xs = [a[0], b[0], ...obst.flatMap((r) => [r[0], r[2]])];
  const ys = [a[1], b[1], ...obst.flatMap((r) => [r[1], r[3]])];
  const X0 = Math.min(...xs) - 60;
  const Y0 = Math.min(...ys) - 60;
  const X1 = Math.max(...xs) + 60;
  const Y1 = Math.max(...ys) + 60;
  const W = Math.ceil((X1 - X0) / step) + 1;
  const H = Math.ceil((Y1 - Y0) / step) + 1;
  if (W * H > 400000) return null;
  const gx = (x: number) => Math.round((x - X0) / step);
  const gy = (y: number) => Math.round((y - Y0) / step);
  const blocked = new Uint8Array(W * H);
  for (const r of obst) {
    for (let i = Math.max(0, Math.ceil((r[0] - X0) / step)); i <= Math.min(W - 1, Math.floor((r[2] - X0) / step)); i++)
      for (let j = Math.max(0, Math.ceil((r[1] - Y0) / step)); j <= Math.min(H - 1, Math.floor((r[3] - Y0) / step)); j++) blocked[j * W + i] = 1;
  }
  const used = new Uint8Array(W * H * 2); // tramos ya ocupados: 0 horizontal, 1 vertical
  for (const [s0, s1] of segs) {
    if (s0[1] === s1[1]) {
      const j = gy(s0[1]);
      if ((s0[1] - Y0) % step) continue;
      for (let i = gx(Math.min(s0[0], s1[0])); i <= gx(Math.max(s0[0], s1[0])); i++) if (i >= 0 && i < W && j >= 0 && j < H) used[(j * W + i) * 2] = 1;
    } else if (s0[0] === s1[0]) {
      const i = gx(s0[0]);
      if ((s0[0] - X0) % step) continue;
      for (let j = gy(Math.min(s0[1], s1[1])); j <= gy(Math.max(s0[1], s1[1])); j++) if (i >= 0 && i < W && j >= 0 && j < H) used[(j * W + i) * 2 + 1] = 1;
    }
  }
  const si = gx(a[0]);
  const sj = gy(a[1]);
  const ti = gx(b[0]);
  const tj = gy(b[1]);
  blocked[sj * W + si] = 0;
  blocked[tj * W + ti] = 0;
  // estado = celda*4 + dirección de llegada
  const N = W * H * 4;
  const g = new Float64Array(N).fill(Infinity);
  const prev = new Int32Array(N).fill(-1);
  const heap: [number, number][] = [];
  const push = (f: number, s: number) => {
    heap.push([f, s]);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  const D = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (let d = 0; d < 4; d++) {
    const s = (sj * W + si) * 4 + d;
    g[s] = 0;
    push(Math.abs(ti - si) + Math.abs(tj - sj), s);
  }
  let goal = -1;
  while (heap.length) {
    const [, s] = pop();
    const cell = s >> 2;
    const d = s & 3;
    const i = cell % W;
    const j = (cell / W) | 0;
    if (i === ti && j === tj) {
      goal = s;
      break;
    }
    for (let nd = 0; nd < 4; nd++) {
      const ni = i + D[nd][0];
      const nj = j + D[nd][1];
      if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
      const nc = nj * W + ni;
      if (blocked[nc]) continue;
      let c = 1 + (nd !== d ? 4 : 0);
      if (used[nc * 2 + (nd < 2 ? 0 : 1)]) c += 8;
      const ns = nc * 4 + nd;
      if (g[s] + c < g[ns]) {
        g[ns] = g[s] + c;
        prev[ns] = s;
        push(g[ns] + Math.abs(ti - ni) + Math.abs(tj - nj), ns);
      }
    }
  }
  if (goal < 0) return null;
  const out: Pt[] = [];
  for (let s = goal; s >= 0; s = prev[s]) {
    const cell = s >> 2;
    out.push([X0 + (cell % W) * step, Y0 + ((cell / W) | 0) * step]);
  }
  out.reverse();
  out[0] = a;
  out[out.length - 1] = b;
  return simplify(out);
}

export function route(a: Pt, da: Pt | null, b: Pt, db: Pt | null, obst: Rect[], segs: [Pt, Pt][], stub = 10): Pt[] {
  const a1: Pt = da ? [a[0] + da[0] * stub, a[1] + da[1] * stub] : a;
  const b1: Pt = db ? [b[0] + db[0] * stub, b[1] + db[1] * stub] : b;
  const cands: Pt[][] = [];
  // directos (borne frente a borne)
  if (a[0] === b[0] || a[1] === b[1]) cands.push([a, b]);
  cands.push([a, a1, [a1[0], b1[1]], b1, b]);
  cands.push([a, a1, [b1[0], a1[1]], b1, b]);
  const mx = Math.round((a1[0] + b1[0]) / 20) * 10;
  const my = Math.round((a1[1] + b1[1]) / 20) * 10;
  cands.push([a, a1, [mx, a1[1]], [mx, b1[1]], b1, b]);
  cands.push([a, a1, [a1[0], my], [b1[0], my], b1, b]);
  for (const off of [-20, 20, -40, 40]) {
    cands.push([a, a1, [a1[0], my + off], [b1[0], my + off], b1, b]);
    cands.push([a, a1, [mx + off, a1[1]], [mx + off, b1[1]], b1, b]);
  }
  let best: Pt[] = cands[0];
  let bc = Infinity;
  for (const c of cands) {
    const s = simplify(c);
    // evitar que el cable vuelva sobre sí mismo al salir del borne
    let back = 0;
    if (da && s.length > 1) {
      const v = [Math.sign(s[1][0] - s[0][0]), Math.sign(s[1][1] - s[0][1])];
      if (v[0] === -da[0] && v[1] === -da[1] && (v[0] || v[1])) back = 3000;
    }
    if (db && s.length > 1) {
      const n = s.length;
      const v = [Math.sign(s[n - 2][0] - s[n - 1][0]), Math.sign(s[n - 2][1] - s[n - 1][1])];
      if (v[0] === -db[0] && v[1] === -db[1] && (v[0] || v[1])) back = 3000;
    }
    const k = cost(s, obst, segs) + back;
    if (k < bc) {
      bc = k;
      best = s;
    }
  }
  if (bc >= 3000) {
    const mid = astar(a1, b1, obst, segs);
    if (mid) {
      const s = simplify([a, ...mid, b]);
      if (cost(s, obst, segs) < bc) return s;
    }
  }
  return best;
}

/** Enruta todos los conductores sin recorrido a mano. Devuelve la lista de polilíneas. */
export function routeAll(sc: Scene): Pt[][] {
  const obst: Rect[] = sc.parts.map((p) => {
    const b = bodyBox(p);
    return [b[0] - 2, b[1] - 2, b[2] + 2, b[3] + 2] as Rect;
  });
  const segs: [Pt, Pt][] = [];
  const out: Pt[][] = [];
  for (const w of sc.wires) {
    const A = endPoint(sc, w.a);
    const B = endPoint(sc, w.b);
    let pts: Pt[];
    if (w.via) pts = simplify([A.pos, ...w.via, B.pos]);
    else if (w.curva !== undefined) pts = [A.pos, B.pos];
    else {
      const own = new Set([Array.isArray(w.a) ? "" : w.a.part, Array.isArray(w.b) ? "" : w.b.part]);
      // fuera también los símbolos que tocan un extremo dado como punto (salida de un borne sin nombrarlo)
      const dentro = (q: Pt, r: Rect) => q[0] >= r[0] && q[0] <= r[2] && q[1] >= r[1] && q[1] <= r[3];
      const o = obst.filter((r, i) => !own.has(sc.parts[i].id) && !dentro(A.pos, r) && !dentro(B.pos, r));
      pts = route(A.pos, A.dir, B.pos, B.dir, o, segs);
    }
    for (let i = 1; i < pts.length; i++) segs.push([pts[i - 1], pts[i]]);
    out.push(pts);
  }
  return out;
}

/** Puntos de unión: extremos de cable que caen en mitad de otro cable, o nudos con tres o más extremos. */
export function junctions(paths: Pt[][], sc: Scene): Pt[] {
  const key = (p: Pt) => `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)}`;
  const count = new Map<string, number>();
  const pinSet = new Set<string>();
  for (const p of sc.parts) for (const q of pins(p)) pinSet.add(key(q.pos));
  for (const pth of paths) for (const e of [pth[0], pth[pth.length - 1]]) count.set(key(e), (count.get(key(e)) || 0) + 1);
  const out = new Map<string, Pt>();
  for (const pth of paths) {
    for (const e of [pth[0], pth[pth.length - 1]]) {
      const k = key(e);
      if ((count.get(k) || 0) >= 3) out.set(k, e);
      for (const other of paths) {
        if (other === pth) continue;
        for (let i = 1; i < other.length; i++) {
          const a = other[i - 1];
          const b = other[i];
          const onH = a[1] === b[1] && e[1] === a[1] && e[0] > Math.min(a[0], b[0]) && e[0] < Math.max(a[0], b[0]);
          const onV = a[0] === b[0] && e[0] === a[0] && e[1] > Math.min(a[1], b[1]) && e[1] < Math.max(a[1], b[1]);
          if (onH || onV) out.set(k, e);
        }
        // un extremo que coincide con un codo interior de otro cable también es unión
        for (let i = 1; i < other.length - 1; i++) if (key(other[i]) === k) out.set(k, e);
      }
    }
  }
  // en un borne con solo dos cables no hace falta punto
  for (const [k] of out) if (pinSet.has(k) && (count.get(k) || 0) < 3) out.delete(k);
  return [...out.values()];
}

/** Caja que ocupa la escena (cuerpos, cables con extremos fijos y textos). */
export function cajaEscena(sc: Scene): [number, number, number, number] {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const p of sc.parts) {
    const b = bodyBox(p);
    xs.push(b[0], b[2]);
    ys.push(b[1], b[3]);
  }
  for (const w of sc.wires) for (const e of [w.a, w.b, ...(w.via || [])]) if (Array.isArray(e)) (xs.push(e[0]), ys.push(e[1]));
  for (const t of sc.texts) (xs.push(t.x), ys.push(t.y));
  if (!xs.length) return [0, 0, 0, 0];
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
