// Piezas que comparten la bienvenida y la mesa: el marco con el esquema vivo, el cursor de Claude,
// la píldora de la marca, las filas de conexión y las opciones en tarjeta.
import { Button, Label, Radio, RadioGroup, Spinner, toast } from "@heroui/react";
import { Check, Copy, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { llamar, type Estado } from "./api";
import { Marca } from "./Marca";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export async function copiar(t: string, aviso = "Copiado") {
  await llamar("copiar", t);
  toast(aviso, { timeout: 1800 });
}

/** Copiar en la misma píldora: el botón pasa a «Copiado» un momento, sin aviso aparte. */
export function BotonCopiar({ texto, etiqueta = "Copiar", soloIcono, className }: { texto: string | (() => Promise<string>); etiqueta?: string; soloIcono?: boolean; className?: string }) {
  const [hecho, setHecho] = useState<"" | "ok" | "fallo">("");
  const t = useRef(0);
  useEffect(() => () => clearTimeout(t.current), []);
  async function pulsar() {
    try {
      await llamar("copiar", typeof texto === "string" ? texto : await texto());
      setHecho("ok");
    } catch {
      setHecho("fallo");
    }
    clearTimeout(t.current);
    t.current = window.setTimeout(() => setHecho(""), 1600);
  }
  const dice = hecho === "ok" ? "Copiado" : hecho === "fallo" ? "No se pudo copiar" : etiqueta;
  return (
    <Button size="sm" variant="tertiary" isIconOnly={soloIcono} aria-label={soloIcono ? dice : undefined} className={className} onPress={pulsar}>
      {hecho === "ok" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      {!soloIcono && <span aria-live="polite">{dice}</span>}
    </Button>
  );
}

/** El SVG que devuelve el motor, tal cual. */
export function Svg({ svg, className, alto }: { svg: string; className?: string; alto?: boolean }) {
  return <div className={cx(alto ? "svg-ajustado-alto" : "svg-ajustado", className)} dangerouslySetInnerHTML={{ __html: svg }} />;
}

/** Un marco de pizarra: nombre encima, hoja blanca debajo. */
export function Marco({ titulo, extra, children, className, seleccionado }: { titulo: ReactNode; extra?: ReactNode; children: ReactNode; className?: string; seleccionado?: boolean }) {
  return (
    <figure className={cx("m-0 flex min-h-0 flex-col", className)}>
      <figcaption className="mb-1.5 flex items-center gap-2 px-0.5 text-meta text-gris">
        <span className={cx("truncate", seleccionado && "text-rojo")}>{titulo}</span>
        {extra}
      </figcaption>
      <div className={cx("relative min-h-0 flex-1 rounded-[4px] bg-white shadow-hoja transition-shadow", seleccionado ? "ring-2 ring-rojo" : "ring-1 ring-black/5")}>{children}</div>
    </figure>
  );
}

/** Opciones en tarjeta, una sola a la vez (radio accesible con flechas). */
export function Opciones({ valor, alCambiar, opciones, etiqueta, columnas = 1 }: {
  valor: string;
  alCambiar: (v: string) => void;
  opciones: { v: string; t: ReactNode; d?: ReactNode; icono?: ReactNode }[];
  etiqueta: string;
  columnas?: 1 | 2;
}) {
  return (
    <RadioGroup value={valor || null} onChange={alCambiar} aria-label={etiqueta} className={cx("grid gap-2", columnas === 2 && "grid-cols-2")}>
      {opciones.map((o) => (
        <Radio
          key={o.v}
          value={o.v}
          className={cx(
            "rounded-[4px] ring-1 ring-raya transition-[box-shadow,background-color]",
            "hover:bg-lienzo/60 has-[[data-selected=true]]:bg-rojo-suave/50 has-[[data-selected=true]]:ring-2 has-[[data-selected=true]]:ring-rojo has-[[data-focus-visible=true]]:ring-2 has-[[data-focus-visible=true]]:ring-rojo/60",
          )}
        >
          <Radio.Content className="flex w-full items-start gap-3 px-3.5 py-3">
            {o.icono}
            <span className="min-w-0 flex-1">
              <Label className="block text-cuerpo font-medium text-tinta">{o.t}</Label>
              {o.d && <span className="mt-0.5 block text-meta leading-snug font-normal text-gris">{o.d}</span>}
            </span>
            <Radio.Control className="mt-0.5 shrink-0 border-[1.5px] border-gris-claro"><Radio.Indicator /></Radio.Control>
          </Radio.Content>
        </Radio>
      ))}
    </RadioGroup>
  );
}

/** Estado de un programa: punto verde o gris con texto. */
export function Punto({ ok, texto }: { ok: boolean; texto: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-meta text-gris">
      <i className={cx("size-2 rounded-[4px]", ok ? "bg-ok shadow-[0_0_0_3px_rgb(31_157_85/0.15)]" : "bg-gris-claro")} />
      {texto}
    </span>
  );
}

/** Conectar Claude Desktop o Claude Code, con todo lo que hace falta si algo falla. */
export function FilaConexion({ cual, estado, refrescar, alConectar }: { cual: "desktop" | "code"; estado: Estado; refrescar: () => Promise<void>; alConectar?: () => void }) {
  const p = cual === "desktop" ? estado.desktop : estado.code;
  const [ocupado, setOcupado] = useState(false);
  const [nota, setNota] = useState<ReactNode>(null);
  const [fallo, setFallo] = useState("");
  const montado = useRef(true);
  useEffect(() => () => void (montado.current = false), []);
  const nombre = cual === "desktop" ? "Claude Desktop" : "Claude Code";
  const textoEstado = p.conectado ? "Conectado" : p.instalado ? "Sin conectar" : cual === "desktop" ? "No instalado" : "No encontrado";

  async function conectar() {
    setOcupado(true);
    setFallo("");
    try {
      if (cual === "desktop") {
        const r = await llamar("conectar-desktop");
        setNota(
          <>
            <p><b className="font-medium text-tinta">Cierra Claude Desktop del todo y vuelve a abrirlo.</b> Si solo cierras la ventana sigue abierto: en Windows, en la bandeja junto al reloj; en macOS, Cmd+Q.</p>
            {r?.copia && <p className="mt-1.5">Tu configuración anterior está guardada en <code className="seleccionable rounded-[4px] bg-lienzo px-1 text-mini">{r.copia}</code></p>}
          </>,
        );
        alConectar?.();
      } else {
        const r = await llamar("conectar-code");
        if (r.ok) {
          setNota(<p>Listo. Abre una sesión nueva de Claude Code y escribe <code className="rounded-[4px] bg-lienzo px-1 text-mini">/mcp</code> para verlo en la lista.</p>);
          alConectar?.();
        } else setFallo(r.salida || "No se pudo conectar.");
      }
      await refrescar();
    } catch (e) {
      setFallo((e as Error).message);
    } finally {
      if (montado.current) setOcupado(false);
    }
  }

  const orden = cual === "code" && (fallo || !p.instalado) && (
    <div className="mt-2.5">
      <p className="mb-1.5">O pega esto en tu terminal:</p>
      <div className="flex items-stretch gap-1.5">
        <code className="seleccionable min-w-0 flex-1 truncate rounded-[4px] bg-codigo px-2.5 py-2 font-mono text-mini text-white/90" title={estado.code.comando}>{estado.code.comando}</code>
        <BotonCopiar texto={estado.code.comando} etiqueta="Copiar comando" soloIcono />
      </div>
    </div>
  );

  return (
    <div className="rounded-[4px] p-3.5 ring-1 ring-raya">
      <div className="flex items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-[4px] bg-lienzo text-tinta ring-1 ring-raya">
          <Marca id="claude" className="text-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-fila font-medium text-tinta">{nombre}</div>
          <Punto ok={p.conectado} texto={textoEstado} />
        </div>
        <Button size="sm" variant={p.conectado ? "tertiary" : "primary"} isPending={ocupado} isDisabled={cual === "code" && !p.instalado} onPress={conectar}>
          {({ isPending }) => (isPending ? <Spinner size="sm" color="current" /> : p.conectado ? <><RefreshCw className="size-3.5" />Reconectar</> : "Conectar")}
        </Button>
      </div>
      <div className="text-meta leading-relaxed text-gris empty:hidden [&:has(*)]:mt-3">
        {nota}
        {fallo && <p className="text-peligro">{fallo}</p>}
        {cual === "desktop" && !p.instalado && !nota && <p>No encuentro Claude Desktop. Si lo tienes, conecta igualmente: se configurará al abrirlo.</p>}
        {cual === "code" && !p.instalado && <p>No encuentro el programa «claude» en este ordenador.</p>}
        {orden}
        {cual === "desktop" && (
          <p className="mt-2">
            Otra forma:{" "}
            <button className="cursor-pointer text-tinta underline decoration-raya underline-offset-2 hover:decoration-rojo" onClick={async () => { try { await llamar("abrir-mcpb"); toast("Acepta la instalación en Claude"); } catch (e) { toast.danger((e as Error).message); } }}>
              instalar el archivo .mcpb
            </button>{" "}
            desde Claude Desktop (Ajustes → Extensiones).
          </p>
        )}
      </div>
    </div>
  );
}

/** Cómo se enseña un nombre: sin extensión (ya va en la etiqueta) y, si viene con guiones, con espacios y mayúscula. */
export function titulo(nombre: string, archivo = true): string {
  let t = archivo ? nombre.replace(/\.(pdf|png|svg|docx|md)$/i, "") : nombre;
  if (!t.includes(" ") && /[-_]/.test(t)) t = t.replace(/[-_]+/g, " ").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}
