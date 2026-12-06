// Temas: color de papel y tinta, grosores (en mm de papel) y fuente.
// El de serie copia el «Airport Diagram» que sirve de referencia: tinta azul de risografía sobre papel crema.

export interface Theme {
  nombre: string;
  descripcion: string;
  papel: string;
  tinta: string;
  /** Tinta de la retícula y las marcas de coordenadas (puede ser la misma, más clara). */
  reticula: string;
  /** Grosor de los conductores y símbolos. */
  trazo: number;
  /** Grosor de los conductores principales (líneas generales, barras): las «pistas» del plano. */
  trazoFuerte: number;
  /** Grosor del marco y la retícula. */
  trazoMarco: number;
  fuente: string;
  /** Peso de los títulos grandes y de los rótulos. */
  pesoTitulo: number;
  pesoRotulo: number;
  /** Tamaño de los rótulos en mm. */
  rotulo: number;
  /** Textura de papel (solo en PNG). */
  grano: boolean;
}

export const TEMAS: Record<string, Theme> = {
  plano: {
    nombre: "plano",
    descripcion: "Tinta azul sobre papel crema, como un plano impreso en risografía",
    papel: "#f1eee4",
    tinta: "#2443b8",
    reticula: "#2443b8",
    trazo: 0.3,
    trazoFuerte: 0.42,
    trazoMarco: 0.3,
    fuente: "Stack Sans Text",
    pesoTitulo: 300,
    pesoRotulo: 500,
    rotulo: 2.6,
    grano: true,
  },
  tinta: {
    nombre: "tinta",
    descripcion: "Negro sobre blanco, para imprimir o fotocopiar (por defecto)",
    papel: "#ffffff",
    tinta: "#111111",
    reticula: "#111111",
    trazo: 0.3,
    trazoFuerte: 0.42,
    trazoMarco: 0.3,
    fuente: "Stack Sans Text",
    pesoTitulo: 300,
    pesoRotulo: 500,
    rotulo: 2.6,
    grano: false,
  },
  cianotipo: {
    nombre: "cianotipo",
    descripcion: "Líneas blancas sobre azul de Prusia, como un cianotipo",
    papel: "#163a73",
    tinta: "#eef2fb",
    reticula: "#9fb4dc",
    trazo: 0.3,
    trazoFuerte: 0.42,
    trazoMarco: 0.3,
    fuente: "Stack Sans Text",
    pesoTitulo: 300,
    pesoRotulo: 500,
    rotulo: 2.6,
    grano: true,
  },
  lapiz: {
    nombre: "lapiz",
    descripcion: "Grafito sobre papel de dibujo",
    papel: "#f4f3ef",
    tinta: "#3a3a3c",
    reticula: "#8d8d90",
    trazo: 0.28,
    trazoFuerte: 0.4,
    trazoMarco: 0.25,
    fuente: "Stack Sans Text",
    pesoTitulo: 300,
    pesoRotulo: 500,
    rotulo: 2.6,
    grano: true,
  },
  obra: {
    nombre: "obra",
    descripcion: "Rojo de rotulador sobre papel amarillento de obra",
    papel: "#f3ecd6",
    tinta: "#c23a22",
    reticula: "#c23a22",
    trazo: 0.3,
    trazoFuerte: 0.42,
    trazoMarco: 0.3,
    fuente: "Stack Sans Text",
    pesoTitulo: 300,
    pesoRotulo: 500,
    rotulo: 2.6,
    grano: true,
  },
};

export const FUENTES = ["Stack Sans Text", "Jost", "IBM Plex Sans Condensed", "IBM Plex Mono", "Caveat"];

export function resolverTema(t?: string | Partial<Theme> & { base?: string }): Theme {
  if (!t) return TEMAS.tinta;
  if (typeof t === "string") {
    const k = t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    if (!TEMAS[k]) throw new Error(`Tema desconocido «${t}». Temas: ${Object.keys(TEMAS).join(", ")}`);
    return TEMAS[k];
  }
  const base = resolverTema(t.base || "tinta");
  const out = { ...base, ...Object.fromEntries(Object.entries(t).filter(([, v]) => v !== undefined)) } as Theme;
  if (!FUENTES.includes(out.fuente)) throw new Error(`Fuente no incluida «${out.fuente}». Fuentes libres incluidas: ${FUENTES.join(", ")}`);
  return out;
}
