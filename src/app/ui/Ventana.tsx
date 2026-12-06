// Barra de la ventana hecha por la app: zona para arrastrar y minimizar, maximizar y cerrar a la derecha.
// En macOS se quedan los semáforos del sistema (arriba a la izquierda) y aquí no se pinta nada.
import { Copy, Minus, Square, X } from "lucide-react";
import { useEffect, useState } from "react";
import { api, llamar } from "./api";
import { cx } from "./comunes";

let oyentes = new Set<(m: boolean) => void>();
api.alVentana?.((m) => oyentes.forEach((f) => f(m)));

export const esMac = () => navigator.userAgent.includes("Mac OS");

/** Los tres botones. `className` los coloca; el contenedor que los lleva debe tener la clase `arrastrable`. */
export function Controles({ className }: { className?: string }) {
  const [max, setMax] = useState(false);
  useEffect(() => { oyentes.add(setMax); return () => void oyentes.delete(setMax); }, []);
  if (esMac()) return null;
  const b = "no-arrastrable grid h-full w-11 cursor-default place-items-center text-gris transition-colors hover:bg-raya hover:text-tinta [&_svg]:size-3.5";
  return (
    <div className={cx("flex items-stretch", className || "h-9")}>
      <button className={b} aria-label="Minimizar" onClick={() => llamar("ventana", "minimizar")}><Minus /></button>
      <button className={b} aria-label={max ? "Restaurar" : "Maximizar"} onClick={() => llamar("ventana", "maximizar").then(setMax)}>
        {max ? <Copy className="-scale-x-100" /> : <Square className="!size-3" />}
      </button>
      <button className={cx(b, "hover:!bg-[#c42b1c] hover:!text-white")} aria-label="Cerrar" onClick={() => llamar("ventana", "cerrar")}><X /></button>
    </div>
  );
}
