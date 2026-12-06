// Cuestionario de diagnóstico: lo que la IA pregunta antes de dibujar, si la petición no lo deja claro,
// y las reglas «si pasa esto, pon aquello» que convierten las respuestas en opciones del JSON.

export interface Pregunta {
  id: string;
  pregunta: string;
  /** Cuándo hace falta preguntarla. */
  cuando: string;
  opciones: { respuesta: string; json: string }[];
}

export const PREGUNTAS: Pregunta[] = [
  {
    id: "uso",
    pregunta: "¿Para qué es el esquema?",
    cuando: "Siempre que no se deduzca de la petición.",
    opciones: [
      { respuesta: "Para estudiarlo o que me lo expliques", json: "notas en los aparatos clave (3–6, frases cortas); colores «conductores» si es multifilar o de potencia" },
      { respuesta: "Para un examen o una práctica en blanco", json: "sin notas; colores «uno»; reticula «zonas» para poder citar «KM1 en C4»" },
      { respuesta: "Para una memoria técnica o un documento", json: "crear_documento con el esquema en un bloque; hoja ajustada; sin aviso; notas solo si el texto no lo explica" },
      { respuesta: "Para montarlo en el taller", json: "colores «conductores»; datos con tensión, sección y protección; aviso de seguridad" },
    ],
  },
  {
    id: "colores",
    pregunta: "¿Cables de colores (L marrón, negro y gris; N azul; PE verde-amarillo) o todo de un color?",
    cuando: "En multifilar, potencia de motores y cuando el uso no lo decida.",
    opciones: [
      { respuesta: "De colores, como en la realidad", json: "\"colores\": \"conductores\"" },
      { respuesta: "Un solo color", json: "\"colores\": \"uno\" (o nada)" },
    ],
  },
  {
    id: "explicar",
    pregunta: "¿Cómo lo quieres: normal, explicativo (con colores), minimalista (en negro) o blueprint (plano azul)?",
    cuando: "Si el uso es estudiar o el usuario pide «explícamelo», no preguntes: ponlas.",
    opciones: [
      { respuesta: "Normal", json: "\"modo\": \"normal\" (sin notas)" },
      { respuesta: "Explicativo", json: "\"modo\": \"explicativo\" y «notas» paso a paso con «paso», «titulo» y «texto»" },
      { respuesta: "Minimalista", json: "\"modo\": \"minimalista\" y «notas» paso a paso (en negro)" },
      { respuesta: "Blueprint", json: "\"modo\": \"blueprint\" (y «notas» si quiere la explicación)" },
      { respuesta: "Sí, con líneas a cada aparato", json: "lo mismo con \"estiloNotas\": \"llamadas\" (solo 3–5 notas)" },
      { respuesta: "No", json: "sin «notas»" },
    ],
  },
  {
    id: "impresion",
    pregunta: "¿Lo vas a imprimir en blanco y negro?",
    cuando: "Si va a papel y no se sabe la impresora.",
    opciones: [
      { respuesta: "Sí, en blanco y negro", json: "tema por defecto («tinta», negro sobre blanco) y colores «uno»" },
      { respuesta: "No, en color o en pantalla", json: "el tema elegido en la app; si quiere algo vistoso, «plano» (azul sobre crema) o colores «conductores»" },
    ],
  },
  {
    id: "vistas",
    pregunta: "¿Qué vistas necesitas?",
    cuando: "Si pide «el esquema» de un circuito sin decir cuál.",
    opciones: [
      { respuesta: "Funcional", json: "\"tipo\": \"funcional\"" },
      { respuesta: "Multifilar", json: "\"tipo\": \"multifilar\" (mejor con colores «conductores»)" },
      { respuesta: "Unifilar", json: "\"tipo\": \"unifilar\"" },
      { respuesta: "Varias", json: "una hoja por vista (PDF con «esquemas») o un documento con un bloque por vista" },
    ],
  },
  {
    id: "motor",
    pregunta: "Para motores: ¿potencia, mando o las dos? ¿Fusibles o guardamotor?",
    cuando: "Solo en arranques de motor si no lo dice.",
    opciones: [
      { respuesta: "Las dos, con fusibles y relé térmico", json: "\"motor\": {\"vista\": \"ambos\", \"proteccion\": \"fusibles\"}" },
      { respuesta: "Con guardamotor", json: "\"motor\": {\"proteccion\": \"guardamotor\"}" },
      { respuesta: "Solo potencia / solo mando", json: "\"motor\": {\"vista\": \"potencia\"} o {\"vista\": \"mando\"}" },
    ],
  },
];

export const REGLAS = [
  "Pregunta como mucho 3 cosas, todas en un solo mensaje y con las opciones a la vista. Si la petición ya lo deja claro, no preguntes: dibuja.",
  "Si el usuario dice «hazlo» o «como veas», usa los valores por defecto: funcional, un color, sin notas, retícula «zonas».",
  "Si pide explicar o entender un circuito → notas paso a paso (4–8) en el orden en que actúa el circuito, con título corto y una o dos frases de causa → efecto; un «aviso» para la seguridad si hace falta.",
  "Si es multifilar o potencia de un motor y no dice nada del color → colores «conductores».",
  "Si explica y va a pantalla o a impresora en color → \"colorNotas\": \"funcion\"; si se imprime en blanco y negro, sin color.",
  "Si es para examen o práctica en blanco → nada de notas ni de pistas en el dibujo.",
  "Por defecto todo va en negro sobre blanco (tema «tinta»); otro tema solo si lo pide o lo tiene elegido en la app.",
  "Si va dentro de un documento → hoja ajustada, sin aviso ni cajetín, y la explicación en el texto en lugar de en notas.",
  "Las respuestas valen para toda la conversación: no vuelvas a preguntar en el siguiente esquema.",
];

export function textoCuestionario(): string {
  const ps = PREGUNTAS.map(
    (p, i) => `${i + 1}. ${p.pregunta}\n   Cuándo: ${p.cuando}\n${p.opciones.map((o) => `   - «${o.respuesta}» → ${o.json}`).join("\n")}`,
  ).join("\n\n");
  return `## Antes de dibujar: preguntas de diagnóstico\n\n${ps}\n\nReglas:\n${REGLAS.map((r) => `- ${r}`).join("\n")}`;
}
