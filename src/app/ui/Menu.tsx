// Menú del clic derecho, compacto como el de una app de escritorio: se abre donde se hizo clic y,
// si no cabe, hacia arriba o hacia la izquierda; nunca con scroll. Lo usan el explorador y el visor.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { cx } from "./comunes";

export type Item = { id: string; t: string; tecla?: string; i?: ReactNode; peligro?: boolean; f: () => void } | "-";

const MARGEN = 6;

export function MenuContextual({ x, y, items, cerrar }: { x: number; y: number; items: Item[]; cerrar: () => void }) {
  const caja = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const el = caja.current;
    if (!el) return;
    const { width: w, height: h } = el.getBoundingClientRect();
    const left = x + w + MARGEN > innerWidth ? Math.max(MARGEN, x - w) : x;
    const top = y + h + MARGEN > innerHeight ? Math.max(MARGEN, Math.min(y - h, innerHeight - h - MARGEN)) : y;
    setPos({ left, top });
    el.querySelector<HTMLElement>("[role=menuitem]")?.focus({ preventScroll: true });
  }, [x, y]);

  useEffect(() => {
    const fuera = (ev: Event) => { if (!caja.current?.contains(ev.target as Node)) cerrar(); };
    const salir = () => cerrar();
    // si el foco se fue del menú (un clic en una raya), Escape lo cierra igual
    const tecla = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && !caja.current?.contains(document.activeElement)) { ev.preventDefault(); ev.stopPropagation(); cerrar(); }
    };
    window.addEventListener("keydown", tecla, true);
    window.addEventListener("pointerdown", fuera, true);
    window.addEventListener("contextmenu", fuera, true);
    window.addEventListener("blur", salir);
    window.addEventListener("resize", salir);
    window.addEventListener("wheel", salir, { passive: true });
    return () => {
      window.removeEventListener("keydown", tecla, true);
      window.removeEventListener("pointerdown", fuera, true);
      window.removeEventListener("contextmenu", fuera, true);
      window.removeEventListener("blur", salir);
      window.removeEventListener("resize", salir);
      window.removeEventListener("wheel", salir);
    };
  }, [cerrar]);

  const elegir = (f: () => void) => { cerrar(); f(); };
  const teclas = (ev: React.KeyboardEvent) => {
    const todos = [...(caja.current?.querySelectorAll<HTMLElement>("[role=menuitem]") || [])];
    const i = todos.indexOf(document.activeElement as HTMLElement);
    const ir = (n: number) => { ev.preventDefault(); todos[(n + todos.length) % todos.length]?.focus(); };
    if (ev.key === "ArrowDown") ir(i + 1);
    else if (ev.key === "ArrowUp") ir(i - 1);
    else if (ev.key === "Home") ir(0);
    else if (ev.key === "End") ir(todos.length - 1);
    else if (ev.key === "Escape" || ev.key === "Tab") { ev.preventDefault(); ev.stopPropagation(); cerrar(); }
  };

  return (
    <motion.div
      ref={caja}
      role="menu"
      aria-label="Opciones"
      onKeyDown={teclas}
      onMouseDown={(ev) => ev.preventDefault()}
      onContextMenu={(ev) => { ev.preventDefault(); ev.stopPropagation(); }}
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: pos ? 1 : 0, scale: 1 }}
      transition={{ duration: 0.08 }}
      style={{ left: pos?.left ?? x, top: pos?.top ?? y, transformOrigin: "top left" }}
      className="flota fixed z-50 min-w-[190px] py-1 text-[12.5px] text-tinta"
    >
      {items.map((it, k) =>
        it === "-" ? (
          <div key={"s" + k} role="separator" className="mx-2 my-1 h-px bg-raya" />
        ) : (
          <button
            key={it.id}
            role="menuitem"
            tabIndex={-1}
            onClick={() => elegir(it.f)}
            onPointerEnter={(ev) => ev.currentTarget.focus({ preventScroll: true })}
            className={cx(
              "mx-1 flex h-[26px] w-[calc(100%-8px)] items-center gap-2 rounded-[3px] px-2 text-left outline-none focus:bg-raya [&_svg]:size-3.5",
              it.peligro ? "text-peligro [&_svg]:text-peligro" : "[&_svg]:text-gris",
            )}
          >
            {it.i ?? <span className="size-3.5" />}
            <span className="flex-1 whitespace-nowrap">{it.t}</span>
            {it.tecla && <span className="pl-4 text-[11px] text-gris-claro">{it.tecla}</span>}
          </button>
        ),
      )}
    </motion.div>
  );
}
