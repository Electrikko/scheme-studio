// Empaqueta el servidor MCP en build/servidor (lo que la app copia y conecta) y en release/scheme-studio.mcpb (Claude Desktop).
import { cpSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, renameSync } from "node:fs";
import { join, dirname } from "node:path";
import { zip } from "./zip.mjs";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const OUT = "build/servidor";
rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, "server"), { recursive: true });
cpSync("dist/mcp/server.js", join(OUT, "server/index.js"));
cpSync("assets", join(OUT, "assets"), { recursive: true });

// node_modules: solo los paquetes que el servidor no lleva dentro (y sus dependencias)
const externos = ["fontkit", "pdfkit", "svg-to-pdfkit", "@resvg/resvg-wasm"];
const hechos = new Set();
function copiar(nombre, desde = ".") {
  // resolución como Node: primero el node_modules anidado, luego el de la raíz
  const src = [join(desde, "node_modules", nombre), join("node_modules", nombre)].find((c) => existsSync(join(c, "package.json")));
  if (!src) throw new Error("No encuentro " + nombre);
  if (hechos.has(src)) return;
  hechos.add(src);
  cpSync(src, join(OUT, src), { recursive: true, filter: (f) => !/[\\/](test|tests|docs|examples|\.github)([\\/]|$)|\.(map|ts)$|(?<!LICENSE)\.md$/i.test(f.slice(src.length)) });
  const p = JSON.parse(readFileSync(join(src, "package.json"), "utf8"));
  for (const d of Object.keys(p.dependencies || {})) copiar(d, src);
}
for (const e of externos) copiar(e);
// el wasm de resvg ya está en assets
rmSync(join(OUT, "node_modules/@resvg/resvg-wasm/index_bg.wasm"), { force: true });

const manifest = {
  manifest_version: "0.3",
  name: "scheme-studio",
  display_name: "Scheme Studio",
  version: pkg.version,
  description: "Esquemas eléctricos al instante: funcional, multifilar, unifilar, cuadro y planta, en PDF, PNG, SVG o dentro de un DOCX.",
  long_description:
    "Cuando pidas un esquema eléctrico, Claude lo dibuja con Scheme Studio en estilo de plano azul con los símbolos de la norma IEC 60617, en vez de inventarlo. Los archivos se guardan en Documentos/Scheme Studio.",
  author: { name: "Electrikko" },
  license: pkg.license,
  keywords: ["electricidad", "esquemas", "unifilar", "IEC 60617", "FP"],
  server: {
    type: "node",
    entry_point: "server/index.js",
    mcp_config: { command: "node", args: ["${__dirname}/server/index.js"], env: { SCHEME_CARPETA: "${user_config.carpeta}" } },
  },
  user_config: {
    carpeta: { type: "directory", title: "Carpeta de salida", description: "Dónde se guardan los esquemas y documentos", default: "${DOCUMENTS}/Scheme Studio", required: false },
  },
  tools: [
    { name: "guia", description: "Formato de los esquemas, catálogo de aparatos y temas" },
    { name: "dibujar_esquema", description: "Dibuja un esquema eléctrico y lo guarda en PDF, PNG o SVG" },
    { name: "crear_documento", description: "Documento DOCX, PDF o Markdown con texto y esquemas" },
    { name: "buscar_simbolos", description: "Busca entre los 2100 símbolos IEC 60617" },
    { name: "leer_comentarios", description: "Lee los comentarios que dejas en un esquema o documento desde la app (llegan solos)" },
    { name: "resolver_comentarios", description: "Marca como hechos comentarios que la IA ha resuelto sin volver a guardar el archivo" },
  ],
  prompts: [{ name: "revisar_comentarios", description: "Lee los comentarios nuevos que has dejado en Scheme Studio y corrige los esquemas", text: "He dejado comentarios en Scheme Studio. Léelos con leer_comentarios y corrige cada esquema o documento según lo que pido en cada punto, guardándolo con el mismo nombre." }],
  compatibility: { platforms: ["darwin", "win32", "linux"], runtimes: { node: ">=18.0.0" } },
};
writeFileSync(join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2));
writeFileSync(join(OUT, "package.json"), JSON.stringify({ name: "scheme-studio-servidor", version: pkg.version, private: true, type: "commonjs" }, null, 2));
cpSync("LICENSE", join(OUT, "LICENSE"), { force: true });

mkdirSync("release", { recursive: true });
rmSync("release/scheme-studio.mcpb", { force: true });
zip(OUT, "release/scheme-studio.mcpb");
// copia para la app: electron-builder quita las carpetas node_modules de los recursos,
// así que viaja como «dependencias» y la app le devuelve el nombre al instalar el servidor
rmSync("build/servidor-app", { recursive: true, force: true });
cpSync(OUT, "build/servidor-app", { recursive: true });
renameSync("build/servidor-app/node_modules", "build/servidor-app/dependencias");
console.log("build/servidor y release/scheme-studio.mcpb listos");
