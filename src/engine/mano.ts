// Trazo «mano»: una pasada sobre el SVG ya compuesto que redibuja cada línea, curva, círculo y rectángulo como un
// trazo de lápiz o rotulador fino: algo combado, con un poco de temblor, pasándose un pelo en los extremos y, de vez
// en cuando, repasado con un segundo trazo más claro. Los círculos dan la vuelta y no cierran perfectos.
// Solo <path> normales, sin filtros SVG: sale igual en SVG, PNG (resvg) y PDF (svg-to-pdfkit). Rellenos y textos no se tocan.
// Determinista: la semilla sale de la geometría de cada elemento y de los transform de sus grupos (la misma entrada da
// el mismo dibujo, y el halo de la retícula cae justo debajo de su línea).
// Por qué al final y no al emitir: hay una veintena de sitios que emiten líneas (símbolos, conductores, cajas, notas,
// marco, retícula); aquí se tratan todos igual, también los que se añadan, y con «limpio» no cambia ni un byte.

type P = [number, number];
type Azar = () => number;
/** Un trazo continuo: sus puntos y, por tramo, si es recto (se comba) o un trozo de curva ya muestreada. */
interface Sub {
  pts: P[];
  rectos: boolean[];
  cerrado: boolean;
}
interface Ctx {
  /** mm de papel por unidad local */
  k: number;
  stroke: string;
  fill: string;
  semilla: string;
}
/** Tramos rectos horizontales y verticales por recta (grupo, color, h/v y coordenada), para ver cuáles se solapan. */
type Rectas = Map<string, [number, number][]>;

/** Medidas del trazo, en mm de papel. */
const M = {
  paso: 1, // muestreo de las rectas
  pasoCurva: 0.45, // muestreo de las curvas
  comba: 0.006, // flecha de la comba por mm de recta
  combaMax: 0.4,
  temblor: [0.045, 0.015] as const, // amplitud de las dos ondas del pulso
  sobrepaso: [0.15, 0.55] as const,
  repaso: 0.3, // probabilidad de un segundo trazo encima
};
const PI2 = Math.PI * 2;
const GEOMETRIA = new Set(["x1", "y1", "x2", "y2", "points", "x", "y", "width", "height", "rx", "ry", "cx", "cy", "r", "d"]);

function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: pequeño, rápido y el mismo en todas partes. */
function azar(semilla: number): Azar {
  let a = semilla;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const entre = (r: Azar, a: number, b: number) => a + (b - a) * r();
const signo = (r: Azar) => (r() < 0.5 ? -1 : 1);

function atributos(tag: string): Map<string, string> {
  const m = new Map<string, string>();
  for (const x of tag.matchAll(/([\w:-]+)="([^"]*)"/g)) m.set(x[1], x[2]);
  return m;
}

/** Cuánto amplía un transform (rotar y mover no cuentan). */
function escala(tf?: string): number {
  if (!tf) return 1;
  let k = 1;
  for (const m of tf.matchAll(/(scale|matrix)\(([^)]*)\)/g)) {
    const v = m[2].split(/[\s,]+/).filter(Boolean).map(Number);
    k *= m[1] === "scale" ? Math.sqrt(Math.abs(v[0] * (v.length > 1 ? v[1] : v[0]))) : Math.sqrt(Math.abs(v[0] * v[3] - v[1] * v[2]));
  }
  return k || 1;
}

/** Onda de pulso a lo largo del trazo (s en mm → desvío en mm): dos senos de longitudes distintas. */
function pulso(r: Azar): (s: number) => number {
  const l1 = entre(r, 12, 22), l2 = entre(r, 4, 7), f1 = r() * PI2, f2 = r() * PI2;
  return (s) => M.temblor[0] * Math.sin((PI2 * s) / l1 + f1) + M.temblor[1] * Math.sin((PI2 * s) / l2 + f2);
}

// ── geometría de cada elemento ──────────────────────────────────────────────

function bezier(p0: P, c1: P, c2: P, p3: P, paso: number): P[] {
  const largo = Math.hypot(c1[0] - p0[0], c1[1] - p0[1]) + Math.hypot(c2[0] - c1[0], c2[1] - c1[1]) + Math.hypot(p3[0] - c2[0], p3[1] - c2[1]);
  const n = Math.min(200, Math.max(2, Math.ceil(largo / paso)));
  const out: P[] = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push([u * u * u * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * p3[1]]);
  }
  return out;
}

/** Arco de SVG (de extremos) a puntos: centro y ángulos según el apéndice F.6.5 de la norma SVG. */
function arco(p0: P, rx: number, ry: number, rotGrados: number, fa: number, fs: number, p1: P, paso: number): P[] {
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (!rx || !ry || (p0[0] === p1[0] && p0[1] === p1[1])) return [p1];
  const phi = (rotGrados * Math.PI) / 180, cos = Math.cos(phi), sin = Math.sin(phi);
  const dx = (p0[0] - p1[0]) / 2, dy = (p0[1] - p1[1]) / 2;
  const x1 = cos * dx + sin * dy, y1 = -sin * dx + cos * dy;
  const lam = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lam > 1) (rx *= Math.sqrt(lam)), (ry *= Math.sqrt(lam));
  const den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  let co = Math.sqrt(Math.max(0, (rx * rx * ry * ry - den) / den));
  if (fa === fs) co = -co;
  const cxp = (co * rx * y1) / ry, cyp = (-co * ry * x1) / rx;
  const cx = cos * cxp - sin * cyp + (p0[0] + p1[0]) / 2, cy = sin * cxp + cos * cyp + (p0[1] + p1[1]) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const t1 = ang(1, 0, (x1 - cxp) / rx, (y1 - cyp) / ry);
  let dt = ang((x1 - cxp) / rx, (y1 - cyp) / ry, (-x1 - cxp) / rx, (-y1 - cyp) / ry);
  if (!fs && dt > 0) dt -= PI2;
  else if (fs && dt < 0) dt += PI2;
  const n = Math.min(240, Math.max(2, Math.ceil((Math.abs(dt) * Math.max(rx, ry)) / paso)));
  const out: P[] = [];
  for (let i = 1; i < n; i++) {
    const t = t1 + (dt * i) / n;
    out.push([cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin, cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos]);
  }
  out.push(p1);
  return out;
}

/** Path de SVG → trazos (M, L, H, V, Q, C, A y Z, absolutos o relativos). null si trae algo que no se sabe leer. */
function trozosDePath(d: string, paso: number): Sub[] | null {
  if (/[^MmLlHhVvQqCcAaZz\d\s,.eE+-]/.test(d)) return null;
  const tk = d.match(/[MmLlHhVvQqCcAaZz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) || [];
  const subs: Sub[] = [];
  let cur: Sub | null = null;
  let x = 0, y = 0, sx = 0, sy = 0, i = 0, cmd = "";
  const n = () => Number(tk[i++]);
  const recta = (nx: number, ny: number) => {
    cur!.pts.push([nx, ny]);
    cur!.rectos.push(true);
    (x = nx), (y = ny);
  };
  const curva = (ps: P[]) => {
    for (const p of ps) cur!.pts.push(p), cur!.rectos.push(false);
    [x, y] = ps[ps.length - 1];
  };
  while (i < tk.length) {
    const antes = i;
    if (/^[a-zA-Z]$/.test(tk[i])) cmd = tk[i++];
    const C = cmd.toUpperCase();
    const ox = cmd !== C ? x : 0, oy = cmd !== C ? y : 0;
    if (C === "Z") {
      if (cur) cerrar(cur);
      (x = sx), (y = sy), (cur = null);
    } else if (C === "M") {
      (x = sx = n() + ox), (y = sy = n() + oy);
      cur = { pts: [[x, y]], rectos: [], cerrado: false };
      subs.push(cur);
      cmd = cmd === "m" ? "l" : "L";
    } else {
      if (!cur) subs.push((cur = { pts: [[x, y]], rectos: [], cerrado: false }));
      if (C === "L") recta(n() + ox, n() + oy);
      else if (C === "H") recta(n() + ox, y);
      else if (C === "V") recta(x, n() + oy);
      else if (C === "Q") {
        const q: P = [n() + ox, n() + oy], p: P = [n() + ox, n() + oy], p0: P = [x, y];
        curva(bezier(p0, [p0[0] + (2 / 3) * (q[0] - p0[0]), p0[1] + (2 / 3) * (q[1] - p0[1])], [p[0] + (2 / 3) * (q[0] - p[0]), p[1] + (2 / 3) * (q[1] - p[1])], p, paso));
      } else if (C === "C") {
        const c1: P = [n() + ox, n() + oy], c2: P = [n() + ox, n() + oy], p: P = [n() + ox, n() + oy];
        curva(bezier([x, y], c1, c2, p, paso));
      } else if (C === "A") {
        const rx = n(), ry = n(), rot = n(), fa = n(), fs = n();
        curva(arco([x, y], rx, ry, rot, fa, fs, [n() + ox, n() + oy], paso));
      } else return null;
    }
    if (i === antes || [x, y].some((v) => !Number.isFinite(v))) return null;
  }
  return subs;
}

/** Cierra un trazo con su último tramo recto hasta el principio. */
function cerrar(s: Sub) {
  const a = s.pts[0], b = s.pts[s.pts.length - 1];
  if (a[0] !== b[0] || a[1] !== b[1]) s.pts.push([a[0], a[1]]), s.rectos.push(true);
  s.cerrado = true;
}

function trozos(nombre: string, at: Map<string, string>, paso: number): Sub[] | null {
  const n = (k: string, d = 0) => (at.has(k) ? Number(at.get(k)) : d);
  if (nombre === "line") return [{ pts: [[n("x1"), n("y1")], [n("x2"), n("y2")]], rectos: [true], cerrado: false }];
  if (nombre === "polyline" || nombre === "polygon") {
    const v = (at.get("points") || "").split(/[\s,]+/).filter(Boolean).map(Number);
    const pts: P[] = [];
    for (let i = 0; i + 1 < v.length; i += 2) pts.push([v[i], v[i + 1]]);
    if (pts.length < 2) return null;
    const s: Sub = { pts, rectos: pts.slice(1).map(() => true), cerrado: false };
    if (nombre === "polygon") cerrar(s);
    return [s];
  }
  if (nombre === "rect") {
    const x = n("x"), y = n("y"), w = n("width"), h = n("height");
    if (!(w > 0 && h > 0)) return null;
    const rx = Math.min(w / 2, n("rx", n("ry"))), ry = Math.min(h / 2, n("ry", n("rx")));
    if (rx > 0 && ry > 0)
      return trozosDePath(`M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`, paso);
    const s: Sub = { pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], rectos: [true, true, true], cerrado: false };
    cerrar(s);
    return [s];
  }
  if (nombre === "path") return trozosDePath(at.get("d") || "", paso);
  return null;
}

// ── el trazo a mano ─────────────────────────────────────────────────────────

const largo = (pts: P[]) => pts.reduce((a, p, i) => (i ? a + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);

/** Recta de un tramo horizontal o vertical: clave, coordenada a lo largo y extremos. null si va en diagonal. */
function recta(a: P, b: P, clave: string): { c: string; u0: number; u1: number; h: boolean } | null {
  const h = a[1] === b[1], v = a[0] === b[0];
  if (h === v) return null;
  const [u0, u1] = h ? [a[0], b[0]] : [a[1], b[1]];
  return { c: `${clave}|${h ? "h" : "v"}|${Math.round((h ? a[1] : a[0]) * 100)}`, u0: Math.min(u0, u1), u1: Math.max(u0, u1), h };
}

/** ¿Otro tramo va por la misma recta y la pisa más de medio milímetro? (dos conductores por el mismo camino) */
function solapado(rectas: Rectas, c: string, u0: number, u1: number, k: number): boolean {
  const m = 0.5 / k;
  return (rectas.get(c) || []).filter(([a, b]) => Math.min(b, u1) - Math.max(a, u0) > m).length > 1;
}

/** Un trazo con comba, pulso y sobrepaso. «repaso»: el segundo trazo, algo apartado y solo en parte.
 *  Los tramos que van por el mismo camino que otro no se comban y llevan el pulso de su recta (según la posición,
 *  no según el trazo): así caen uno encima del otro y no parecen dos líneas. */
function trazo(sub: Sub, k: number, r: Azar, repaso: boolean, rectas: Rectas, clave: string): P[] | null {
  // 1. los tramos rectos se comban (flecha en el centro, nada en los extremos: las uniones no se mueven)
  const out: P[] = [];
  const fijo: boolean[] = [];
  for (let i = 0; i + 1 < sub.pts.length; i++) {
    const a = sub.pts[i], b = sub.pts[i + 1];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) * k;
    if (L < 1e-6) continue;
    if (!out.length) out.push([a[0], a[1]]), fijo.push(false);
    if (!sub.rectos[i]) {
      out.push([b[0], b[1]]), fijo.push(false);
      continue;
    }
    const n = Math.max(1, Math.ceil(L / M.paso));
    const rc = recta(a, b, clave);
    if (rc && solapado(rectas, rc.c, rc.u0, rc.u1, k)) {
      const onda = pulso(azar(hash(rc.c)));
      for (let j = 0; j <= n; j++) {
        const t = j / n, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
        const d = onda((rc.h ? x : y) * k) / k;
        const q: P = rc.h ? [x, y + d] : [x + d, y];
        if (j === 0) (out[out.length - 1] = q), (fijo[out.length - 1] = true);
        else out.push(q), fijo.push(true);
      }
      continue;
    }
    const flecha = (r() * 2 - 1) * Math.min(M.combaMax, M.comba * L) * (repaso ? 0.6 : 1);
    const sesgo = entre(r, -0.6, 0.6);
    const nx = -(b[1] - a[1]) / (L / k), ny = (b[0] - a[0]) / (L / k);
    for (let j = 1; j <= n; j++) {
      const t = j / n;
      const c = (flecha * Math.sin(Math.PI * t) * (1 + sesgo * (t - 0.5))) / k;
      out.push([a[0] + (b[0] - a[0]) * t + nx * c, a[1] + (b[1] - a[1]) * t + ny * c]);
      fijo.push(false);
    }
  }
  if (out.length < 2) return null;
  // 2. pulso a lo largo, que se apaga cerca de los extremos abiertos
  const s: number[] = [0];
  for (let i = 1; i < out.length; i++) s.push(s[i - 1] + Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]) * k);
  const total = s[s.length - 1];
  if (total < 0.05) return null;
  const onda = pulso(r);
  const aparte = repaso ? signo(r) * entre(r, 0.05, 0.14) : 0;
  const apagado = Math.min(0.8, total / 4);
  const base = out.map((p) => [p[0], p[1]] as P);
  for (let i = 0; i < out.length; i++) {
    if (fijo[i] && !repaso) continue;
    const prev = base[Math.max(0, i - 1)], next = base[Math.min(out.length - 1, i + 1)];
    const dl = Math.hypot(next[0] - prev[0], next[1] - prev[1]) || 1;
    const f = sub.cerrado ? 1 : Math.min(1, s[i] / apagado, (total - s[i]) / apagado);
    const d = (onda(s[i]) * f * (repaso ? 0.8 : 1) + aparte) / k;
    out[i] = [base[i][0] - ((next[1] - prev[1]) / dl) * d, base[i][1] + ((next[0] - prev[0]) / dl) * d];
  }
  // 3. sobrepaso: la punta sigue un poco (y algo torcida) al llegar; en los cerrados se cruzan en la esquina de salida
  const sobre = (p: P, q: P) => {
    const L = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1;
    const g = entre(r, -0.1, 0.1), c = Math.cos(g), sn = Math.sin(g);
    const ux = (p[0] - q[0]) / L, uy = (p[1] - q[1]) / L;
    const o = Math.min(entre(r, M.sobrepaso[0], M.sobrepaso[1]), 0.1 * total) / k;
    return [p[0] + (ux * c - uy * sn) * o, p[1] + (ux * sn + uy * c) * o] as P;
  };
  const ini = sobre(out[0], out[Math.min(out.length - 1, 1)]);
  const fin = sobre(out[out.length - 1], out[out.length - 2]);
  const res = repaso ? out : [ini, ...out, fin];
  if (!repaso) return res;
  // el repaso cubre solo un trozo del trazo
  const a = entre(r, 0, 0.3) * total, b = entre(r, 0.65, 1) * total;
  const parte = res.filter((_, i) => s[i] >= a && s[i] <= b);
  return parte.length >= 2 ? parte : null;
}

/** Círculo o elipse a mano: algo ovalado, con la vuelta pasada y sin cerrar justo donde empezó. */
function circulo(cx: number, cy: number, rx: number, ry: number, k: number, r: Azar, repaso: boolean): P[] {
  const rmm = Math.max(rx, ry) * k;
  const t0 = r() * PI2;
  const vuelta = repaso ? entre(r, Math.PI * 0.5, Math.PI * 1.3) : PI2 + entre(r, 0.15, 0.45);
  const oval = entre(r, 0.008, 0.025), fo = r() * PI2;
  const centro = entre(r, 0, 0.012), fc = r() * PI2;
  const espiral = signo(r) * Math.min(entre(r, 0.025, 0.05), 0.3 / rmm);
  const aparte = repaso ? (signo(r) * Math.min(entre(r, 0.05, 0.12), rmm * 0.06)) / rmm : 0;
  const onda = pulso(r);
  const n = Math.min(360, Math.max(18, Math.ceil((vuelta * rmm) / M.pasoCurva)));
  const out: P[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n, t = t0 + vuelta * u;
    const d = oval * Math.cos(2 * (t - fo)) + centro * Math.cos(t - fc) + (repaso ? 0 : espiral * u) + aparte + (onda(u * vuelta * rmm) * Math.min(1, rmm / 3)) / rmm;
    out.push([cx + rx * (1 + d) * Math.cos(t), cy + ry * (1 + d) * Math.sin(t)]);
  }
  return out;
}

function redibujar(tag: string, nombre: string, ctx: Ctx, rectas: Rectas): string {
  if (!tag.endsWith("/>")) return tag;
  const at = atributos(tag);
  const stroke = at.get("stroke") ?? ctx.stroke;
  if (!stroke || stroke === "none") return tag;
  const fill = nombre === "line" ? "none" : at.get("fill") ?? ctx.fill;
  // relleno macizo del mismo color (puntas de flecha, triángulos llenos): es un relleno, no se toca
  if (fill !== "none" && fill === stroke && Number(at.get("fill-opacity") ?? 1) >= 0.99) return tag;
  const k = ctx.k * escala(at.get("transform"));
  const geo = [...at].filter(([a]) => GEOMETRIA.has(a)).map(([a, v]) => `${a}=${v}`).join(" ");
  const r = azar(hash(`${ctx.semilla}|${at.get("transform") || ""}|${nombre}|${geo}`));
  const discontinuo = at.has("stroke-dasharray");
  const trazos: P[][] = [];
  const repasos: P[][] = [];
  if (nombre === "circle" || nombre === "ellipse") {
    const cx = Number(at.get("cx") ?? 0), cy = Number(at.get("cy") ?? 0);
    const rx = Number(at.get(nombre === "circle" ? "r" : "rx") ?? 0), ry = Number(at.get(nombre === "circle" ? "r" : "ry") ?? 0);
    if (!(rx > 0 && ry > 0)) return tag;
    trazos.push(circulo(cx, cy, rx, ry, k, r, false));
    if (!discontinuo && Math.max(rx, ry) * k > 1.2 && r() < M.repaso) repasos.push(circulo(cx, cy, rx, ry, k, r, true));
  } else {
    const subs = trozos(nombre, at, M.pasoCurva / k);
    if (!subs) return tag;
    const clave = claveDe(ctx, at);
    for (const s of subs) {
      const t = trazo(s, k, r, false, rectas, clave);
      if (!t) continue;
      trazos.push(t);
      if (!discontinuo && largo(t) * k > 4 && r() < M.repaso) {
        const t2 = trazo(s, k, r, true, rectas, clave);
        if (t2) repasos.push(t2);
      }
    }
  }
  if (!trazos.length) return tag;
  const dec = k >= 0.5 ? 1000 : 100;
  const f = (v: number) => (Math.round(v * dec) / dec).toString();
  const d = (ts: P[][]) => ts.map((t) => `M${f(t[0][0])} ${f(t[0][1])}L${t.slice(1).map((p) => `${f(p[0])} ${f(p[1])}`).join(" ")}`).join("");
  const resto = [...at].filter(([a]) => !GEOMETRIA.has(a) && a !== "fill").map(([a, v]) => ` ${a}="${v}"`).join("");
  let out = "";
  // con relleno: el elemento de siempre pinta el relleno y el trazo a mano va encima (el mismo orden que en SVG)
  if (fill !== "none") out += tag.replace(/\sstroke="[^"]*"/, "").replace(/\s*\/>$/, ' stroke="none"/>');
  out += `<path${resto} fill="none" d="${d(trazos)}"/>`;
  const op = Number(at.get("stroke-opacity") ?? 1);
  const sinOp = resto.replace(/\sstroke-opacity="[^"]*"/, "");
  for (const t of repasos) out += `<path${sinOp} fill="none" stroke-opacity="${(Math.round(op * entre(r, 0.3, 0.5) * 100) / 100).toString()}" d="${d([t])}"/>`;
  return out;
}

/** Grupo y color de un elemento: dos tramos solo se juntan si van en el mismo sistema de coordenadas y del mismo color
 *  (el halo de la retícula, del color del papel, va aparte; dos conductores de colores distintos se ven los dos). */
const claveDe = (ctx: Ctx, at: Map<string, string>) => `${ctx.semilla}|${at.get("transform") || ""}|${at.get("stroke") ?? ctx.stroke}`;

/** Recorre las etiquetas del SVG con el contexto de sus grupos (escala, trazo y relleno heredados). */
function recorrer(svg: string, cada: (tag: string, nombre: string, ctx: Ctx) => string): string {
  const pila: Ctx[] = [{ k: 1, stroke: "none", fill: "black", semilla: "" }];
  return svg.replace(/<\/?[a-zA-Z][^>]*>/g, (tag) => {
    if (tag === "</g>") {
      if (pila.length > 1) pila.pop();
      return tag;
    }
    const m = tag.match(/^<([a-zA-Z]+)[\s/>]/);
    if (!m) return tag;
    const top = pila[pila.length - 1];
    if (m[1] === "g") {
      if (!tag.endsWith("/>")) {
        const at = atributos(tag);
        pila.push({ k: top.k * escala(at.get("transform")), stroke: at.get("stroke") ?? top.stroke, fill: at.get("fill") ?? top.fill, semilla: top.semilla + "/" + (at.get("transform") || "") });
      }
      return tag;
    }
    return /^(line|polyline|polygon|rect|circle|ellipse|path)$/.test(m[1]) ? cada(tag, m[1], top) : tag;
  });
}

/** Pasa a mano todas las líneas de un SVG del motor (las hojas que compone sheet.ts). */
export function aMano(svg: string): string {
  // 1.ª pasada: los tramos horizontales y verticales de cada recta, para saber cuáles van por el mismo camino
  const rectas: Rectas = new Map();
  recorrer(svg, (tag, nombre, ctx) => {
    const at = atributos(tag);
    const stroke = at.get("stroke") ?? ctx.stroke;
    if (stroke === "none" || nombre === "circle" || nombre === "ellipse") return tag;
    const k = ctx.k * escala(at.get("transform"));
    const clave = claveDe(ctx, at);
    for (const s of trozos(nombre, at, M.pasoCurva / k) || [])
      for (let i = 0; i + 1 < s.pts.length; i++) {
        const rc = s.rectos[i] ? recta(s.pts[i], s.pts[i + 1], clave) : null;
        if (rc) rectas.set(rc.c, [...(rectas.get(rc.c) || []), [rc.u0, rc.u1]]);
      }
    return tag;
  });
  // 2.ª pasada: cada elemento con trazo, a mano
  return recorrer(svg, (tag, nombre, ctx) => redibujar(tag, nombre, ctx, rectas));
}
