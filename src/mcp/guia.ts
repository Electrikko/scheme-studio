// Guía del formato que lee la IA con la herramienta «guia». Corta y con ejemplos reales.
import { CATALOGO } from "../engine/catalog";
import { TEMAS } from "../engine/theme";
import funcional from "../../ejemplos/conmutada-funcional.json";
import cuadro from "../../ejemplos/cuadro-vivienda.json";
import planta from "../../ejemplos/planta-dormitorio.json";

const pisoEjemplo = {
  tipo: "planta",
  subtitulo: "Piso de un dormitorio",
  planta: {
    estancias: [
      { nombre: "Salón", x: 0, y: 0, ancho: 4.5, largo: 4 },
      { nombre: "Dormitorio", x: 0, y: 5.2, ancho: 4.5, largo: 3.5 },
      { nombre: "Pasillo", x: 0, y: 4, ancho: 6.5, largo: 1.2 },
      { nombre: "Baño", x: 4.5, y: 5.2, ancho: 2, largo: 3.5 },
      { nombre: "Cocina", x: 4.5, y: 0, ancho: 2, largo: 4 },
    ],
    puertas: [
      { estancia: "Pasillo", pared: "derecha", a: 0.6 },
      { estancia: "Salón", pared: "abajo", a: 3.6, abre: "dentro" },
      { estancia: "Dormitorio", pared: "arriba", a: 3.6, abre: "dentro" },
      { estancia: "Baño", pared: "arriba", a: 0.9, abre: "dentro" },
      { estancia: "Cocina", pared: "abajo", a: 1, abre: "dentro" },
    ],
    ventanas: [{ estancia: "Salón", pared: "arriba", a: 2.2, ancho: 1.8 }, { estancia: "Dormitorio", pared: "abajo", a: 2.2 }],
    elementos: [
      { tipo: "lampara", estancia: "Salón" }, { tipo: "conmutador", estancia: "Salón" }, { tipo: "conmutador", estancia: "Salón" },
      { tipo: "toma", estancia: "Salón", valor: "C2" }, { tipo: "toma", estancia: "Salón", valor: "C2" }, { tipo: "toma", estancia: "Salón", valor: "C2" },
      { tipo: "lampara", estancia: "Cocina" }, { tipo: "interruptor", estancia: "Cocina" },
      { tipo: "toma", estancia: "Cocina", pared: "arriba", valor: "C5" }, { tipo: "toma", estancia: "Cocina", pared: "arriba", valor: "C5" }, { tipo: "toma", estancia: "Cocina", valor: "C3" },
    ],
  },
};
import libre from "../../ejemplos/libre-arranque.json";
import { textoCuestionario } from "./cuestionario";

export const INSTRUCCIONES = `Scheme Studio dibuja esquemas y planos eléctricos (funcional, multifilar, unifilar, cuadro general, planta, arranques de motor y esquema libre con los símbolos de la norma IEC 60617) en negro sobre blanco (o el tema que se pida, como el plano azul), y los guarda en SVG, PNG o PDF, o metidos en documentos DOCX, PDF o Markdown.
Cuando el usuario pida un esquema, plano o circuito eléctrico, no lo dibujes de cero (ni con SVG, ni con mermaid, ni con código): usa este conector.
Lee la herramienta «guia» la primera vez para ver el formato y las preguntas de diagnóstico: si la petición no deja claro para qué es el esquema, pregunta antes (como mucho 3 cosas, en un mensaje) y aplica las reglas de la guía. Un mismo «circuito» sirve para el funcional, el multifilar y el unifilar: cambia solo «tipo».
Si el usuario quiere el esquema dentro de un documento con texto (apuntes, memoria técnica, examen, práctica), usa «crear_documento» con bloques \`\`\`cajetin entre los párrafos.
No pongas «carpeta» salvo que el usuario pida otro sitio: lo que guardas en la carpeta de Scheme Studio es lo que la app le enseña y lo que puede comentar.
Mira la vista previa que devuelve cada herramienta antes de responder: si algo se pisa, falta o no es lo que pidió, corrige y guarda otra vez con el mismo nombre.
Entrega lo que guarda Scheme Studio: no retoques sus archivos con scripts ni hagas otros por tu cuenta. Todo lo que el formato admite está en la guía: no busques el código del servidor ni archivos del ordenador para averiguar más; si algo no se puede, díselo al usuario y propón la alternativa de la guía.
El usuario deja comentarios sobre los esquemas y documentos en la app de Scheme Studio y te llegan solos, sin que te lo diga: cuando una herramienta avise de comentarios nuevos (o llegue un aviso de Scheme Studio a la sesión) sobre un archivo de esta conversación, léelos con «leer_comentarios», corrige el archivo y vuelve a guardarlo con el mismo nombre y carpeta; así la app lo recarga y los comentarios quedan hechos. Si el archivo no es de esta conversación, termina lo tuyo y pregunta al usuario si los corriges. Cada comentario se resuelve dibujando: no lo contestes metiendo texto en «datos» o en «aviso». Si lo que pide no se puede, explícalo y márcalo con «resolver_comentarios» y su «motivo»: el usuario lo ve en la app.`;

const j = (o: unknown) => JSON.stringify(o, null, 1);

export function guia(): string {
  const tipos = CATALOGO.map((a) => `- ${a.tipo} (${a.letra}): ${a.nombre}${a.sinonimos.length ? " · también: " + a.sinonimos.slice(0, 4).join(", ") : ""}`).join("\n");
  const temas = Object.values(TEMAS).map((t) => `- ${t.nombre}: ${t.descripcion}`).join("\n");
  return `# Formato de Scheme Studio

Todo esquema es un JSON con «tipo» y los datos de esa vista, más una cabecera opcional:
titulo, subtitulo, lugar, datos [{k, v}] (cuadro de datos arriba a la izquierda), aviso (nota abajo; la 2.ª línea sale subrayada),
cajetin {autor, fecha, escala, hoja, ref, centro}, hoja {formato: A3|A4|A5|ajustada, orientacion: horizontal|vertical, marco: completo|sencillo|ninguno, reticula: zonas|lineas|no}, tema.
reticula: «zonas» (por defecto) pone números y letras en el borde del marco para citar zonas («ver KM1 en C4»); «lineas» añade una cuadrícula tenue que se abre alrededor del dibujo; «no» la quita.
trazo: «mano» dibuja líneas, símbolos, marco y letra como hechos a mano con lápiz (sutil y legible, para que parezca de cuaderno); «limpio» (por defecto), líneas exactas.
grosor: «fino», «normal» (por defecto) o «grueso» para conductores y símbolos. estiloCajetin: «completo» (por defecto), «minimo» (dibujó y fecha) o «sin».
Si el usuario eligió en la app trazo, grosor, cajetín, tamaño de hoja o marco con coordenadas, se aplican solos: ponlos en el esquema solo si pide otra cosa.

## Qué hace y qué no

- Dibuja vistas ya resueltas a partir de datos: tú das los aparatos y cómo se unen; él coloca, enruta y rotula. No hay coordenadas a mano salvo en «planta» (metros) y «libre» (cuadros).
- Los contactos, interruptores y conmutadores salen siempre en reposo, como manda la norma: no se puede dibujar un conmutador en otra posición ni una lámpara «encendida». Si piden un estado («con la luz encendida», «el motor en marcha»), dibuja el tipo de siempre en reposo, explica el estado con notas («Con S1 y S2 en el mismo viajero, E1 luce») y di al usuario en una frase que el esquema va en reposo por norma. No rehagas el circuito en «libre» ni gires o reflejes símbolos para imitar otra posición: sale un esquema que no es normativo y peor dibujado.
- En «funcional», «multifilar» y «unifilar» hay una sola protección en cabeza (alimentacion.proteccion). Si piden IGA, diferencial y PIA, dibuja el cuadro (tipo «cuadro») como otro esquema, o haz el circuito en «libre». Nunca pongas aparatos como texto en «datos»: «datos» es solo para magnitudes (tensión, sección, potencia).
- Varias hojas (potencia y mando, o funcional y multifilar) van en un solo archivo con «esquemas»: [...].
- No calcula secciones ni caídas de tensión: los valores los pones tú (REBT, ITC-BT-25 en vivienda).
- No mete fotos ni imágenes de aparatos reales, ni dibujos en 3D. Si un comentario lo pide, no descargues nada: díselo al usuario y márcalo con «resolver_comentarios» y su «motivo».
- Lo que entrega es lo que sale de Scheme Studio. No retoques ni rehagas sus SVG o PDF con scripts, ni entregues un archivo hecho por ti en otra carpeta: si el motor no lo dibuja como quieres, prueba otra forma del formato (otra rama, otro tipo, otra hoja) y, si no hay manera, díselo al usuario.

## 1. Circuitos: tipo «funcional», «multifilar» o «unifilar»

«circuito»: { alimentacion: {proteccion, tension, seccion, tierra}, ramas: [[...], [...]] }.
«proteccion»: «PIA 10 A» dibuja el magnetotérmico de vivienda, 1P+N (corta fase y neutro, ITC-BT-25); «PIA 1P 10 A» lo fuerza unipolar.
Pon siempre la alimentación completa: proteccion (PIA 10 A alumbrado, PIA 16 A tomas), tension «230 V ~» y seccion («1,5 mm²», «2,5 mm²»): salen en el cuadro de datos y un circuito sin protección está incompleto.
Cada rama es la lista de aparatos en serie desde la fase hasta el neutro. Cada aparato es un texto «REF tipo valor»
(«S1 conmutador», «E1 lámpara 60 W», «X1 toma 16 A») o {ref, tipo, valor}. Para poner aparatos en paralelo dentro de una rama: {"paralelo": [[...], [...]]}.
Varias ramas salen en paralelo del mismo circuito y, en el multifilar, pasan todas por la misma caja de registro: luz conmutada y una toma son ramas [["S1 conmutador", "S2 conmutador", "E1 lámpara"], ["X1 toma"]]. Si van en circuitos distintos (C1 alumbrado 10 A, C2 tomas 16 A), una hoja por circuito en «esquemas».
Dos conmutadores seguidos (con cruzamientos entre ellos) se unen solos con sus dos puentes.
- funcional: desarrollado, fase arriba, neutro abajo, ramas verticales.
- multifilar: todos los conductores, con caja de registro y colores L/N/PE.
- unifilar: planta con símbolos arquitectónicos, caja de registro y rayitas con el n.º de conductores.

Aparatos del catálogo:
${tipos}

Ejemplo (punto de luz conmutado; cambia «tipo» a multifilar o unifilar para las otras vistas):
${j(funcional)}

Más ejemplos: punto de luz simple → [["S1 interruptor", "E1 lámpara"]]; cruzamiento → [["S1 conmutador", "S2 cruzamiento", "S3 conmutador", "E1 lámpara"]];
timbre → [["S1 pulsador", "H1 timbre"]]; toma → [["X1 toma 16 A"]] con alimentacion.tierra true.

## 2. Cuadro general: tipo «cuadro»

«cuadro»: { acometida: ["CGP 63 A", "contador"], general: "IGA 25 A", sobretensiones, diferenciales: [{valor, circuitos: [{ref, nombre, pia, seccion, tubo, potencia}]}] }.
Con contador inteligente el ICP ya va dentro del contador: no lo pongas aparte salvo que el usuario lo pida.
${j(cuadro)}

## 3. Plano de planta: tipo «planta»

«planta»: { estancias [{nombre, x, y, ancho, largo}] en metros, puertas, ventanas, elementos, muros, lineas, cotas, leyenda }.
(0, 0) es la esquina de arriba a la izquierda; x crece a la derecha e y hacia abajo, en metros. Estancias una junto a otra, compartiendo pared. Una estancia en L o un estudio con el baño dentro: la grande entera con su nombre de verdad («Estudio», no «Total») y la pequeña dentro; el área de la grande descuenta sola la de dentro.
Lo más fácil, y lo que mejor sale, es no dar coordenadas a los aparatos:
- puertas [{estancia, pared: arriba|derecha|abajo|izquierda, a, ancho, abre: dentro|fuera}]: «a», metros del centro del hueco desde el principio de esa pared (la izquierda o la de arriba). La puerta que da a la calle es la entrada: ahí va el cuadro (CGMP). Sin «ancho», 0,9 la de entrada y 0,8 las de paso.
- ventanas [{estancia, pared, a, ancho}]: igual que las puertas; 1,2 m si no se dice. Ninguna toma ni mecanismo cae encima.
- elementos [{tipo, estancia, pared?, valor?}]: con la estancia basta. Los mecanismos van junto a la puerta por el lado de la manilla (el segundo conmutador, en la otra puerta o enfrente), las tomas repartidas por las paredes libres y los puntos de luz por el techo. «pared» fija la pared de una toma; «valor» en las tomas es su circuito (C2, C5…) y sirve para unirlas entre sí por circuito.
- Sin «caja» ni «lineas»: cada estancia lleva su caja de registro junto a la puerta, el pasillo una caja de paso frente a cada puerta, las cajas se unen hasta el cuadro, y en cada estancia la caja va a las luces, cada mando a su luz y las tomas de un mismo circuito una tras otra por delante de la pared.
- muros: {exterior: 0.25, interior: 0.10} por defecto; «muros: false» deja paredes de una línea.
- La escala sale sola (la mayor normalizada que cabe con la leyenda: 1:20, 1:25, 1:50, 1:75…) y va al cajetín. No pongas «cajetin.escala» salvo que te pidan una concreta.
Si te dan un plano con medidas exactas, cada aparato admite x, y (justo en la línea de la pared) y «giro» (0 arriba, 90 derecha, 180 abajo, 270 izquierda), «caja» {x, y} y «lineas» [["caja", "E1", 3]] a mano; «caja Cocina» es la de esa estancia y «cuadro» el CGMP. «lineas: []» cuenta como sin «lineas». Lo que no salga en ninguna línea se une de serie, así que basta con dar las que cambian (el timbre: [["P", "T", 2]]).
En una vivienda (tres estancias o más) la revisión cuenta los puntos mínimos de la Tabla 2 de la ITC-BT-25 por estancia (luces, bases C2 y las de cocina y baño) y te dice lo que falta.
Ejemplo sin coordenadas:
${j(pisoEjemplo)}
Ejemplo con coordenadas:
${j(planta)}

## 4. Arranques de motor: tipo «motor»

«motor»: { arranque: directo|inversion|estrella-triangulo, vista: potencia|mando|ambos (por defecto ambos, uno al lado del otro),
proteccion: fusibles|guardamotor, motor {ref, valor}, red: "3 ~ 400 V 50 Hz", señalizacion (pilotos; true por defecto) }.
Saca la potencia (Q1, KM, F2 relé térmico, motor) y el mando (térmico, paro, marcha con realimentación, enclavamientos y temporizador) ya resueltos.
Para un mando distinto, usa «funcional» con los aparatos bobina, temporizador, contacto_aux, contacto_aux_nc, contacto_temporizado(_nc), termico.
Ejemplo: {"tipo": "motor", "subtitulo": "Arranque estrella-triángulo", "motor": {"arranque": "estrella-triangulo", "red": "3 ~ 400 V 50 Hz", "motor": {"valor": "5,5 kW"}}}

Mando de un telerruptor desde tres puntos (funcional): ramas [[{"paralelo": [["S1 pulsador"], ["S2 pulsador"], ["S3 pulsador"]]}, "KA1 telerruptor"], ["KA1 contacto", "E1 lámpara"]].

## 5. Esquema libre: tipo «libre» (lo que no cubren los otros)

«libre»: { elementos [{id, simbolo, x, y, giro, espejo, ref, valor, rotulo}], cables [{de, a, por, fuerte, discontinuo, marcas, rotulo, hilo}], textos, cajas, notas, cotas }.
x, y en cuadros de rejilla (1 cuadro = 10 px; un aparato mide 3–6 cuadros). «simbolo» es un tipo del catálogo o un id de símbolo
que da «buscar_simbolos». «de»/«a» son «ID.borne» (borne desde 1 o su nombre: «KM1.A1») o un punto [x, y]. Los cables se enrutan solos en ángulo recto.
${j(libre)}

## Colores de los conductores y notas (valen para cualquier tipo)

«colores»: "conductores" pinta cada conductor con su color (fases marrón, negro y gris; neutro azul; PE verde-amarillo). Sin él, todo va en la tinta del tema.
«notas»: [{"ref": "S1", "paso": 3, "titulo": "Marcha", "texto": "Al pulsar S1 la corriente llega a la bobina de KM1."}] pone una insignia numerada junto al aparato (donde no pisa nada) y una tarjeta con título y texto en la columna «Cómo funciona», a la derecha del dibujo. Nunca se solapan con el dibujo ni entre ellas.
- «modo» lo resume todo: "normal" (sin notas), "explicativo" (notas paso a paso con colores por función), "minimalista" (notas en negro, para imprimir), "blueprint" (plano azul cianotipo con notas). Si el usuario tiene un modo elegido en la app se aplica solo.
- «estiloNotas»: "lista" (por defecto, la más limpia) o "llamadas" (tarjetas a los dos lados con una línea discontinua hasta el aparato; solo con 3–5 notas).
- «lineaNotas» (solo en llamadas): "codo" (ángulos rectos con esquinas redondeadas, por defecto), "curva" o "recta". Cada línea va por su propio carril.
- Dentro de un documento (crear_documento) el esquema sale compacto: notas sin tarjetas en una columna estrecha. Ahí pon como mucho 3–4 notas y deja la explicación larga para el texto.
- «tipo»: "aviso" para seguridad o fallos (insignia triangular «!» y tarjeta marcada); "paso" o "info" para el resto.
- «colorNotas»: "funcion" pinta cada nota y un halo suave en su aparato con el color de su función, con leyenda: protección rojo (Q, F), mando ámbar (S), maniobra azul (K), receptor verde (M, E), señalización violeta (H). «grupo» en una nota fuerza su función. Para pantalla o impresora en color; en blanco y negro, no.
- «tituloNotas» cambia el encabezado («Secuencia de marcha», «Qué hace cada aparato»).
- «punto»: [x, y] (cuadros de rejilla) señala un sitio en vez de un aparato.
- Cada nota va pegada a un aparato («ref», tal como sale en el dibujo) o a un «punto». Una nota sin ninguno de los dos da error: lo general va en tu respuesta o en «aviso».

Cómo escribir buenas notas:
- Cuenta el circuito en el orden en que pasa la corriente o en que actúa el usuario: «paso» 1, 2, 3… (red → protección → orden de marcha → maniobra → receptor → señalización → paro → fallos).
- Entre 4 y 8 notas. Solo en los aparatos que hacen algo; no expliques un conductor ni un borne.
- «titulo»: 2–4 palabras con la función, no el nombre del aparato («Autoalimentación», no «Contacto KM1 13-14»).
- «texto»: una o dos frases cortas (máx. ~120 caracteres). Causa → efecto: «Al pulsar S1, la bobina de KM1 recibe tensión y el contactor cierra». Di el porqué cuando no es obvio.
- Usa las referencias tal como salen en el dibujo (KM1, S0, F2) y los nombres de los conductores (L1, N, PE).
- Escribe en frases normales, con mayúscula inicial; nada de mayúsculas sostenidas ni «Paso 1.» dentro del texto (el número ya lo pone la insignia).
- Un aviso por esquema como mucho, para lo que de verdad importa (sobrecarga, enclavamiento, cortar tensión).

${textoCuestionario()}

## Temas
${temas}
«tema» puede ser un nombre o un objeto con base y cambios: {"base": "tinta", "tinta": "#0b6e4f", "trazo": 0.35, "fuente": "Geist"}.
Fuentes incluidas: Stack Sans Text (la principal), Jost y Geist. Campos: papel, tinta, reticula, trazo, trazoFuerte, trazoMarco (mm), fuente, pesoTitulo, pesoRotulo, rotulo (mm), grano (true/false).

## Documentos

Markdown con títulos (#), párrafos, listas y **negrita**. Cada esquema va en un bloque:
\`\`\`cajetin
{ ...el mismo JSON..., "pie": "Figura: esquema funcional" }
\`\`\`
Preguntas tipo test: cada opción en su propio párrafo, con una línea en blanco entre ellas, como «a) …» y sin guion delante (dos líneas seguidas se juntan en una; con guion salen viñeta y letra a la vez). Las soluciones, al final y en otra sección.
Dentro de un documento sale solo el dibujo, ajustado, sin marco, retícula ni título (el pie de figura lo nombra): no pongas «aviso» ni «cajetin». Si se quiere el marco, «hoja»: {"marco": "completo"}.
`;
}
