// «Tema y modo». La hoja de muestra ocupa todo el lienzo y el inspector flota a la derecha, con la rueda de modos arriba.
// Al cambiar un ajuste, la cámara se acerca a lo que cambia (el cajetín, el marco, la lámpara, los cables, las notas),
// la hoja nueva entra con una cortinilla y la cámara vuelve a la hoja entera. Rueda del ratón, arrastrar y doble clic
// mueven la cámara a mano; entonces se queda donde la dejes hasta el siguiente cambio.
import { animate, AnimatePresence, motion, useMotionValue, useReducedMotion, useTransform, type MotionValue } from "motion/react";
import { ChevronDown, CircleHelp, Scan, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import conmutada from "../../../ejemplos/conmutada-funcional.json";
import { llamar, type Ajustes, type Tema } from "./api";
import { cx } from "./comunes";

type Op = { v: string; t: string; i?: ReactNode };
type Zona = "notas" | "cajetin" | "marco" | "lampara" | "cables";
type Caja = { x: number; y: number; w: number; h: number }; // en fracciones de la hoja (0–1)
type Cambio = { n: number; zona: Zona | null; que: string; valor: string };

const limitar = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const MUELLE = { type: "spring", bounce: 0, duration: 0.8 } as const;
const ANCHO_INSPECTOR = 272;
const HUECO = ANCHO_INSPECTOR + 24; // lo que tapa el inspector: la hoja se centra en el resto

const NOTAS_MUESTRA = [
  { ref: "S1", titulo: "Conmutador 1", texto: "Envía la fase por uno de los dos hilos de retorno." },
  { ref: "S2", titulo: "Conmutador 2", texto: "Elige el hilo: si coincide con S1, la lámpara se enciende." },
  { ref: "E1", titulo: "Lámpara", texto: "Cierra el circuito al neutro." },
];

// ───────── iconos de las opciones (16 px, trazo fino, como el resto de la app) ─────────
const ico = (d: ReactNode) => (
  <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.25} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);
const hoja = (d?: ReactNode) => ico(<><rect x="1.5" y="3.5" width="13" height="9" rx="0.5" />{d}</>);

const MODOS: Op[] = [
  { v: "normal", t: "Normal" },
  { v: "explicativo", t: "Explicativo" },
  { v: "minimalista", t: "Minimalista" },
  { v: "blueprint", t: "Blueprint" },
];
const TRAZOS: Op[] = [
  { v: "limpio", t: "Limpio", i: ico(<path d="M2.5 8h11" />) },
  { v: "mano", t: "A mano", i: ico(<path d="M2.5 8.8c1.4-2 2.6-2.1 3.9-.3s2.7 1.9 3.9.1 2-1.6 3.2-.2" />) },
];
const CABLES: Op[] = [
  { v: "uno", t: "Un color", i: ico(<path d="M2.5 5h11M2.5 8h11M2.5 11h11" />) },
  {
    v: "conductores",
    t: "Por conductor",
    i: ico(<g strokeWidth={1.6}><path d="M2.5 5h11" stroke="#a5683f" /><path d="M2.5 8h11" stroke="#3d82e0" /><path d="M2.5 11h11" stroke="#a9bf2e" /></g>),
  },
];
const GROSORES: Op[] = [
  { v: "fino", t: "Fino", i: ico(<path d="M3 8h10" strokeWidth={0.8} />) },
  { v: "normal", t: "Normal", i: ico(<path d="M3 8h10" strokeWidth={1.6} />) },
  { v: "grueso", t: "Grueso", i: ico(<path d="M3 8h10" strokeWidth={2.8} />) },
];
const FORMATOS: Op[] = [
  { v: "A4", t: "A4", i: <span className="text-tecla tracking-wide">A4</span> },
  { v: "A3", t: "A3", i: <span className="text-tecla tracking-wide">A3</span> },
];
const ORIENTACIONES: Op[] = [
  { v: "horizontal", t: "Horizontal", i: ico(<rect x="2" y="4.5" width="12" height="7" rx="0.5" />) },
  { v: "vertical", t: "Vertical", i: ico(<rect x="4.5" y="2" width="7" height="12" rx="0.5" />) },
];
const CAJETINES: Op[] = [
  { v: "completo", t: "Completo", i: hoja(<path d="M1.5 9h6v3.5M4 9v3.5" />) },
  { v: "minimo", t: "Mínimo", i: hoja(<path d="M1.5 10.5h3.5v2" />) },
  { v: "sin", t: "Sin cajetín", i: hoja() },
];
const MARCOS: Op[] = [
  { v: "no", t: "Sin marco", i: hoja() },
  { v: "si", t: "Marco con coordenadas", i: hoja(<><rect x="3" y="5" width="10" height="6" /><path d="M6.3 3.5V5M9.7 3.5V5M1.5 8H3" /></>) },
];
const nombreTema = (n: string) => (n === "lapiz" ? "Lápiz" : n.charAt(0).toUpperCase() + n.slice(1));
const nombreDe = (ops: Op[], v: string) => ops.find((o) => o.v === v)?.t ?? v;

/** Mueve la elección con las flechas dentro de un grupo de radios (una sola parada de tabulación por grupo). */
function flechas(ev: React.KeyboardEvent<HTMLElement>, valores: string[], valor: string, alCambiar: (v: string) => void) {
  const paso = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key];
  if (!paso) return;
  ev.preventDefault();
  const i = (Math.max(0, valores.indexOf(valor)) + paso + valores.length) % valores.length;
  alCambiar(valores[i]);
  const grupo = ev.currentTarget;
  requestAnimationFrame(() => grupo.querySelector<HTMLElement>(`[data-v="${CSS.escape(valores[i])}"]`)?.focus());
}

// ───────── el panel ─────────
export function PanelTema({ ajustes, guardar, cerrar }: { ajustes: Ajustes; guardar: (a: Partial<Ajustes>) => Promise<void>; cerrar: () => void }) {
  const [temas, setTemas] = useState<Tema[]>([]);
  const [svg, setSvg] = useState({ svg: "", n: 0 });
  const ultimoCambio = useRef(0);
  const [cambio, setCambio] = useState<Cambio | null>(null);
  const v = (k: string, def: string) => (typeof ajustes[k] === "string" && ajustes[k] ? (ajustes[k] as string) : def);
  const modo = v("modo", "normal");
  const tema = v("tema", "tinta");
  const colores = v("colores", "uno");
  const trazo = v("trazo", "limpio");
  const grosor = v("grosor", "normal");
  const h = (ajustes.hoja && typeof ajustes.hoja === "object" ? ajustes.hoja : {}) as { formato?: string; orientacion?: string };
  const formato = h.formato || "A4";
  const orientacion = h.orientacion || "horizontal";
  const cajetin = v("estiloCajetin", "completo");
  const marco = ajustes.marco === false ? "no" : "si"; // por defecto la hoja lleva el marco con coordenadas
  const clave = JSON.stringify([modo, tema, colores, trazo, grosor, formato, orientacion, cajetin, marco]);
  // «hoja» se guarda entera: si se tocan Tamaño y Orientación seguidos, el segundo parte de lo que pidió el primero
  const hojaPedida = useRef({ formato, orientacion });
  useEffect(() => { hojaPedida.current = { formato, orientacion }; }, [formato, orientacion]);
  const ponerHoja = (que: string, nombre: string, cambio: Partial<{ formato: string; orientacion: string }>) => {
    hojaPedida.current = { ...hojaPedida.current, ...cambio };
    poner(que, nombre, null, { hoja: { ...hojaPedida.current } });
  };
  useEffect(() => void llamar<Tema[]>("temas").then(setTemas).catch(() => {}), []);
  useEffect(() => {
    let vivo = true;
    const t = setTimeout(() => {
      const n = ultimoCambio.current;
      // el modo va explícito: con «normal» los ajustes no lo ponen (no quitan notas de la IA) y aquí sí hay que quitarlas
      llamar<{ svg: string }>("muestra", { ...conmutada, tipo: "multifilar", modo, notas: NOTAS_MUESTRA, aviso: undefined })
        .then((r) => vivo && setSvg({ svg: r.svg, n }))
        .catch(() => {});
    }, 60);
    return () => { vivo = false; clearTimeout(t); };
  }, [clave]);
  const azul = modo === "blueprint";

  /** Guarda un ajuste y le dice a la muestra qué enseñar de cerca. */
  const poner = (que: string, valor: string, zona: Zona | null, a: Partial<Ajustes>) => {
    const n = ++ultimoCambio.current;
    setCambio({ n, zona, que, valor });
    void guardar(a);
  };

  return (
    <div className="relative h-full w-full">
      <Muestra svg={svg.svg} deCambio={svg.n} cambio={cambio} />

      <aside className="absolute top-3 right-3 bottom-3 flex flex-col overflow-hidden rounded-[4px] bg-panel/85 shadow-flota ring-1 ring-raya backdrop-blur-md" style={{ width: ANCHO_INSPECTOR }}>
        <header className="relative flex h-10 shrink-0 items-center gap-1 pr-1.5 pl-3">
          <h2 className="font-heading text-ui font-medium tracking-[0.01em] text-tinta">Tema y modo</h2>
          <Ayuda />
          <button onClick={cerrar} aria-label="Cerrar" className="ml-auto grid size-7 place-items-center rounded-[3px] text-gris-claro outline-none transition-colors hover:text-tinta focus-visible:text-tinta">
            <X className="size-3.5" strokeWidth={1.5} />
          </button>
        </header>

        <RuedaModos
          valor={modo}
          alCambiar={(x) => poner("Modo", nombreDe(MODOS, x), x === "blueprint" || azul ? null : "notas", { modo: x })}
        />

        <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto pb-1" data-sombras>
          <Seccion titulo="Dibujo">
            <Fila titulo="Tema" valor={azul ? "Cianotipo" : undefined} aviso={azul ? "Blueprint usa siempre el cianotipo" : undefined}>
              {(ver) => (
                <div
                  role="radiogroup"
                  aria-label="Tema"
                  aria-disabled={azul || undefined}
                  onKeyDown={(ev) => !azul && flechas(ev, temas.map((t) => t.nombre), tema, (x) => poner("Tema", nombreTema(x), null, { tema: x }))}
                  onPointerLeave={() => ver(null)}
                  className={cx("flex items-center gap-2 pr-0.5", azul && "pointer-events-none opacity-35")}
                >
                  {temas.map((t) => {
                    const si = !azul && tema === t.nombre;
                    return (
                      <button
                        key={t.nombre}
                        data-v={t.nombre}
                        role="radio"
                        aria-checked={si}
                        aria-label={nombreTema(t.nombre)}
                        disabled={azul}
                        tabIndex={!azul && (tema === t.nombre || (!temas.some((x) => x.nombre === tema) && t === temas[0])) ? 0 : -1}
                        onClick={() => !si && poner("Tema", nombreTema(t.nombre), null, { tema: t.nombre })}
                        onPointerEnter={() => ver(nombreTema(t.nombre))}
                        onFocus={() => ver(nombreTema(t.nombre))}
                        onBlur={() => ver(null)}
                        className={cx(
                          "grid size-4 place-items-center rounded-full outline-none ring-offset-2 ring-offset-panel transition-shadow",
                          si ? "ring-[1.5px] ring-tinta" : "ring-1 ring-gris-claro/50 hover:ring-gris focus-visible:ring-gris",
                        )}
                        style={{ background: t.papel }}
                      >
                        <span className="size-1.5 rounded-full" style={{ background: t.tinta }} />
                      </button>
                    );
                  })}
                </div>
              )}
            </Fila>
            <Fila titulo="Trazo">
              {(ver) => <Iconos etiqueta="Trazo" valor={trazo} opciones={TRAZOS} ver={ver} alCambiar={(x) => poner("Trazo", nombreDe(TRAZOS, x), "lampara", { trazo: x })} />}
            </Fila>
            <Fila titulo="Cables">
              {(ver) => <Iconos etiqueta="Cables" valor={colores} opciones={CABLES} ver={ver} alCambiar={(x) => poner("Cables", nombreDe(CABLES, x), "cables", { colores: x })} />}
            </Fila>
            <Fila titulo="Grosor">
              {(ver) => <Iconos etiqueta="Grosor de línea" valor={grosor} opciones={GROSORES} ver={ver} alCambiar={(x) => poner("Grosor", nombreDe(GROSORES, x), "lampara", { grosor: x })} />}
            </Fila>
          </Seccion>

          <Seccion titulo="Hoja">
            <Fila titulo="Tamaño">
              {(ver) => <Iconos etiqueta="Tamaño de hoja" valor={formato} opciones={FORMATOS} ver={ver} alCambiar={(x) => ponerHoja("Tamaño", x, { formato: x })} />}
            </Fila>
            <Fila titulo="Orientación">
              {(ver) => <Iconos etiqueta="Orientación" valor={orientacion} opciones={ORIENTACIONES} ver={ver} alCambiar={(x) => ponerHoja("Orientación", nombreDe(ORIENTACIONES, x), { orientacion: x })} />}
            </Fila>
            <Fila titulo="Cajetín">
              {(ver) => <Iconos etiqueta="Cajetín" valor={cajetin} opciones={CAJETINES} ver={ver} alCambiar={(x) => poner("Cajetín", nombreDe(CAJETINES, x), "cajetin", { estiloCajetin: x })} />}
            </Fila>
            <Fila titulo="Marco">
              {(ver) => <Iconos etiqueta="Marco con coordenadas" valor={marco} opciones={MARCOS} ver={ver} alCambiar={(x) => poner("Marco", nombreDe(MARCOS, x), "marco", { marco: x === "si" })} />}
            </Fila>
          </Seccion>
        </div>
      </aside>
    </div>
  );
}

/** El «?» junto al título: lo que antes era la nota de abajo, ahora al pasar por encima. */
function Ayuda() {
  const [ver, setVer] = useState(false);
  return (
    <>
      <button
        aria-label="Ayuda"
        aria-describedby={ver ? "tema-ayuda" : undefined}
        onPointerEnter={() => setVer(true)}
        onPointerLeave={() => setVer(false)}
        onFocus={() => setVer(true)}
        onBlur={() => setVer(false)}
        className="grid size-6 place-items-center rounded-full text-gris-claro outline-none transition-colors hover:text-tinta focus-visible:text-tinta"
      >
        <CircleHelp className="size-3.5" strokeWidth={1.5} />
      </button>
      <AnimatePresence>
        {ver && (
          <motion.p
            id="tema-ayuda"
            role="tooltip"
            initial={{ opacity: 0, y: -3 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.08 } }}
            transition={{ duration: 0.14 }}
            className="flota absolute top-9 right-3 left-3 z-20 px-2.5 py-2 text-mini leading-snug text-gris"
          >
            Por defecto para los esquemas nuevos. En el chat puedes pedir otra cosa.
          </motion.p>
        )}
      </AnimatePresence>
    </>
  );
}

/** Sección plegable del inspector, con su flecha, como los grupos de un editor de nodos. */
function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  const [abierta, setAbierta] = useState(true);
  return (
    <section className="border-t border-raya px-3 pt-1 pb-1.5">
      <button
        onClick={() => setAbierta((a) => !a)}
        aria-expanded={abierta}
        className="flex h-7 w-full items-center gap-1 text-tecla font-medium tracking-[0.08em] text-gris-claro uppercase outline-none transition-colors hover:text-gris focus-visible:text-tinta"
      >
        <ChevronDown className={cx("size-3 transition-transform duration-150", !abierta && "-rotate-90")} strokeWidth={1.75} />
        {titulo}
      </button>
      <AnimatePresence initial={false}>
        {abierta && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.25, 1, 0.5, 1] }}
            className="-mx-1.5 overflow-hidden px-1.5"
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

/** Una fila: el nombre a la izquierda y el control a la derecha. Al pasar por una opción, el nombre dice cuál es. */
function Fila({ titulo, valor, aviso, children }: {
  titulo: string; valor?: string; aviso?: string; children: (ver: (t: string | null) => void) => ReactNode;
}) {
  const [encima, setEncima] = useState<string | null>(null);
  const texto = encima ?? valor ?? titulo;
  return (
    <div className="flex h-8 items-center justify-between gap-3" title={aviso}>
      <span className={cx("min-w-0 truncate text-meta transition-colors", encima ? "text-tinta" : "text-gris")}>{texto}</span>
      {children(setEncima)}
    </div>
  );
}

/** Grupo de opciones con icono. La elegida lleva fondo y borde finos; pasar por encima solo aclara el icono. */
function Iconos({ etiqueta, valor, opciones, alCambiar, ver }: {
  etiqueta: string; valor: string; opciones: Op[]; alCambiar: (v: string) => void; ver: (t: string | null) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={etiqueta}
      onKeyDown={(ev) => flechas(ev, opciones.map((o) => o.v), valor, alCambiar)}
      onPointerLeave={() => ver(null)}
      className="flex shrink-0 gap-px rounded-[4px] p-[2px] ring-1 ring-raya"
    >
      {opciones.map((o) => {
        const si = valor === o.v;
        return (
          <button
            key={o.v}
            data-v={o.v}
            role="radio"
            aria-checked={si}
            aria-label={o.t}
            tabIndex={si ? 0 : -1}
            onClick={() => !si && alCambiar(o.v)}
            onPointerEnter={() => ver(o.t)}
            onFocus={() => ver(o.t)}
            onBlur={() => ver(null)}
            className={cx(
              "grid h-[22px] min-w-[30px] place-items-center rounded-[3px] px-1.5 outline-none transition-colors",
              si ? "bg-raya text-tinta ring-1 ring-gris-claro/35" : "text-gris-claro hover:text-tinta focus-visible:text-tinta",
            )}
          >
            {o.i ?? o.t}
          </button>
        );
      })}
    </div>
  );
}

// ───────── la rueda de modos ─────────
// Los modos van sobre un arco con marcas, como un dial: el del centro es el elegido y los demás se apagan al alejarse.
// Se gira con la rueda del ratón, arrastrando, con las flechas o con un clic en un modo. Se guarda al parar.
const PASO = 20; // grados entre modos
const RADIO = 150;
const ALTO = 150;
const X0 = 22; // dónde toca el arco el borde izquierdo
const MARCAS = Array.from({ length: Math.round((PASO * (MODOS.length - 1) + 100) / 4) + 1 }, (_, i) => 40 - i * 4);

function RuedaModos({ valor, alCambiar }: { valor: string; alCambiar: (v: string) => void }) {
  const ultimo = Math.max(0, MODOS.findIndex((m) => m.v === valor));
  const pos = useMotionValue(ultimo);
  const giro = useTransform(pos, (p) => p * PASO);
  const [actual, setActual] = useState(ultimo);
  const objetivo = useRef(ultimo);
  const moviendo = useRef(false);
  const caja = useRef<HTMLDivElement>(null);
  const tiempos = useRef<{ parar?: number; guardar?: number }>({});
  const pendiente = useRef<(() => void) | null>(null); // el guardado que espera a que la rueda pare
  const enviado = useRef<{ n: number; t: number } | null>(null); // lo último que mandó la rueda y aún no ha vuelto
  const arrastrado = useRef(false);
  const props = useRef({ valor, alCambiar });
  props.current = { valor, alCambiar };
  const quieto = useReducedMotion();

  const ir = (i: number, rapido = false) => {
    const n = limitar(Math.round(i), 0, MODOS.length - 1);
    objetivo.current = n;
    setActual(n);
    animate(pos, n, quieto ? { duration: 0 } : { type: "spring", stiffness: 300, damping: 32 });
    clearTimeout(tiempos.current.guardar);
    pendiente.current = () => guardar(n);
    tiempos.current.guardar = window.setTimeout(() => pendiente.current?.(), rapido ? 0 : 260);
  };
  const guardar = (n: number) => {
    pendiente.current = null;
    moviendo.current = false;
    if (MODOS[n].v === props.current.valor) return;
    enviado.current = { n, t: performance.now() };
    props.current.alCambiar(MODOS[n].v);
  };
  const empujar = (sig: number) => {
    clearTimeout(tiempos.current.guardar); // sigue girando: lo de antes ya no se guarda
    pendiente.current = null;
    moviendo.current = true;
    objetivo.current = limitar(sig, -0.35, MODOS.length - 0.65);
    setActual(limitar(Math.round(objetivo.current), 0, MODOS.length - 1));
    animate(pos, objetivo.current, quieto ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 42 });
  };

  // si el modo cambia por otro lado (otra ventana, deshacer), la rueda va sola; lo que vuelve de un guardado
  // intermedio (se siguió girando) no la mueve
  useEffect(() => {
    const e = enviado.current;
    if (e && performance.now() - e.t < 3000) {
      if (ultimo === e.n) enviado.current = null;
      return;
    }
    enviado.current = null;
    if (moviendo.current || pendiente.current || objetivo.current === ultimo) return;
    objetivo.current = ultimo;
    setActual(ultimo);
    animate(pos, ultimo, MUELLE);
  }, [ultimo, pos]);

  useEffect(() => {
    const el = caja.current!;
    const rueda = (ev: WheelEvent) => {
      ev.preventDefault();
      const d = ev.deltaMode === 1 ? ev.deltaY * 33 : ev.deltaY;
      // ratón con muescas: un modo por muesca; panel táctil: continuo y se encaja al parar
      if (Math.abs(d) >= 50) empujar(Math.round(objetivo.current) + Math.sign(d));
      else empujar(objetivo.current + d / 70);
      clearTimeout(tiempos.current.parar);
      tiempos.current.parar = window.setTimeout(() => ir(objetivo.current), 140);
    };
    el.addEventListener("wheel", rueda, { passive: false });
    return () => el.removeEventListener("wheel", rueda);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // al cerrar el panel con la rueda aún moviéndose, se guarda donde quedó
  useEffect(() => () => {
    clearTimeout(tiempos.current.guardar);
    clearTimeout(tiempos.current.parar);
    if (pendiente.current) pendiente.current();
    else if (moviendo.current) guardar(limitar(Math.round(objetivo.current), 0, MODOS.length - 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const arrastrar = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (ev.button !== 0) return;
    arrastrado.current = false;
    const y0 = ev.clientY, p0 = objetivo.current;
    const separacion = RADIO * Math.sin((PASO * Math.PI) / 180);
    let lejos = false;
    const mover = (e: PointerEvent) => {
      if (!lejos && Math.abs(e.clientY - y0) < 4) return;
      lejos = arrastrado.current = true;
      empujar(p0 + (y0 - e.clientY) / separacion);
    };
    const soltar = () => {
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", soltar);
      window.removeEventListener("pointercancel", soltar);
      if (lejos) ir(objetivo.current);
    };
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", soltar);
    window.addEventListener("pointercancel", soltar);
  };

  // el clic elige (también el clic virtual de un lector de pantalla); el que sigue a un arrastre no cuenta
  const clic = (ev: React.MouseEvent) => {
    if (arrastrado.current) { arrastrado.current = false; return; }
    const i = Number((ev.target as HTMLElement).closest<HTMLElement>("[data-i]")?.dataset.i);
    if (Number.isFinite(i)) ir(i, true);
  };
  const teclas = (ev: React.KeyboardEvent) => {
    const paso = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[ev.key];
    if (paso) { ev.preventDefault(); ir(objetivo.current + paso); }
    else if (ev.key === "Home") { ev.preventDefault(); ir(0); }
    else if (ev.key === "End") { ev.preventDefault(); ir(MODOS.length - 1); }
  };

  return (
    <div
      ref={caja}
      role="radiogroup"
      aria-label="Modo"
      aria-activedescendant={`modo-${MODOS[actual].v}`}
      tabIndex={0}
      onKeyDown={teclas}
      onPointerDown={arrastrar}
      onClick={clic}
      className="group/rueda relative shrink-0 cursor-default overflow-hidden border-t border-raya outline-none"
      style={{ height: ALTO }}
    >
      <div
        className="absolute inset-0"
        style={{ maskImage: "linear-gradient(to bottom, transparent, #000 30%, #000 70%, transparent)" }}
      >
        <motion.div className="absolute size-0" style={{ left: X0 + RADIO, top: ALTO / 2, rotate: giro, transformOrigin: "0 0" }}>
          {MARCAS.map((a) => {
            const larga = a <= 0 && a >= -PASO * (MODOS.length - 1) && a % PASO === 0;
            return (
              <span
                key={a}
                className={cx("absolute h-px", larga ? "bg-gris" : "bg-gris-claro/60")}
                style={{ left: -RADIO, top: 0, width: larga ? 10 : 5, transform: `rotate(${a}deg)`, transformOrigin: `${RADIO}px 0.5px` }}
              />
            );
          })}
          {MODOS.map((m, i) => (
            <EtiquetaModo key={m.v} m={m} i={i} pos={pos} elegida={actual === i} />
          ))}
        </motion.div>
      </div>
      {/* la aguja: fija, a la altura del modo elegido */}
      <span className="pointer-events-none absolute h-px w-2 bg-tinta" style={{ left: X0 - 12, top: ALTO / 2 }} />
      <span className="pointer-events-none absolute inset-x-2 inset-y-2 rounded-[3px] ring-1 ring-gris-claro/0 transition-shadow group-focus-visible/rueda:ring-gris-claro/50" />
    </div>
  );
}

function EtiquetaModo({ m, i, pos, elegida }: { m: Op; i: number; pos: MotionValue<number>; elegida: boolean }) {
  const opacidad = useTransform(pos, (p) => Math.max(0.16, 1 - Math.abs(p - i) * 0.6));
  const escala = useTransform(pos, (p) => 1 - Math.min(1, Math.abs(p - i)) * 0.1);
  return (
    <div className="absolute size-0" style={{ transform: `rotate(${-i * PASO}deg)` }}>
      <motion.span
        id={`modo-${m.v}`}
        data-i={i}
        role="radio"
        aria-checked={elegida}
        className={cx(
          "absolute flex h-5 items-center font-heading text-meta whitespace-nowrap uppercase tracking-[0.14em] text-tinta",
          elegida ? "font-medium" : "font-normal",
        )}
        style={{ left: -RADIO + 18, top: -10, opacity: opacidad, scale: escala, transformOrigin: "0 50%" }}
      >
        {m.t}
      </motion.span>
    </div>
  );
}

// ───────── la muestra, con cámara ─────────
/** Dónde está cada parte en la hoja, buscada por sus textos (el motor no marca grupos). En fracciones de la hoja. */
function medirZonas(host: HTMLElement | null): Partial<Record<Zona, Caja>> {
  const svg = host?.querySelector("svg");
  if (!svg) return {};
  const R = svg.getBoundingClientRect();
  if (R.width < 20 || R.height < 20) return {};
  const vb = svg.viewBox?.baseVal;
  const vw = vb?.width || R.width, vh = vb?.height || R.height;
  const esc = Math.min(R.width / vw, R.height / vh); // preserveAspectRatio «meet»: centrado y entero
  const s = { left: R.left + (R.width - vw * esc) / 2, top: R.top + (R.height - vh * esc) / 2, width: vw * esc, height: vh * esc };
  const textos = [...svg.querySelectorAll("text")].map((t) => ({ t: (t.textContent || "").trim(), r: t.getBoundingClientRect() }));
  const uno = (txt: string) => textos.find((x) => x.t === txt)?.r;
  const union = (rs: DOMRect[]) =>
    rs.length ? { l: Math.min(...rs.map((r) => r.left)), t: Math.min(...rs.map((r) => r.top)), r: Math.max(...rs.map((r) => r.right)), b: Math.max(...rs.map((r) => r.bottom)) } : null;
  const fr = (l: number, t: number, r: number, b: number): Caja => ({ x: (l - s.left) / s.width, y: (t - s.top) / s.height, w: (r - l) / s.width, h: (b - t) / s.height });
  const z: Partial<Record<Zona, Caja>> = { marco: FIJAS.marco }; // el marco no tiene texto propio: su esquina

  const dib = uno("DIBUJÓ"), hj = uno("HOJA");
  if (dib && hj) {
    const u = union(textos.filter((x) => x.r.top >= dib.top - 1 && x.r.bottom <= hj.bottom + 1 && x.r.left >= dib.left - 1 && x.r.left < dib.left + s.width * 0.3).map((x) => x.r));
    if (u) z.cajetin = fr(u.l, u.t, u.r, u.b);
  }
  const como = uno("CÓMO FUNCIONA");
  if (como) {
    const u = union(textos.filter((x) => x.r.top >= como.top - 1 && x.r.left >= como.left - 2 && x.r.top < como.top + s.height * 0.5).map((x) => x.r));
    if (u) z.notas = fr(u.l, u.t, Math.max(u.r, como.left + s.width * 0.2), u.b + s.height * 0.03);
  }
  const e1 = uno("E1");
  if (e1) {
    const cx = (e1.left + e1.right) / 2;
    z.lampara = fr(cx - s.width * 0.09, e1.top - s.height * 0.02, cx + s.width * 0.09, e1.top + s.height * 0.16);
  }
  const caja = uno("CAJA DE REGISTRO");
  if (caja) {
    const desde = uno("DEL CUADRO");
    const l = Math.min(caja.left, desde?.left ?? caja.left) - s.width * 0.01;
    z.cables = fr(l, Math.min(caja.top, desde?.top ?? caja.top) - s.height * 0.02, caja.left + s.width * 0.34, caja.top + s.height * 0.24);
  }
  return z;
}

/** Si la hoja no tiene esa parte (p. ej. sin cajetín), se enfoca donde suele ir. */
const FIJAS: Record<Zona, Caja> = {
  cajetin: { x: 0.02, y: 0.84, w: 0.3, h: 0.14 },
  marco: { x: 0, y: 0, w: 0.3, h: 0.42 },
  notas: { x: 0.74, y: 0.18, w: 0.24, h: 0.3 },
  lampara: { x: 0.46, y: 0.18, w: 0.18, h: 0.16 },
  cables: { x: 0.2, y: 0.4, w: 0.54, h: 0.28 },
};
const forma = (s: string) => s.match(/viewBox="([^"]+)"/)?.[1] ?? "";
const proporcion = (s: string) => {
  const p = forma(s).split(/[\s,]+/).map(Number);
  return p.length === 4 && p[2] > 0 && p[3] > 0 ? p[2] / p[3] : 297 / 210;
};

type Visor = { que: string; valor: string; n: number };

function Muestra({ svg, deCambio, cambio }: { svg: string; deCambio: number; cambio: Cambio | null }) {
  const marco = useRef<HTMLDivElement>(null);
  const actualRef = useRef<HTMLDivElement>(null);
  const [tam, setTam] = useState({ w: 0, h: 0 });
  const [capas, setCapas] = useState({ antes: "", ahora: "", vez: 0, n: 0 });
  const [visor, setVisor] = useState<Visor | null>(null);
  const [aMano, setAMano] = useState(false);
  const tx = useMotionValue(0), ty = useMotionValue(0), k = useMotionValue(1);
  const prog = useMotionValue(1);
  const recorte = useTransform(prog, (p) => (p >= 1 ? "none" : `inset(0 ${(1 - p) * 100}% 0 0)`));
  const linea = useTransform(prog, (p) => `${p * 100}%`);
  const lineaVisible = useTransform(prog, (p) => (p > 0.001 && p < 0.999 ? 1 : 0));
  const lineaAncho = useTransform(k, (v) => 1.25 / v);
  const rejillaPos = useTransform([tx, ty], ([x, y]) => Array(4).fill(`${x}px ${y}px`).join(", "));
  const rejillaTam = useTransform(k, (v) => { const M = 96 * v, m = 24 * v; return `${M}px ${M}px, ${M}px ${M}px, ${m}px ${m}px, ${m}px ${m}px`; });
  const zonas = useRef<Partial<Record<Zona, Caja>>>({});
  const pendiente = useRef<Cambio | null>(null);
  const vivo = useRef<Cambio | null>(null); // el cambio que se está enseñando
  const manual = useRef(false);
  const desde = useRef(0);
  const tiempos = useRef<{ volver?: number; cortina?: number }>({});
  const quieto = useReducedMotion();

  // dónde cae la hoja entera: centrada en lo que no tapa el inspector
  const ratio = proporcion(capas.ahora);
  const area = { w: Math.max(0, tam.w - HUECO), h: tam.h };
  const PAD = 36;
  const sw = Math.max(0, Math.min(area.w - 2 * PAD, (area.h - 2 * PAD) * ratio));
  const sh = sw / ratio;
  const ox = (area.w - sw) / 2, oy = (area.h - sh) / 2;
  const geo = useRef({ area, sw, sh, ox, oy });
  geo.current = { area, sw, sh, ox, oy };

  const mover = (x: number, y: number, kk: number) => {
    if (quieto) { tx.set(x); ty.set(y); k.set(kk); return; }
    animate(tx, x, MUELLE); animate(ty, y, MUELLE); animate(k, kk, MUELLE);
  };
  const entera = () => mover(0, 0, 1);
  const enseñar = (c: Cambio, z: Caja | null) => {
    const g = geo.current;
    if (!z) {
      entera();
      setVisor({ que: c.que, valor: c.valor, n: c.n });
      return;
    }
    const m = 0.12;
    const rx = g.ox + (z.x - z.w * m) * g.sw, ry = g.oy + (z.y - z.h * m) * g.sh;
    const rw = z.w * (1 + 2 * m) * g.sw, rh = z.h * (1 + 2 * m) * g.sh;
    const kk = limitar(Math.min((g.area.w * 0.7) / rw, (g.area.h * 0.7) / rh), 1, 2.5);
    const x = g.area.w / 2 - kk * (rx + rw / 2), y = g.area.h / 2 - kk * (ry + rh / 2);
    mover(x, y, kk);
    setVisor({ que: c.que, valor: c.valor, n: c.n });
  };
  const volverLuego = (ms: number) => {
    clearTimeout(tiempos.current.volver);
    tiempos.current.volver = window.setTimeout(() => {
      vivo.current = null;
      setVisor(null);
      if (!manual.current) entera();
    }, ms);
  };
  const tomar = () => {
    manual.current = true;
    setAMano(true);
    vivo.current = null;
    pendiente.current = null;
    clearTimeout(tiempos.current.volver);
    setVisor(null);
    tx.stop(); ty.stop(); k.stop();
  };
  const soltarCamara = () => {
    manual.current = false;
    setAMano(false);
    vivo.current = null;
    pendiente.current = null;
    clearTimeout(tiempos.current.volver);
    setVisor(null);
    entera();
  };

  useLayoutEffect(() => {
    const el = marco.current!;
    const ro = new ResizeObserver(([e]) => setTam({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // al cambiar el tamaño, la hoja entera (la cámara iba con las medidas de antes)
  useEffect(() => {
    tx.jump(0); ty.jump(0); k.jump(1);
    manual.current = false;
    setAMano(false);
    setVisor(null);
  }, [tam.w, tam.h, tx, ty, k]);
  useEffect(() => () => {
    clearTimeout(tiempos.current.volver);
    clearTimeout(tiempos.current.cortina);
    prog.stop(); // una animación parada no resuelve su .then: la cortinilla no programa nada más
    tx.stop(); ty.stop(); k.stop();
  }, [prog, tx, ty, k]);

  // llega una hoja nueva: debajo la de antes y encima la nueva, que entra con la cortinilla
  useEffect(() => {
    if (!svg) return;
    setCapas((c) => {
      const igual = !!c.ahora && forma(c.ahora) === forma(svg) && c.ahora !== svg;
      // si la cortinilla de antes no había acabado, debajo sigue la hoja que se veía entera
      const antes = !igual ? "" : c.antes && prog.get() < 1 ? c.antes : c.ahora;
      return { antes, ahora: svg, vez: c.vez + 1, n: deCambio };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [svg]);

  const vezRef = useRef(0);
  vezRef.current = capas.vez;
  useLayoutEffect(() => {
    if (!capas.vez) return;
    Object.assign(zonas.current, medirZonas(actualRef.current));
    // un cambio que esperaba a la hoja nueva para saber dónde mirar (p. ej. las notas al pasar de Normal a Explicativo)
    const p = pendiente.current;
    if (p && p === vivo.current && capas.n >= p.n) {
      pendiente.current = null;
      desde.current = performance.now();
      enseñar(p, (p.zona && zonas.current[p.zona]) || (p.zona ? FIJAS[p.zona] : null));
    }
    clearTimeout(tiempos.current.cortina);
    if (!capas.antes || quieto) {
      prog.jump(1);
      if (capas.antes) setCapas((c) => ({ ...c, antes: "" }));
      if (vivo.current) volverLuego(1500);
      return;
    }
    prog.jump(0);
    // si la cámara aún va de camino, la cortinilla espera a que llegue
    const espera = vivo.current ? Math.max(0, 420 - (performance.now() - desde.current)) : 0;
    const vez = capas.vez;
    tiempos.current.cortina = window.setTimeout(() => {
      animate(prog, 1, { duration: 0.65, ease: [0.65, 0, 0.35, 1] }).then(() => {
        if (vezRef.current !== vez) return; // ya entró otra hoja: esa lleva su propia cortinilla
        setCapas((c) => ({ ...c, antes: "" }));
        if (vivo.current) volverLuego(1400);
      });
    }, espera);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capas.vez]);

  // cada ajuste que cambia: la cámara va a esa parte de la hoja
  useEffect(() => {
    if (!cambio) return;
    manual.current = false;
    setAMano(false);
    vivo.current = cambio;
    desde.current = performance.now();
    clearTimeout(tiempos.current.volver);
    if (!Object.keys(zonas.current).length) Object.assign(zonas.current, medirZonas(actualRef.current));
    const z = cambio.zona ? zonas.current[cambio.zona] : null;
    if (cambio.zona && !z) {
      pendiente.current = cambio; // aún no está en la hoja: se busca en la nueva
      setVisor(null);
    } else {
      pendiente.current = null;
      enseñar(cambio, z ?? null);
    }
    volverLuego(3200); // por si la hoja nueva no llega
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cambio?.n]);

  // rueda: acercar o alejar hacia el ratón
  useEffect(() => {
    const el = marco.current!;
    const rueda = (ev: WheelEvent) => {
      ev.preventDefault();
      tomar();
      const r = el.getBoundingClientRect();
      const cx = ev.clientX - r.left, cy = ev.clientY - r.top;
      const d = ev.deltaMode === 1 ? ev.deltaY * 33 : ev.deltaY;
      const k0 = k.get(), k1 = limitar(k0 * Math.exp(-d * (ev.ctrlKey ? 0.01 : 0.0016)), 0.5, 8);
      const px = (cx - tx.get()) / k0, py = (cy - ty.get()) / k0;
      tx.set(cx - k1 * px); ty.set(cy - k1 * py); k.set(k1);
    };
    el.addEventListener("wheel", rueda, { passive: false });
    return () => el.removeEventListener("wheel", rueda);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const arrastrar = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (ev.button !== 0) return;
    const x0 = ev.clientX, y0 = ev.clientY, a = tx.get(), b = ty.get();
    let lejos = false;
    const mov = (e: PointerEvent) => {
      const dx = e.clientX - x0, dy = e.clientY - y0;
      if (!lejos && Math.hypot(dx, dy) < 3) return;
      if (!lejos) { lejos = true; tomar(); }
      tx.set(a + dx); ty.set(b + dy);
    };
    const fin = () => {
      window.removeEventListener("pointermove", mov);
      window.removeEventListener("pointerup", fin);
      window.removeEventListener("pointercancel", fin);
    };
    window.addEventListener("pointermove", mov);
    window.addEventListener("pointerup", fin);
    window.addEventListener("pointercancel", fin);
  };

  const listo = tam.w > 0 && capas.ahora;
  return (
    <div ref={marco} className="plano-negro absolute inset-0 overflow-hidden" onPointerDown={arrastrar} onDoubleClick={soltarCamara}>
      <motion.div aria-hidden className="plano-rejilla pointer-events-none absolute inset-0" style={{ backgroundPosition: rejillaPos, backgroundSize: rejillaTam }} />
      <div aria-hidden className="plano-luz pointer-events-none absolute inset-0" />
      {listo && (
        <motion.div className="absolute inset-0" style={{ x: tx, y: ty, scale: k, transformOrigin: "0 0" }}>
          <motion.div
            className="absolute overflow-hidden shadow-hoja"
            initial={false}
            animate={{ left: ox, top: oy, width: sw, height: sh }}
            transition={quieto ? { duration: 0 } : MUELLE}
          >
            {capas.antes && <div className="absolute inset-0 [&_svg]:block [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: capas.antes }} />}
            <motion.div
              ref={actualRef}
              className="absolute inset-0 [&_svg]:block [&_svg]:size-full"
              style={{ clipPath: recorte }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.25 }}
              dangerouslySetInnerHTML={{ __html: capas.ahora }}
            />
            {/* el filo de la cortinilla: una raya fina que se ve sobre cualquier papel */}
            <motion.div
              className="pointer-events-none absolute inset-y-0 bg-white mix-blend-difference"
              style={{ left: linea, width: lineaAncho, opacity: lineaVisible }}
            />
          </motion.div>
        </motion.div>
      )}

      {/* abajo, qué ha cambiado */}
      <AnimatePresence>
        {visor && (
          <motion.div
            key={"r" + visor.n}
            className="flota pointer-events-none absolute bottom-4 flex h-7 -translate-x-1/2 items-center gap-2 px-2.5 text-mini whitespace-nowrap"
            style={{ left: area.w / 2 }}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0, transition: { delay: quieto ? 0 : 0.2, duration: 0.22 } }}
            exit={{ opacity: 0, y: 4, transition: { duration: 0.15 } }}
          >
            <span className="text-gris">{visor.que}</span>
            <span className="h-3 w-px bg-raya" />
            <span className="text-tinta">{visor.valor}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {aMano && (
          <motion.button
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onPointerDown={(ev) => ev.stopPropagation()}
            onDoubleClick={(ev) => ev.stopPropagation()}
            onClick={soltarCamara}
            aria-label="Ver la hoja entera"
            title="Ver la hoja entera (doble clic)"
            className="flota absolute bottom-4 left-4 grid size-7 place-items-center text-gris outline-none transition-colors hover:text-tinta focus-visible:text-tinta"
          >
            <Scan className="size-3.5" strokeWidth={1.5} />
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}
