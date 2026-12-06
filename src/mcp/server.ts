// Servidor MCP de Scheme Studio (stdio). Lo arranca la app de IA (Claude, Cursor, VS Code, Gemini CLI, Codex…) por stdio.
// Los comentarios que el usuario deja en la app llegan solos: cada herramienta avisa si hay nuevos, y en Claude Code
// arrancado con canales (README) se empujan a la sesión en cuanto aparecen.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from "node:path";
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dibujar, Esquema } from "../engine/index";
import { guardarEsquema, guardarPdf } from "../export/index";
import { guardarDocumento } from "../export/doc";
import { svgToPng } from "../export/png";
import { searchSymbols } from "../engine/symbols";
import { INSTRUCCIONES, guia } from "./guia";
import { carpetaSalida, rutaMiniatura } from "../engine/salida";
import { limpiarAjustes, rutaDeEsquema } from "../app/seguridad";
import { revisar } from "../engine/revision";
import { revisarPlanta } from "../engine/layouts/planta";
import { conAjustes } from "../engine/ajustes";
import {
  avisoPendientes, leerComentarios, marcarLeidos, pendientes, ponerAlDia, resolverComentarios, rutaComentarios, textoComentarios, vigilarComentarios,
  type Estado, type Pendiente,
} from "../app/comentarios";
import { cuenta } from "../app/seguimiento";

const VERSION = "0.2.4";

function ruta(nombre: string | undefined, def: string, ext: string, carpeta?: string): string {
  const dir = carpeta ? (isAbsolute(carpeta) ? carpeta : join(carpetaSalida(), carpeta)) : carpetaSalida();
  mkdirSync(dir, { recursive: true });
  const base = (nombre || def)
    .replace(/\.(svg|png|pdf|docx|md)$/i, "")
    .normalize("NFC")
    .replace(/[\\/:*?"<>|]+/g, "-")
    .trim();
  let f = join(dir, `${base}.${ext}`);
  // con «nombre» se pisa lo que esta sesión del servidor guardó o comentó (correcciones);
  // un archivo de otro día o de otra app con el mismo nombre no se toca: va con (2), (3)…
  for (let i = 2; existsSync(f) && (!nombre || !PROPIOS.has(resolve(f))); i++) f = join(dir, `${base} (${i}).${ext}`);
  PROPIOS.add(resolve(f));
  return f;
}

/** Opciones con valores fijos: lo que no está en la lista se ignora sin decir nada, así que se avisa a la IA. */
const VALORES: Record<string, string[]> = {
  colores: ["conductores"],
  modo: ["normal", "explicativo", "minimalista", "blueprint"],
  trazo: ["limpio", "mano"],
  grosor: ["fino", "normal", "grueso"],
  estiloCajetin: ["completo", "minimo", "sin"],
  estiloNotas: ["lista", "llamadas"],
  lineaNotas: ["codo", "curva", "recta"],
  colorNotas: ["funcion", "no"],
};
const VALORES_HOJA: Record<string, string[]> = {
  formato: ["A3", "A4", "A5", "ajustada"],
  orientacion: ["horizontal", "vertical"],
  marco: ["completo", "sencillo", "ninguno"],
  reticula: ["zonas", "lineas", "no"],
};
/** Lo que el motor ha hecho solo en un plano de planta y lo que la IA tiene que corregir. */
export function textoPlanta(lista: Esquema[], escala?: string): string {
  const partes: string[] = [];
  lista.forEach((e, i) => {
    if (e.tipo !== "planta" || !e.planta) return;
    const { ajustes, avisos } = revisarPlanta(e.planta, Number((escala || "").split(":")[1]) || 50);
    const hoja = lista.length > 1 ? ` (hoja ${i + 1})` : "";
    if (escala && !e.cajetin?.escala) ajustes.unshift(`Escala ${escala}: la mayor normalizada que cabe en la hoja; va en el cajetín.`);
    if (ajustes.length) partes.push(`Plano${hoja}, ajustado solo (no hace falta que lo cambies):\n- ${ajustes.join("\n- ")}`);
    if (avisos.length) partes.push(`Plano${hoja}, por corregir antes de dárselo al usuario:\n- ${avisos.join("\n- ")}`);
    else partes.push(`Plano${hoja}: colocación revisada, sin problemas.`);
  });
  return partes.length ? `\n\n${partes.join("\n\n")}` : "";
}

export function valoresRaros(e: Esquema): string[] {
  const o = e as unknown as Record<string, unknown>;
  const mal = (k: string, v: unknown, ok: string[]) => (v !== undefined && !ok.includes(String(v)) ? [`«${k}»: ${JSON.stringify(v)} (vale ${ok.map((x) => `"${x}"`).join(", ")})`] : []);
  const hoja = (o.hoja || {}) as Record<string, unknown>;
  return [...Object.entries(VALORES).flatMap(([k, ok]) => mal(k, o[k], ok)), ...Object.entries(VALORES_HOJA).flatMap(([k, ok]) => mal(`hoja.${k}`, hoja[k], ok))];
}

/** Archivos que esta sesión del servidor ha guardado o cuyos comentarios ha leído: son los que puede volver a guardar encima. */
export const PROPIOS = new Set<string>();

/** Miniatura del PDF para la mesa de la app (en su carpeta de datos, junto a los ajustes). Si falla, no pasa nada. */
export async function guardarMiniatura(archivo: string, e: Esquema | undefined) {
  const f = process.env.SCHEME_AJUSTES;
  if (!f || !e) return;
  try {
    const sh = dibujar(e, { grano: false });
    const m = rutaMiniatura(dirname(f), archivo);
    mkdirSync(dirname(m), { recursive: true });
    writeFileSync(m, await svgToPng(sh.svg, sh.w, 90));
  } catch {
    /* sin miniatura: la app enseña el boceto */
  }
}

/** Ajustes que guarda la app (SCHEME_AJUSTES): tema por defecto y datos del cajetín. */
/** Autor y centro guardados en la app, para el pie de página de los documentos. */
function pieDocumento(): { autor?: string; centro?: string } {
  const f = process.env.SCHEME_AJUSTES;
  if (!f || !existsSync(f)) return {};
  try {
    const a = limpiarAjustes(JSON.parse(readFileSync(f, "utf8"))) as Record<string, any>;
    return { autor: a.autor || undefined, centro: a.centro || undefined };
  } catch {
    return {};
  }
}

/** Los ajustes de la app (tema, modo, trazo, grosor, cajetín, hoja, marco…) como valores por defecto: el esquema manda. */
export function aplicarAjustes(e: Esquema): Esquema {
  const f = process.env.SCHEME_AJUSTES;
  if (!f || !existsSync(f)) return e;
  try {
    return conAjustes(e, limpiarAjustes(JSON.parse(readFileSync(f, "utf8"))));
  } catch {
    return e;
  }
}

/** Nombre de archivo legible: «Punto de luz conmutado · funcional», no «funcional-punto-de-luz-conmutado». */
export function nombreLimpio(s: string): string {
  let t = s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().replace(/^[.\s]+|[.\s]+$/g, "");
  if (/[a-záéíóúñ]/i.test(t) && t === t.toUpperCase()) t = t.toLowerCase();
  t = t.slice(0, 80).trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const esquemaSchema = z
  .looseObject({
    tipo: z.enum(["funcional", "multifilar", "unifilar", "cuadro", "planta", "libre", "motor"]),
    titulo: z.string().optional(),
    subtitulo: z.string().optional(),
    lugar: z.string().optional(),
    circuito: z.any().optional().describe("Para funcional, multifilar y unifilar"),
    cuadro: z.any().optional(),
    planta: z.any().optional(),
    libre: z.any().optional(),
    colores: z.enum(["conductores", "uno"]).optional().describe("Cables con su color (L, N, PE) o todo de un color"),
    notas: z
      .array(
        z.looseObject({
          ref: z.string().optional(),
          punto: z.array(z.number()).optional(),
          titulo: z.string().optional().describe("2–4 palabras: «Marcha», «Protección del mando»"),
          texto: z.string().describe("Una o dos frases: qué hace y por qué, sin repetir el título"),
          paso: z.number().optional().describe("Orden en la explicación"),
          tipo: z.enum(["paso", "info", "aviso"]).optional(),
          grupo: z.enum(["proteccion", "mando", "maniobra", "receptor", "senalizacion", "otro"]).optional().describe("Función para el color; si no, se deduce de la referencia"),
          flecha: z.boolean().optional(),
        }),
      )
      .optional()
      .describe("Notas para explicar el esquema (lee las reglas de redacción en «guia»)"),
    estiloNotas: z.enum(["lista", "llamadas"]).optional().describe("lista: números en el dibujo y tarjetas a la derecha (por defecto). llamadas: tarjetas a los lados con línea"),
    tituloNotas: z.string().optional(),
    modo: z.enum(["normal", "explicativo", "minimalista", "blueprint"]).optional().describe("normal: sin notas · explicativo: notas con colores por función · minimalista: notas en negro · blueprint: plano azul con notas"),
    lineaNotas: z.enum(["codo", "curva", "recta"]).optional().describe("Forma de las líneas en estiloNotas «llamadas»"),
    colorNotas: z.enum(["funcion", "no"]).optional().describe("funcion: notas y aparatos con el color de su función (protección, mando, maniobra, receptor, señalización)"),
    motor: z.any().optional().describe("Arranque de motor: directo, inversión o estrella-triángulo"),
    tema: z.any().optional(),
    trazo: z.enum(["limpio", "mano"]).optional().describe("mano: líneas, símbolos, marco y letra como dibujados a mano con lápiz (sutil y legible). limpio por defecto"),
    grosor: z.enum(["fino", "normal", "grueso"]).optional().describe("Grosor de conductores y símbolos (normal por defecto)"),
    estiloCajetin: z.enum(["completo", "minimo", "sin"]).optional().describe("completo: dibujó, centro, fecha, escala, hoja y ref. minimo: dibujó y fecha. sin: ninguno"),
    hoja: z
      .looseObject({
        formato: z.enum(["A4", "A3", "A5", "ajustada"]).optional(),
        orientacion: z.enum(["horizontal", "vertical"]).optional(),
        marco: z.enum(["completo", "sencillo", "ninguno"]).optional(),
        reticula: z.enum(["zonas", "lineas", "no"]).optional().describe("zonas: letras y números en el borde para localizar piezas. no: sin ellos"),
      })
      .optional(),
  })
  .describe("Descripción del esquema. El formato completo está en la herramienta «guia».");

const texto = (t: string) => ({ type: "text" as const, text: t });
// Un TypeError/RangeError es un fallo del motor, no del JSON: repetir lo mismo no sirve.
const fallo = (e: unknown) => ({
  isError: true,
  content: [
    texto(
      e instanceof TypeError || e instanceof RangeError
        ? `Error interno de Scheme Studio (${e.message}). No es tu formato: no repitas la misma llamada. Simplifica o cambia la parte que acabas de añadir y, si sigue, díselo al usuario.`
        : `Error: ${(e as Error).message || e}\nRevisa el formato con la herramienta «guia».`,
    ),
  ],
});

/** Si el usuario ha dejado comentarios nuevos en la app, una línea al final de lo que devuelve cada herramienta. */
export function conAviso<R extends { content: any[] }>(r: R): R {
  let aviso: string | null = null;
  try { aviso = avisoPendientes(pendientes(carpetaSalida())); } catch { /* sin carpeta todavía */ }
  return aviso ? { ...r, content: [...r.content, texto(aviso)] } : r;
}

/** Al volver a guardar un archivo, los comentarios que la IA ya había leído quedan hechos (la app lo recarga sola). */
function hechosAlGuardar(archivo: string): string {
  try {
    const antes = leerComentarios(archivo);
    if (!antes) return "";
    const despues = ponerAlDia(archivo);
    const n = despues ? cuenta(despues).hecho - cuenta(antes).hecho : 0;
    return n > 0 ? `\n${n === 1 ? "Un comentario" : `${n} comentarios`} del usuario ${n === 1 ? "queda hecho" : "quedan hechos"} en la app. Si alguno no lo has podido hacer, llama a resolver_comentarios con su número y «motivo» (el usuario lo ve en la app) y díselo también aquí.` : "";
  } catch {
    return "";
  }
}

/** Los comentarios de un archivo pedido por nombre o ruta: solo de la carpeta de Scheme Studio; un nombre suelto se busca en todas sus subcarpetas. */
function comentariosDe(base: string, archivo: string): Pendiente[] {
  let directo: string | null = null;
  try { directo = rutaDeEsquema(base, isAbsolute(archivo) ? archivo : join(base, archivo)); } catch { directo = null; }
  const c = directo && existsSync(directo) ? leerComentarios(directo) : null;
  if (c && directo) return [{ archivo: directo, rel: relative(base, directo) || archivo, c }];
  const quiere = archivo.toLowerCase();
  return pendientes(base, true).filter((x) => x.rel.toLowerCase().includes(quiere) || x.archivo.toLowerCase().endsWith(quiere));
}

/** Cómo guardarlo para que la app lo recargue y los comentarios queden hechos. */
function comoGuardar(p: Pendiente): string {
  const ext = extname(p.archivo).slice(1).toLowerCase();
  const herramienta = ext === "docx" || ext === "md" ? "crear_documento" : "dibujar_esquema";
  const dir = dirname(p.rel);
  return `Corrígelo y guárdalo encima con ${herramienta}: nombre «${basename(p.archivo, extname(p.archivo))}»${dir && dir !== "." ? `, carpeta «${dir}»` : ""} y formato «${ext}». Así la app lo recarga y estos comentarios quedan hechos. Si alguno no se puede o no hace falta, explícaselo al usuario y márcalo con resolver_comentarios.`;
}

/**
 * Para que la app sepa que una IA ha conectado (la bienvenida dice «Vinculado con Claude Desktop» y «Dibujando»):
 * un archivo por proceso junto a los ajustes, renovado cada 15 s mientras vive y borrado al cerrar. Sin la app, nada.
 */
export function anunciarVinculo(cliente: { name?: string; title?: string } | undefined) {
  const f = process.env.SCHEME_AJUSTES;
  const nada = { uso: (_h: string) => {}, quitar: () => {} };
  if (!f) return nada;
  const dir = join(dirname(f), "vinculos");
  const archivo = join(dir, `${process.pid}.json`);
  const dato = { pid: process.pid, cliente: String(cliente?.name ?? "").slice(0, 80), titulo: String(cliente?.title ?? "").slice(0, 80), desde: Date.now(), fecha: 0, uso: "", cuando: 0 };
  const escribir = () => {
    try {
      mkdirSync(dir, { recursive: true });
      dato.fecha = Date.now();
      writeFileSync(archivo, JSON.stringify(dato));
    } catch { /* sin permiso: la app no lo sabrá y ya */ }
  };
  escribir();
  const t = setInterval(escribir, 15_000);
  t.unref();
  const quitar = () => { clearInterval(t); try { rmSync(archivo, { force: true }); } catch { /* ya no estaba */ } };
  process.once("exit", quitar);
  return { uso: (h: string) => { dato.uso = h; dato.cuando = Date.now(); escribir(); }, quitar };
}

/** Solo escribe archivos suyos en su carpeta y no sale a internet: así Codex y otros no piden permiso en cada esquema. */
const ESCRIBE = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };

export function crearServidor(opciones: { esperaAviso?: number } = {}): McpServer {
  const s = new McpServer(
    { name: "scheme-studio", title: "Scheme Studio", version: VERSION },
    // claude/channel: Claude Code (arrancado con canales) acepta avisos empujados; el resto de apps no lo usa
    { instructions: INSTRUCCIONES, capabilities: { experimental: { "claude/channel": {} } } },
  );

  // Canal de Claude Code: en cuanto el usuario deja comentarios nuevos (y para de escribir), un aviso a la sesión.
  // Solo con Claude Code: es el único que entiende «notifications/claude/channel» (sin canales activos lo descarta sin error).
  let parar: (() => void) | undefined;
  let vinculo = { uso: (_h: string) => {}, quitar: () => {} };
  s.server.oninitialized = () => {
    vinculo = anunciarVinculo(s.server.getClientVersion());
    if (s.server.getClientVersion()?.name !== "claude-code") return;
    parar = vigilarComentarios(carpetaSalida(), opciones.esperaAviso ?? 5000, (aviso) => {
      void s.server.notification({ method: "notifications/claude/channel", params: { content: aviso } }).catch(() => {});
    });
  };
  s.server.onclose = () => { parar?.(); vinculo.quitar(); };
  // cada herramienta, al empezar, lo apunta en el vínculo (la bienvenida enseña «Dibujando» mientras tanto)
  const registrar = s.registerTool.bind(s) as (...a: any[]) => any;
  (s as any).registerTool = (nombre: string, config: unknown, cb: (...a: any[]) => any) =>
    registrar(nombre, config, (...a: any[]) => { vinculo.uso(nombre); return cb(...a); });

  s.registerTool(
    "guia",
    {
      title: "Formato de los esquemas",
      description: "Devuelve el formato JSON de Scheme Studio con ejemplos, el catálogo de aparatos y los temas. Léela antes del primer esquema de la conversación.",
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => conAviso({ content: [texto(guia())] }),
  );

  s.registerTool(
    "dibujar_esquema",
    {
      title: "Dibujar esquema eléctrico",
      description:
        "Dibuja un esquema o plano eléctrico (funcional, multifilar, unifilar, cuadro general, planta o libre) en el estilo de plano y lo guarda en SVG, PNG o PDF. " +
        "Úsala siempre que el usuario pida un esquema eléctrico: no lo dibujes tú. Devuelve la ruta del archivo y una vista previa. " +
        "Para varios esquemas en un PDF, pasa «esquemas» en vez de «esquema». " +
        "Para corregir un archivo que tiene comentarios del usuario, guárdalo con el mismo «nombre», «carpeta» y «formato»: la app lo recarga y los comentarios leídos quedan hechos.",
      annotations: ESCRIBE,
      inputSchema: {
        esquema: esquemaSchema.optional(),
        esquemas: z.array(esquemaSchema).optional().describe("Varias hojas en un mismo PDF"),
        formato: z.enum(["png", "svg", "pdf"]).default("pdf").describe("pdf por defecto (vectorial, para imprimir)"),
        nombre: z.string().optional().describe("Nombre del archivo sin extensión, legible, con espacios y tildes: «Punto de luz conmutado · funcional». Sin él se saca del título"),
        carpeta: z.string().optional().describe("Déjala vacía salvo que el usuario pida otro sitio: por defecto va a la carpeta de Scheme Studio, donde la app lo enseña y el usuario lo comenta. Puede ser una subcarpeta suya («Tema 2 · Motores»). Nunca tu carpeta de trabajo."),
        vista_previa: z.boolean().default(true).describe("Devolver una imagen para enseñarla en el chat"),
      },
    },
    async ({ esquema, esquemas, formato, nombre, carpeta, vista_previa }) => {
      try {
        const lista = ((esquemas?.length ? esquemas : esquema ? [esquema] : []) as Esquema[]).map(aplicarAjustes);
        if (!lista.length) throw new Error("Falta «esquema».");
        // en un PDF de varias hojas, todas del mismo papel: una «ajustada» o sin marco saldría de otro tamaño
        const igualadas: number[] = [];
        if (lista.length > 1)
          lista.forEach((e, i) => {
            if (e.hoja?.formato !== "ajustada" && e.hoja?.marco !== "ninguno") return;
            const formato = lista.find((x) => x.hoja?.formato && x.hoja.formato !== "ajustada")?.hoja?.formato;
            lista[i] = { ...e, hoja: { ...e.hoja, formato, marco: e.hoja?.marco === "ninguno" ? "sencillo" : e.hoja?.marco } };
            igualadas.push(i + 1);
          });
        const tema = nombreLimpio(lista[0].subtitulo || lista[0].titulo || "");
        const def = !tema ? nombreLimpio(`Esquema ${lista[0].tipo}`) : tema.toLowerCase().includes(lista[0].tipo) ? tema : `${tema} · ${lista[0].tipo}`;
        const out: string[] = [];
        let escala: string | undefined;
        if (lista.length > 1) {
          if (formato !== "pdf") throw new Error("Varias hojas solo en PDF.");
          out.push(await guardarPdf(lista, ruta(nombre, def, "pdf", carpeta)));
        } else {
          const g = await guardarEsquema(lista[0], ruta(nombre, def, formato, carpeta));
          out.push(g.archivo);
          escala = g.escala;
        }
        if (formato === "pdf") await guardarMiniatura(out[0], lista[0]);
        const avisos = lista.flatMap(revisar);
        const raros = [...new Set(lista.flatMap(valoresRaros))];
        const content: any[] = [texto(`Guardado: ${out.join(", ")}${hechosAlGuardar(out[0])}${raros.length ? `\n\nEstos valores no existen y se han ignorado: ${raros.join("; ")}.` : ""}${avisos.length ? `\n\nRevisión eléctrica (corrígelo o explícaselo al usuario):\n- ${avisos.join("\n- ")}` : ""}${textoPlanta(lista, escala)}${igualadas.length ? `\n\n${igualadas.length === 1 ? `La hoja ${igualadas[0]} iba` : `Las hojas ${igualadas.join(", ")} iban`} «ajustada» o sin marco: en un PDF de varias hojas todas van en el mismo papel, así que salen en ${lista[0].hoja?.formato && lista[0].hoja.formato !== "ajustada" ? lista[0].hoja.formato : "A4"} con marco sencillo.` : ""}`)];
        if (vista_previa) {
          const sh = dibujar(lista[0], { grano: false });
          const png = await svgToPng(sh.svg, sh.w, Math.min(110, Math.round(1400 / (sh.w / 25.4))));
          content.push({ type: "image", data: png.toString("base64"), mimeType: "image/png" });
        }
        return conAviso({ content });
      } catch (e) {
        return fallo(e);
      }
    },
  );

  s.registerTool(
    "crear_documento",
    {
      title: "Documento con esquemas",
      description:
        "Crea un documento (DOCX, PDF o Markdown con imágenes) con texto y esquemas eléctricos entre los párrafos: apuntes, prácticas, memorias, exámenes. " +
        "El texto va en Markdown; cada esquema en un bloque ```cajetin con su JSON (el mismo de dibujar_esquema) y un «pie» opcional. " +
        "Para corregir un documento que tiene comentarios del usuario, guárdalo con el mismo «nombre», «carpeta» y «formato».",
      annotations: ESCRIBE,
      inputSchema: {
        markdown: z.string().describe("Texto en Markdown con bloques ```cajetin"),
        formato: z.enum(["docx", "pdf", "md"]).default("docx"),
        titulo: z.string().optional().describe("Título grande al principio (si el Markdown no empieza ya con #)"),
        nombre: z.string().optional().describe("Nombre del archivo sin extensión, legible: «Apuntes de la ley de Ohm». Sin él se saca del título"),
        carpeta: z.string().optional().describe("Déjala vacía salvo que el usuario pida otro sitio: por defecto va a la carpeta de Scheme Studio, donde la app lo enseña y el usuario lo comenta. Puede ser una subcarpeta suya («Tema 2 · Motores»). Nunca tu carpeta de trabajo."),
      },
    },
    async ({ markdown, formato, titulo, nombre, carpeta }) => {
      try {
        const def = nombreLimpio(titulo || markdown.match(/^#\s+(.+)$/m)?.[1] || "") || "Documento";
        const files = await guardarDocumento(markdown, ruta(nombre, def, formato, carpeta), { titulo, ajustar: aplicarAjustes, pie: pieDocumento() });
        // la miniatura del documento es su primer esquema
        if (formato !== "md") {
          const bloque = markdown.match(/```cajetin\s*\n([\s\S]*?)```/)?.[1];
          let e: Esquema | undefined;
          try { e = bloque ? aplicarAjustes(JSON.parse(bloque)) : undefined; } catch { /* bloque raro: sin miniatura */ }
          await guardarMiniatura(files[0], e);
        }
        return conAviso({ content: [texto(`Guardado: ${files[0]}${files.length > 1 ? `\nImágenes: ${files.slice(1).join(", ")}` : ""}${hechosAlGuardar(files[0])}`)] });
      } catch (e) {
        return fallo(e);
      }
    },
  );

  s.registerTool(
    "buscar_simbolos",
    {
      title: "Buscar símbolos",
      description: "Busca entre los 2100 símbolos IEC 60617 (contactores, relés, motores, fusibles, sensores…) para el esquema libre. Devuelve id, nombre y n.º de bornes.",
      inputSchema: { texto: z.string().describe("Qué buscar, en español, inglés o francés: «contactor», «relé térmico», «motor trifásico»"), limite: z.number().int().min(1).max(50).default(15) },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ texto: q, limite }) => {
      const r = searchSymbols(q, limite);
      return conAviso({ content: [texto(r.length ? r.map((x) => `${x.id} · ${x.nombre} · ${x.bornes} bornes`).join("\n") : "Nada. Prueba con otra palabra o en inglés.")] });
    },
  );

  s.registerTool(
    "leer_comentarios",
    {
      title: "Leer comentarios del usuario",
      description:
        "Lee los comentarios que el usuario deja en la app de Scheme Studio sobre un esquema o documento (llegan solos, sin que te lo diga): uno general y otros en puntos exactos " +
        "de la página, con el texto que había cerca y una imagen de la página con los puntos numerados. Úsala cuando una herramienta avise de comentarios nuevos o el usuario hable de ellos; " +
        "después corrige y vuelve a guardar con el mismo nombre (quedan hechos solos).",
      inputSchema: { archivo: z.string().optional().describe("Nombre o ruta del archivo. Sin él, los comentarios nuevos de todas las carpetas") },
      annotations: ESCRIBE,
    },
    async ({ archivo }) => {
      try {
        const base = carpetaSalida();
        // sin archivo, solo los nuevos; pedido por nombre, también los que ya había leído y aún no están hechos
        const lista: Pendiente[] = archivo ? comentariosDe(base, archivo) : pendientes(base);
        const estados: Estado[] = archivo ? ["nuevo", "leido"] : ["nuevo"];
        if (!lista.length) return conAviso({ content: [texto(archivo ? `No hay comentarios sobre «${archivo}».` : "No hay comentarios nuevos. El usuario los deja en el visor de la app y llegan solos.")] });
        const content: any[] = [];
        for (const p of lista.slice(0, 5)) {
          PROPIOS.add(resolve(p.archivo));
          const abiertos = cuenta(p.c);
          if (!abiertos.nuevo && !(archivo && abiertos.leido)) {
            content.push(texto(`Los comentarios sobre «${p.rel}» ya están hechos.`));
            continue;
          }
          let w: number | undefined, h: number | undefined;
          if (/\.svg$/i.test(p.archivo)) {
            const cab = readFileSync(p.archivo, "utf8").slice(0, 600);
            w = Number(cab.match(/width="([\d.]+)mm"/)?.[1]) || undefined;
            h = Number(cab.match(/height="([\d.]+)mm"/)?.[1]) || undefined;
          }
          content.push(texto(`${textoComentarios(p, w, h, estados)}\n${comoGuardar(p)}`));
          const dir = dirname(rutaComentarios(p.archivo));
          for (const im of p.c.imagenes || []) {
            const f = join(dir, im);
            try {
              // la imagen tiene que estar de verdad en «.comentarios» (nada de enlaces a otro sitio) y no ser enorme
              if (dirname(realpathSync(f)) !== realpathSync(dir) || !statSync(f).isFile() || statSync(f).size > 30e6) continue;
              content.push({ type: "image", data: readFileSync(f).toString("base64"), mimeType: "image/png" });
            } catch {
              /* ya no está */
            }
          }
          marcarLeidos(p.archivo);
        }
        return conAviso({ content });
      } catch (e) {
        return fallo(e);
      }
    },
  );

  s.registerTool(
    "resolver_comentarios",
    {
      title: "Marcar comentarios como hechos",
      description:
        "Marca como hechos comentarios del usuario sobre un archivo; en la app se ven con un check. No hace falta si vuelves a guardar el archivo con el mismo nombre (quedan hechos solos): " +
        "úsala cuando lo resuelvas de otra forma o no haya que cambiar nada, y explícaselo al usuario.",
      inputSchema: {
        archivo: z.string().describe("Nombre o ruta del archivo, como en leer_comentarios"),
        numeros: z.array(z.number().int().min(0)).optional().describe("Números de los comentarios (0 es el general). Sin ellos, todos los que no estén hechos"),
        motivo: z.string().optional().describe("Si no lo has hecho o no hacía falta: por qué, en una frase para el usuario. Se ve en la app junto al comentario, aunque ya hubiera quedado hecho al guardar"),
      },
      annotations: ESCRIBE,
    },
    async ({ archivo, numeros, motivo }) => {
      try {
        const [p] = comentariosDe(carpetaSalida(), archivo);
        if (!p) return conAviso({ content: [texto(`No hay comentarios sobre «${archivo}».`)] });
        const hechos = resolverComentarios(p.archivo, numeros, motivo);
        const lista = hechos.map((n) => (n === 0 ? "el general" : String(n))).join(", ");
        return conAviso({ content: [texto(hechos.length ? `Hechos en «${p.rel}»: ${lista}.` : `No había nada por hacer en «${p.rel}».`)] });
      } catch (e) {
        return fallo(e);
      }
    },
  );

  // en Claude Desktop sale en el menú «+», y en Claude Code como /mcp__scheme-studio__revisar_comentarios
  s.registerPrompt(
    "revisar_comentarios",
    { title: "Revisar comentarios", description: "Lee los comentarios nuevos que has dejado en Scheme Studio y corrige los esquemas" },
    () => ({
      messages: [{
        role: "user" as const,
        content: texto("He dejado comentarios en Scheme Studio. Léelos con leer_comentarios y corrige cada esquema o documento según lo que pido en cada punto, guardándolo con el mismo nombre."),
      }],
    }),
  );

  return s;
}

export async function arrancar() {
  const s = crearServidor();
  await s.connect(new StdioServerTransport());
}

