// Carpeta donde se guardan los esquemas (la comparten el servidor y la app).
import { isAbsolute, join, normalize, resolve } from "node:path";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";

/** Documentos del usuario (en Linux, la de xdg-user-dir: «Documentos» en español). */
function documentos(): string {
  let docs = join(homedir(), "Documents");
  if (process.platform === "linux") {
    try {
      const d = execFileSync("xdg-user-dir", ["DOCUMENTS"], { encoding: "utf8" }).trim();
      if (d && d !== homedir()) docs = d;
    } catch {
      if (existsSync(join(homedir(), "Documentos"))) docs = join(homedir(), "Documentos");
    }
  }
  return docs;
}

/** Carpeta de salida: SCHEME_CARPETA, o «Scheme Studio» dentro de Documentos.
 *  Algunas apps (Claude Desktop en Linux) pasan «${DOCUMENTS}/Scheme Studio» sin sustituir: se resuelve aquí,
 *  y lo que siga sin ser una ruta absoluta vuelve a la carpeta de siempre en vez de crearse junto al proceso. */
export function carpetaSalida(): string {
  const porDefecto = () => join(documentos(), "Scheme Studio");
  const env = process.env.SCHEME_CARPETA?.trim();
  if (!env) return porDefecto();
  const ruta = env
    .replace(/\$\{DOCUMENTS\}/g, () => documentos())
    .replace(/\$\{HOME\}/g, () => homedir())
    .replace(/^~(?=$|[\\/])/, () => homedir());
  return ruta.includes("${") || !isAbsolute(ruta) ? porDefecto() : normalize(ruta); // en Windows, «Documents/Scheme Studio» con una sola barra
}


/** Miniatura de un PDF o DOCX: la guarda el servidor al crearlo y la lee la app (carpeta de datos de la app). */
export function rutaMiniatura(dirDatos: string, archivo: string): string {
  return join(dirDatos, "miniaturas", createHash("sha1").update(resolve(archivo)).digest("hex").slice(0, 20) + ".png");
}
