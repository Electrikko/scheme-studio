// Proceso principal de la app de escritorio: ventana, conexión con las apps de IA y vista de los esquemas hechos.
import { app, BrowserWindow, ipcMain, shell, clipboard, dialog, Menu, nativeTheme } from "electron";
import { join, extname, basename, dirname } from "node:path";
import { execFile } from "node:child_process";
import { unzipSync } from "fflate";
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, statSync, watch, FSWatcher } from "node:fs";
import { relative, sep } from "node:path";
import * as cx from "./conexion";
import * as cl from "./clientes";
import { limpiarAjustes, rutaDeEsquema, rutaDeCarpeta, nombreDeCarpeta, enlacePermitido } from "./seguridad";
import * as ar from "./archivos";
import * as co from "./comentarios";
import { leerMarkdown } from "../export/doc";
import { pdfDocumento } from "../export/pdf";
import { carpetaSalida, rutaMiniatura } from "../engine/salida";
import { dibujar, Esquema } from "../engine/index";
import { conAjustes } from "../engine/ajustes";
import { TEMAS } from "../engine/theme";
import { svgToPng } from "../export/png";
import { instalarFuentes } from "./fuentes";

const DESARROLLO = !app.isPackaged;
// pruebas: carpeta de datos aparte para no tocar la del usuario
if (process.env.SCHEME_DATOS) app.setPath("userData", process.env.SCHEME_DATOS);
let win: BrowserWindow | null = null;
let vigia: FSWatcher | null = null;

function leerAjustes(): any {
  try {
    return JSON.parse(readFileSync(cx.archivoAjustes(), "utf8"));
  } catch {
    return {};
  }
}
function guardarAjustes(a: any) {
  mkdirSync(app.getPath("userData"), { recursive: true });
  writeFileSync(cx.archivoAjustes(), JSON.stringify({ ...limpiarAjustes(leerAjustes()), ...limpiarAjustes(a) }, null, 2), { mode: 0o600 });
}

function carpeta(): string {
  const c = carpetaSalida();
  mkdirSync(c, { recursive: true });
  return c;
}

const EXT = new Set([".pdf", ".png", ".svg", ".docx", ".md"]);
/** Lo que hay en una carpeta de Scheme Studio: subcarpetas (con cuántos esquemas tienen) y esquemas, lo último primero. */
function listar(rel: string) {
  const base = carpeta();
  const dir = rutaDeCarpeta(base, rel);
  const relReal = relative(realBase(base), dir);
  const carpetas: { nombre: string; rel: string; n: number; fecha: number }[] = [];
  const archivos: { nombre: string; ruta: string; fecha: number; tam: number; ext: string }[] = [];
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    if (d.name.startsWith(".")) continue;
    const p = join(dir, d.name);
    try {
      if (d.isDirectory()) {
        const dentro = readdirSync(p).filter((f) => EXT.has(extname(f).toLowerCase())).length;
        carpetas.push({ nombre: d.name, rel: relReal ? join(relReal, d.name) : d.name, n: dentro, fecha: statSync(p).mtimeMs });
      } else if (d.isFile() && EXT.has(extname(d.name).toLowerCase())) {
        const st = statSync(p);
        archivos.push({ nombre: d.name, ruta: p, fecha: st.mtimeMs, tam: st.size, ext: extname(d.name).slice(1).toLowerCase() });
      }
    } catch {
      /* se borró mientras se leía */
    }
  }
  carpetas.sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { numeric: true }));
  archivos.sort((a, b) => b.fecha - a.fecha);
  const partes = relReal ? relReal.split(sep) : [];
  return {
    rel: relReal,
    ruta: dir,
    migas: [{ nombre: "Esquemas", rel: "" }, ...partes.map((n, i) => ({ nombre: n, rel: partes.slice(0, i + 1).join(sep) }))],
    carpetas,
    archivos: archivos.slice(0, 500),
  };
}
function realBase(c: string) {
  return rutaDeCarpeta(c, "");
}

function vigilar() {
  vigia?.close();
  try {
    let t: NodeJS.Timeout | undefined;
    const avisar = () => {
      clearTimeout(t);
      t = setTimeout(() => win?.webContents.send("cambios"), 400);
    };
    try {
      vigia = watch(carpeta(), { recursive: true }, avisar);
    } catch {
      vigia = watch(carpeta(), avisar); // sin vigilancia recursiva: solo la raíz
    }
    // la carpeta se borró o se volvió a crear (en Windows llega como EPERM): se vuelve a vigilar en un rato
    vigia.on("error", () => { vigia?.close(); vigia = null; setTimeout(vigilar, 3000); });
  } catch {
    /* sin vigilancia: la lista se refresca al volver a la ventana */
  }
}

function ventana() {
  nativeTheme.themeSource = "dark";
  win = new BrowserWindow({
    width: Number(process.env.SCHEME_TAM?.split("x")[0]) || 1180,
    height: Number(process.env.SCHEME_TAM?.split("x")[1]) || 780,
    minWidth: 940,
    minHeight: 640,
    backgroundColor: leerAjustes().apariencia === "claro" ? "#eef0f3" : "#121418",
    title: "Scheme Studio",
    icon: join(app.getAppPath(), "build-res/icono.png"),
    autoHideMenuBar: true,
    // sin la barra del sistema: la app pone la suya con minimizar, maximizar y cerrar (en macOS, los semáforos)
    frame: process.platform === "darwin",
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : undefined,
    // SCHEME_OCULTA (solo pruebas): ventana fuera de pantalla para capturas sin abrir nada
    show: !process.env.SCHEME_OCULTA,
    webPreferences: { preload: join(__dirname, "preload.js"), contextIsolation: true, sandbox: true, nodeIntegration: false, offscreen: !!process.env.SCHEME_OCULTA },
  });
  win.loadFile(join(app.getAppPath(), "dist/app/ui/index.html"));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (enlacePermitido(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.webContents.on("will-attach-webview", (e) => e.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_w, _p, cb) => cb(false));
  win.on("focus", () => win?.webContents.send("cambios"));
  win.on("maximize", () => win?.webContents.send("ventana", true));
  win.on("unmaximize", () => win?.webContents.send("ventana", false));
  if (process.env.SCHEME_GUION)
    win.webContents.on("console-message", (e: any) => writeFileSync(process.env.SCHEME_GUION + ".consola", `${e.level} ${e.message}\n`, { flag: "a" }));
  if (process.env.SCHEME_GUION) win.webContents.once("did-finish-load", () => guion(process.env.SCHEME_GUION!));
  if (DESARROLLO && process.env.SCHEME_DEVTOOLS) win.webContents.openDevTools({ mode: "detach" });
}

/** Guion de pruebas: [{js?, espera?, foto?}] → capturas de pantalla de cada paso. */
async function guion(f: string) {
  const pasos: { js?: string; espera?: number; foto?: string; log?: string }[] = JSON.parse(readFileSync(f, "utf8"));
  for (const p of pasos) {
    await new Promise((r) => setTimeout(r, p.espera ?? 900));
    if (p.js) {
      const r = await win!.webContents.executeJavaScript(p.js).catch((e) => "ERROR " + e.message);
      if (p.log) writeFileSync(p.log, JSON.stringify(r) + "\n", { flag: "a" });
    }
    if (p.foto) writeFileSync(p.foto, (await win!.webContents.capturePage()).toPNG());
  }
  app.quit();
}

// ───────── IPC ─────────
const manejar = (canal: string, f: (...a: any[]) => any) =>
  ipcMain.handle(canal, async (e, ...a) => {
    try {
      // solo responde a la página de la propia app
      if (!e.senderFrame?.url.startsWith("file://") || e.sender !== win?.webContents) throw new Error("Origen no permitido");
      return { ok: true, valor: await f(...a) };
    } catch (err) {
      return { ok: false, error: (err as Error).message || String(err) };
    }
  });

manejar("estado", async () => ({
  version: app.getVersion(),
  plataforma: process.platform,
  carpeta: carpeta(),
  ajustes: leerAjustes(),
  desktop: cx.estadoDesktop(),
  code: await cx.estadoCode(),
}));
manejar("conectar-desktop", () => cx.conectarDesktop());
manejar("desconectar-desktop", () => cx.desconectarDesktop());
manejar("abrir-mcpb", () => cx.abrirMcpb());
manejar("conectar-code", () => cx.conectarCode());
// el resto de apps de IA con MCP: el id tiene que ser uno de la lista
const cliente = (id: string) => {
  const c = cl.CLIENTES.find((x) => x.id === id);
  if (!c) throw new Error("App desconocida");
  return c;
};
manejar("clientes", () => ({
  lista: cl.CLIENTES.map(cl.estado),
  noCompatibles: cl.NO_COMPATIBLES,
  bloque: cl.bloque({ formato: "mcpServers" }, cx.entradaMcp()),
}));
manejar("conectar-cliente", (id: string) => {
  const c = cliente(id);
  cx.instalarServidor();
  return cl.conectar(c, cx.entradaMcp());
});
manejar("desconectar-cliente", (id: string) => cl.desconectar(cliente(id)));
manejar("bloque-cliente", (id: string) => cl.bloque(cliente(id), cx.entradaMcp()));
manejar("ajustes", (a: any) => {
  guardarAjustes(a);
  return leerAjustes();
});
manejar("ventana", (que: string) => {
  if (!win) return false;
  if (que === "minimizar") win.minimize();
  else if (que === "maximizar") win.isMaximized() ? win.unmaximize() : win.maximize();
  else if (que === "cerrar") win.close();
  return win.isMaximized();
});
manejar("listar", (rel: string) => listar(rel ?? ""));
manejar("nueva-carpeta", (rel: string, nombre: string) => {
  const p = join(rutaDeCarpeta(carpeta(), rel ?? ""), nombreDeCarpeta(nombre));
  if (existsSync(p)) throw new Error("Ya hay algo con ese nombre.");
  mkdirSync(p);
  return relative(realBase(carpeta()), p);
});
manejar("buscar", (t: string) => ar.buscar(carpeta(), t));
manejar("renombrar", (r: ar.Ref, nuevo: string) => ar.renombrar(carpeta(), r, nuevo));
manejar("duplicar", (r: ar.Ref) => ar.duplicar(carpeta(), r));
manejar("mover", (refs: ar.Ref[], destino: string) => ar.moverPares(carpeta(), refs, destino));
manejar("devolver", (pares: ar.Par[]) => ar.devolver(carpeta(), pares));
manejar("importar", (rutas: string[], destino: string) => ar.importar(carpeta(), rutas, destino));
manejar("importar-dialogo", async (destino: string) => {
  if (!win) return { hechas: [], saltadas: [] };
  const r = await dialog.showOpenDialog(win, {
    title: "Copiar esquemas a esta carpeta",
    properties: ["openFile", "multiSelections"],
    filters: [{ name: "Esquemas", extensions: ["pdf", "png", "svg", "docx", "md"] }],
  });
  // «Copiar»: lo que ya estaba en otra carpeta de esquemas se copia, no se mueve
  return r.canceled ? { hechas: [], saltadas: [] } : ar.importar(carpeta(), r.filePaths, destino, false);
});
// a la papelera del sistema (se puede recuperar desde ella), nunca borrado del todo
manejar("papelera", async (refs: ar.Ref[]) => {
  if (!Array.isArray(refs) || refs.length > 500) throw new Error("No sé qué tirar.");
  const rutas = refs.map((r) => ar.rutaDe(carpeta(), r));
  for (const [i, p] of rutas.entries()) {
    // sus comentarios van detrás, para que no se peguen a otro esquema que se guarde luego con el mismo nombre
    const piezas = refs[i].tipo === "archivo" ? co.piezasComentarios(p) : [];
    await shell.trashItem(p);
    for (const c of piezas) await shell.trashItem(c).catch(() => {});
  }
  return rutas.length;
});
// el visor de la app: el archivo tal cual (PDF, DOCX, PNG), el SVG como texto y el Markdown convertido a PDF
// (con su fecha: el visor lo recarga cuando cambia)
manejar("leer-archivo", async (ruta: string) => {
  const p = rutaDeEsquema(carpeta(), ruta);
  const st = statSync(p);
  if (st.size > 80e6) throw new Error("Es demasiado grande para verlo aquí. Ábrelo con la app del sistema.");
  const fecha = st.mtimeMs;
  const ext = extname(p).toLowerCase();
  if (ext === ".svg") return { tipo: "svg", texto: readFileSync(p, "utf8"), fecha };
  if (ext === ".md") {
    // igual que al guardarlo desde la IA: con el tema del usuario y sin repetir el título si el texto ya empieza por él
    const a = limpiarAjustes(leerAjustes());
    const md = readFileSync(p, "utf8");
    const ajustar = (e: Esquema): Esquema => conAjustes(e, a);
    const titulo = /^\s*# /.test(md) ? undefined : basename(p, ".md");
    return { tipo: "pdf", datos: await pdfDocumento(await leerMarkdown(md, {}, ajustar), titulo, { autor: a.autor as string | undefined, centro: a.centro as string | undefined }), fecha };
  }
  return { tipo: ext === ".pdf" ? "pdf" : ext === ".docx" ? "docx" : "imagen", datos: readFileSync(p), fecha };
});
// comentarios para la IA: al leerlos se ponen al día (si el archivo cambió después de que la IA los leyera, quedan hechos);
// al guardarlos la IA ya los tiene, sin enviar nada
manejar("comentarios-leer", (ruta: string) => co.ponerAlDia(rutaDeEsquema(carpeta(), ruta)));
manejar("comentarios-guardar", (ruta: string, c: unknown, imagenes?: unknown) => co.guardarComentarios(rutaDeEsquema(carpeta(), ruta), c, imagenes));
// el visor recarga el archivo cuando la IA lo vuelve a guardar
manejar("fecha-archivo", (ruta: string) => statSync(rutaDeEsquema(carpeta(), ruta)).mtimeMs);
/** shell.openPath no lanza: devuelve el texto del error. */
async function abrirRuta(p: string) {
  const e = await shell.openPath(p);
  if (e) throw new Error(`No se pudo abrir: ${e}`);
}
manejar("abrir", (p: string) => abrirRuta(rutaDeEsquema(carpeta(), p)));
manejar("mostrar", (p: string) => shell.showItemInFolder(rutaDeEsquema(carpeta(), p)));
manejar("abrir-carpeta", (rel?: string) => abrirRuta(rutaDeCarpeta(carpeta(), rel ?? "")));
manejar("copiar", (t: string) => clipboard.writeText(String(t).slice(0, 100_000)));
manejar("enlace", (u: string) => {
  if (!enlacePermitido(u)) throw new Error("Enlace no permitido");
  return shell.openExternal(u);
});
// Las IA que tienen el conector abierto ahora mismo (lo apunta el servidor, ver anunciarVinculo): la bienvenida
// dice «Vinculado» y «Dibujando». Un archivo sin renovar en 40 s o de un proceso que ya no existe no cuenta.
manejar("vinculos", () => {
  const dir = join(app.getPath("userData"), "vinculos");
  if (!existsSync(dir)) return [];
  const vivos: unknown[] = [];
  for (const n of readdirSync(dir)) {
    if (!/^\d+\.json$/.test(n)) continue;
    const f = join(dir, n);
    try {
      const v = JSON.parse(readFileSync(f, "utf8"));
      let vivo = Date.now() - Number(v.fecha) < 40_000;
      if (vivo) try { process.kill(Number(v.pid), 0); } catch (e: any) { vivo = e?.code === "EPERM"; }
      if (vivo) vivos.push({ cliente: String(v.cliente || ""), titulo: String(v.titulo || ""), desde: Number(v.desde) || 0, uso: String(v.uso || ""), cuando: Number(v.cuando) || 0 });
      else if (Date.now() - statSync(f).mtimeMs > 120_000) rmSync(f, { force: true });
    } catch { /* a medio escribir: la próxima vez */ }
  }
  return vivos;
});
manejar("temas", () => Object.values(TEMAS).map((t) => ({ nombre: t.nombre, descripcion: t.descripcion, papel: t.papel, tinta: t.tinta })));
manejar("muestra", (e: Esquema) => {
  // la muestra de «Tema y modo»: el mismo circuito con lo que se acaba de elegir
  const sh = dibujar(conAjustes(e, limpiarAjustes(leerAjustes())), { grano: true });
  return { svg: sh.svg, w: sh.w, h: sh.h };
});
manejar("miniatura", async (ruta: string, dpi?: number) => {
  const p = rutaDeEsquema(carpeta(), ruta);
  const ext = extname(p).toLowerCase();
  if (ext === ".png") return "data:image/png;base64," + readFileSync(p).toString("base64");
  if (ext === ".pdf" || ext === ".docx") {
    const m = await miniaturaDocumento(p, ext);
    return m ? "data:image/png;base64," + m.toString("base64") : null;
  }
  if (ext === ".svg") {
    const svg = readFileSync(p, "utf8");
    const w = Number(svg.match(/width="([\d.]+)mm"/)?.[1] || 297);
    return "data:image/png;base64," + (await svgToPng(svg, w, Math.min(150, Math.max(30, Number(dpi) || 40)))).toString("base64");
  }
  return null;
});
/** PDF y DOCX: la miniatura que dejó el servidor; si no hay, la primera imagen del DOCX o, en Linux, pdftoppm. */
async function miniaturaDocumento(p: string, ext: string): Promise<Buffer | null> {
  const m = rutaMiniatura(dirname(cx.archivoAjustes()), p);
  if (existsSync(m) && statSync(m).mtimeMs >= statSync(p).mtimeMs - 5000) return readFileSync(m);
  if (ext === ".docx") {
    try {
      const zip = unzipSync(readFileSync(p), { filter: (f) => /^word\/media\/[^/]+\.png$/i.test(f.name) && f.originalSize < 20e6 });
      const primera = Object.keys(zip).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))[0];
      return primera ? Buffer.from(zip[primera]) : null;
    } catch {
      return null;
    }
  }
  if (process.platform === "win32") return null;
  mkdirSync(dirname(m), { recursive: true });
  const ok = await new Promise<boolean>((res) =>
    execFile("pdftoppm", ["-png", "-r", "90", "-f", "1", "-l", "1", "-singlefile", "--", p, m.slice(0, -4)], { timeout: 20000 }, (err) => res(!err)),
  );
  return ok && existsSync(m) ? readFileSync(m) : null;
}
manejar("nombre-archivo", (p: string) => basename(p));

// una sola instancia
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(process.platform === "darwin" ? Menu.buildFromTemplate([{ role: "appMenu" }, { role: "editMenu" }, { role: "windowMenu" }]) : null);
    // si ya estaba conectado, mantener el servidor al día con esta versión
    try {
      const d = cx.estadoDesktop();
      if (d.conectado && !d.actual) cx.conectarDesktop(); // la app cambió de sitio: actualizar la ruta
      else if (d.conectado || existsSync(cx.servidorInstalado())) cx.instalarServidor();
    } catch {
      /* se instalará al conectar */
    }
    ventana();
    vigilar();
    if (!process.env.SCHEME_DATOS)
      try {
        instalarFuentes();
      } catch {
        /* sin permisos: los DOCX llevan la fuente incrustada igualmente */
      }
  });
  app.on("window-all-closed", () => app.quit());
}
