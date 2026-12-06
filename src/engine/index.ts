// Entrada única del motor: una descripción JSON → SVG con hoja, marco y cajetín.
import { Scene, Grupo, bodyBox } from "./scene";
import { Cabecera, Hoja, compose, Sheet } from "./sheet";
import { resolverTema, Theme } from "./theme";
import { Circuito, funcional, multifilar, unifilar } from "./layouts/circuito";
import { Cuadro, cuadro } from "./layouts/cuadro";
import { Planta, planta } from "./layouts/planta";
import { Libre, libre } from "./layouts/libre";
import { Motor, motor } from "./layouts/motor";
import { registrarPropios } from "./catalog";
import { aMano } from "./mano";

export type TipoEsquema = "funcional" | "multifilar" | "unifilar" | "cuadro" | "planta" | "libre" | "motor";

export interface Esquema extends Cabecera {
  tipo: TipoEsquema;
  circuito?: Circuito;
  cuadro?: Cuadro;
  planta?: Planta;
  libre?: Libre;
  motor?: Motor;
  hoja?: Hoja;
  /** «conductores»: cada conductor con su color (L marrón/negro/gris, N azul, PE verde-amarillo). «uno» (por defecto): todo en la tinta del tema. */
  colores?: "conductores" | "uno";
  /** Notas para explicar el esquema: flecha a un aparato por su referencia («KM1») o a un punto [x, y] en cuadros de rejilla. */
  notas?: Nota[];
  /** «lista» (por defecto): números en el dibujo y tarjetas a la derecha. «llamadas»: tarjetas a los lados con una línea hasta el aparato. */
  estiloNotas?: "lista" | "llamadas";
  /** Modo de dibujo: «normal» (sin notas), «explicativo» (notas paso a paso con colores por función),
   *  «minimalista» (notas en la tinta del tema), «blueprint» (tema cianotipo, notas en su tinta). */
  modo?: "normal" | "explicativo" | "minimalista" | "blueprint";
  /** Forma de las líneas de las llamadas: «codo» (por defecto), «curva» o «recta». */
  lineaNotas?: "codo" | "curva" | "recta";
  /** Dibujo para ir dentro de un texto (documento): notas compactas, sin tarjetas. Lo pone crear_documento. */
  compacto?: boolean;
  /** «funcion»: cada nota y su aparato con el color de su función (protección rojo, mando ámbar, maniobra azul, receptor verde, señalización violeta). «no» (por defecto): todo en la tinta del tema. */
  colorNotas?: "funcion" | "no";
  /** Encabezado de la columna de notas (por defecto «Cómo funciona»). */
  tituloNotas?: string;
  tema?: string | (Partial<Theme> & { base?: string });
  /** «limpio» (por defecto): líneas exactas. «mano»: líneas, símbolos, marco y letra como dibujados a mano con lápiz
   *  (algo combados, con pulso, pasándose un poco en los extremos; sutil y legible). */
  trazo?: "limpio" | "mano";
  /** Grosor de conductores y símbolos: «fino», «normal» (por defecto) o «grueso». */
  grosor?: "fino" | "normal" | "grueso";
}

/** Cuánto se multiplican los trazos de conductores y símbolos con cada grosor. */
export const GROSOR = { fino: 0.7, normal: 1, grueso: 1.5 } as const;
/** Letra del trazo «mano» (Caveat, OFL; assets/fonts/Caveat-*.ttf). */
export const LETRA_MANO = "Caveat";

export interface Nota {
  ref?: string;
  punto?: [number, number];
  /** Dos a cuatro palabras: «Marcha», «Protección del mando». */
  titulo?: string;
  texto: string;
  /** Orden en la explicación (si no, el de la lista). */
  paso?: number;
  tipo?: "paso" | "info" | "aviso";
  /** Función para el color (si no, se deduce de la referencia: Q/F protección, S mando, K maniobra, M/E receptor, H señalización). */
  grupo?: Grupo;
  /** Antiguo: equivale a estiloNotas «llamadas». */
  flecha?: boolean;
}

const TITULOS: Record<TipoEsquema, string> = {
  funcional: "Esquema funcional",
  multifilar: "Esquema multifilar",
  unifilar: "Esquema unifilar",
  cuadro: "Esquema unifilar",
  planta: "Plano de planta",
  libre: "Esquema",
  motor: "Arranque de motor",
};

export function escena(e: Esquema, escala?: number, leyenda?: "derecha" | "abajo"): Scene {
  registrarPropios();
  switch (e.tipo) {
    case "funcional":
      return funcional(need(e.circuito, "circuito"));
    case "multifilar":
      return multifilar(need(e.circuito, "circuito"));
    case "unifilar":
      if (e.cuadro) return cuadro(e.cuadro);
      return unifilar(need(e.circuito, "circuito"));
    case "cuadro":
      return cuadro(need(e.cuadro, "cuadro"));
    case "planta":
      return planta(need(e.planta, "planta"), escala, leyenda);
    case "libre":
      return libre(need(e.libre, "libre"));
    case "motor":
      return motor(e.motor || {});
    default:
      throw new Error(`Tipo de esquema desconocido «${(e as any).tipo}». Tipos: funcional, multifilar, unifilar, cuadro, planta, libre, motor.`);
  }
}

function need<T>(v: T | undefined, k: string): T {
  if (!v) throw new Error(`Falta «${k}» en la descripción del esquema.`);
  return v;
}

const ESCALAS = [20, 25, 50, 75, 100, 150, 200];

export function dibujar(e0: Esquema, o: { grano?: boolean } = {}): Sheet & { tema: Theme; escala?: string } {
  const e = aplicarModo(e0);
  let th = resolverTema(e.tema);
  const g = GROSOR[e.grosor || "normal"] ?? 1;
  if (g !== 1) th = { ...th, trazo: th.trazo * g, trazoFuerte: th.trazoFuerte * g };
  const mano = e.trazo === "mano";
  // a mano, también la letra (salvo que el tema pida una concreta)
  if (mano && !(typeof e.tema === "object" && e.tema?.fuente)) th = { ...th, fuente: LETRA_MANO };
  const cab: Cabecera = { ...e, titulo: e.titulo || TITULOS[e.tipo], datos: e.datos ?? datosDeAlimentacion(e) };
  const hacer = (escala?: number, leyenda?: "derecha" | "abajo") => {
    const sc = escena(e, escala, leyenda);
    sc.colores = e.colores === "conductores";
    if (e.notas?.length) notas(sc, e.notas, e);
    sc.compacto = !!e.compacto;
    sc.notasCompactas = !!e.compacto;
    return compose(sc, th, cab, e.hoja, o);
  };
  let sh = hacer();
  let escala: string | undefined;
  // planta en hoja: la escala normalizada más grande a la que cabe (1:20, 1:25, 1:50…), escrita en el cajetín
  if (e.tipo === "planta" && e.hoja?.formato !== "ajustada" && e.hoja?.marco !== "ninguno") {
    // la leyenda, a la derecha o debajo: donde deje la escala más grande
    buscar: for (const k of ESCALAS) {
      for (const ley of ["derecha", "abajo"] as const) {
        const prueba = k === 50 && ley === "derecha" ? sh : hacer(k, ley);
        if (prueba.aEscala || (k === ESCALAS[ESCALAS.length - 1] && ley === "abajo")) {
          sh = prueba;
          if (prueba.aEscala) escala = `1:${k}`;
          break buscar;
        }
      }
    }
  }
  return { ...sh, svg: mano ? aMano(sh.svg) : sh.svg, tema: th, escala };
}

/** Sin «datos», el cuadro de arriba sale de la alimentación del circuito: tensión, sección y protección. */
function datosDeAlimentacion(e: Esquema): Cabecera["datos"] {
  const a = (e as { circuito?: { alimentacion?: { tension?: string; seccion?: string; proteccion?: string } } }).circuito?.alimentacion;
  if (!a || !["funcional", "multifilar", "unifilar"].includes(e.tipo)) return undefined;
  const d = [
    { k: "Tensión", v: a.tension },
    { k: "Sección", v: a.seccion },
    { k: "Protección", v: a.proteccion },
  ].filter((x): x is { k: string; v: string } => !!x.v);
  return d.length >= 2 ? d : undefined;
}

/** El modo fija notas, color y tema salvo que el esquema diga otra cosa. */
export function aplicarModo(e: Esquema): Esquema {
  switch (e.modo) {
    case "normal":
      return { ...e, notas: undefined };
    case "explicativo":
      return { ...e, colorNotas: e.colorNotas || "funcion" };
    case "minimalista":
      return { ...e, colorNotas: "no" };
    case "blueprint":
      return { ...e, tema: e.tema || "cianotipo", colorNotas: e.colorNotas || "no" };
    default:
      return e;
  }
}

/** Resuelve cada nota a la caja de su aparato; render.ts la coloca sin pisar el dibujo ni otras notas. */
function notas(sc: Scene, ns: Nota[], e: Esquema) {
  const refs = () => [...new Set([...sc.parts.map((q) => q.ref).filter(Boolean), ...Object.keys(sc.marcas || {})])].join(", ");
  const orden = ns.map((n, i) => ({ n, k: n.paso ?? i + 1, i })).sort((a, b) => a.k - b.k || a.i - b.i);
  sc.notas = orden.map(({ n }, j) => {
    let ancla: [number, number, number, number];
    if (n.punto) {
      const [x, y] = [n.punto[0] * 10, n.punto[1] * 10];
      ancla = [x - 2, y - 2, x + 2, y + 2];
    } else {
      if (!n.ref) throw new Error(`La nota «${n.titulo || n.texto.slice(0, 40)}» no tiene «ref» ni «punto»: cada nota va junto a un aparato del dibujo (${refs()}). Lo general va en tu respuesta o en «aviso».`);
      const p = sc.parts.find((q) => (q.ref || q.id).toUpperCase() === n.ref!.toUpperCase());
      const m = sc.marcas?.[n.ref.toLowerCase()];
      if (!p && m) ancla = [m[0] - 5, m[1] - 5, m[0] + 5, m[1] + 5];
      else if (!p) throw new Error(`Nota para «${n.ref}», que no está en el esquema. Referencias: ${refs()}`);
      else ancla = bodyBox(p);
    }
    return { ancla, num: j + 1, grupo: n.grupo || grupoDe(n.ref), titulo: n.titulo, texto: n.texto.replace(/\\n/g, " ").replace(/\s*\n\s*/g, " ").trim(), tipo: n.tipo };
  });
  sc.estiloNotas = e.estiloNotas || (ns.some((n) => n.flecha) ? "llamadas" : "lista");
  sc.tituloNotas = e.tituloNotas;
  sc.colorNotas = e.colorNotas === "funcion";
  sc.lineaNotas = e.lineaNotas;
  sc.notasCompactas = !!e.compacto;
}

/** Función del aparato por la letra de su referencia (IEC 81346, como en clase). */
export function grupoDe(ref?: string): Grupo {
  const r = (ref || "").toUpperCase();
  if (/^(Q|F|IGA|ID|PIA|DIF)/.test(r)) return "proteccion";
  if (/^(S|B|P[0-9])/.test(r)) return "mando";
  if (/^K/.test(r)) return "maniobra";
  if (/^(M|E|R|L[0-9]*$|Y|G)/.test(r)) return "receptor";
  if (/^H/.test(r)) return "senalizacion";
  return "otro";
}
