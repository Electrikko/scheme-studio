// Modo libre: cualquier símbolo de QElectroTech (o del catálogo) en coordenadas de rejilla,
// con conductores que se enrutan solos. Para lo que no cubren las otras vistas (potencia, mando de motores…).
import { Scene, emptyScene, Part, Pt, End, sym } from "../scene";
import { buscarAparato, registrarPropios } from "../catalog";
import { library } from "../symbols";

export interface Libre {
  /** x, y en cuadros de rejilla (1 cuadro = 10 unidades = el paso de QElectroTech). */
  elementos: { id: string; simbolo: string; x: number; y: number; giro?: 0 | 90 | 180 | 270; espejo?: boolean; ref?: string; valor?: string; rotulo?: "izq" | "der" | "arriba" | "abajo" | "no"; planta?: boolean }[];
  /** «de» y «a»: «ID.borne» (borne desde 1, o su nombre: «KM1.A1»), o un punto [x, y] en cuadros. */
  cables?: { de: string | [number, number]; a: string | [number, number]; por?: [number, number][]; fuerte?: boolean; discontinuo?: boolean; marcas?: number; rotulo?: string; hilo?: string }[];
  textos?: { x: number; y: number; texto: string; tam?: number; caja?: boolean; subrayado?: boolean; centrado?: boolean }[];
  cajas?: { x: number; y: number; ancho: number; alto: number; rotulo?: string; discontinua?: boolean }[];
  notas?: { x: number; y: number; texto: string; tx: number; ty: number; caja?: boolean }[];
  cotas?: { de: [number, number]; a: [number, number]; texto: string; separacion?: number }[];
}

const G = 10;

export function libre(l: Libre): Scene {
  registrarPropios();
  const sc = emptyScene();
  const lib = library();
  for (const e of l.elementos || []) {
    let s = e.simbolo;
    if (!lib.has(s)) {
      const ap = buscarAparato(s);
      if (!ap) throw new Error(`Símbolo «${s}» desconocido: usa un id de buscar_simbolos o un tipo del catálogo (lampara, conmutador, pia…).`);
      s = e.planta ? ap.uni || ap.des : ap.des;
    }
    sc.parts.push({ id: e.id, sym: s, x: e.x * G, y: e.y * G, rot: e.giro || 0, flip: e.espejo, ref: e.ref ?? e.id, valor: e.valor, rotulo: e.rotulo });
  }
  const end = (v: string | [number, number]): End => {
    if (Array.isArray(v)) return [v[0] * G, v[1] * G];
    const [id, b] = v.split(".");
    const p = sc.parts.find((q) => q.id === id);
    if (!p) throw new Error(`Cable a «${id}», que no está en elementos.`);
    const ts = sym(p).t;
    let pin = b === undefined ? 0 : Number(b) - 1;
    if (b !== undefined && Number.isNaN(pin)) pin = ts.findIndex((t) => t[3].toUpperCase() === b.toUpperCase());
    if (pin < 0 || pin >= ts.length) throw new Error(`«${id}» no tiene el borne «${b}». Bornes: ${ts.map((t, i) => `${i + 1}${t[3] ? " (" + t[3] + ")" : ""}`).join(", ")}`);
    return { part: id, pin };
  };
  for (const c of l.cables || [])
    sc.wires.push({ a: end(c.de), b: end(c.a), via: c.por?.map((q) => [q[0] * G, q[1] * G] as Pt), fuerte: c.fuerte, discontinuo: c.discontinuo, marcas: c.marcas, rotulo: c.rotulo, hilo: c.hilo });
  for (const t of l.textos || []) sc.texts.push({ x: t.x * G, y: t.y * G, t: t.texto, size: t.tam, caja: t.caja, subrayado: t.subrayado, anchor: t.centrado ? "middle" : "start" });
  for (const b0 of l.cajas || []) {
    // las IA escriben a veces w/h y texto: se aceptan; sin medidas, un error claro (no un PDF con NaN)
    const b = b0 as typeof b0 & { w?: number; h?: number; texto?: string };
    const ancho = Number(b.ancho ?? b.w), alto = Number(b.alto ?? b.h);
    if (![b.x, b.y, ancho, alto].every((v) => Number.isFinite(Number(v))))
      throw new Error(`Cada caja de «libre» necesita x, y, ancho y alto en cuadros (la caja ${JSON.stringify(b0).slice(0, 80)} no los tiene).`);
    sc.boxes.push({ x: b.x * G, y: b.y * G, w: ancho * G, h: alto * G, rotulo: b.rotulo ?? b.texto, discontinuo: b.discontinua });
  }
  for (const n of l.notas || []) sc.callouts.push({ x: n.x * G, y: n.y * G, tx: n.tx * G, ty: n.ty * G, t: n.texto, caja: n.caja });
  for (const d of l.cotas || []) sc.dims.push({ a: [d.de[0] * G, d.de[1] * G], b: [d.a[0] * G, d.a[1] * G], off: (d.separacion ?? -2) * G, t: d.texto });
  if (!sc.parts.length && !sc.wires.length) throw new Error("El esquema libre está vacío: añade elementos y cables.");
  return sc;
}
