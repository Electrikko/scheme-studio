// Línea de órdenes: cajetin dibujar esquema.json salida.pdf · cajetin documento texto.md salida.docx
import { readFileSync } from "node:fs";
import { guardarEsquema } from "./export/index";
import { guardarDocumento } from "./export/doc";
import { searchSymbols } from "./engine/symbols";
import { TEMAS } from "./engine/theme";
import { limpiarAjustes } from "./app/seguridad";

/** Autor y centro para el pie de los documentos, de los ajustes de la app (SCHEME_AJUSTES) si los hay. */
function pie(): { autor?: string; centro?: string } {
  try {
    const a = limpiarAjustes(JSON.parse(readFileSync(process.env.SCHEME_AJUSTES || "", "utf8")));
    return { autor: a.autor as string | undefined, centro: a.centro as string | undefined };
  } catch {
    return {};
  }
}

const AYUDA = `Scheme Studio — esquemas eléctricos
  cajetin dibujar <esquema.json> <salida.svg|png|pdf> [dpi]
  cajetin documento <texto.md> <salida.docx|pdf|md> [título]
  cajetin simbolos <búsqueda>
  cajetin temas`;

async function main(a: string[]) {
  const [cmd, x, y, z] = a;
  if (cmd === "dibujar" && x && y) {
    const r = await guardarEsquema(JSON.parse(readFileSync(x, "utf8")), y, { dpi: z ? Number(z) : undefined });
    console.log(`${r.archivo} (${r.w.toFixed(0)} × ${r.h.toFixed(0)} mm)`);
  } else if (cmd === "documento" && x && y) {
    for (const f of await guardarDocumento(readFileSync(x, "utf8"), y, { titulo: z, pie: pie() })) console.log(f);
  } else if (cmd === "simbolos" && x) {
    for (const s of searchSymbols(a.slice(1).join(" "), 20)) console.log(`${s.id}  ·  ${s.nombre}  (${s.bornes} bornes)`);
  } else if (cmd === "temas") {
    for (const t of Object.values(TEMAS)) console.log(`${t.nombre}: ${t.descripcion}`);
  } else {
    console.log(AYUDA);
    process.exitCode = cmd ? 1 : 0;
  }
}
main(process.argv.slice(2)).catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
