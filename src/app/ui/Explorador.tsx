// El explorador: las carpetas y los esquemas de Documentos/Scheme Studio en una cuadrícula, como un gestor de archivos.
// Arriba, atrás/adelante, dónde estamos (solo dentro de una subcarpeta) y la lupa (Ctrl K); todo lo demás va por
// el clic derecho y el teclado. Los archivos se arrastran a las carpetas, y desde fuera de la app se sueltan aquí.
import { Breadcrumbs, Button, Input, Label, Modal, Spinner, TextField, toast } from "@heroui/react";
import {
  ArrowDownAZ, ArrowLeft, ArrowRight, CalendarClock, Copy, ExternalLink, Eye, FileDown, Folder, FolderOpen, FolderPlus,
  House, HouseArrowLeft, Info, Link2, Maximize2, Moon, Palette, Pencil, Plug, RotateCcw, Search, SquareDashedMousePointer, Sun, Trash2,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { motion, useSpring } from "motion/react";
import { alCambiar, api, haceCuanto, llamar, type Ajustes, type Archivo, type Carpeta, type Estado, type Hallazgo, type Listado, type Ref } from "./api";
import { copiar, cx, titulo } from "./comunes";
import { PanelAcerca, PanelConexion } from "./Paneles";
import { PanelTema } from "./TemaModo";
import { Controles, esMac } from "./Ventana";
import { Visor } from "./Visor";
import { MenuContextual, type Item } from "./Menu";
import carpetaCuadro from "./carpetas/carpeta-cuadro.png";
import carpetaLuz from "./carpetas/carpeta-luz.png";
import carpetaMotor from "./carpetas/carpeta-motor.png";

const conImagen = (f: { ext: string }) => f.ext !== "md";
/** El icono de carpeta: la misma carpeta con tres contenidos; cada carpeta tiene siempre el mismo, según su nombre. */
const CARPETAS = [carpetaCuadro, carpetaLuz, carpetaMotor];
const iconoDe = (nombre: string) => CARPETAS[[...nombre].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % CARPETAS.length];
/** Tipo propio para arrastrar dentro de la app: lo que se mueve va en JSON. */
const ARRASTRE = "application/x-esquema";
const MIME: Record<string, string> = {
  pdf: "application/pdf", png: "image/png", svg: "image/svg+xml", md: "text/markdown",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};
const urlDe = (ruta: string) => "file://" + encodeURI((ruta.startsWith("/") ? "" : "/") + ruta.replace(/\\/g, "/")).replace(/#/g, "%23").replace(/\?/g, "%3F");
const CTRL = esMac() ? "⌘" : "Ctrl";

interface Props {
  estado: Estado;
  ajustes: Ajustes;
  guardar: (a: Partial<Ajustes>) => Promise<void>;
  refrescar: () => Promise<void>;
  repetirBienvenida: () => void;
}

type Elemento = { tipo: "carpeta"; c: Carpeta } | { tipo: "archivo"; f: Archivo };
const clave = (e: Elemento) => (e.tipo === "carpeta" ? "c:" + e.c.rel : "f:" + e.f.ruta);
const refDe = (e: Elemento): Ref => (e.tipo === "carpeta" ? { tipo: "carpeta", rel: e.c.rel } : { tipo: "archivo", ruta: e.f.ruta });
const nombreDe = (e: Elemento) => (e.tipo === "carpeta" ? e.c.nombre : e.f.nombre);
const tituloDe = (e: Elemento) => (e.tipo === "carpeta" ? e.c.nombre : titulo(e.f.nombre));
type Menu = { x: number; y: number; e?: Elemento } | null;
type Dialogo = "tema" | "conexion" | "acerca" | "buscar" | null;
type Nombrar = { modo: "nueva" } | { modo: "renombrar"; e: Elemento } | null;
/** Lo hecho, para Ctrl Z: «t» completa «Deshecho: …». */
type Paso = { t: string; deshacer: () => Promise<void>; rehacer: () => Promise<void> };
type Par = { tipo: "carpeta" | "archivo"; de: string; a: string };
type Orden = "fecha" | "nombre";
/** Lo elegido: varias claves, la que tiene el foco (Intro, F2, flechas) y el ancla de los rangos con Mayús. */
type Sel = { claves: ReadonlySet<string>; foco: string | null; ancla: string | null };
const NADA: Sel = { claves: new Set(), foco: null, ancla: null };
/** Lo que se arrastra: dónde estaba, dónde se agarró y, al acabar, adónde va (a una carpeta, de vuelta o fuera de la app). */
type Vuelo = {
  id: number; es: Elemento[]; imgs: string[]; x0: number; y0: number; ox: number; oy: number;
  final?: { tipo: "dentro" | "vuelta" | "fuera"; x: number; y: number };
};
/** Imagen vacía para el arrastre del sistema: lo que se ve es el fantasma de la app, no una captura del icono. */
const VACIA = new Image();
VACIA.src = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

const fallo = (e: unknown) => toast.danger((e as Error).message || String(e), { timeout: 4000 });

export function Explorador(p: Props) {
  const [rel, setRel] = useState("");
  const [hist, setHist] = useState<{ atras: string[]; adelante: string[] }>({ atras: [], adelante: [] });
  const [lst, setLst] = useState<Listado | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sel, setSel] = useState<Sel>(NADA);
  const [lazo, setLazo] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [vuelo, setVuelo] = useState<Vuelo | null>(null);
  const pendiente = useRef<string | null>(null); // clic sin teclas sobre algo ya elegido: se decide al soltar
  const [menu, setMenu] = useState<Menu>(null);
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const [vez, setVez] = useState(0); // el buscador se monta de nuevo cada vez que se abre (así siempre tiene el foco)
  const [nombrar, setNombrar] = useState<Nombrar>(null);
  const [grande, setGrande] = useState<Archivo | null>(null);
  const [visto, setVisto] = useState<Archivo | null>(null); // abierto en el visor de la app
  const [orden, setOrden] = useState<Orden>(() => (localStorage.getItem("orden") === "nombre" ? "nombre" : "fecha"));
  const [encima, setEncima] = useState(false); // archivos de fuera sobre la ventana
  const rejilla = useRef<HTMLDivElement>(null);
  const claro = p.ajustes.apariencia === "claro";
  const barra = p.estado.plataforma === "win32" ? "\\" : "/";
  const unir = (r: string, n: string) => (r ? r + barra + n : n);
  const base = (ruta: string) => ruta.split(/[\\/]/).pop() || ruta;

  const cargar = useCallback(async (r: string) => {
    try {
      setLst(await llamar<Listado>("listar", r));
      setError(null);
    } catch (e) {
      // la carpeta desapareció: de vuelta a la raíz
      if (r) { setRel(""); return; }
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => void cargar(rel), [rel, cargar]);
  useEffect(() => alCambiar(() => void cargar(rel)), [rel, cargar]);

  const elegir = useCallback((k: string | null) => setSel(k ? { claves: new Set([k]), foco: k, ancla: k } : NADA), []);
  const ir = useCallback((r: string, seleccion: string | null = null) => {
    setMenu(null);
    elegir(seleccion);
    if (r === rel) return;
    setHist((h) => ({ atras: [...h.atras, rel], adelante: [] }));
    setRel(r);
  }, [rel, elegir]);
  const atras = useCallback(() => setHist((h) => {
    if (!h.atras.length) return h;
    setRel(h.atras[h.atras.length - 1]);
    elegir(null);
    return { atras: h.atras.slice(0, -1), adelante: [rel, ...h.adelante] };
  }), [rel, elegir]);
  const adelante = useCallback(() => setHist((h) => {
    if (!h.adelante.length) return h;
    setRel(h.adelante[0]);
    elegir(null);
    return { atras: [...h.atras, rel], adelante: h.adelante.slice(1) };
  }), [rel, elegir]);
  const subir = useCallback(() => { if (lst && lst.migas.length > 1) ir(lst.migas[lst.migas.length - 2].rel); }, [lst, ir]);

  const elementos = useMemo<Elemento[]>(() => {
    const fs = [...(lst?.archivos || [])];
    if (orden === "nombre") fs.sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { numeric: true }));
    return [...(lst?.carpetas || []).map((c) => ({ tipo: "carpeta" as const, c })), ...fs.map((f) => ({ tipo: "archivo" as const, f }))];
  }, [lst, orden]);
  const actual = elementos.find((e) => clave(e) === sel.foco);
  const elegidos = elementos.filter((e) => sel.claves.has(clave(e)));
  /** Las claves entre dos elementos, ambos incluidos, en el orden de la cuadrícula. */
  const rango = (a: string, b: string) => {
    const i = elementos.findIndex((e) => clave(e) === a), j = elementos.findIndex((e) => clave(e) === b);
    if (i < 0 || j < 0) return [b];
    return elementos.slice(Math.min(i, j), Math.max(i, j) + 1).map(clave);
  };
  const todo = () => setSel((s) => ({ claves: new Set(elementos.map(clave)), foco: s.foco ?? (elementos[0] ? clave(elementos[0]) : null), ancla: s.ancla }));
  // el visor sustituye a la cuadrícula: al volver, el desplazamiento queda donde estaba
  const scrollAntes = useRef(0);
  const abrir = useCallback((e: Elemento) => {
    if (e.tipo === "carpeta") return ir(e.c.rel);
    scrollAntes.current = rejilla.current?.scrollTop ?? 0;
    setVisto(e.f);
  }, [ir]);
  useLayoutEffect(() => {
    const el = rejilla.current;
    if (visto || !el) return;
    if (scrollAntes.current) { el.scrollTop = scrollAntes.current; scrollAntes.current = 0; }
    el.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });
  }, [visto]);
  const buscar = () => { setMenu(null); setVez((v) => v + 1); setDialogo("buscar"); };

  // ── acciones sobre archivos y carpetas ──
  const recargar = () => cargar(rel);
  // deshacer y rehacer (Ctrl Z, Ctrl Mayús Z o Ctrl Y): mover, cambiar el nombre, duplicar y crear carpeta
  const historia = useRef<Paso[]>([]);
  const rehechos = useRef<Paso[]>([]);
  const aviso = (t: string, paso?: Paso) => {
    if (paso) {
      historia.current = [...historia.current.slice(-49), paso];
      rehechos.current = [];
    }
    const id = toast(t, {
      timeout: paso ? 4500 : 2400,
      indicator: null,
      actionProps: paso ? { children: "Deshacer", size: "sm", variant: "tertiary", onPress: () => { toast.close(id); void deshacer(paso); } } : undefined,
    });
  };
  const deshacer = async (paso?: Paso) => {
    const p = paso ?? historia.current[historia.current.length - 1];
    if (!p || !historia.current.includes(p)) return;
    historia.current = historia.current.filter((x) => x !== p);
    try {
      await p.deshacer();
      rehechos.current = [...rehechos.current, p];
      toast(`Deshecho: ${p.t}`, { timeout: 1800, indicator: null });
    } catch (err) { fallo(err); }
    await recargar();
  };
  const rehacer = async () => {
    const p = rehechos.current.pop();
    if (!p) return;
    try {
      await p.rehacer();
      historia.current = [...historia.current, p];
      toast(`Rehecho: ${p.t}`, { timeout: 1800, indicator: null });
    } catch (err) { fallo(err); }
    await recargar();
  };
  const papelera = async (es: Elemento[]) => {
    if (!es.length) return;
    try {
      const refs = es.map(refDe);
      for (let i = 0; i < refs.length; i += 500) await llamar("papelera", refs.slice(i, i + 500));
      aviso(es.length === 1 ? `«${tituloDe(es[0])}» está en la papelera` : `${es.length} elementos en la papelera`);
      elegir(null);
      await recargar();
    } catch (err) { fallo(err); }
  };
  const duplicar = async (es: Elemento[]) => {
    const nuevas: string[] = [];
    let copias: Ref[] = [];
    try {
      for (const e of es) {
        const n = await llamar<string>("duplicar", refDe(e));
        const r: Ref = e.tipo === "carpeta" ? { tipo: "carpeta", rel: unir(rel, base(n)) } : { tipo: "archivo", ruta: n };
        copias.push(r);
        nuevas.push(r.tipo === "carpeta" ? "c:" + r.rel : "f:" + r.ruta);
      }
    } catch (err) { fallo(err); }
    await recargar();
    if (nuevas.length) setSel({ claves: new Set(nuevas), foco: nuevas[nuevas.length - 1], ancla: nuevas[0] });
    if (copias.length)
      aviso(copias.length === 1 ? "Duplicado" : `${copias.length} duplicados`, {
        t: copias.length === 1 ? "duplicar" : `duplicar ${copias.length}`,
        deshacer: async () => void (await llamar("papelera", copias)),
        rehacer: async () => {
          const otra: Ref[] = [];
          for (const e of es) {
            const n = await llamar<string>("duplicar", refDe(e));
            otra.push(e.tipo === "carpeta" ? { tipo: "carpeta", rel: unir(rel, base(n)) } : { tipo: "archivo", ruta: n });
          }
          copias = otra;
        },
      });
  };
  const mover = async (refs: Ref[], destino: string) => {
    try {
      let pares: Par[] = [];
      for (let i = 0; i < refs.length; i += 500) pares.push(...(await llamar<Par[]>("mover", refs.slice(i, i + 500), destino)));
      const donde = `«${destino ? base(destino) : "Esquemas"}»`;
      elegir(null);
      await recargar();
      if (pares.length)
        aviso(pares.length === 1 ? `Movido a ${donde}` : `${pares.length} movidos a ${donde}`, {
          t: pares.length === 1 ? `mover a ${donde}` : `mover ${pares.length} a ${donde}`,
          // devolver le da la vuelta a los pares: lo mismo sirve para deshacer y para rehacer
          deshacer: async () => void (pares = await llamar<Par[]>("devolver", pares)),
          rehacer: async () => void (pares = await llamar<Par[]>("devolver", pares)),
        });
    } catch (err) { fallo(err); }
  };
  const importar = async (rutas: string[], destino: string) => {
    if (!rutas.length) return;
    try {
      const r = await llamar<{ hechas: string[]; saltadas: string[] }>("importar", rutas, destino);
      if (r.hechas.length) toast(r.hechas.length === 1 ? `«${base(r.hechas[0])}» copiado` : `${r.hechas.length} archivos copiados`, { timeout: 2400 });
      if (r.saltadas.length) toast.warning(`Solo se copian esquemas (PDF, PNG, SVG, DOCX, MD). No: ${r.saltadas.slice(0, 3).join(", ")}${r.saltadas.length > 3 ? "…" : ""}`, { timeout: 5000 });
      await recargar();
    } catch (err) { fallo(err); }
  };

  // ── arrastrar y soltar ──
  // Se arrastra todo lo elegido (o solo lo agarrado, si no estaba elegido). El sistema lleva una imagen vacía y la app
  // pinta encima su propio fantasma: las miniaturas en pila, que siguen al cursor y entran en la carpeta al soltar.
  const alArrastrar = (ev: React.DragEvent<HTMLElement>, e: Elemento) => {
    const k = clave(e);
    const es = sel.claves.has(k) ? elegidos : [e];
    if (!sel.claves.has(k)) elegir(k);
    pendiente.current = null;
    const dt = ev.dataTransfer;
    // solo copiar: si no, el gestor de archivos podría mover el esquema fuera de la carpeta (y dejar sus comentarios atrás).
    // Dentro de la app se mueve igual, por el tipo propio.
    dt.effectAllowed = "copy";
    dt.setData(ARRASTRE, JSON.stringify(es.map(refDe)));
    const fs = es.flatMap((x) => (x.tipo === "archivo" ? [x.f] : []));
    if (fs.length) {
      // para soltarlo fuera: en el gestor de archivos, el escritorio o el chat de una app
      dt.setData("text/uri-list", fs.map((f) => urlDe(f.ruta)).join("\r\n"));
      if (fs.length === 1) dt.setData("DownloadURL", `${MIME[fs[0].ext] || "application/octet-stream"}:${fs[0].nombre}:${urlDe(fs[0].ruta)}`);
    }
    dt.setDragImage(VACIA, 0, 0);
    const caja = (ev.currentTarget.querySelector("img") || ev.currentTarget).getBoundingClientRect();
    const imgs = es.slice(0, 3).map((x) => rejilla.current?.querySelector<HTMLImageElement>(`[data-clave="${CSS.escape(clave(x))}"] img`)?.src || "");
    const fx = Math.min(1, Math.max(0, (ev.clientX - caja.left) / caja.width)), fy = Math.min(1, Math.max(0, (ev.clientY - caja.top) / caja.height));
    setVuelo({ id: performance.now(), es, imgs, x0: caja.left, y0: caja.top, ox: fx * FANT_W, oy: fy * FANT_H });
  };
  const acabarVuelo = (tipo: "vuelta" | "fuera") => setVuelo((v) => (v && !v.final ? { ...v, final: { tipo, x: v.x0, y: v.y0 } } : v));
  const moviendo = vuelo && !vuelo.final ? new Set(vuelo.es.map(clave)) : null;
  const lleva = (ev: React.DragEvent) => ev.dataTransfer.types.includes(ARRASTRE) || ev.dataTransfer.types.includes("Files");
  const soltar = (ev: React.DragEvent, destino: string) => {
    ev.preventDefault();
    ev.stopPropagation();
    setEncima(false);
    const dentro = ev.dataTransfer.getData(ARRASTRE);
    if (dentro) {
      const v = JSON.parse(dentro) as Ref | Ref[];
      // una carpeta no entra en sí misma ni en una suya
      const refs = (Array.isArray(v) ? v : [v]).filter((r) => !(r.tipo === "carpeta" && (r.rel === destino || destino.startsWith(r.rel + barra))));
      const t = ev.currentTarget as HTMLElement;
      const c = (t.querySelector("img") || t).getBoundingClientRect();
      setVuelo((x) => x && { ...x, final: { tipo: "dentro", x: c.left + c.width / 2, y: c.top + c.height / 2 } });
      if (refs.length) void mover(refs, destino);
      return;
    }
    void importar([...ev.dataTransfer.files].map((f) => api.rutaDeArchivo?.(f)).filter(Boolean), destino);
  };

  // ── lazo: mantener el clic en el fondo y arrastrar elige lo que toca (con Ctrl alterna, con Mayús suma) ──
  const empezarLazo = (ev: React.PointerEvent<HTMLDivElement>) => {
    const t = ev.target as HTMLElement;
    if (ev.button !== 0 || (t !== ev.currentTarget && !t.dataset.fondo)) return;
    const el = ev.currentTarget;
    const caja = el.getBoundingClientRect();
    if (ev.clientX > caja.left + el.clientWidth) return; // la barra de scroll
    ev.preventDefault();
    try { el.setPointerCapture(ev.pointerId); } catch { /* puntero ya suelto */ }
    const alternar = ev.ctrlKey || ev.metaKey;
    const base0 = alternar || ev.shiftKey ? new Set(sel.claves) : new Set<string>();
    const punto = (x: number, y: number) => ({ x: x - caja.left + el.scrollLeft, y: y - caja.top + el.scrollTop });
    const x0 = ev.clientX, y0 = ev.clientY, p0 = punto(x0, y0);
    const fichas = [...el.querySelectorAll<HTMLElement>("[data-clave]")].map((f) => {
      const r = f.getBoundingClientRect();
      return { k: f.dataset.clave!, ...punto(r.left, r.top), w: r.width, h: r.height };
    });
    let ultimo = { x: x0, y: y0 }, activo = false, raf = 0;
    const pintar = () => {
      // el lazo no sale de lo visible (si no, agranda el área de scroll y aparece una barra horizontal)
      const p1 = punto(Math.min(caja.left + el.clientWidth - 1, Math.max(caja.left, ultimo.x)), Math.min(caja.top + el.clientHeight - 1, Math.max(caja.top, ultimo.y)));
      const r = { x: Math.min(p0.x, p1.x), y: Math.min(p0.y, p1.y), w: Math.abs(p1.x - p0.x), h: Math.abs(p1.y - p0.y) };
      setLazo(r);
      const dentro = fichas.filter((f) => f.x < r.x + r.w && f.x + f.w > r.x && f.y < r.y + r.h && f.y + f.h > r.y).map((f) => f.k);
      const c = new Set(base0);
      for (const k of dentro) { if (alternar && base0.has(k)) c.delete(k); else c.add(k); }
      setSel((s) => ({ claves: c, foco: dentro[dentro.length - 1] ?? s.foco, ancla: dentro[0] ?? s.ancla }));
    };
    // cerca del borde de arriba o de abajo, la cuadrícula se desplaza sola
    const bucle = () => {
      const b = 32;
      const v = ultimo.y < caja.top + b ? -(caja.top + b - ultimo.y) / 3 : ultimo.y > caja.bottom - b ? (ultimo.y - caja.bottom + b) / 3 : 0;
      if (v) { const antes = el.scrollTop; el.scrollTop += v; if (el.scrollTop !== antes) pintar(); }
      raf = requestAnimationFrame(bucle);
    };
    const mover = (e: PointerEvent) => {
      if (!(e.buttons & 1)) return fin(); // se soltó fuera sin que llegara el pointerup (Alt+Tab)
      ultimo = { x: e.clientX, y: e.clientY };
      if (!activo && Math.hypot(e.clientX - x0, e.clientY - y0) < 4) return;
      if (!activo) { activo = true; setMenu(null); raf = requestAnimationFrame(bucle); }
      pintar();
    };
    const fin = () => {
      el.removeEventListener("pointermove", mover);
      el.removeEventListener("pointerup", fin);
      el.removeEventListener("pointercancel", fin);
      el.removeEventListener("lostpointercapture", fin);
      cancelAnimationFrame(raf);
      setLazo(null);
      if (!activo && !base0.size) elegir(null); // un clic en el fondo no deja nada elegido
    };
    el.addEventListener("pointermove", mover);
    el.addEventListener("pointerup", fin);
    el.addEventListener("pointercancel", fin);
    el.addEventListener("lostpointercapture", fin);
  };

  // ── clic en un icono: solo, con Ctrl (añade o quita) o con Mayús (todo lo de en medio) ──
  const pulsar = (ev: React.PointerEvent, k: string) => {
    if (ev.button !== 0) return;
    pendiente.current = null;
    const mod = ev.ctrlKey || ev.metaKey;
    if (ev.shiftKey) {
      const ancla = sel.ancla ?? sel.foco ?? k;
      const r = rango(ancla, k);
      return setSel({ claves: new Set(mod ? [...sel.claves, ...r] : r), foco: k, ancla });
    }
    if (mod) {
      const c = new Set(sel.claves);
      if (c.has(k)) c.delete(k); else c.add(k);
      return setSel({ claves: c, foco: k, ancla: k });
    }
    // sobre algo ya elegido no se suelta el resto todavía: puede ser el principio de un arrastre de todos
    if (sel.claves.has(k)) { pendiente.current = k; return setSel((s) => ({ ...s, foco: k })); }
    elegir(k);
  };
  const clic = (k: string) => { if (pendiente.current === k) elegir(k); pendiente.current = null; };

  // ── teclado ──
  useEffect(() => {
    const f = (ev: KeyboardEvent) => {
      if (visto) return; // el visor tiene su propio teclado
      const mod = ev.ctrlKey || ev.metaKey;
      const k = ev.key.toLowerCase();
      // una tecla mantenida no repite acciones (20 copias con Ctrl D, el buscador abriéndose y cerrándose…); las flechas sí
      if (ev.repeat && !ev.key.startsWith("Arrow")) { if (mod && k === "k") ev.preventDefault(); return; }
      if (mod && k === "k") {
        ev.preventDefault();
        if (nombrar || grande) return; // encima de otro diálogo no
        if (dialogo === "buscar") return setDialogo(null);
        return buscar();
      }
      if (menu || dialogo || grande || nombrar) return;
      if ((ev.target as HTMLElement)?.closest?.("input, textarea, [role=dialog], [role=menu]")) return;
      if (mod && (k === "y" || (k === "z" && ev.shiftKey))) { ev.preventDefault(); return void rehacer(); }
      if (mod && k === "z") { ev.preventDefault(); return void deshacer(); }
      if (mod && ev.shiftKey && ev.key.toLowerCase() === "n") { ev.preventDefault(); return setNombrar({ modo: "nueva" }); }
      if (ev.altKey && ev.key === "ArrowLeft") return atras();
      if (ev.altKey && ev.key === "ArrowRight") return adelante();
      if (ev.key === "Backspace" || (ev.altKey && ev.key === "ArrowUp")) return subir();
      if (ev.key === "Escape") return elegir(null);
      if (mod && ev.key.toLowerCase() === "a") { ev.preventDefault(); return todo(); }
      const i = elementos.findIndex((e) => clave(e) === sel.foco);
      const a = i >= 0 && sel.claves.has(sel.foco!) ? elementos[i] : undefined;
      if (a && ev.key === "F2") { ev.preventDefault(); return setNombrar({ modo: "renombrar", e: a }); }
      if (elegidos.length && ev.key === "Delete") { ev.preventDefault(); return void papelera(elegidos); }
      if (elegidos.length && mod && ev.key.toLowerCase() === "d") { ev.preventDefault(); return void duplicar(elegidos); }
      if (ev.key === "Enter" && a) return abrir(a);
      if (ev.key === " " && a?.tipo === "archivo" && conImagen(a.f)) { ev.preventDefault(); return setGrande(a.f); }
      const cols = columnas(rejilla.current);
      const salto = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[ev.key];
      if (salto && elementos.length) {
        ev.preventDefault();
        const n = i < 0 ? 0 : Math.min(elementos.length - 1, Math.max(0, i + salto));
        const k = clave(elementos[n]);
        if (ev.shiftKey) { const ancla = sel.ancla ?? sel.foco ?? k; setSel({ claves: new Set(rango(ancla, k)), foco: k, ancla }); }
        else elegir(k);
        rejilla.current?.querySelector(`[data-n="${n}"]`)?.scrollIntoView({ block: "nearest" });
      }
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  });

  const cambiarOrden = (o: Orden) => { setOrden(o); localStorage.setItem("orden", o); };
  const itemsMenu = (e?: Elemento): Item[] => {
    // fuera de la carpeta principal, lo elegido se puede mandar a ella de un clic
    const aInicio = (es: Elemento[]): Item[] => (rel ? [{ id: "inicio", t: es.length > 1 ? `Mover los ${es.length} a la carpeta inicial` : "Mover a la carpeta inicial", i: <HouseArrowLeft />, f: () => void mover(es.map(refDe), "") }] : []);
    const comunes = (x: Elemento): Item[] => [
      { id: "renombrar", t: "Cambiar nombre…", tecla: "F2", i: <Pencil />, f: () => setNombrar({ modo: "renombrar", e: x }) },
      { id: "duplicar", t: "Duplicar", tecla: `${CTRL} D`, i: <Copy />, f: () => void duplicar([x]) },
      ...aInicio([x]),
    ];
    if (e && elegidos.length > 1 && sel.claves.has(clave(e))) {
      const es = elegidos;
      const rutas = es.map((x) => (x.tipo === "archivo" ? x.f.ruta : `${p.estado.carpeta}${barra}${x.c.rel}`));
      return [
        { id: "duplicar", t: `Duplicar los ${es.length}`, tecla: `${CTRL} D`, i: <Copy />, f: () => void duplicar(es) },
        ...aInicio(es),
        { id: "ruta", t: "Copiar las rutas", i: <Link2 />, f: () => copiar(rutas.join("\n"), "Rutas copiadas") },
        "-",
        { id: "papelera", t: `Mover los ${es.length} a la papelera`, tecla: "Supr", i: <Trash2 />, peligro: true, f: () => void papelera(es) },
      ];
    }
    if (e?.tipo === "archivo")
      return [
        ...(conImagen(e.f) ? [{ id: "grande", t: "Ver en grande", tecla: "Espacio", i: <Maximize2 />, f: () => setGrande(e.f) }] : []),
        { id: "abrir", t: "Abrir", tecla: "Intro", i: <Eye />, f: () => abrir(e) },
        { id: "fuera", t: "Abrir con la app del sistema", i: <ExternalLink />, f: () => void llamar("abrir", e.f.ruta).catch(fallo) },
        "-",
        ...comunes(e),
        { id: "mostrar", t: "Mostrar en el gestor de archivos", i: <FolderOpen />, f: () => void llamar("mostrar", e.f.ruta).catch(fallo) },
        { id: "ruta", t: "Copiar la ruta", i: <Link2 />, f: () => copiar(e.f.ruta, "Ruta copiada") },
        "-",
        { id: "papelera", t: "Mover a la papelera", tecla: "Supr", i: <Trash2 />, peligro: true, f: () => void papelera([e]) },
      ];
    if (e?.tipo === "carpeta")
      return [
        { id: "abrir", t: "Abrir", tecla: "Intro", i: <Folder />, f: () => ir(e.c.rel) },
        { id: "gestor", t: "Abrir en el gestor de archivos", i: <FolderOpen />, f: () => void llamar("abrir-carpeta", e.c.rel).catch(fallo) },
        "-",
        ...comunes(e),
        { id: "ruta", t: "Copiar la ruta", i: <Link2 />, f: () => copiar(`${p.estado.carpeta}${barra}${e.c.rel}`, "Ruta copiada") },
        "-",
        { id: "papelera", t: "Mover a la papelera", tecla: "Supr", i: <Trash2 />, peligro: true, f: () => void papelera([e]) },
      ];
    return [
      { id: "nueva", t: "Nueva carpeta…", tecla: `${CTRL} ⇧ N`, i: <FolderPlus />, f: () => setNombrar({ modo: "nueva" }) },
      ...(elementos.length ? [{ id: "todo", t: "Seleccionar todo", tecla: `${CTRL} A`, i: <SquareDashedMousePointer />, f: todo }] : []),
      { id: "importar", t: "Copiar esquemas aquí…", i: <FileDown />, f: () => void llamar("importar-dialogo", rel).then((r) => { if (r.hechas.length) toast(`${r.hechas.length} copiado${r.hechas.length > 1 ? "s" : ""}`, { timeout: 2000 }); return recargar(); }).catch(fallo) },
      orden === "fecha"
        ? { id: "orden", t: "Ordenar por nombre", i: <ArrowDownAZ />, f: () => cambiarOrden("nombre") }
        : { id: "orden", t: "Ordenar por fecha", i: <CalendarClock />, f: () => cambiarOrden("fecha") },
      { id: "gestor", t: "Abrir en el gestor de archivos", i: <FolderOpen />, f: () => void llamar("abrir-carpeta", rel).catch(fallo) },
      "-",
      { id: "ia", t: "Conectar con una IA…", i: <Plug />, f: () => setDialogo("conexion") },
      { id: "tema", t: "Tema de los esquemas…", i: <Palette />, f: () => setDialogo("tema") },
      { id: "modo", t: claro ? "App en modo oscuro" : "App en modo claro", i: claro ? <Moon /> : <Sun />, f: () => p.guardar({ apariencia: claro ? "oscuro" : "claro" }) },
      "-",
      { id: "bienvenida", t: "Repetir la bienvenida", i: <RotateCcw />, f: p.repetirBienvenida },
      { id: "acerca", t: "Acerca de la app", i: <Info />, f: () => setDialogo("acerca") },
    ];
  };

  // mientras un diálogo se cierra (su animación) sigue enseñando lo mismo, no lo del estado ya vacío
  const ultDialogo = useRef<Dialogo>(null), ultNombrar = useRef<Nombrar>(null);
  if (dialogo && dialogo !== "buscar") ultDialogo.current = dialogo;
  if (nombrar) ultNombrar.current = nombrar;
  const dlg = dialogo && dialogo !== "buscar" ? dialogo : ultDialogo.current;
  const nb = nombrar ?? ultNombrar.current;

  const vacio = lst !== null && elementos.length === 0;
  const migas = lst?.migas || [];

  if (visto) return <Visor f={visto} cerrar={() => { setVisto(null); elegir("f:" + visto.ruta); }} />;

  return (
    <div
      className="relative flex h-full flex-col bg-lienzo"
      onContextMenu={(ev) => {
        // los modales (buscador, nombre, tema) van en un portal y React les sube el evento hasta aquí: esos no
        if (!(ev.currentTarget as Node).contains(ev.target as Node)) return;
        ev.preventDefault(); elegir(null); setMenu({ x: ev.clientX, y: ev.clientY });
      }}
      onDragOver={(ev) => { if (!(ev.currentTarget as Node).contains(ev.target as Node)) return; if (ev.dataTransfer.types.includes("Files") && !ev.dataTransfer.types.includes(ARRASTRE)) { ev.preventDefault(); ev.dataTransfer.dropEffect = "copy"; setEncima(true); } }}
      onDragLeave={(ev) => { if (!ev.relatedTarget || !(ev.currentTarget as Node).contains(ev.relatedTarget as Node)) setEncima(false); }}
      onDrop={(ev) => { if ((ev.currentTarget as Node).contains(ev.target as Node)) soltar(ev, rel); }}
    >
      {/* barra: atrás, adelante, dónde estamos (solo dentro de una subcarpeta), la lupa y la ventana */}
      <header className={cx("arrastrable flex h-10 shrink-0 items-center gap-0.5 pl-2", esMac() && "pl-[78px]")}>
        <Button isIconOnly size="sm" variant="ghost" aria-label="Atrás (Alt ←)" isDisabled={!hist.atras.length} onPress={atras} className="size-7 min-w-7 text-gris"><ArrowLeft className="size-4" /></Button>
        <Button isIconOnly size="sm" variant="ghost" aria-label="Adelante (Alt →)" isDisabled={!hist.adelante.length} onPress={adelante} className="size-7 min-w-7 text-gris"><ArrowRight className="size-4" /></Button>
        {migas.length > 1 && (
          <Breadcrumbs className="ml-2 min-w-0" aria-label="Carpeta actual">
            {migas.map((m, i) => (
              <Breadcrumbs.Item key={m.rel || "raiz"} onPress={i < migas.length - 1 ? () => ir(m.rel) : undefined} className={cx("text-ui", i === migas.length - 1 ? "font-semibold text-tinta" : "text-gris")}>
                <span
                  className="flex items-center rounded-[4px] px-0.5"
                  onDragOver={(ev) => { if (lleva(ev) && i < migas.length - 1) { ev.preventDefault(); ev.stopPropagation(); } }}
                  onDrop={(ev) => soltar(ev, m.rel)}
                >
                  {i === 0 ? <House className="size-3.5" aria-label="Inicio" /> : m.nombre}
                </span>
              </Breadcrumbs.Item>
            ))}
          </Breadcrumbs>
        )}
        <span className="flex-1" />
        <button onClick={buscar} aria-label={`Buscar (${CTRL} K)`} title={`Buscar · ${CTRL} K`} className="no-arrastrable mr-1 grid size-8 place-items-center text-gris transition-colors hover:text-tinta">
          <Search className="size-4" />
        </button>
        <Controles className="h-full" />
      </header>

      {/* la cuadrícula */}
      <div
        ref={rejilla}
        className="relative min-h-0 flex-1 overflow-y-auto p-5 select-none"
        data-sombras
        data-flechas-propias={visto ? undefined : ""}
        onPointerDown={empezarLazo}
        aria-label="Carpetas y esquemas. Doble clic para abrir, clic derecho para más."
      >
        {error && <p className="p-6 text-cuerpo text-peligro">{error}</p>}
        {!lst && !error && <div className="grid h-full place-items-center"><Spinner /></div>}
        {vacio && (
          <div className="grid h-full place-items-center" data-fondo="1">
            <div className="max-w-[420px] text-center" data-fondo="1">
              <h1 className="font-heading text-[22px] font-semibold text-tinta">{rel ? "Carpeta vacía" : "Pide un esquema a tu IA"}</h1>
              <p className="mt-2 text-cuerpo leading-relaxed text-gris">
                {rel ? "Arrastra aquí esquemas o pide a tu IA que guarde aquí el próximo." : "Aparecerá aquí en cuanto se guarde. También puedes soltar aquí tus PDF y planos."} Clic derecho para el resto.
              </p>
            </div>
          </div>
        )}
        {!!elementos.length && (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-x-3 gap-y-4" data-fondo="1">
            {elementos.map((e, n) => {
              const k = clave(e);
              return (
                <Icono
                  key={k}
                  e={e}
                  n={n}
                  sel={sel.claves.has(k)}
                  entero={elegidos.length === 1 && sel.claves.has(k)}
                  llevado={!!moviendo?.has(k)}
                  alPulsar={(ev) => pulsar(ev, k)}
                  alClic={() => clic(k)}
                  alFoco={() => { if (!sel.claves.has(k)) elegir(k); }}
                  alAbrir={() => abrir(e)}
                  alMenu={(ev) => { ev.preventDefault(); ev.stopPropagation(); if (!sel.claves.has(k)) elegir(k); setMenu({ x: ev.clientX, y: ev.clientY, e }); }}
                  alArrastrar={(ev) => alArrastrar(ev, e)}
                  alTerminar={(ev) => acabarVuelo(ev.dataTransfer.dropEffect === "none" ? "vuelta" : "fuera")}
                  alSoltar={e.tipo === "carpeta" && !moviendo?.has(k) ? (ev) => soltar(ev, e.c.rel) : undefined}
                  acepta={lleva}
                />
              );
            })}
          </ul>
        )}
        {lazo && <div className="pointer-events-none absolute rounded-[2px] border border-tinta/40 bg-tinta/[0.06]" style={{ left: lazo.x, top: lazo.y, width: lazo.w, height: lazo.h }} />}
      </div>

      {/* archivos de fuera encima de la ventana */}
      {encima && (
        <div className="pointer-events-none absolute inset-x-3 top-[52px] bottom-3 grid place-items-center rounded-[4px] border border-dashed border-gris-claro bg-lienzo/80">
          <p className="flex items-center gap-2 text-ui text-tinta"><FileDown className="size-4" />Suelta para copiar aquí{migas.length > 1 ? ` · ${migas[migas.length - 1].nombre}` : ""}</p>
        </div>
      )}

      {vuelo && <Fantasma key={vuelo.id} v={vuelo} soltado={() => acabarVuelo("fuera")} listo={() => setVuelo(null)} />}

      {menu && <MenuContextual x={menu.x} y={menu.y} items={itemsMenu(menu.e)} cerrar={() => setMenu(null)} />}

      <Dialogo
        abierto={dialogo === "tema" || dialogo === "conexion" || dialogo === "acerca"}
        titulo={dlg === "tema" ? "Tema y modo" : dlg === "conexion" ? "Conectar con una IA" : "Acerca de"}
        ancho={dlg === "conexion" ? 600 : dlg === "tema" ? 1040 : 440}
        desnudo={dlg === "tema"}
        cerrar={() => setDialogo(null)}
      >
        {dlg === "tema" && <PanelTema ajustes={p.ajustes} guardar={p.guardar} cerrar={() => setDialogo(null)} />}
        {dlg === "conexion" && <PanelConexion estado={p.estado} refrescar={p.refrescar} />}
        {dlg === "acerca" && <PanelAcerca estado={p.estado} />}
      </Dialogo>
      <Buscador
        key={vez}
        abierto={dialogo === "buscar"}
        cerrar={() => setDialogo(null)}
        ir={(h, abrirlo) => {
          setDialogo(null);
          if (h.tipo === "carpeta") return ir(h.rel);
          ir(h.rel, "f:" + h.ruta);
          if (abrirlo) setVisto({ nombre: h.nombre, ruta: h.ruta, ext: h.ext, fecha: h.fecha, tam: 0 });
        }}
      />
      <PedirNombre
        abierto={!!nombrar}
        titulo={nb?.modo === "renombrar" ? "Cambiar nombre" : "Nueva carpeta"}
        boton={nb?.modo === "renombrar" ? "Cambiar" : "Crear"}
        inicial={nb?.modo === "renombrar" ? nombreDe(nb.e) : ""}
        marcador="Tema 3 · Motores"
        sinExtension={nb?.modo === "renombrar" && nb.e.tipo === "archivo"}
        cerrar={() => setNombrar(null)}
        aceptar={async (n) => {
          if (nombrar?.modo === "renombrar") {
            const e = nombrar.e;
            const viejo = nombreDe(e);
            const padre = e.tipo === "carpeta" ? e.c.rel.split(/[\\/]/).slice(0, -1).join(barra) : "";
            const refA = (ruta: string): Ref => (e.tipo === "carpeta" ? { tipo: "carpeta", rel: unir(padre, base(ruta)) } : { tipo: "archivo", ruta });
            let ahora = await llamar<string>("renombrar", refDe(e), n);
            await recargar();
            elegir(e.tipo === "carpeta" ? "c:" + unir(rel, base(ahora)) : "f:" + ahora);
            if (base(ahora) !== viejo)
              aviso(`Ahora se llama «${base(ahora)}»`, {
                t: "cambiar el nombre",
                deshacer: async () => void (ahora = await llamar<string>("renombrar", refA(ahora), viejo)),
                rehacer: async () => void (ahora = await llamar<string>("renombrar", refA(ahora), n)),
              });
          } else {
            let r = await llamar<string>("nueva-carpeta", rel, n);
            await recargar();
            elegir("c:" + r);
            aviso(`Carpeta «${n}» creada`, {
              t: "crear la carpeta",
              deshacer: async () => void (await llamar("papelera", [{ tipo: "carpeta", rel: r }])),
              rehacer: async () => void (r = await llamar<string>("nueva-carpeta", rel, n)),
            });
          }
        }}
      />
      <Grande f={grande} cerrar={() => setGrande(null)} />
      {actual && <span className="sr-only" aria-live="polite">{tituloDe(actual)}</span>}
    </div>
  );
}

/** Cuántas columnas tiene la cuadrícula ahora (cambia con el ancho de la ventana). */
function columnas(el: HTMLElement | null) {
  const items = el?.querySelectorAll<HTMLElement>("[data-n]");
  if (!items?.length) return 1;
  const y0 = items[0].offsetTop;
  let n = 0;
  for (const it of items) { if (it.offsetTop !== y0) break; n++; }
  return Math.max(1, n);
}

// ───────── iconos ─────────
function Icono({ e, n, sel, entero, llevado, alPulsar, alClic, alFoco, alAbrir, alMenu, alArrastrar, alTerminar, alSoltar, acepta }: {
  e: Elemento; n: number; sel: boolean; entero: boolean; llevado: boolean;
  alPulsar: (ev: React.PointerEvent) => void; alClic: () => void; alFoco: () => void; alAbrir: () => void; alMenu: (ev: React.MouseEvent) => void;
  alArrastrar: (ev: React.DragEvent<HTMLElement>) => void; alTerminar: (ev: React.DragEvent) => void;
  alSoltar?: (ev: React.DragEvent) => void; acepta: (ev: React.DragEvent) => boolean;
}) {
  const [mini, setMini] = useState<string | null>(null);
  const [destino, setDestino] = useState(false);
  const f = e.tipo === "archivo" ? e.f : null;
  useEffect(() => {
    if (f && conImagen(f)) llamar<string | null>("miniatura", f.ruta).then(setMini).catch(() => {});
  }, [f?.ruta, f?.fecha]);
  const nombre = nombreDe(e);
  const visible = tituloDe(e);
  const detalle = e.tipo === "carpeta" ? (e.c.n ? `${e.c.n} ${e.c.n === 1 ? "esquema" : "esquemas"}` : "vacía") : haceCuanto(e.f.fecha);
  return (
    <li data-n={n} data-fondo="1">
      <button
        type="button"
        draggable
        data-ficha={nombre}
        data-clave={clave(e)}
        aria-label={`${visible}${f ? `, ${f.ext.toUpperCase()}` : ", carpeta"}. ${detalle}.`}
        aria-pressed={sel}
        onPointerDown={alPulsar}
        onClick={alClic}
        onDoubleClick={alAbrir}
        onContextMenu={alMenu}
        onFocus={(ev) => ev.relatedTarget && ev.currentTarget.matches(":focus-visible") && alFoco()}
        onDragStart={alArrastrar}
        onDragEnd={alTerminar}
        onDragOver={alSoltar && ((ev) => { if (acepta(ev)) { ev.preventDefault(); ev.stopPropagation(); ev.dataTransfer.dropEffect = "copy"; setDestino(true); } })}
        onDragLeave={alSoltar && ((ev) => { if (!ev.currentTarget.contains(ev.relatedTarget as Node)) setDestino(false); })}
        onDrop={alSoltar && ((ev) => { setDestino(false); alSoltar(ev); })}
        className={cx("group flex w-full cursor-default flex-col items-center gap-1.5 rounded-[4px] p-2 outline-none transition-opacity duration-150 focus-visible:ring-2 focus-visible:ring-rojo/60", llevado && "opacity-30")}
      >
        <span className={cx("relative grid h-[112px] w-full place-items-center rounded-[4px] transition-colors", destino ? "bg-raya ring-1 ring-tinta ring-inset" : sel ? "bg-raya/70" : "group-hover:bg-raya/40")}>
          {e.tipo === "carpeta" ? (
            <img src={iconoDe(e.c.nombre)} alt="" draggable={false} className={cx("h-[104px] w-[104px] object-contain transition-transform", !e.c.n && "opacity-60", destino && "scale-105")} />
          ) : (
            <span className="relative flex h-[100px] w-[132px] items-center justify-center">
              {/* la píldora va pegada a la esquina de la hoja, sea apaisada o vertical: la caja se ajusta a la imagen */}
              <span className="relative inline-flex">
                {mini ? (
                  <img src={mini} alt="" draggable={false} className="block max-h-[100px] max-w-[132px] rounded-[3px] bg-white object-contain shadow-hoja ring-1 ring-black/5" />
                ) : (
                  <span className="relative block h-[100px] w-[76px] overflow-hidden rounded-[3px] bg-white shadow-hoja ring-1 ring-black/5"><Boceto ext={e.f.ext} /></span>
                )}
                <span className="absolute bottom-1 left-1 rounded-[3px] bg-[#0a0a0a] px-1 py-px text-[9px] leading-[12px] font-semibold tracking-wider text-white">{e.f.ext.toUpperCase()}</span>
              </span>
            </span>
          )}
        </span>
        <span className={cx("max-w-full px-1.5 text-center text-meta leading-snug break-words text-tinta", entero ? "relative z-10 font-medium" : cx("line-clamp-2", sel && "font-medium"))}>{visible}</span>
        <span className="-mt-1 text-mini text-gris-claro">{detalle}</span>
      </button>
    </li>
  );
}

// ───────── el fantasma del arrastre ─────────
const FANT_W = 92, FANT_H = 70;
const MUELLE = { stiffness: 900, damping: 55, mass: 0.5 };

/** Lo que se arrastra, pintado por la app: hasta tres miniaturas en pila y cuántas son. Sigue al cursor con un muelle
 *  corto, se esconde al salir de la ventana (fuera solo se ve el cursor del sistema) y, al soltar en una carpeta,
 *  entra en ella encogiéndose; si se cancela, vuelve a su sitio. */
function Fantasma({ v, soltado, listo }: { v: Vuelo; soltado: () => void; listo: () => void }) {
  const x = useSpring(v.x0, MUELLE), y = useSpring(v.y0, MUELLE);
  const [fuera, setFuera] = useState(false);
  useEffect(() => {
    let t = 0;
    const t0 = performance.now();
    const sobre = (ev: DragEvent) => { clearTimeout(t); setFuera(false); x.set(ev.clientX - v.ox); y.set(ev.clientY - v.oy); };
    const sale = (ev: DragEvent) => { if (!ev.relatedTarget) { clearTimeout(t); t = window.setTimeout(() => setFuera(true), 60); } };
    // si el icono de origen ya no está (se movió), «dragend» no llega: el primer movimiento tras soltar lo cierra
    const suelto = () => { if (performance.now() - t0 > 250) soltado(); };
    window.addEventListener("dragover", sobre, true);
    window.addEventListener("dragleave", sale, true);
    window.addEventListener("pointermove", suelto, true);
    return () => {
      clearTimeout(t);
      window.removeEventListener("dragover", sobre, true);
      window.removeEventListener("dragleave", sale, true);
      window.removeEventListener("pointermove", suelto, true);
    };
  }, []);
  const f = v.final;
  useEffect(() => {
    if (!f) return;
    if (f.tipo === "dentro") { x.set(f.x - FANT_W / 2); y.set(f.y - FANT_H / 2); }
    if (f.tipo === "vuelta") { x.set(f.x); y.set(f.y); }
    const t = setTimeout(listo, f.tipo === "fuera" ? 120 : 260);
    return () => clearTimeout(t);
  }, [f]);
  const n = v.es.length;
  return (
    <motion.div
      aria-hidden
      className="pointer-events-none fixed top-0 left-0 z-[60]"
      style={{ x, y, width: FANT_W, height: FANT_H }}
      initial={{ scale: 1.15, opacity: 0 }}
      animate={
        f?.tipo === "dentro" ? { scale: 0.25, opacity: 0, transition: { duration: 0.24, ease: [0.4, 0, 1, 1] } }
        : f ? { scale: 1, opacity: 0, transition: { duration: f.tipo === "fuera" ? 0.1 : 0.24 } }
        : { scale: 1, opacity: fuera ? 0 : 1, transition: { duration: 0.14 } }
      }
    >
      {v.es.slice(0, 3).map((e, i) => (
        <span
          key={clave(e)}
          className="absolute inset-0 grid place-items-center"
          style={{ zIndex: 3 - i, transform: i ? `translate(${i * 5}px, ${-i * 4}px) rotate(${i % 2 ? 4 : -3}deg)` : undefined }}
        >
          {e.tipo === "carpeta" ? (
            <img src={v.imgs[i] || iconoDe(e.c.nombre)} alt="" className="h-full w-auto object-contain drop-shadow-[0_6px_14px_rgba(0,0,0,0.35)]" />
          ) : v.imgs[i] ? (
            <img src={v.imgs[i]} alt="" className="max-h-full max-w-full rounded-[3px] bg-white object-contain shadow-[0_8px_22px_rgba(0,0,0,0.32)] ring-1 ring-black/10" />
          ) : (
            <span className="relative h-full w-[54px] overflow-hidden rounded-[3px] bg-white shadow-[0_8px_22px_rgba(0,0,0,0.32)] ring-1 ring-black/10"><Boceto ext={e.f.ext} /></span>
          )}
        </span>
      ))}
      {n > 1 && (
        <span className="absolute -top-2 -right-2 z-10 grid h-5 min-w-5 place-items-center rounded-full bg-tinta px-1.5 text-[11px] font-semibold text-lienzo ring-2 ring-lienzo">{n}</span>
      )}
    </motion.div>
  );
}

/** Para lo que no tiene miniatura (Markdown, o PDF sin pdftoppm): renglones de una hoja. */
function Boceto({ ext }: { ext: string }) {
  const raya = (w: string, k: number) => <i key={k} className="block h-[2px] bg-[#e3e6eb]" style={{ width: w }} />;
  return (
    <span className="absolute inset-0 flex flex-col gap-[4px] p-2 pt-2.5" aria-hidden>
      {raya("60%", 0)}
      <span className="h-1" />
      {["94%", "86%", "90%", "70%", "92%", "84%", "60%"].map(raya)}
      {ext !== "md" && <span className="mt-1 h-5 bg-[#f1f2f4]" />}
    </span>
  );
}

// ───────── buscador (Ctrl K) ─────────
function Buscador({ abierto, cerrar, ir }: { abierto: boolean; cerrar: () => void; ir: (h: Hallazgo, abrir: boolean) => void }) {
  const [texto, setTexto] = useState("");
  const [res, setRes] = useState<Hallazgo[] | null>(null);
  const [de, setDe] = useState<string | null>(null); // el texto que dio «res»
  const [i, setI] = useState(0);
  const lista = useRef<HTMLUListElement>(null);
  useEffect(() => { if (abierto) { setTexto(""); setRes(null); setDe(""); setI(0); } }, [abierto]);
  // al abrir solo está la barra; los resultados salen al escribir
  useEffect(() => {
    if (!abierto) return;
    if (!texto.trim()) { setRes(null); setDe(texto); return; }
    let vivo = true;
    const t = setTimeout(() => void llamar<Hallazgo[]>("buscar", texto).then((r) => { if (vivo) { setRes(r); setDe(texto); setI(0); } }).catch(() => vivo && setRes([])), 110);
    return () => { vivo = false; clearTimeout(t); };
  }, [texto, abierto]);
  useEffect(() => lista.current?.querySelector(`[data-i="${i}"]`)?.scrollIntoView({ block: "nearest" }), [i]);
  const tecla = (ev: React.KeyboardEvent) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      // si se pulsa Intro antes de que llegue la búsqueda de lo escrito, se busca ya y se va al primero
      if (!texto.trim()) return;
      if (de === texto) { if (res?.length) ir(res[i], ev.shiftKey); }
      else { const abrir = ev.shiftKey; void llamar<Hallazgo[]>("buscar", texto).then((r) => r[0] && ir(r[0], abrir)).catch(() => {}); }
      return;
    }
    if (!res?.length) return;
    if (ev.key === "ArrowDown") { ev.preventDefault(); setI((x) => Math.min(res.length - 1, x + 1)); }
    if (ev.key === "ArrowUp") { ev.preventDefault(); setI((x) => Math.max(0, x - 1)); }
  };
  return (
    <Modal.Backdrop isOpen={abierto} onOpenChange={(o) => !o && cerrar()}>
      <Modal.Container placement="top" className="pt-[12vh]">
        <Modal.Dialog aria-label="Buscar" className="w-[600px] max-w-[calc(100vw-48px)] gap-0 overflow-hidden rounded-[4px] p-0">
          <div className={cx("flex items-center gap-3 px-4", res && "border-b border-raya")}>
            <Search className="size-4 shrink-0 text-gris" />
            <input
              autoFocus
              value={texto}
              onChange={(ev) => setTexto(ev.target.value)}
              onKeyDown={tecla}
              placeholder="Buscar esquemas y carpetas"
              aria-label="Buscar esquemas y carpetas"
              className="h-12 min-w-0 flex-1 bg-transparent text-[15px] text-tinta outline-none placeholder:text-gris-claro"
            />
          </div>
          {res && (
          <ul ref={lista} role="listbox" aria-label="Resultados" className="max-h-[min(420px,55vh)] overflow-y-auto p-1.5" data-sombras>
            {res.map((h, k) => (
              <li
                key={h.ruta}
                data-i={k}
                role="option"
                aria-selected={k === i}
                onMouseMove={() => setI(k)}
                onClick={(ev) => ir(h, ev.shiftKey)}
                className={cx("flex cursor-default items-center gap-3 rounded-[4px] px-2.5 py-2", k === i && "bg-raya")}
              >
                {h.tipo === "carpeta" ? (
                  <img src={iconoDe(h.nombre)} alt="" className="size-7 object-contain" draggable={false} />
                ) : (
                  <span className="grid h-7 w-7 place-items-center rounded-[4px] bg-[#0a0a0a] text-[8.5px] font-semibold tracking-wider text-white ring-1 ring-raya">{h.ext.toUpperCase()}</span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-ui text-tinta">{titulo(h.nombre, h.tipo === "archivo")}</span>
                  <span className="block truncate text-mini text-gris-claro">{h.tipo === "carpeta" ? (h.rel.split(/[\\/]/).slice(0, -1).join(" › ") || "Carpeta") : h.rel ? h.rel.split(/[\\/]/).join(" › ") : "Inicio"}</span>
                </span>
              </li>
            ))}
            {!res.length && <li className="px-3 py-3 text-meta text-gris">Nada se llama «{texto}».</li>}
          </ul>
          )}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

// ───────── diálogos ─────────
/** Con «desnudo», sin cabecera ni márgenes: el contenido pone su propio título y su botón de cerrar (Tema y modo). */
function Dialogo({ abierto, titulo, ancho, desnudo, cerrar, children }: {
  abierto: boolean; titulo: string; ancho: number; desnudo?: boolean; cerrar: () => void; children: ReactNode;
}) {
  return (
    <Modal.Backdrop isOpen={abierto} onOpenChange={(o) => !o && cerrar()}>
      <Modal.Container placement="center" scroll={desnudo ? "outside" : "inside"}>
        {desnudo ? (
          <Modal.Dialog
            aria-label={titulo}
            className="plano-negro overflow-hidden rounded-[4px] p-0 ring-1 ring-raya"
            style={{ width: ancho, maxWidth: "calc(100vw - 80px)", height: "min(660px, calc(100vh - 80px))" }}
          >
            {children}
          </Modal.Dialog>
        ) : (
        <Modal.Dialog aria-label={titulo} className="rounded-[4px] !border-0 !shadow-[0_18px_50px_rgba(0,0,0,0.35)] !outline-none" style={{ width: ancho, maxWidth: "calc(100vw - 48px)" }}>
          <Modal.CloseTrigger />
          <Modal.Header><Modal.Heading className="text-ui font-semibold text-tinta">{titulo}</Modal.Heading></Modal.Header>
          <Modal.Body data-sombras>{children}</Modal.Body>
        </Modal.Dialog>
        )}
      </Modal.Container>
    </Modal.Backdrop>
  );
}

/** Pide un nombre: carpeta nueva o cambiar el de algo. Con un esquema, se selecciona el nombre sin la extensión. */
function PedirNombre({ abierto, titulo, boton, inicial, marcador, sinExtension, cerrar, aceptar }: {
  abierto: boolean; titulo: string; boton: string; inicial: string; marcador: string; sinExtension?: boolean;
  cerrar: () => void; aceptar: (n: string) => Promise<void>;
}) {
  const [nombre, setNombre] = useState("");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (abierto) { setNombre(inicial); setError(null); } }, [abierto, inicial]);
  const hecho = async () => {
    try {
      await aceptar(nombre);
      cerrar();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <Modal.Backdrop isOpen={abierto} onOpenChange={(o) => !o && cerrar()}>
      <Modal.Container placement="center">
        <Modal.Dialog aria-label={titulo} className="w-[400px] rounded-[4px]">
          <Modal.Header><Modal.Heading className="text-ui font-semibold text-tinta">{titulo}</Modal.Heading></Modal.Header>
          <Modal.Body>
            <form onSubmit={(ev) => { ev.preventDefault(); void hecho(); }}>
              <TextField isInvalid={!!error} value={nombre} onChange={(v) => { setNombre(v); setError(null); }} autoFocus>
                <Label className="text-meta text-gris">Nombre</Label>
                <Input
                  placeholder={marcador}
                  className="mt-1 rounded-[4px] bg-lienzo shadow-none ring-1 ring-raya ring-inset focus:ring-tinta data-[focus-visible=true]:ring-tinta"
                  onFocus={(ev) => {
                    const el = ev.currentTarget;
                    const punto = sinExtension ? el.value.lastIndexOf(".") : -1;
                    requestAnimationFrame(() => el.setSelectionRange(0, punto > 0 ? punto : el.value.length));
                  }}
                />
              </TextField>
              {error && <p className="mt-1.5 text-meta text-peligro">{error}</p>}
            </form>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="ghost" size="sm" onPress={cerrar}>Cancelar</Button>
            <Button size="sm" isDisabled={!nombre.trim() || nombre === inicial} onPress={() => void hecho()}>{boton}</Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

/** Vista en grande (Espacio o «Ver en grande»). */
function Grande({ f, cerrar }: { f: Archivo | null; cerrar: () => void }) {
  const [src, setSrc] = useState<string | null>(null); // null = cargando, "" = sin vista previa
  const ult = useRef<Archivo | null>(null);
  if (f) ult.current = f;
  const g = f ?? ult.current; // al cerrarse sigue enseñando la misma imagen
  useEffect(() => {
    if (!f) return;
    let vivo = true;
    setSrc(null);
    llamar<string | null>("miniatura", f.ruta, 130).then((r) => vivo && setSrc(r || "")).catch(() => vivo && setSrc(""));
    return () => { vivo = false; };
  }, [f?.ruta]);
  return (
    <Modal.Backdrop isOpen={!!f} onOpenChange={(o) => !o && cerrar()}>
      <Modal.Container placement="center" size="cover">
        <Modal.Dialog aria-label={g ? `Vista de ${g.nombre}` : "Vista"} className="grid place-items-center bg-transparent p-0 shadow-none" onClick={cerrar}>
          {src ? <img src={src} alt={g?.nombre} className="max-h-[calc(100vh-80px)] max-w-full bg-white shadow-flota" />
            : src === "" ? <p className="text-ui text-gris">Sin vista previa. Ábrelo con doble clic.</p>
            : <Spinner />}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
