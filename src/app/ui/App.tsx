// Raíz: lee el estado del proceso principal y elige entre la bienvenida y la mesa.
import { Spinner, Toast } from "@heroui/react";
import { motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { llamar, type Ajustes, type Estado } from "./api";
import { Bienvenida } from "./Bienvenida";
import { Explorador } from "./Explorador";

type Vista = { tipo: "cargando" } | { tipo: "error"; mensaje: string } | { tipo: "bienvenida" } | { tipo: "mesa" };

export function App() {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [ajustes, setAjustes] = useState<Ajustes>({});
  const [vista, setVista] = useState<Vista>({ tipo: "cargando" });

  const refrescar = useCallback(async () => {
    const e = await llamar<Estado>("estado");
    setEstado(e);
    setAjustes(e.ajustes || {});
  }, []);
  const guardar = useCallback(async (a: Partial<Ajustes>) => setAjustes(await llamar<Ajustes>("ajustes", a)), []);

  useEffect(() => {
    llamar<Estado>("estado")
      .then((e) => {
        setEstado(e);
        setAjustes(e.ajustes || {});
        setVista(e.ajustes?.onboarding ? { tipo: "mesa" } : { tipo: "bienvenida" });
      })
      .catch((err) => setVista({ tipo: "error", mensaje: (err as Error).message }));
    const f = () => void refrescar().catch(() => {});
    window.addEventListener("focus", f);
    return () => window.removeEventListener("focus", f);
  }, [refrescar]);

  // Ctrl + rueda no agranda toda la ventana (el visor tiene su propio tamaño)
  useEffect(() => {
    const f = (ev: WheelEvent) => { if (ev.ctrlKey || ev.metaKey) ev.preventDefault(); };
    window.addEventListener("wheel", f, { passive: false });
    return () => window.removeEventListener("wheel", f);
  }, []);

  // apariencia de la app: oscura salvo que se pida la clara (los esquemas no cambian)
  const claro = ajustes.apariencia === "claro";
  useEffect(() => {
    document.documentElement.classList.toggle("claro", claro);
    document.documentElement.classList.toggle("dark", !claro);
  }, [claro]);

  // al acabar la bienvenida: una raya cruza la pantalla y se abre por ella hacia la carpeta
  const [cortina, setCortina] = useState<null | "cierra" | "abre">(null);
  const yendo = useRef(false); // un segundo clic o Intro durante la cortina no la vuelve a cerrar
  const irMesa = async () => {
    if (yendo.current) return;
    yendo.current = true;
    if (!ajustes.onboarding) await guardar({ onboarding: true });
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setVista({ tipo: "mesa" });
    setCortina("cierra");
    setTimeout(() => { setVista({ tipo: "mesa" }); setCortina("abre"); }, 560);
    setTimeout(() => setCortina(null), 1500);
  };

  return (
    <>
      {vista.tipo === "cargando" && <div className="lienzo grid h-full place-items-center"><Spinner /></div>}
      {vista.tipo === "error" && <div className="lienzo grid h-full place-items-center p-8 text-cuerpo text-peligro">{vista.mensaje}</div>}
      {estado && vista.tipo === "bienvenida" && (
        <Bienvenida estado={estado} ajustes={ajustes} guardar={guardar} refrescar={refrescar} irMesa={irMesa} />
      )}
      {estado && vista.tipo === "mesa" && (
        <Explorador
          estado={estado}
          ajustes={ajustes}
          guardar={guardar}
          refrescar={refrescar}
          repetirBienvenida={async () => { await guardar({ onboarding: false }); yendo.current = false; setVista({ tipo: "bienvenida" }); }}
        />
      )}
      {cortina && <Cortina fase={cortina} />}
      <Toast.Provider placement="bottom" />
    </>
  );
}

const CORTE = [0.7, 0, 0.2, 1] as const;
function Cortina({ fase }: { fase: "cierra" | "abre" }) {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[60]">
      {fase === "cierra" ? (
        <>
          <motion.div className="absolute inset-0 bg-lienzo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }} />
          <motion.div className="absolute inset-x-0 top-1/2 h-px origin-left bg-tinta" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.5, ease: [0.65, 0, 0.35, 1] }} />
        </>
      ) : (
        <>
          <motion.div className="absolute inset-x-0 top-0 h-1/2 bg-lienzo" initial={{ y: 0 }} animate={{ y: "-100%" }} transition={{ duration: 0.85, ease: CORTE }}>
            <motion.div className="absolute inset-x-0 bottom-0 h-px bg-tinta" initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: 0.5, delay: 0.2 }} />
          </motion.div>
          <motion.div className="absolute inset-x-0 bottom-0 h-1/2 bg-lienzo" initial={{ y: 0 }} animate={{ y: "100%" }} transition={{ duration: 0.85, ease: CORTE }} />
        </>
      )}
    </div>
  );
}
