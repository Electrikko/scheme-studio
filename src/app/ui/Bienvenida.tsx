// Bienvenida en dos partes. Primero un relato: frases grandes abajo a la izquierda que aparecen palabra a
// palabra, con los logos de las apps dentro de la frase y una luz que sube desde abajo. Después las
// preguntas, una por pantalla, con rayas de progreso arriba, flecha para volver y el botón abajo.
// Todo se guarda solo en este ordenador.
import { Button } from "@heroui/react";
import { ArrowRight, ArrowUp, Ban, Check, ChevronLeft, Copy, Download } from "lucide-react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { alCambiar, llamar, type Ajustes, type Archivo, type Estado, type Listado } from "./api";
import { copiar, cx } from "./comunes";
import { Marca } from "./Marca";
import { PanelConexion, useClientes } from "./Paneles";
import { Controles, esMac } from "./Ventana";
import carpeta from "./carpetas/carpeta-motor.png";
import logoDelante from "./carpetas/logo-delante.webp";
import logoDosHojas from "./carpetas/logo-dos-hojas.webp";
import logoHoja from "./carpetas/logo-hoja.webp";
import logoFinal from "./carpetas/logo.webp";
import svgFuncional from "./ilustraciones/funcional.svg?raw";
import svgMultifilar from "./ilustraciones/multifilar.svg?raw";
import svgUnifilar from "./ilustraciones/unifilar.svg?raw";

interface Props {
  estado: Estado;
  ajustes: Ajustes;
  guardar: (a: Partial<Ajustes>) => Promise<void>;
  refrescar: () => Promise<void>;
  irMesa: () => void;
}

/**
 * El relato: cada pantalla tiene una o dos partes; la segunda se añade a la primera, que se apaga a gris.
 * «[id]Palabra» pone el logo delante de la palabra; «*palabra*» va en negrita; «==texto==» va marcado (caja invertida);
 * una parte que empieza por «\n» va en línea aparte.
 */
const RELATO: string[][] = [
  ["Pides el esquema en el chat de [claude]*Claude,* [cursor]*Cursor* o [codex]*Codex*", "y sale dibujado con la simbología oficial."],
  ["*Funcional,* *multifilar* y *unifilar:*", "\nel mismo circuito en tres vistas, sin dibujarlo dos veces."],
  ["Cada esquema se guarda en [carpeta]*Documentos,* en tu ordenador.", "\nSin cuenta y ==*sin* *nube*==."],
];

const PETICION = "Hazme el esquema funcional de un punto de luz conmutado.";
const IAS: { id: string; t: string; d?: string }[] = [
  { id: "claude-desktop", t: "Claude Desktop" },
  { id: "claude-code", t: "Claude Code" },
  { id: "cursor", t: "Cursor" },
  { id: "vscode", t: "VS Code", d: "con Copilot" },
  { id: "windsurf", t: "Windsurf" },
  { id: "gemini", t: "Gemini CLI" },
  { id: "codex", t: "Codex CLI", d: "de OpenAI" },
  { id: "lmstudio", t: "LM Studio" },
  { id: "chatgpt", t: "ChatGPT" },
  { id: "ninguna", t: "Todavía ninguna" },
];
const USOS: { id: string; t: string }[] = [
  { id: "estudiar", t: "Estudiar: FP, grado u oposición" },
  { id: "clase", t: "Dar clase" },
  { id: "trabajo", t: "Trabajo: memorias, boletines, presupuestos" },
  { id: "otro", t: "Otra cosa" },
];
const PREGUNTAS = 6;
const SUAVE = [0.2, 0.7, 0.2, 1] as const;

export function Bienvenida(p: Props) {
  const [r, setR] = useState(0); // pantalla del relato
  const [parte, setParte] = useState(0); // 0: primera frase; 1: con la segunda
  const [q, setQ] = useState(0); // 0: relato; 1…6: preguntas
  const [dir, setDir] = useState(1);
  const [clientes] = useClientes();
  const [ias, setIas] = useState<string[]>(() => (Array.isArray(p.ajustes.ias) ? (p.ajustes.ias as string[]) : []));
  const [uso, setUso] = useState(p.ajustes.uso || "");
  const [autor, setAutor] = useState(p.ajustes.autor || "");
  const [centro, setCentro] = useState(p.ajustes.centro || "");
  const marcadas = useRef(false);

  // marcar de entrada las que ya están en el ordenador
  useEffect(() => {
    if (marcadas.current || !clientes || ias.length) return;
    marcadas.current = true;
    const d = [
      ...(p.estado.desktop.instalado ? ["claude-desktop"] : []),
      ...(p.estado.code.instalado ? ["claude-code"] : []),
      ...clientes.lista.filter((c) => c.instalado).map((c) => c.id),
    ];
    if (d.length) setIas(d);
  }, [clientes]);

  const irA = (n: number) => { setDir(n > q ? 1 : -1); setQ(Math.max(0, Math.min(PREGUNTAS, n))); };
  const seguir = async () => {
    if (q === 0) {
      if (parte === 0 && RELATO[r].length > 1) setParte(1);
      else if (r < RELATO.length - 1) { setR(r + 1); setParte(0); }
      else irA(1);
      return;
    }
    if (q === 1) p.guardar({ ias });
    if (q === 3) p.guardar({ uso });
    if (q === 4) p.guardar({ autor: autor.trim() });
    if (q === 5) p.guardar({ centro: centro.trim() });
    if (q === PREGUNTAS) { await p.guardar({ onboarding: true }); p.irMesa(); return; }
    irA(q + 1);
  };
  const atras = () => {
    if (q > 1) irA(q - 1);
    else if (q === 1) { setDir(-1); setQ(0); setR(RELATO.length - 1); setParte(RELATO[RELATO.length - 1].length - 1); }
  };
  const puede = q !== 1 || ias.length > 0;

  // Intro sigue (salvo con el foco en un botón, que ya se pulsa solo); Alt ← vuelve
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.repeat) return; // Intro mantenido no se salta preguntas
      const t = e.target as HTMLElement;
      if (e.key === "Enter" && !e.shiftKey && puede && !t?.closest?.("button")) { e.preventDefault(); seguir(); }
      if (e.key === "ArrowLeft" && e.altKey) atras();
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  });

  const alternar = (id: string) =>
    setIas((l) => (id === "ninguna" ? (l.includes("ninguna") ? [] : ["ninguna"]) : l.includes(id) ? l.filter((x) => x !== id) : [...l.filter((x) => x !== "ninguna"), id]));
  const elegirUso = (id: string) => { setUso(id); p.guardar({ uso: id }); setTimeout(() => irA(4), 280); };
  const conectables = ias.filter((x) => x !== "chatgpt" && x !== "ninguna");
  const ultimo = r === RELATO.length - 1 && parte === RELATO[r].length - 1;

  const textoBoton =
    q === PREGUNTAS ? "Ir a mis esquemas"
    : (q === 3 && !uso) || (q === 4 && !autor.trim()) || (q === 5 && !centro.trim()) ? "Saltar"
    : "Siguiente";

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative h-full w-full overflow-hidden bg-lienzo">
        {/* barra de arriba: se arrastra la ventana desde aquí */}
        <div className={cx("arrastrable absolute inset-x-0 top-0 z-20 flex h-9 items-center", esMac() ? "pl-[78px]" : "pl-2")}>
          {q > 0 && (
            <button onClick={atras} aria-label="Atrás (Alt ←)" className="no-arrastrable grid size-7 cursor-pointer place-items-center rounded-[4px] text-gris transition-colors hover:bg-raya hover:text-tinta">
              <ChevronLeft className="size-[18px]" />
            </button>
          )}
          {q > 0 && <Progreso n={q} />}
          <Controles className="ml-auto h-9" />
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {q === 0 ? (
            <motion.div key="relato" className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, filter: "blur(10px)" }} transition={{ duration: 0.35 }}>
              <Luz r={r} />
              <Escena r={r} parte={parte} />
              <div className="absolute inset-x-0 bottom-0 px-[clamp(32px,7vw,104px)] pb-[clamp(32px,8vh,80px)]">
                <div className="max-w-[820px]">
                  <div className="relative h-[52vh]">
                    <AnimatePresence>
                      <motion.p
                        key={r}
                        aria-live="polite"
                        className="absolute inset-x-0 bottom-0 font-heading text-[clamp(30px,4.3vw,50px)] leading-[1.1] tracking-[-0.022em] text-pretty text-tinta"
                        exit={{ opacity: 0, y: -70, filter: "blur(14px)" }}
                        transition={{ duration: 0.6, ease: SUAVE }}
                      >
                        {RELATO[r].slice(0, parte + 1).map((t, i) => (
                          <Fragment key={i}>
                            {t.startsWith("\n") && <br />}
                            <span className={cx("transition-colors duration-700", i < parte && "text-gris-claro")}><Frase texto={t.replace(/^\n/, "")} retraso={i === 0 ? 0.15 : 0} /></span>{" "}
                          </Fragment>
                        ))}
                      </motion.p>
                    </AnimatePresence>
                  </div>
                  <button
                    onClick={seguir}
                    className="mt-10 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-[4px] bg-tinta text-[15px] font-medium text-lienzo transition-opacity hover:opacity-90"
                  >
                    {ultimo ? <>Empezar<ArrowRight className="size-4" /></> : "Siguiente"}
                  </button>
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div key="preguntas" className="absolute inset-0 flex flex-col" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
              <main className="mx-auto flex min-h-0 w-full max-w-[580px] flex-1 flex-col px-8 pt-[max(64px,10vh)] pb-[clamp(28px,6vh,56px)]">
                <div className="relative min-h-0 flex-1">
                  <AnimatePresence mode="popLayout" custom={dir} initial={false}>
                    <motion.section
                      key={q}
                      custom={dir}
                      variants={{ entra: (d: number) => ({ x: d * 56, opacity: 0 }), quieto: { x: 0, opacity: 1 }, sale: (d: number) => ({ x: d * -56, opacity: 0 }) }}
                      initial="entra"
                      animate="quieto"
                      exit="sale"
                      transition={{ duration: 0.32, ease: SUAVE }}
                      className="flex h-full flex-col"
                      aria-labelledby={`p${q}`}
                    >
                      {q === 1 && (
                        <Pregunta n={1} t="¿Con qué IA vas a pedir los esquemas?" d="Marca todas las que uses. Las que ya tienes instaladas vienen marcadas.">
                          <div className="grid grid-cols-2 gap-2">
                            {IAS.map((o) => (
                              <Opcion key={o.id} sel={ias.includes(o.id)} onClick={() => alternar(o.id)} multiple icono={o.id === "ninguna" ? <Ban className="size-[18px]" /> : <Marca id={o.id} className="text-[18px]" />}>
                                {o.t}{o.d && <span className="ml-1.5 text-gris-claro">{o.d}</span>}
                              </Opcion>
                            ))}
                          </div>
                        </Pregunta>
                      )}

                      {q === 2 && (
                        <Pregunta n={2} t={conectables.length ? "Conéctalas" : "Te hace falta una app de IA con MCP"} d={conectables.length ? "Un clic por app. Se añade una entrada a su configuración y se guarda una copia de la anterior." : undefined}>
                          {conectables.length > 0 && <PanelConexion estado={p.estado} refrescar={p.refrescar} solo={conectables} />}
                          {ias.includes("chatgpt") && (
                            <p className="mt-3 flex gap-3 rounded-[4px] px-3.5 py-3 text-meta leading-relaxed text-gris ring-1 ring-raya">
                              <Marca id="chatgpt" className="mt-0.5 text-[18px] text-tinta" />
                              <span><b className="font-medium text-tinta">ChatGPT</b> solo admite conectores remotos por internet, y esta app funciona en tu ordenador. Con una cuenta de OpenAI puedes usar <b className="font-medium text-tinta">Codex CLI</b>, que sí lo admite.</span>
                            </p>
                          )}
                          {!conectables.length && (
                            <>
                              <p className="text-[15px] leading-relaxed text-gris">Lo más sencillo es <Marca id="claude" className="mx-0.5 align-[-0.12em] text-tinta" /><b className="font-medium text-tinta">Claude Desktop</b>, que tiene plan gratuito. Instálalo, entra con tu cuenta y vuelve aquí.</p>
                              <Button variant="tertiary" className="mt-4 self-start" onPress={() => llamar("enlace", "https://claude.ai/download")}><Download className="size-4" />Descargar Claude Desktop</Button>
                            </>
                          )}
                        </Pregunta>
                      )}

                      {q === 3 && (
                        <Pregunta n={3} t="¿Para qué lo vas a usar?" d="Así elijo los ejemplos y el estilo de partida.">
                          <div className="grid gap-2">
                            {USOS.map((o) => <Opcion key={o.id} sel={uso === o.id} onClick={() => elegirUso(o.id)}>{o.t}</Opcion>)}
                          </div>
                        </Pregunta>
                      )}

                      {q === 4 && (
                        <Pregunta n={4} t="¿Qué nombre va en el cajetín?" d="Sale abajo en cada plano, en el cajetín, como autor del dibujo. Puedes dejarlo vacío.">
                          <Campo valor={autor} cambiar={setAutor} marcador="Nombre y apellidos" />
                        </Pregunta>
                      )}

                      {q === 5 && (
                        <Pregunta n={5} t="¿Y el centro o la empresa?" d="También va en el cajetín.">
                          <Campo valor={centro} cambiar={setCentro} marcador="IES, empresa o taller" />
                        </Pregunta>
                      )}

                      {q === 6 && <Prueba ias={ias} />}
                    </motion.section>
                  </AnimatePresence>
                </div>

                <button
                  onClick={seguir}
                  disabled={!puede}
                  className="mt-6 flex h-12 w-full shrink-0 cursor-pointer items-center justify-center gap-2 rounded-[4px] bg-tinta text-[15px] font-medium text-lienzo transition-[background-color,color,opacity] hover:opacity-90 disabled:cursor-default disabled:bg-raya disabled:text-gris-claro disabled:hover:opacity-100"
                >
                  {textoBoton}{q === PREGUNTAS && <ArrowRight className="size-4" />}
                </button>
              </main>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}

/** Una frase del relato, palabra a palabra: cada una sube un poco y pasa de borrosa a nítida. «==…==» se marca después. */
function Frase({ texto, retraso }: { texto: string; retraso: number }) {
  let n = 0;
  const palabras = (t: string) =>
    t.split(" ").filter(Boolean).map((w) => {
      const i = n++;
      const m = /^\[([\w-]+)\](.*)$/.exec(w);
      const logo = m?.[1];
      let resto = m ? m[2] : w;
      const negrita = /^\*(.+)\*$/.exec(resto);
      if (negrita) resto = negrita[1];
      return (
        <Fragment key={i}>
          <motion.span
            className={cx("inline-block whitespace-nowrap", negrita ? "font-semibold" : "font-normal")}
            initial={{ opacity: 0, y: 10, filter: "blur(10px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            transition={{ duration: 0.55, delay: retraso + i * 0.055, ease: SUAVE }}
          >
            {logo === "carpeta" ? (
              <img src={carpeta} alt="" className="mr-[0.16em] inline-block h-[0.95em] w-auto align-[-0.12em]" draggable={false} />
            ) : logo ? (
              <Marca id={logo} className="mr-[0.2em] align-[-0.06em] text-[0.82em]" />
            ) : null}
            {resto}
          </motion.span>{" "}
        </Fragment>
      );
    });
  return (
    <>
      {texto.split(/==(.+?)==/).map((trozo, k) => {
        if (k % 2 === 0) return <Fragment key={k}>{palabras(trozo)}</Fragment>;
        const dentro = palabras(trozo);
        const cuando = retraso + n * 0.055 + 0.35;
        return (
          <span key={k} className="relative inline-block whitespace-nowrap">
            <span className="inline-block px-[0.12em]">{dentro}</span>
            {/* la caja invertida pasa de izquierda a derecha por encima */}
            <motion.span
              aria-hidden
              className="absolute inset-y-[0.04em] left-0 right-0 rounded-[3px] bg-tinta px-[0.12em] text-lienzo"
              initial={{ clipPath: "inset(0 100% 0 0)" }}
              animate={{ clipPath: "inset(0 0% 0 0)" }}
              transition={{ duration: 0.55, delay: cuando, ease: [0.65, 0, 0.35, 1] }}
            >
              {trozo.split(" ").map((w, i) => {
                const neg = /^\*(.+)\*$/.exec(w);
                return <Fragment key={i}><span className={cx("inline-block", neg && "font-semibold")}>{neg ? neg[1] : w}</span>{" "}</Fragment>;
              })}
            </motion.span>
          </span>
        );
      })}
    </>
  );
}

/**
 * Lo que se ve arriba a la derecha mientras se lee: el chat que pide el esquema y la hoja que sale dibujada;
 * las tres vistas del mismo circuito; y la carpeta del logo, que se completa con la tercera hoja. Poco, en blanco y negro, y quieto si se pide menos movimiento.
 */
function Escena({ r, parte }: { r: number; parte: number }) {
  return (
    <div aria-hidden className="pointer-events-none absolute top-[11vh] right-[clamp(32px,7vw,104px)] h-[36vh] w-[min(48vw,600px)] [@media(max-height:620px)]:hidden">
      <AnimatePresence mode="wait">
        <motion.div key={r} className="absolute inset-0" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -14, filter: "blur(8px)" }} transition={{ duration: 0.5, ease: SUAVE }}>
          {r === 0 && <EscenaChat dibujado={parte > 0} />}
          {r === 1 && <EscenaVistas abiertas={parte > 0} />}
          {r === 2 && <EscenaCarpeta />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

const flotar = (s: number, d = 0) => ({ animate: { y: [0, -s, 0] }, transition: { duration: 6, delay: d, repeat: Infinity, ease: "easeInOut" as const } });

function Hoja({ svg, className, style }: { svg: string; className?: string; style?: React.CSSProperties }) {
  return <div className={cx("overflow-hidden rounded-[3px] bg-white shadow-flota [&>svg]:block [&>svg]:h-auto [&>svg]:w-full", className)} style={style} dangerouslySetInnerHTML={{ __html: svg }} />;
}

function EscenaChat({ dibujado }: { dibujado: boolean }) {
  return (
    <>
      {/* dos tarjetas de fondo, desenfocadas */}
      <div className="absolute top-[4%] left-[2%] h-[38%] w-[46%] -rotate-6 rounded-[4px] bg-panel opacity-40 blur-[3px] ring-1 ring-raya" />
      <div className="absolute top-[52%] left-[20%] h-[30%] w-[40%] rotate-3 rounded-[4px] bg-panel opacity-25 blur-[5px] ring-1 ring-raya" />
      <motion.div className="absolute top-[8%] left-0 w-[min(290px,48%)]" {...flotar(5)}>
        <motion.div animate={{ opacity: dibujado ? 0.55 : 1 }} transition={{ duration: 0.7 }} className="rounded-[4px] bg-panel p-3.5 shadow-flota ring-1 ring-raya">
          <p className="text-[13px] leading-relaxed text-tinta">{PETICION}</p>
          <div className="mt-3 flex items-center gap-2 text-gris-claro">
            <Marca id="claude" className="text-[14px]" />
            <span className="text-[11px]">Scheme Studio</span>
            <span className="ml-auto grid size-6 place-items-center rounded-[4px] bg-tinta text-lienzo"><ArrowUp className="size-3.5" /></span>
          </div>
        </motion.div>
      </motion.div>
      {dibujado && (
        <motion.div className="absolute top-[30%] right-0 w-[min(320px,54%)] rotate-2" {...flotar(4, 0.8)}>
          <motion.div initial={{ clipPath: "inset(0 100% 0 0)", opacity: 0.4 }} animate={{ clipPath: "inset(0 0% 0 0)", opacity: 1 }} transition={{ duration: 1.2, ease: [0.65, 0, 0.35, 1] }}>
            <Hoja svg={svgFuncional} />
          </motion.div>
        </motion.div>
      )}
    </>
  );
}

function EscenaVistas({ abiertas }: { abiertas: boolean }) {
  const hojas = [svgFuncional, svgMultifilar, svgUnifilar];
  return (
    <div className="absolute inset-0 grid place-items-center">
      {hojas.map((svg, i) => {
        const k = i - 1;
        return (
          <motion.div
            key={i}
            className="absolute w-[min(250px,40%)]"
            style={{ zIndex: i === 1 ? 2 : 1 }}
            initial={false}
            animate={abiertas ? { x: `${k * 92}%`, y: k ? 18 : 0, rotate: k * 5 } : { x: `${k * 6}%`, y: k ? 6 : 0, rotate: k * 2 }}
            transition={{ duration: 0.9, ease: SUAVE }}
          >
            <motion.div {...flotar(3, i * 0.6)}><Hoja svg={svg} /></motion.div>
          </motion.div>
        );
      })}
    </div>
  );
}

/** Lo que queda por encima del canto del cristal, en % del icono: la hoja que baja se mete por detrás. */
const SOBRE_CRISTAL =
  "polygon(-60% -160%, 160% -160%, 160% 45.5%, 100.4% 45.5%, 98.3% 48.8%, 96.1% 47.6%, 93.9% 47.2%, 91.7% 47%, 89.5% 47.2%, 87.3% 47%, 82.9% 47%, 80.7% 47.3%, 63% 47.3%, 60.8% 46.9%, 58.6% 45.3%, 56.4% 42.9%, 54.2% 40.8%, 52% 38.4%, 49.8% 36.7%, 47.6% 35.8%, 45.4% 35.7%, 5.7% 35.5%, 3.4% 36.5%, 1.2% 35.4%, -1% 33.9%, -60% 33.9%)";

/**
 * El logo se forma: la carpeta tiene dos hojas, entra la tercera (la del motor) por detrás de la de delante y del
 * cristal, y al llegar funde con el logo de verdad para que el último fotograma sea idéntico al icono de la app.
 */
function EscenaCarpeta() {
  const capa = "absolute inset-0 block w-full select-none";
  return (
    <div className="absolute inset-0 grid place-items-center">
      <motion.div className="relative w-[min(230px,42%)]" {...flotar(4)}>
        <img src={logoDosHojas} alt="" draggable={false} className="relative block w-full select-none" />
        <div className="absolute inset-0" style={{ clipPath: SOBRE_CRISTAL }}>
          <motion.img
            src={logoHoja}
            alt=""
            draggable={false}
            className={capa}
            style={{ transformOrigin: "59% 54%" }}
            initial={{ y: "-64%", rotate: -5, opacity: 0, filter: "drop-shadow(0 10px 12px rgba(0,0,0,0.22))" }}
            animate={{ y: "0%", rotate: 0, opacity: 1, filter: "drop-shadow(0 0px 0px rgba(0,0,0,0))" }}
            transition={{ duration: 1.15, delay: 0.55, ease: [0.22, 1, 0.36, 1], opacity: { duration: 0.15, delay: 0.55 } }}
          />
        </div>
        <img src={logoDelante} alt="" draggable={false} className={capa} />
        <motion.img src={logoFinal} alt="" draggable={false} className={capa} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.35, delay: 1.7 }} />
      </motion.div>
    </div>
  );
}

/**
 * La luz que sube desde abajo: una sola mancha que se desliza de un sitio a otro en cada pantalla del relato
 * (sin fundidos entre dos, que dejan un bache), y que llega a transparente antes de su borde para que no se vea el corte.
 */
function Luz({ r }: { r: number }) {
  const sitios = [{ x: "0%", o: 1 }, { x: "-30%", o: 0.9 }, { x: "30%", o: 1 }];
  const s = sitios[r] || sitios[0];
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <motion.div
        className="absolute -bottom-[62%] left-[-20%] h-[125%] w-[140%]"
        style={{ background: "radial-gradient(closest-side, color-mix(in oklab, var(--c-tinta) 30%, transparent), color-mix(in oklab, var(--c-tinta) 10%, transparent) 55%, transparent)" }}
        initial={false}
        animate={{ x: s.x, opacity: s.o }}
        transition={{ duration: 1.4, ease: [0.45, 0, 0.2, 1] }}
      />
    </div>
  );
}

/** Rayas de progreso, centradas arriba; la actual es más larga. */
function Progreso({ n }: { n: number }) {
  return (
    <div className="absolute left-1/2 flex -translate-x-1/2 items-center gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={PREGUNTAS} aria-valuenow={n} aria-label={`Pregunta ${n} de ${PREGUNTAS}`}>
      {Array.from({ length: PREGUNTAS }, (_, i) => (
        <motion.span
          key={i}
          className="block h-[3px] rounded-[1px]"
          initial={false}
          animate={{ width: i + 1 === n ? 30 : 16, backgroundColor: i < n ? "var(--c-tinta)" : "var(--c-raya)" }}
          transition={{ duration: 0.35, ease: SUAVE }}
        />
      ))}
    </div>
  );
}

function Pregunta({ n, t, d, children }: { n: number; t: string; d?: string; children: ReactNode }) {
  return (
    <>
      <h1 id={`p${n}`} className="font-heading text-[28px] leading-[1.15] font-semibold tracking-[-0.018em] text-tinta">{t}</h1>
      {d && <p className="mt-2 text-[15px] leading-relaxed text-gris">{d}</p>}
      <div className="-mx-1 mt-8 min-h-0 flex-1 overflow-y-auto px-1 pt-px pb-1" data-sombras>{children}</div>
    </>
  );
}

function Opcion({ sel, onClick, children, multiple, icono }: { sel: boolean; onClick: () => void; children: ReactNode; multiple?: boolean; icono?: ReactNode }) {
  return (
    <button
      role={multiple ? "checkbox" : "radio"}
      aria-checked={sel}
      onClick={onClick}
      className={cx(
        "flex min-h-12 cursor-pointer items-center gap-3 rounded-[4px] px-3.5 py-2 text-left text-[15px] ring-1 ring-inset transition-[color,box-shadow,background-color]",
        sel ? "bg-panel text-tinta ring-tinta" : "text-gris ring-raya hover:text-tinta hover:ring-gris-claro",
      )}
    >
      {icono && <span className={cx("grid w-5 shrink-0 place-items-center", sel ? "text-tinta" : "text-gris")}>{icono}</span>}
      <span className="min-w-0 flex-1">{children}</span>
      <span className={cx("grid size-[18px] shrink-0 place-items-center rounded-[4px] ring-1 transition-colors", sel ? "bg-tinta text-lienzo ring-tinta" : "ring-raya")}>
        {sel && <Check className="size-3" strokeWidth={3} />}
      </span>
    </button>
  );
}

function Campo({ valor, cambiar, marcador }: { valor: string; cambiar: (v: string) => void; marcador: string }) {
  return (
    <input
      autoFocus
      value={valor}
      maxLength={60}
      onChange={(e) => cambiar(e.target.value)}
      placeholder={marcador}
      className="w-full border-0 border-b border-raya bg-transparent pt-2 pb-0.5 font-heading text-[30px] leading-[1.1] tracking-[-0.015em] text-tinta outline-none placeholder:text-gris-claro/60 focus:border-tinta"
    />
  );
}

// ───────── la prueba: la petición para pegar en la IA y, debajo, cómo va ─────────
// Como el «Ask AI» de Mischief UI: la petición en una tarjeta con su botón de copiar y las IA del usuario como chips.
// Debajo, el estado en mono: el servidor apunta qué IA tiene el conector abierto (vinculado), qué herramienta usa
// (dibujando) y la carpeta dice cuándo llega el esquema (recibido, con su miniatura).
interface Vinculo { cliente: string; titulo: string; desde: number; uso: string; cuando: number }

/** De «claude-ai», «cursor-vscode», «Visual Studio Code»… al id de la lista de IA. */
function idCliente(n: string) {
  const x = n.toLowerCase();
  if (x.includes("claude-code")) return "claude-code";
  if (x.includes("claude")) return "claude-desktop";
  if (x.includes("cursor")) return "cursor";
  if (x.includes("windsurf") || x.includes("codeium")) return "windsurf";
  if (x.includes("gemini")) return "gemini";
  if (x.includes("codex")) return "codex";
  if (x.includes("lm studio") || x.includes("lmstudio")) return "lmstudio";
  if (x.includes("visual studio code") || x.includes("vscode") || x.includes("copilot")) return "vscode";
  return x || "ia";
}
const nombreIa = (id: string, v?: Vinculo) => IAS.find((o) => o.id === id)?.t ?? (v?.titulo || v?.cliente || "Tu IA");

function Prueba({ ias }: { ias: string[] }) {
  const inicio = useRef(Date.now());
  const [llegado, setLlegado] = useState<Archivo | null>(null);
  const [mini, setMini] = useState<string | null>(null);
  const [vinculos, setVinculos] = useState<Vinculo[]>([]);
  const [copia, setCopia] = useState<"" | "ok" | "mal">("");
  const [tarde, setTarde] = useState(false);
  const tCopia = useRef<number>(undefined);

  useEffect(() => alCambiar(async () => {
    const l = await llamar<Listado>("listar", "").catch(() => null);
    const n = l?.archivos.find((f) => f.fecha > inicio.current - 2000);
    if (n) setLlegado((x) => x || n);
  }), []);
  useEffect(() => {
    let vivo = true;
    const mirar = () => llamar<Vinculo[]>("vinculos").then((v) => vivo && setVinculos(v)).catch(() => {});
    mirar();
    const t = setInterval(mirar, 1500);
    return () => { vivo = false; clearInterval(t); };
  }, []);
  useEffect(() => { if (llegado) llamar<string | null>("miniatura", llegado.ruta, 60).then(setMini).catch(() => {}); }, [llegado]);
  useEffect(() => { const t = setTimeout(() => setTarde(true), 25_000); return () => { clearTimeout(t); clearTimeout(tCopia.current); }; }, []);

  const copiarPeticion = async () => {
    try { await llamar("copiar", PETICION); setCopia("ok"); } catch { setCopia("mal"); }
    clearTimeout(tCopia.current);
    tCopia.current = window.setTimeout(() => setCopia(""), 1800);
  };

  // el vínculo más reciente manda; «dibujando» si acaba de usar una herramienta de dibujo
  const v = [...vinculos].sort((a, b) => Math.max(b.cuando, b.desde) - Math.max(a.cuando, a.desde))[0];
  const conectada = v ? idCliente(v.cliente) : null;
  const dibujando = !!v && /dibujar|documento/.test(v.uso) && Date.now() - v.cuando < 90_000;
  const chips = [...ias.filter((x) => x !== "ninguna"), ...vinculos.map((x) => idCliente(x.cliente))].filter((x, i, l) => l.indexOf(x) === i);
  const enlazadas = new Set(vinculos.map((x) => idCliente(x.cliente)));

  return (
    <Pregunta n={6} t="Pídeselo a tu IA" d="Abre una conversación nueva y pega esto. La primera vez te pedirá permiso para usar el conector.">
      <div className="rounded-[4px] bg-panel ring-1 ring-raya">
        <p className="seleccionable px-4 pt-4 pb-5 text-[17px] leading-relaxed text-tinta">{PETICION}</p>
        <div className="flex items-center gap-2 border-t border-raya py-2.5 pr-2.5 pl-3">
          <div role="list" aria-label="Tus IA" className="flex min-w-0 flex-1 flex-wrap gap-1.5">
            {chips.map((id) => {
              const si = enlazadas.has(id);
              return (
                <motion.span
                  key={id}
                  role="listitem"
                  layout
                  className={cx(
                    "inline-flex h-7 items-center gap-1.5 rounded-full pr-2.5 pl-2 text-mini ring-1 transition-colors duration-300",
                    si ? "bg-raya/60 text-tinta ring-gris-claro/60" : "text-gris ring-raya",
                  )}
                  animate={si ? { scale: [1, 1.06, 1] } : { scale: 1 }}
                  transition={{ duration: 0.45, ease: SUAVE }}
                >
                  <Marca id={id} className="text-[13px]" />
                  {nombreIa(id, vinculos.find((x) => idCliente(x.cliente) === id))}
                  {si && <Check className="size-3" strokeWidth={2.5} aria-label="vinculada" />}
                </motion.span>
              );
            })}
          </div>
          <button
            onClick={copiarPeticion}
            className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-[4px] bg-tinta px-3 text-meta font-medium text-lienzo transition-opacity hover:opacity-90"
          >
            {copia === "ok" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            {copia === "ok" ? "Copiada" : copia === "mal" ? "No se pudo copiar" : "Copiar"}
          </button>
        </div>
      </div>
      <span role="status" aria-live="polite" className="sr-only">{copia === "ok" ? "Petición copiada." : copia === "mal" ? "No se pudo copiar la petición." : ""}</span>

      <ol aria-live="polite" className="mt-5 space-y-2 font-mono text-[11.5px] tracking-[0.06em] uppercase">
        <Paso hecho={!!v} texto={v ? `Vinculado · ${nombreIa(conectada!, v)}` : "Esperando a tu IA"} />
        {(v || llegado) && (
          <Paso hecho={!!llegado} texto={llegado ? `Recibido · ${llegado.nombre}` : dibujando ? "Dibujando el esquema" : "Esperando el esquema"} />
        )}
      </ol>

      <AnimatePresence>
        {llegado && (
          <motion.div
            initial={{ opacity: 0, y: 10, filter: "blur(6px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            transition={{ duration: 0.5, ease: SUAVE }}
            className="mt-4 flex items-center gap-3 rounded-[4px] bg-panel p-2 pr-4 ring-1 ring-raya"
          >
            <div className="grid h-14 w-20 shrink-0 place-items-center overflow-hidden rounded-[3px] bg-white">
              {mini && <img src={mini} alt="" className="h-full w-full object-contain" draggable={false} />}
            </div>
            <p className="min-w-0 text-meta text-gris"><span className="block truncate text-tinta">{llegado.nombre}</span>Ya está en tus esquemas.</p>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {tarde && !llegado && (
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-5 text-meta leading-relaxed text-gris-claro">
            {v
              ? "¿Lo dibuja por su cuenta, sin el conector? Dile que use el conector de esquemas."
              : "¿No conecta? Cierra del todo tu IA y vuelve a abrirla para que cargue el conector."}
          </motion.p>
        )}
      </AnimatePresence>
    </Pregunta>
  );
}

/** Una línea del estado: un cuadrito que late mientras espera y una marca al llegar; el texto brilla mientras espera. */
function Paso({ hecho, texto }: { hecho: boolean; texto: string }) {
  return (
    <motion.li
      initial={{ opacity: 0, x: -6 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.35, ease: SUAVE }}
      className="flex items-center gap-2.5"
    >
      <span className="grid size-3.5 shrink-0 place-items-center">
        {hecho ? (
          <motion.span initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 420, damping: 22 }}>
            <Check className="size-3.5 text-tinta" strokeWidth={2.5} />
          </motion.span>
        ) : (
          <span className="relative flex size-2"><span className="absolute inset-0 animate-ping rounded-[1px] bg-tinta/50" /><span className="relative size-2 rounded-[1px] bg-tinta" /></span>
        )}
      </span>
      <span key={texto} className={cx("truncate", hecho ? "text-tinta" : "brillo")}>{texto}</span>
    </motion.li>
  );
}
