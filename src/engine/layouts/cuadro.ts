// Unifilar del cuadro general (vivienda o local): acometida → IGA → diferenciales → PIA → circuitos.
import { Scene, emptyScene, Part, pins, bodyBox } from "../scene";
import { buscarAparato, registrarPropios } from "../catalog";

export interface CircuitoCuadro {
  ref?: string;
  nombre: string;
  /** Calibre del PIA: «10 A». */
  pia?: string;
  seccion?: string;
  tubo?: string;
  potencia?: string;
}

export interface Cuadro {
  /** Aparatos antes del general, de arriba abajo: «fusible 63 A», «contador», «ICP 25 A»… */
  acometida?: string[];
  /** Interruptor general: «IGA 25 A». */
  general?: string;
  /** Limitador de sobretensiones junto al general. */
  sobretensiones?: boolean;
  diferenciales: { ref?: string; valor?: string; circuitos: CircuitoCuadro[] }[];
}

export function cuadro(c: Cuadro): Scene {
  registrarPropios();
  if (!c?.diferenciales?.length) throw new Error("El cuadro necesita «diferenciales», cada uno con sus «circuitos».");
  const sc = emptyScene();
  let y = 0;
  let n = 0;
  const cont: Record<string, number> = {};
  const nuevo = (tipo: string, valor: string | undefined, x: number, yTop: number, ref?: string): Part => {
    const ap = buscarAparato(tipo) || buscarAparato("pia")!;
    cont[ap.letra] = (cont[ap.letra] || 0) + 1;
    const p: Part = { id: "q" + n++, sym: ap.uni || ap.des, x: 0, y: 0, ref: ref || ap.letra + cont[ap.letra], valor, rotulo: "izq" };
    const q = pins(p)[ap.entrada[0]].pos;
    p.x = x - q[0];
    p.y = yTop - q[1];
    sc.parts.push(p);
    return p;
  };
  const sal = (p: Part) => pins(p)[(buscarAparato(p.sym) || { salida: [1] }).salida?.[0] ?? 1]?.pos || pins(p)[1].pos;
  const pinOut = (p: Part) => {
    const ps = pins(p);
    return ps.reduce((a, b) => (b.pos[1] > a.pos[1] ? b : a));
  };
  void sal;
  // acometida y general, en vertical
  const cadena: { tipo: string; valor?: string }[] = [];
  for (const a of c.acometida || []) {
    const ap = buscarAparatoTexto(a);
    cadena.push(ap);
  }
  // el general lleva su nombre delante, como el ICP: «IGA 40 A»
  if (c.general) cadena.push({ tipo: "pia", valor: "IGA " + c.general.replace(/^\s*(iga|pia|magnetot[eé]rmico)\s*/i, "") });
  sc.texts.push({ x: 0, y: y - 6, t: "Acometida", anchor: "middle", size: 2.4, peso: 400 });
  let prev: { pos: [number, number] } = { pos: [0, y] };
  y += 12;
  for (const k of cadena) {
    const p = nuevo(k.tipo, k.valor, 0, y);
    sc.wires.push({ a: prev.pos, b: { part: p.id, pin: indexTop(p) }, fuerte: true });
    prev = pinOut(p);
    y = Math.max(prev.pos[1], bodyBox(p)[3]) + 22;
  }
  // barra de los diferenciales
  const yBus = y;
  sc.wires.push({ a: prev.pos, b: [prev.pos[0], yBus], fuerte: true });
  const colW = 74;
  let x = 0;
  const xsD: number[] = [];
  let maxY = 0;
  c.diferenciales.forEach((d, di) => {
    const nC = Math.max(1, d.circuitos.length);
    const width = (nC - 1) * colW;
    const xd = x + width / 2;
    xsD.push(xd);
    const pd = nuevo("diferencial", d.valor, xd, yBus + 14, d.ref);
    sc.wires.push({ a: [xd, yBus], b: { part: pd.id, pin: indexTop(pd) }, fuerte: true });
    const out = pinOut(pd);
    const ySub = Math.max(out.pos[1], bodyBox(pd)[3]) + 16;
    // recto hacia abajo desde el borne (el símbolo de planta puede tener la salida algo desplazada)
    sc.wires.push({ a: out.pos, b: [out.pos[0], ySub], fuerte: true });
    if (nC > 1) sc.wires.push({ a: [Math.min(x, out.pos[0]), ySub], b: [Math.max(x + width, out.pos[0]), ySub], fuerte: true });
    d.circuitos.forEach((ci, k) => {
      const xc = x + k * colW;
      const pc = nuevo("pia", ci.pia, xc, ySub + 14, ci.ref ? undefined : undefined);
      sc.wires.push({ a: [xc, ySub], b: { part: pc.id, pin: indexTop(pc) } });
      const o = pinOut(pc);
      const yEnd = Math.max(o.pos[1], bodyBox(pc)[3]) + 34;
      sc.wires.push({ a: o.pos, b: [o.pos[0], yEnd], marcas: 3 });
      const lines = [ci.ref || `C${countC()}`, ...partir(ci.nombre, 15), ci.seccion, ci.tubo ? `Ø ${ci.tubo.replace(/^ø\s*/i, "")}` : undefined, ci.potencia].filter(Boolean) as string[];
      sc.texts.push({ x: o.pos[0], y: yEnd + 5, t: lines.join("\n"), anchor: "middle", size: 2.2, peso: 400 });
      maxY = Math.max(maxY, yEnd + 5 + lines.length * 3);
    });
    x += width + colW + (di < c.diferenciales.length - 1 ? 20 : 0);
  });
  // barra horizontal que une los diferenciales
  if (xsD.length > 1) sc.wires.push({ a: [Math.min(...xsD, prev.pos[0]), yBus], b: [Math.max(...xsD, prev.pos[0]), yBus], fuerte: true });
  else if (Math.abs(xsD[0] - prev.pos[0]) > 0.01) sc.wires.push({ a: [prev.pos[0], yBus], b: [xsD[0], yBus], fuerte: true });
  // protector de sobretensiones (ITC-BT-23): después del general, de la barra a tierra, a la izquierda de todo
  // para que ni su símbolo ni su rótulo pisen los diferenciales y sus nombres
  if (c.sobretensiones) {
    const izq = Math.min(0, ...xsD, prev.pos[0]);
    const xs = izq - 44;
    const p = nuevo("fusible", "Sobretensiones", xs, yBus + 14);
    p.sym = "10_electric/91_en_60617/en_60617_07/en_60617_07_22/en_60617_07_22_03";
    const top = pins(p)[indexTop(p)].pos;
    p.x += xs - top[0];
    p.y += yBus + 14 - top[1];
    sc.wires.push({ a: [xs, yBus], b: [izq, yBus], fuerte: true });
    sc.wires.push({ a: [xs, yBus], b: { part: p.id, pin: indexTop(p) } });
    const abajo = pinOut(p).pos;
    const t: Part = { id: "q" + n++, sym: "10_electric/91_en_60617/en_60617_02/en_60617_02_15/en_60617_02_15_01", x: 0, y: 0, rotulo: "no" };
    const tp = pins(t)[0].pos;
    t.x = abajo[0] - tp[0];
    t.y = abajo[1] + 6 - tp[1];
    sc.parts.push(t);
    sc.wires.push({ a: abajo, b: { part: t.id, pin: 0 } });
  }
  sc.escalaMax = 0.7;
  return sc;

  function countC() {
    cont.C = (cont.C || 0) + 1;
    return cont.C;
  }
}

function indexTop(p: Part): number {
  const ps = pins(p);
  let k = 0;
  ps.forEach((q, i) => {
    if (q.pos[1] < ps[k].pos[1]) k = i;
  });
  return k;
}

function buscarAparatoTexto(t: string): { tipo: string; valor?: string } {
  const w = t.trim().split(/\s+/);
  for (let k = w.length; k > 0; k--) {
    const ap = buscarAparato(w.slice(0, k).join(" "));
    if (ap && ap.sinonimos.concat(ap.tipo).some((s) => s.toLowerCase() === w.slice(0, k).join(" ").toLowerCase()))
      return { tipo: ap.tipo, valor: w.slice(k).join(" ") || undefined };
  }
  if (/^icp/i.test(t)) return { tipo: "pia", valor: t.replace(/^icp\s*/i, "ICP ") };
  if (/^cgp/i.test(t)) return { tipo: "fusible", valor: t.replace(/^cgp\s*/i, "CGP ") };
  const ap = buscarAparato(w[0]);
  if (!ap) throw new Error(`No reconozco «${t}» en la acometida (prueba con fusible, contador, ICP, pia).`);
  return { tipo: ap.tipo, valor: w.slice(1).join(" ") || undefined };
}

/** Parte un nombre largo en líneas de unos «max» caracteres para que no pise el circuito de al lado (la columna mide ~16 letras). */
function partir(t: string | undefined, max: number): string[] {
  if (!t) return [];
  const out: string[] = [];
  for (const w of t.split(/\s+/)) {
    const u = out.length ? out[out.length - 1] : "";
    if (u && (u + " " + w).length <= max) out[out.length - 1] = u + " " + w;
    else out.push(w);
  }
  return out;
}
