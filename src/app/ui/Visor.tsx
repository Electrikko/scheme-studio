// Visor dentro de la app: PDF (pdf.js), DOCX (docx-preview), SVG, PNG y Markdown (convertido a PDF), sin abrir
// otras ventanas. Con clic derecho, o con «Comentar», se deja un comentario para la IA en un punto exacto de la
// página o sobre todo el documento (sin panel: los puntos numerados bastan). No hay que enviar nada: al guardarse,
// con las páginas marcadas, la IA ya los tiene; la barra de abajo dice si están por leer, leídos o hechos. Cuando la
// IA vuelve a guardar el archivo, se recarga solo (sin perder el tamaño ni el sitio). Ctrl + rueda cambia el tamaño.
import { Badge, toast } from "@heroui/react";
import { renderAsync } from "docx-preview";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowUp, Check, ExternalLink, FolderOpen, Link2, MessageSquarePlus, MessageSquareText, Minus, Plus } from "lucide-react";
import * as pdfjs from "pdfjs-dist";
import trabajador from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { conSeguimiento, cuenta, estado, type Seguimiento } from "../seguimiento";
import { alCambiar, llamar, type Archivo } from "./api";
import { copiar, cx, titulo } from "./comunes";
import { MenuContextual, type Item } from "./Menu";
import { Controles, esMac } from "./Ventana";

pdfjs.GlobalWorkerOptions.workerSrc = trabajador;

interface Comentario extends Seguimiento { id: string; n: number; texto: string; pagina: number; x: number; y: number; cerca?: string; respuesta?: string }
interface Comentarios { general: string; seguimientoGeneral?: Seguimiento; lista: Comentario[] }
type Contenido =
  | { tipo: "pdf"; doc: pdfjs.PDFDocumentProxy }
  | { tipo: "svg"; texto: string }
  | { tipo: "imagen"; src: string }
  | { tipo: "docx"; datos: Uint8Array };
type Punto = { pagina: number; x: number; y: number; cerca?: string };
type Edicion = (Punto & { i: number | null; texto: string }) | null;
type Caja = { left: number; top: number; w: number; h: number };
type Texto = { x: number; y: number; s: string };

type Recursos = { url?: string; tarea?: ReturnType<typeof pdfjs.getDocument> };
type Imagen = { pagina: number; png: string };

const ANCHO_MAX = 920;
const MAX_PAGINAS = 80;
const MIME: Record<string, string> = { png: "image/png", svg: "image/svg+xml" };

/** Lo que hay que soltar de un archivo que ya no se ve: la URL de la imagen, o el PDF y su worker. */
function soltar(r: Recursos | null) {
  if (r?.url) URL.revokeObjectURL(r.url);
  void r?.tarea?.destroy();
}
/** Los puntos que van marcados en las imágenes (los hechos no): si cambian, hay que volver a pintarlas. */
const puntos = (c: Comentarios) => JSON.stringify(c.lista.filter((x) => estado(x) !== "hecho").map((x) => [x.n, x.pagina, x.x, x.y]));

/** El borrador del editor dentro de la lista: uno nuevo va al final y uno que ya estaba cambia de texto. Vacío o igual, no toca nada. */
function conBorrador(c: Comentarios, e: NonNullable<Edicion>): Comentarios {
  const t = e.texto.trim();
  if (!t) return c;
  const lista = [...c.lista];
  if (e.i === null) lista.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), n: lista.length + 1, texto: t, pagina: e.pagina, x: e.x, y: e.y, cerca: e.cerca });
  else if (lista[e.i] && lista[e.i].texto !== t) lista[e.i] = { ...lista[e.i], texto: t };
  else return c;
  return { ...c, lista: lista.map((x, k) => ({ ...x, n: k + 1 })) };
}

export function Visor({ f, cerrar }: { f: Archivo; cerrar: () => void }) {
  const [cont, setCont] = useState<Contenido | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [ancho, setAncho] = useState(ANCHO_MAX);
  const [com, setCom] = useState<Comentarios>({ general: "", lista: [] });
  const [cambiado, setCambiado] = useState(false);
  const [general, setGeneral] = useState(false); // el comentario sobre todo el documento, abierto
  const [borradorGeneral, setBorradorGeneral] = useState(""); // lo que se escribe en él: pasa a la IA al cerrarlo
  const [modo, setModo] = useState(false);
  const [edicion, setEdicion] = useState<Edicion>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; punto: Punto | null } | null>(null);
  const [cajas, setCajas] = useState<Record<number, Caja>>({});
  const [version, setVersion] = useState(0); // sube cuando el archivo cambia en disco: se recarga
  const lienzo = useRef<HTMLDivElement>(null);
  const textos = useRef<Record<number, Texto[]>>({});
  const cargado = useRef(false);
  const rutaCargada = useRef("");
  const fechaCargada = useRef(0);
  const recursos = useRef<Recursos | null>(null);
  const firmaPuntos = useRef(""); // los puntos que llevan las páginas marcadas que hay en disco
  const volverA = useRef<{ top: number; left: number } | null>(null); // dónde estaba el scroll antes de recargar

  // el archivo; al recargarlo no se vacía la vista: lo nuevo sustituye a lo de antes cuando ya está listo
  useEffect(() => {
    let vivo = true;
    const recarga = rutaCargada.current === f.ruta;
    rutaCargada.current = f.ruta;
    if (!recarga) {
      setCont(null);
      setError(null);
      textos.current = {};
    }
    const mio: Recursos = {};
    void llamar<{ tipo: string; datos?: Uint8Array; texto?: string; fecha?: number }>("leer-archivo", f.ruta)
      .then(async (r) => {
        let nuevo: Contenido;
        if (r.tipo === "pdf") {
          mio.tarea = pdfjs.getDocument({ data: new Uint8Array(r.datos!) });
          nuevo = { tipo: "pdf", doc: await mio.tarea.promise };
        } else if (r.tipo === "svg") nuevo = { tipo: "svg", texto: r.texto! };
        else if (r.tipo === "docx") nuevo = { tipo: "docx", datos: new Uint8Array(r.datos!) };
        else {
          mio.url = URL.createObjectURL(new Blob([new Uint8Array(r.datos!)], { type: MIME[f.ext] || "image/png" }));
          nuevo = { tipo: "imagen", src: mio.url };
        }
        if (!vivo) return soltar(mio);
        if (r.fecha) fechaCargada.current = r.fecha;
        if (recarga) {
          const el = lienzo.current;
          volverA.current = el ? { top: el.scrollTop, left: el.scrollLeft } : null;
          textos.current = {};
        }
        soltar(recursos.current);
        recursos.current = mio;
        setError(null);
        setCont(nuevo);
      })
      // al recargar, si falla (el archivo a medio escribir), se queda lo de antes y se prueba en el siguiente cambio
      .catch((e) => { soltar(mio); if (vivo && !recarga) setError((e as Error).message); });
    return () => { vivo = false; };
  }, [f.ruta, version]);
  // al cambiar de archivo o cerrar: fuera el PDF y su worker (si no, se quedan vivos toda la sesión)
  useEffect(() => () => { soltar(recursos.current); recursos.current = null; rutaCargada.current = ""; }, [f.ruta]);

  // sus comentarios
  useEffect(() => {
    let vivo = true;
    cargado.current = false;
    void llamar<Comentarios | null>("comentarios-leer", f.ruta).then((c) => {
      if (!vivo) return;
      const c0 = c ?? { general: "", lista: [] };
      setCom(c0);
      firmaPuntos.current = puntos(c0); // las páginas marcadas que hay en disco son las de lo último guardado
      cargado.current = true;
    }).catch(() => (cargado.current = true));
    return () => { vivo = false; };
  }, [f.ruta]);

  // la IA los lee o vuelve a guardar el archivo (desde otro proceso): el estado de los comentarios se pone al día
  // y, si el archivo cambió, se recarga
  useEffect(() => alCambiar(() => {
    if (!cargado.current) return;
    void llamar<Comentarios | null>("comentarios-leer", f.ruta).then((c) => setCom((a) => conSeguimiento(a, c))).catch(() => {});
    void llamar<number>("fecha-archivo", f.ruta).then((m) => { if (fechaCargada.current && m !== fechaCargada.current) setVersion((v) => v + 1); }).catch(() => {});
  }), [f.ruta]);

  // se guardan solos y desde ese momento la IA los tiene, con las páginas marcadas si cambió algún punto
  const guardar = async (c: Comentarios, imagenes?: Imagen[]) => {
    const r = await llamar<Comentarios>("comentarios-guardar", f.ruta, c, imagenes);
    if (ultimo.current.com === c) setCambiado(false);
    setCom((a) => conSeguimiento(a, r));
  };
  useEffect(() => {
    if (!cargado.current || !cambiado) return;
    let vivo = true;
    const t = setTimeout(() => void (async () => {
      const firma = puntos(com);
      const imagenes = firma !== firmaPuntos.current ? await paginasMarcadas(com) : undefined;
      if (!vivo) return;
      await guardar(com, imagenes);
      if (imagenes) firmaPuntos.current = firma;
    })().catch(() => {}), 400);
    return () => { vivo = false; clearTimeout(t); };
  }, [com, cambiado, f.ruta]);
  const cambiar = (fn: (c: Comentarios) => Comentarios) => { setCom((c) => fn(c)); setCambiado(true); };

  /** El comentario general: se escribe aparte y pasa a la lista (y a la IA) al cerrarlo. */
  const abrirGeneral = () => { setBorradorGeneral(com.general); setGeneral(true); };
  const cerrarGeneral = () => {
    if (!general) return;
    setGeneral(false);
    if (borradorGeneral.trim() !== com.general.trim()) cambiar((c) => ({ ...c, general: borradorGeneral.trim() }));
  };

  // al salir (volver, Esc, cerrar la ventana) se escribe lo que falte, con los borradores dentro. Sin poder pintar
  // las páginas, si cambió algún punto se quitan las imágenes viejas (la IA tiene igual la posición en texto)
  const ultimo = useRef({ com, cambiado, edicion, general, borradorGeneral });
  ultimo.current = { com, cambiado, edicion, general, borradorGeneral };
  useEffect(() => {
    const ruta = f.ruta;
    const volcar = () => {
      const u = ultimo.current;
      let c = u.edicion ? conBorrador(u.com, u.edicion) : u.com;
      if (u.general && u.borradorGeneral.trim() !== c.general.trim()) c = { ...c, general: u.borradorGeneral.trim() };
      if (cargado.current && (u.cambiado || c !== u.com)) {
        void llamar("comentarios-guardar", ruta, c, firmaPuntos.current !== puntos(c) ? [] : undefined).catch(() => {});
      }
      ultimo.current = { ...u, cambiado: false, edicion: null, general: false };
    };
    window.addEventListener("beforeunload", volcar);
    return () => { window.removeEventListener("beforeunload", volcar); volcar(); };
  }, [f.ruta]);

  // tras recargar, el scroll donde estaba (el DOCX se repinta de cero: allí se hace al terminar de pintarlo)
  const restaurar = () => {
    const el = lienzo.current, v = volverA.current;
    if (!el || !v) return;
    volverA.current = null;
    el.scrollTop = v.top;
    el.scrollLeft = v.left;
  };
  useLayoutEffect(() => { if (cont?.tipo !== "docx") restaurar(); }, [cont]);

  // ancho de las páginas: el del hueco disponible, como mucho 920 px, por el zoom
  useLayoutEffect(() => {
    const el = lienzo.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAncho(Math.min(ANCHO_MAX, el.clientWidth - 64)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const w = Math.round(ancho * zoom);

  // dónde está cada página dentro del lienzo, para colocar los puntos encima
  const medir = useCallback(() => {
    const el = lienzo.current;
    if (!el) return;
    const b = el.getBoundingClientRect();
    const out: Record<number, Caja> = {};
    el.querySelectorAll<HTMLElement>("[data-hoja]").forEach((h) => {
      const r = h.getBoundingClientRect();
      out[Number(h.dataset.hoja)] = { left: r.left - b.left + el.scrollLeft, top: r.top - b.top + el.scrollTop, w: r.width, h: r.height };
    });
    setCajas(out);
  }, []);
  useEffect(() => {
    const el = lienzo.current?.firstElementChild;
    if (!el) return;
    const ro = new ResizeObserver(() => medir());
    ro.observe(el);
    return () => ro.disconnect();
  }, [cont, medir]);
  useEffect(() => { requestAnimationFrame(medir); }, [w, cont, medir]);

  // Ctrl + rueda: tamaño alrededor del ratón
  const zoomVivo = useRef(zoom);
  zoomVivo.current = zoom;
  // el ancla es la página bajo el ratón y el punto dentro de ella (los márgenes entre páginas no crecen con el zoom)
  const ancla = useRef<{ hoja: string; fx: number; fy: number; cx: number; cy: number } | null>(null);
  const acumulado = useRef(0); // los pasos pequeños (touchpad) se suman hasta mover el zoom
  useEffect(() => {
    const el = lienzo.current;
    if (!el) return;
    const rueda = (ev: WheelEvent) => {
      if (!ev.ctrlKey && !ev.metaKey) return;
      ev.preventDefault();
      const z0 = zoomVivo.current;
      acumulado.current += ev.deltaY;
      const z = Math.min(3, Math.max(0.5, +(z0 * Math.exp(-acumulado.current * 0.0015)).toFixed(2)));
      if (z === z0) return;
      acumulado.current = 0;
      const hojas = [...el.querySelectorAll<HTMLElement>("[data-hoja]")];
      const bajo = hojas.find((h) => { const r = h.getBoundingClientRect(); return ev.clientY >= r.top && ev.clientY <= r.bottom; })
        ?? hojas.reduce<HTMLElement | undefined>((m, h) => (!m || Math.abs(h.getBoundingClientRect().top - ev.clientY) < Math.abs(m.getBoundingClientRect().top - ev.clientY) ? h : m), undefined);
      if (bajo) {
        const r = bajo.getBoundingClientRect();
        ancla.current = { hoja: bajo.dataset.hoja!, fx: (ev.clientX - r.left) / r.width, fy: (ev.clientY - r.top) / r.height, cx: ev.clientX, cy: ev.clientY };
      }
      setZoom(z);
    };
    el.addEventListener("wheel", rueda, { passive: false });
    return () => el.removeEventListener("wheel", rueda);
  }, []);
  useLayoutEffect(() => {
    const el = lienzo.current, a = ancla.current;
    if (!el || !a) return;
    ancla.current = null;
    const h = el.querySelector<HTMLElement>(`[data-hoja="${CSS.escape(a.hoja)}"]`);
    if (!h) return;
    const r = h.getBoundingClientRect();
    el.scrollLeft += r.left + a.fx * r.width - a.cx;
    el.scrollTop += r.top + a.fy * r.height - a.cy;
  }, [zoom]);

  // ── el punto bajo el ratón ──
  const puntoDe = (ev: { clientX: number; clientY: number; target: EventTarget | null }): Punto | null => {
    const hoja = (ev.target as Element)?.closest?.<HTMLElement>("[data-hoja]");
    if (!hoja) return null;
    const r = hoja.getBoundingClientRect();
    const x = (ev.clientX - r.left) / r.width;
    const y = (ev.clientY - r.top) / r.height;
    const pagina = Number(hoja.dataset.hoja);
    return { pagina, x, y, cerca: cercaDe(hoja, pagina, x, y, ev.clientX, ev.clientY) };
  };
  /** El texto que hay junto al punto: rótulo del esquema, frase del PDF o párrafo del DOCX. */
  const cercaDe = (hoja: HTMLElement, pagina: number, x: number, y: number, cx0: number, cy0: number): string | undefined => {
    if (cont?.tipo === "pdf") {
      const ts = textos.current[pagina] || [];
      let mejor: Texto | null = null;
      let d0 = 0.09;
      for (const t of ts) {
        const d = Math.hypot(t.x - x, (t.y - y) * 1.4);
        if (d < d0) { d0 = d; mejor = t; }
      }
      if (!mejor) return;
      const linea = ts.filter((t) => Math.abs(t.y - mejor!.y) < 0.006 && Math.abs(t.x - mejor!.x) < 0.3).sort((a, b) => a.x - b.x);
      return linea.map((t) => t.s).join(" ").replace(/\s+/g, " ").trim().slice(0, 120) || undefined;
    }
    if (cont?.tipo === "svg") {
      let mejor = "";
      let d0 = Infinity;
      hoja.querySelectorAll("text").forEach((t) => {
        const r = t.getBoundingClientRect();
        const d = Math.hypot(r.left + r.width / 2 - cx0, r.top + r.height / 2 - cy0);
        if (d < d0 && t.textContent?.trim()) { d0 = d; mejor = t.textContent.trim(); }
      });
      return d0 < 120 ? mejor.replace(/\s+/g, " ").slice(0, 80) : undefined;
    }
    if (cont?.tipo === "docx") {
      const el = document.elementFromPoint(cx0, cy0)?.closest("p, li, td, h1, h2, h3");
      return el?.textContent?.replace(/\s+/g, " ").trim().slice(0, 160) || undefined;
    }
  };

  /** Lo que se escribe en el editor, metido en la lista. Al pasar a otra cosa no se borra nada (por eso «quitar» es aparte). */
  const confirmar = () => {
    if (!edicion?.texto.trim()) return;
    const c = conBorrador(com, edicion);
    if (c !== com) { setCom(c); setCambiado(true); }
  };
  const editar = (e: NonNullable<Edicion>) => { confirmar(); setEdicion(e); };
  const nuevo = (p: Punto) => { editar({ ...p, i: null, texto: "" }); setModo(false); };
  /** Intro o clic fuera: se guarda; si se dejó vacío uno que ya estaba, se quita. */
  const guardarEdicion = () => {
    if (!edicion) return;
    if (edicion.texto.trim()) confirmar();
    else if (edicion.i !== null) quitar(edicion.i);
    setEdicion(null);
  };
  const quitar = (i: number) => {
    cambiar((c) => ({ ...c, lista: c.lista.filter((_, k) => k !== i).map((x, k) => ({ ...x, n: k + 1 })) }));
    // si se estaba editando otro, su número cambia; si era ese, se cierra
    setEdicion((e) => (!e || e.i === null ? e : e.i === i ? null : e.i > i ? { ...e, i: e.i - 1 } : e));
  };

  /** Las páginas con puntos sin hacer, marcadas con sus números, para que la IA las vea (como mucho 20). */
  const paginasMarcadas = async (c0: Comentarios): Promise<Imagen[]> => {
    const imagenes: Imagen[] = [];
    for (const pg of [...new Set(c0.lista.filter((c) => estado(c) !== "hecho").map((c) => c.pagina))].slice(0, 20)) {
      const png = await paginaMarcada(pg, c0).catch(() => null);
      if (png) imagenes.push({ pagina: pg, png });
    }
    return imagenes;
  };
  /** Una página como PNG con los puntos numerados encima (no hay para DOCX: allí va el texto de cerca). */
  const paginaMarcada = async (pg: number, c0: Comentarios): Promise<string | null> => {
    let fuente: CanvasImageSource | null = null;
    let sw = 0, sh = 0;
    const hoja = lienzo.current?.querySelector<HTMLElement>(`[data-hoja="${pg}"]`);
    if (cont?.tipo === "pdf") {
      const c = hoja?.querySelector("canvas");
      if (c) { fuente = c; sw = c.width; sh = c.height; }
    } else if (cont?.tipo === "imagen" || cont?.tipo === "svg") {
      const src = cont.tipo === "imagen" ? cont.src : await llamar<string | null>("miniatura", f.ruta, 110);
      if (src) {
        const im = new Image();
        im.src = src;
        await im.decode();
        fuente = im; sw = im.naturalWidth; sh = im.naturalHeight;
      }
    }
    if (!fuente || !sw) return null;
    const k = Math.min(1, 1600 / sw);
    const cv = document.createElement("canvas");
    cv.width = Math.round(sw * k);
    cv.height = Math.round(sh * k);
    const g = cv.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, cv.width, cv.height);
    g.drawImage(fuente, 0, 0, cv.width, cv.height);
    const t = Math.max(18, Math.round(cv.width * 0.022));
    for (const c of c0.lista.filter((x) => x.pagina === pg && estado(x) !== "hecho")) {
      const x = c.x * cv.width, y = c.y * cv.height;
      g.fillStyle = "#fff";
      g.fillRect(x - t / 2 - 2, y - t / 2 - 2, t + 4, t + 4);
      g.fillStyle = "#0a0a0a";
      g.fillRect(x - t / 2, y - t / 2, t, t);
      g.fillStyle = "#fff";
      g.font = `600 ${Math.round(t * 0.62)}px sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(String(c.n), x, y + 1);
    }
    return cv.toDataURL("image/png");
  };

  // teclado: Esc vuelve (o cancela), Ctrl +/- zoom
  useEffect(() => {
    const fn = (ev: KeyboardEvent) => {
      if ((ev.target as HTMLElement)?.closest?.("textarea, input, [role=menu], [role=dialog]")) return;
      if (ev.key === "Escape") { ev.preventDefault(); if (modo) setModo(false); else if (edicion) setEdicion(null); else cerrar(); }
      if ((ev.ctrlKey || ev.metaKey) && (ev.key === "+" || ev.key === "=")) { ev.preventDefault(); setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2))); }
      if ((ev.ctrlKey || ev.metaKey) && ev.key === "-") { ev.preventDefault(); setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2))); }
      if ((ev.ctrlKey || ev.metaKey) && ev.key === "0") { ev.preventDefault(); setZoom(1); }
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  });

  const itemsMenu = (p: Punto | null): Item[] => [
    ...(p ? [{ id: "aqui", t: "Comentar aquí", i: <MessageSquarePlus />, f: () => nuevo(p) }] : []),
    { id: "todo", t: `Comentar todo ${cont?.tipo === "svg" || cont?.tipo === "imagen" ? "el esquema" : "el documento"}`, i: <MessageSquareText />, f: abrirGeneral },
    ...(k.hecho ? [{ id: "hechos", t: "Quitar los comentarios hechos", i: <Check />, f: quitarHechos }] : []),
    "-",
    { id: "fuera", t: "Abrir con la app del sistema", i: <ExternalLink />, f: () => void llamar("abrir", f.ruta).catch((e) => toast.danger((e as Error).message, { timeout: 4000 })) },
    { id: "mostrar", t: "Mostrar en el gestor de archivos", i: <FolderOpen />, f: () => llamar("mostrar", f.ruta) },
    { id: "ruta", t: "Copiar la ruta", i: <Link2 />, f: () => copiar(f.ruta, "Ruta copiada") },
  ];

  // los que ya hizo la IA se pueden quitar de golpe (uno a uno, con «Quitar» en su cajita)
  const quitarHechos = () => {
    setEdicion(null);
    cambiar((c) => ({
      ...c,
      general: c.general && estado(c.seguimientoGeneral) === "hecho" ? "" : c.general,
      lista: c.lista.filter((x) => estado(x) !== "hecho").map((x, j) => ({ ...x, n: j + 1 })),
    }));
  };
  const k = cuenta(com);
  const sobre = cont?.tipo === "svg" || cont?.tipo === "imagen" ? "el esquema" : "el documento";

  return (
    <div className="flex h-full flex-col bg-lienzo">
      <header className={cx("arrastrable flex h-10 shrink-0 items-center gap-1 pl-2", esMac() && "pl-[78px]")}>
        <button aria-label="Volver (Esc)" title="Volver · Esc" onClick={cerrar} className="grid size-8 place-items-center text-gris transition-colors hover:text-tinta"><ArrowLeft className="size-4" /></button>
        <span className="min-w-0 truncate text-ui text-tinta">{titulo(f.nombre)}</span>
        <span className="flex-1" />
        <Controles className="h-full" />
      </header>

      <div className="flex min-h-0 flex-1">
        <div className="relative min-w-0 flex-1">
          <div
            ref={lienzo}
            className={cx("absolute inset-0 isolate overflow-auto", modo && "[&_[data-hoja]]:cursor-crosshair")}
            data-desplaza
            onContextMenu={(ev) => { ev.preventDefault(); ev.stopPropagation(); setMenu({ x: ev.clientX, y: ev.clientY, punto: puntoDe(ev) }); }}
            onClick={(ev) => {
              if (modo) { const p = puntoDe(ev); if (p) nuevo(p); return; }
              if (edicion) guardarEdicion();
              cerrarGeneral();
            }}
            onScroll={() => edicion && medir()}
          >
            <div className="flex min-h-full flex-col items-center-safe gap-6 px-8 pt-4 pb-20">
              {error && <p className="mt-20 max-w-[420px] text-center text-cuerpo text-peligro">{error}</p>}
              {!cont && !error && <p className="mt-20 text-meta text-gris">Abriendo…</p>}
              {cont?.tipo === "pdf" &&
                Array.from({ length: Math.min(cont.doc.numPages, MAX_PAGINAS) }, (_, i) => (
                  <PaginaPdf key={i} doc={cont.doc} n={i + 1} ancho={w} alTexto={(t) => { textos.current[i + 1] = t; }} alPintar={medir} />
                ))}
              {cont?.tipo === "pdf" && cont.doc.numPages > MAX_PAGINAS && <p className="text-meta text-gris">Solo se ven las {MAX_PAGINAS} primeras páginas. Ábrelo fuera para ver el resto.</p>}
              {cont?.tipo === "imagen" && (
                <div data-hoja="1" className="relative overflow-hidden rounded-[3px] bg-white shadow-hoja" style={{ width: w }}>
                  <img src={cont.src} alt={f.nombre} className="block w-full" draggable={false} onLoad={medir} />
                </div>
              )}
              {cont?.tipo === "svg" && (
                <div data-hoja="1" className="relative overflow-hidden rounded-[3px] bg-white shadow-hoja [&>svg]:block [&>svg]:h-auto [&>svg]:w-full" style={{ width: w }} dangerouslySetInnerHTML={{ __html: cont.texto }} />
              )}
              {cont?.tipo === "docx" && <PaginasDocx datos={cont.datos} zoom={(w / ANCHO_MAX) * 1.15} alPintar={() => { medir(); restaurar(); }} alError={setError} />}
            </div>

            {/* los puntos y el editor, encima de las páginas (z-10: docx-preview pone z-index en sus páginas) */}
            <div className="pointer-events-none absolute inset-0 z-10">
              {com.lista.map((c, i) => {
                const b = cajas[c.pagina];
                if (!b) return null;
                // nuevo: negro · leído por la IA: en blanco con borde · hecho: atenuado y con un check ·
                // no hecho, con la respuesta de la IA: «!» sin atenuar, para que se lea por qué
                const e = estado(c);
                const r = e === "hecho" && c.respuesta;
                return (
                  <button
                    key={c.id}
                    className={cx(
                      "pointer-events-auto absolute grid size-[22px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-[4px] text-[11px] font-semibold ring-2",
                      // siempre negro con el número en blanco: la hoja es blanca en los dos modos de la app
                      "bg-[#0a0a0a] text-white ring-white",
                      e === "hecho" && !r && "opacity-45 transition-opacity hover:opacity-100",
                    )}
                    style={{ left: b.left + c.x * b.w, top: b.top + c.y * b.h }}
                    title={`${c.texto}${r ? `\nLa IA: ${c.respuesta}` : e === "leido" ? "\nLeído por la IA" : e === "hecho" ? "\nHecho" : ""}`}
                    onClick={(ev) => { ev.stopPropagation(); editar({ ...c, i, texto: c.texto }); }}
                  >
                    {r ? "!" : e === "hecho" ? <Check className="size-3" strokeWidth={3} /> : c.n}
                  </button>
                );
              })}
              {edicion && cajas[edicion.pagina] && (
                <Editor
                  edicion={edicion}
                  caja={cajas[edicion.pagina]}
                  anchoLienzo={lienzo.current?.clientWidth || 800}
                  n={edicion.i === null ? com.lista.length + 1 : edicion.i + 1}
                  cambiar={(t) => setEdicion((e) => e && { ...e, texto: t })}
                  guardar={guardarEdicion}
                  cancelar={() => setEdicion(null)}
                  borrar={edicion.i !== null ? () => { const k = edicion.i!; setEdicion(null); quitar(k); } : undefined}
                />
              )}
            </div>
          </div>

          {/* abajo, en el centro y siempre encima (las imágenes de un DOCX llevan z-index): tamaño, comentar y su estado */}
          {general && (
            <div className="absolute bottom-14 left-1/2 z-20 w-[min(340px,calc(100%-32px))] -translate-x-1/2 rounded-[4px] bg-panel p-2 shadow-flota ring-1 ring-raya">
              <textarea
                id="comentario-general"
                autoFocus
                value={borradorGeneral}
                onChange={(ev) => setBorradorGeneral(ev.target.value)}
                onKeyDown={(ev) => {
                  if (ev.key === "Escape" || (ev.key === "Enter" && !ev.shiftKey)) { ev.preventDefault(); ev.stopPropagation(); cerrarGeneral(); }
                }}
                rows={3}
                placeholder={`Sobre todo ${sobre}…`}
                className="block w-full resize-none bg-transparent px-1 text-meta leading-relaxed text-tinta outline-none placeholder:text-gris-claro"
              />
            </div>
          )}
          <div className="absolute bottom-4 left-1/2 z-20 flex h-8 -translate-x-1/2 items-center gap-0.5 rounded-[4px] bg-panel/90 px-1 text-meta text-gris shadow-flota ring-1 ring-raya backdrop-blur">
            <button className="grid size-7 place-items-center transition-colors hover:text-tinta" aria-label="Alejar (Ctrl −)" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}><Minus className="size-3.5" /></button>
            <button className="h-7 w-11 tabular-nums transition-colors hover:text-tinta" aria-label="Tamaño de página (Ctrl 0)" onClick={() => setZoom(1)}>{Math.round(zoom * 100)} %</button>
            <button className="grid size-7 place-items-center transition-colors hover:text-tinta" aria-label="Acercar (Ctrl +)" onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))}><Plus className="size-3.5" /></button>
            <span className="w-2" />
            {/* encima de «Comentar», como una notificación: cuántos tiene la IA sin leer; gris si ya los leyó; ✓ si están hechos */}
            <Badge.Anchor>
              <button
                onClick={() => { setModo((m) => !m); confirmar(); setEdicion(null); cerrarGeneral(); }}
                aria-pressed={modo}
                title="Pincha en la hoja para dejar un comentario"
                className={cx("flex h-7 items-center gap-1.5 px-1.5 transition-colors", modo ? "text-tinta" : "hover:text-tinta")}
              >
                <MessageSquarePlus className="size-3.5" />Comentar
              </button>
              <AnimatePresence>
                {k.nuevo + k.leido + k.hecho > 0 && (
                  <motion.span
                    key={k.nuevo ? "n" : k.leido ? "l" : "h"}
                    className="pointer-events-none absolute -top-1.5 -right-1"
                    initial={{ scale: 0.4, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.4, opacity: 0 }}
                    transition={{ type: "spring", stiffness: 500, damping: 26 }}
                  >
                    <Badge
                      size="sm"
                      className={cx(
                        "!rounded-full h-[17px] min-h-[17px] min-w-[17px] border-panel px-[4px] leading-none text-[10px] font-semibold tabular-nums",
                        k.nuevo ? "bg-tinta text-lienzo" : "bg-raya text-gris",
                      )}
                      title={k.nuevo ? "Tu IA ya los tiene: los lee con leer_comentarios" : k.leido ? "La IA los ha leído; quedan hechos cuando vuelva a guardar el archivo" : "Hechos: se quitan con el clic derecho"}
                    >
                      {k.nuevo || k.leido || <Check className="size-2.5" strokeWidth={3} />}
                    </Badge>
                  </motion.span>
                )}
              </AnimatePresence>
            </Badge.Anchor>
            {(general || com.general.trim()) && (
              <button
                onClick={() => (general ? cerrarGeneral() : abrirGeneral())}
                aria-pressed={general}
                aria-label={`Comentario sobre todo ${sobre}`}
                title={com.general.trim() || undefined}
                className={cx("grid size-7 place-items-center transition-colors", general ? "text-tinta" : "hover:text-tinta")}
              >
                <MessageSquareText className="size-3.5" />
              </button>
            )}
            <span role="status" className="sr-only">
              {k.nuevo ? `${k.nuevo} ${k.nuevo === 1 ? "comentario" : "comentarios"} para la IA` : k.leido ? "La IA los ha leído" : k.hecho ? "Comentarios hechos" : ""}
            </span>
          </div>
        </div>
      </div>

      {menu && <MenuContextual x={menu.x} y={menu.y} items={itemsMenu(menu.punto)} cerrar={() => setMenu(null)} />}
    </div>
  );
}

/** Una página de PDF en un canvas nítido (por la densidad de la pantalla), con su texto para saber qué hay cerca. */
function PaginaPdf({ doc, n, ancho, alTexto, alPintar }: { doc: pdfjs.PDFDocumentProxy; n: number; ancho: number; alTexto: (t: Texto[]) => void; alPintar: () => void }) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const [proporcion, setProporcion] = useState(1.414);
  const pintada = useRef<pdfjs.PDFDocumentProxy | null>(null); // el documento ya pintado (al recargar cambia)
  useEffect(() => {
    let tarea: pdfjs.RenderTask | null = null;
    let vivo = true;
    // al cambiar el zoom, la página ya pintada se estira con CSS y se repinta cuando la rueda para (sin quedarse en blanco)
    const t = setTimeout(() => void (async () => {
      const pg = await doc.getPage(n).catch(() => null); // el documento se cerró mientras tanto
      if (!pg) return;
      const v1 = pg.getViewport({ scale: 1 });
      if (!vivo) return;
      setProporcion(v1.height / v1.width);
      const dpr = window.devicePixelRatio || 1;
      const v = pg.getViewport({ scale: (ancho / v1.width) * dpr });
      const c = lienzo.current;
      if (!c) return;
      const fuera = document.createElement("canvas");
      fuera.width = Math.round(v.width);
      fuera.height = Math.round(v.height);
      tarea = pg.render({ canvas: fuera, viewport: v });
      const ok = await tarea.promise.then(() => true, () => false);
      if (!vivo || !ok) return;
      c.width = fuera.width;
      c.height = fuera.height;
      c.getContext("2d")?.drawImage(fuera, 0, 0);
      const primera = pintada.current !== doc;
      pintada.current = doc;
      alPintar();
      if (!primera) return; // el texto (para situar comentarios) no cambia con el zoom, solo con otro documento
      const tc = await pg.getTextContent().catch(() => null);
      if (!tc) return;
      alTexto(
        tc.items.flatMap((it) => {
          if (!("str" in it) || !it.str.trim()) return [];
          const [x, y] = v1.convertToViewportPoint(it.transform[4], it.transform[5]);
          return [{ x: x / v1.width, y: y / v1.height, s: it.str }];
        }),
      );
    })(), pintada.current ? 150 : 0);
    return () => { vivo = false; clearTimeout(t); tarea?.cancel(); };
  }, [doc, n, ancho]);
  return (
    <div data-hoja={n} className="relative shrink-0 bg-white shadow-hoja" style={{ width: ancho, height: Math.round(ancho * proporcion) }}>
      <canvas ref={lienzo} className="block h-full w-full" />
    </div>
  );
}

/** Un DOCX con sus páginas (docx-preview); cada página queda marcada para poder comentar sobre ella. */
function PaginasDocx({ datos, zoom, alPintar, alError }: { datos: Uint8Array; zoom: number; alPintar: () => void; alError: (e: string) => void }) {
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    el.innerHTML = "";
    renderAsync(new Blob([datos.slice()]), el, undefined, { inWrapper: true, breakPages: true, ignoreLastRenderedPageBreak: false, className: "docx" })
      .then(() => {
        el.querySelectorAll<HTMLElement>("section.docx").forEach((s, i) => (s.dataset.hoja = String(i + 1)));
        alPintar();
      })
      .catch((e) => alError("No se pudo leer el DOCX: " + (e as Error).message));
  }, [datos]);
  return <div ref={caja} className="visor-docx" style={{ zoom }} />;
}

/** La cajita para escribir el comentario, junto al punto. */
function Editor({ edicion, caja, anchoLienzo, n, cambiar, guardar, cancelar, borrar }: {
  edicion: NonNullable<Edicion>; caja: Caja; anchoLienzo: number; n: number;
  cambiar: (t: string) => void; guardar: () => void; cancelar: () => void; borrar?: () => void;
}) {
  const px = caja.left + edicion.x * caja.w;
  const py = caja.top + edicion.y * caja.h;
  const izquierda = px + 300 > anchoLienzo ? px - 296 : px + 18;
  return (
    <>
      {edicion.i === null && (
        <span className="absolute grid size-[22px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-[4px] bg-[#0a0a0a] text-[11px] font-semibold text-white ring-2 ring-white" style={{ left: px, top: py }}>{n}</span>
      )}
      <div className="pointer-events-auto absolute w-[260px] rounded-[4px] bg-panel p-2 shadow-flota ring-1 ring-raya" style={{ left: Math.max(8, izquierda), top: Math.max(8, py - 14) }} onClick={(e) => e.stopPropagation()}>
        <textarea
          autoFocus
          value={edicion.texto}
          onChange={(e) => cambiar(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey || !e.shiftKey)) { e.preventDefault(); guardar(); }
            if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancelar(); }
          }}
          rows={2}
          placeholder="Qué cambio aquí…"
          className="block w-full resize-none bg-transparent px-1 text-meta leading-relaxed text-tinta outline-none placeholder:text-gris-claro"
        />
        <div className="flex items-center justify-end gap-2">
          {borrar && <button onClick={borrar} className="mr-auto px-1 text-mini text-gris-claro transition-colors hover:text-peligro">Quitar</button>}
          <button onClick={guardar} aria-label="Guardar (Intro)" disabled={!edicion.texto.trim()} className="grid size-6 place-items-center rounded-[4px] bg-tinta text-lienzo transition-opacity hover:opacity-85 disabled:bg-raya disabled:text-gris-claro"><ArrowUp className="size-3.5" /></button>
        </div>
      </div>
    </>
  );
}
