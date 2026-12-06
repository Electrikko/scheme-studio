// Lo que se abre desde el clic derecho de la mesa: conexión y acerca de (tema y modo está en TemaModo.tsx).
import { Button, Spinner } from "@heroui/react";
import { useCallback, useEffect, useState } from "react";
import { llamar, type Estado } from "./api";
import { BotonCopiar, FilaConexion, Punto } from "./comunes";
import { Marca } from "./Marca";

// ───────── conexión ─────────
interface EstadoCliente { id: string; nombre: string; que: string; instalado: boolean; conectado: boolean; archivo: string; despues: string; error?: string }
interface Clientes { lista: EstadoCliente[]; noCompatibles: { id: string; nombre: string; motivo: string }[]; bloque: string }

export function useClientes() {
  const [c, setC] = useState<Clientes | null>(null);
  const cargar = useCallback(() => llamar<Clientes>("clientes").then(setC).catch(() => {}), []);
  useEffect(() => void cargar(), [cargar]);
  return [c, cargar] as const;
}

/** Todas las apps de IA: las de Claude, las que se conectan escribiendo su archivo y las que no pueden. */
export function PanelConexion({ estado, refrescar, solo }: { estado: Estado; refrescar: () => Promise<void>; solo?: string[] }) {
  const [c, cargar] = useClientes();
  const ver = (id: string) => !solo || solo.includes(id);
  const lista = (c?.lista || []).filter((x) => ver(x.id)).sort((a, b) => Number(b.instalado) - Number(a.instalado));
  return (
    <div className="space-y-2.5">
      {!solo && <p className="mb-3 text-meta text-gris">La app se conecta por MCP a las apps de IA que lo admiten. Se añade una entrada a su configuración y se guarda una copia de la anterior.</p>}
      {ver("claude-desktop") && <FilaConexion cual="desktop" estado={estado} refrescar={refrescar} />}
      {ver("claude-code") && <FilaConexion cual="code" estado={estado} refrescar={refrescar} />}
      {lista.map((x) => <FilaCliente key={x.id} c={x} recargar={cargar} />)}
      {!solo && c && (
        <>
          <details className="group rounded-[4px] px-3.5 py-3 ring-1 ring-raya">
            <summary className="cursor-pointer text-ui font-medium text-tinta">Otra app con MCP</summary>
            <p className="mt-2 text-meta text-gris">Si tu app admite servidores MCP locales (stdio), pega esto en su configuración:</p>
            <pre className="seleccionable mt-2 rounded-[4px] bg-codigo p-3 font-mono text-mini break-all whitespace-pre-wrap text-white/90">{c.bloque}</pre>
            <BotonCopiar texto={c.bloque} className="mt-2" />
          </details>
          <div className="pt-2">
            <h3 className="mb-1.5 text-meta font-semibold text-gris">No se pueden conectar</h3>
            <ul className="space-y-1 text-meta text-gris">
              {c.noCompatibles.map((n) => <li key={n.id}><b className="font-medium text-tinta">{n.nombre}.</b> {n.motivo}</li>)}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}

function FilaCliente({ c, recargar }: { c: EstadoCliente; recargar: () => void }) {
  const [ocupado, setOcupado] = useState(false);
  const [hecho, setHecho] = useState(false);
  const [fallo, setFallo] = useState(c.error || "");
  async function conectar() {
    setOcupado(true);
    setFallo("");
    try {
      await llamar("conectar-cliente", c.id);
      setHecho(true);
      recargar();
    } catch (e) {
      setFallo((e as Error).message);
    } finally {
      setOcupado(false);
    }
  }
  return (
    <div className="rounded-[4px] p-3.5 ring-1 ring-raya">
      <div className="flex items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-[4px] bg-lienzo text-tinta ring-1 ring-raya">
          <Marca id={c.id} className="text-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-fila font-medium text-tinta">{c.nombre} <span className="text-meta font-normal text-gris">· {c.que}</span></div>
          <Punto ok={c.conectado} texto={c.conectado ? "Conectado" : c.instalado ? "Sin conectar" : "No encontrado"} />
        </div>
        <Button size="sm" variant={c.conectado ? "tertiary" : "primary"} isPending={ocupado} onPress={conectar}>
          {({ isPending }) => (isPending ? <Spinner size="sm" color="current" /> : c.conectado ? "Reconectar" : "Conectar")}
        </Button>
      </div>
      {(hecho || fallo || (!c.instalado && !c.conectado)) && (
        <div className="mt-3 text-meta leading-relaxed text-gris">
          {hecho && <p>{c.despues}</p>}
          {!hecho && !c.instalado && !c.conectado && <p>No la encuentro en este ordenador. Si la tienes, conecta igualmente: se configurará al abrirla.</p>}
          {fallo && (
            <>
              <p className="text-peligro">{fallo}</p>
              <BotonCopiar texto={() => llamar<string>("bloque-cliente", c.id)} etiqueta="Copiar el bloque" className="mt-2" />
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ───────── acerca ─────────
export function PanelAcerca({ estado }: { estado: Estado }) {
  const enlace = (url: string, t: string) => (
    <button className="cursor-pointer text-tinta underline decoration-raya underline-offset-2 hover:decoration-rojo" onClick={() => llamar("enlace", url)}>{t}</button>
  );
  return (
    <div className="space-y-3 text-meta leading-relaxed text-gris">
      <p><b className="font-semibold text-tinta">Versión {estado.version}</b> · software libre con licencia GPL-3.0.</p>
      <p>Símbolos de la norma IEC 60617, dibujados a partir de la colección de {enlace("https://qelectrotech.org/", "QElectroTech")} (CC-BY 3.0). Gracias a su comunidad.</p>
      <p>Tipografía Stack Sans, en la aplicación y en los esquemas (SIL Open Font License 1.1). En los signos que no trae se usan los de Jost y Geist (OFL) y DejaVu Sans (licencia libre de Bitstream Vera): Ω, µ, Δ, φ, √, ≤, ≥, →.</p>
      <p>Nada sale de tu ordenador: ni cuenta, ni estadísticas, ni nube.</p>
      <p>{enlace("https://github.com/", "Código fuente en GitHub")}</p>
    </div>
  );
}
