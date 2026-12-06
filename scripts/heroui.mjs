// El CSS de HeroUI solo de las piezas que usa la app. «@heroui/styles/components/index.css» trae los 86 componentes
// (413 KB de los 590 KB de CSS que se cargan antes de pintar nada) y la app usa una docena. Este script mira qué se
// importa de "@heroui/react" en src/, sigue lo que cada pieza usa por dentro (Calendar usa el selector de año…) y
// escribe src/heroui.css con esas, en el orden de HeroUI (el orden importa para que unas pisen a otras).
// Va en `npm run dev` y `npm run build`: una pieza nueva de HeroUI trae su CSS sola. Con --comprobar solo mira.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REACT = path.join(RAIZ, "node_modules/@heroui/react/dist");
const ESTILOS = path.join(RAIZ, "node_modules/@heroui/styles/dist/components");
const SALIDA = path.join(RAIZ, "src/app/ui/heroui.css");
// las compartidas, que HeroUI pide importar siempre primero
const SIEMPRE = ["close-button", "description", "error-message", "field-error", "label"];

function archivos(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? archivos(path.join(dir, e.name)) : /\.(tsx?|jsx?)$/.test(e.name) ? [path.join(dir, e.name)] : []);
}

// lo que la app importa de @heroui/react
const usados = new Set();
for (const f of archivos(path.join(RAIZ, "src/app/ui"))) {
  for (const m of fs.readFileSync(f, "utf8").matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*["']@heroui\/react["']/g))
    for (const n of m[1].split(",")) { const x = n.trim().split(/\s+as\s+/)[0].replace(/^type\s+/, ""); if (x) usados.add(x); }
}

// de qué archivo sale cada nombre exportado
const indice = fs.readFileSync(path.join(REACT, "index.js"), "utf8");
const origen = new Map();
for (const m of indice.matchAll(/export\s*\{([^}]*)\}\s*from\s*'(\.[^']+)'/g))
  for (const n of m[1].split(",")) origen.set(n.trim().split(/\s+as\s+/).pop(), path.join(REACT, m[2]));

// lo que usa cada archivo por dentro (imports relativos) y qué estilos pide (xxxVariants de @heroui/styles)
// cada xxxVariants, a su CSS: lo dice el propio @heroui/styles (listboxVariants sale de list-box/, textFieldVariants de textfield/)
const hoja = new Map();
for (const d of fs.readdirSync(ESTILOS, { withFileTypes: true }).filter((e) => e.isDirectory())) {
  const ix = path.join(ESTILOS, d.name, "index.js");
  if (fs.existsSync(ix)) for (const m of fs.readFileSync(ix, "utf8").matchAll(/(\w+Variants)/g)) hoja.set(m[1], d.name);
}
const piezas = new Set(), vistos = new Set();
const kebab = (s) => hoja.get(s) ?? s.replace(/Variants$/, "").replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
function seguir(f) {
  if (vistos.has(f) || !fs.existsSync(f)) return;
  vistos.add(f);
  const js = fs.readFileSync(f, "utf8");
  for (const m of js.matchAll(/\{([^}]*)\}\s*from\s*'@heroui\/styles'/g))
    for (const n of m[1].split(",")) { const x = n.trim().split(/\s+as\s+/)[0]; if (x.endsWith("Variants")) piezas.add(kebab(x)); }
  for (const m of js.matchAll(/from\s*'(\.{1,2}\/[^']+)'/g)) seguir(path.resolve(path.dirname(f), m[1]));
}
const desconocidos = [];
for (const n of usados) {
  if (origen.has(n)) seguir(origen.get(n));
  else if (!/^[a-z]/.test(n) && !/^(use|I18nProvider|RouterProvider)/.test(n)) desconocidos.push(n);
}
if (desconocidos.length) console.warn(`heroui.mjs: no sé de dónde salen ${desconocidos.join(", ")}; si son componentes, revisa src/heroui.css`);

const orden = [...fs.readFileSync(path.join(ESTILOS, "index.css"), "utf8").matchAll(/@import "\.\/([\w-]+)\.css"/g)].map((m) => m[1]);
const lista = orden.filter((n) => SIEMPRE.includes(n) || piezas.has(n));
const sobran = [...piezas].filter((n) => !orden.includes(n) && fs.existsSync(path.join(ESTILOS, `${n}.css`)));
const css = [
  "/* Generado por heroui.mjs (npm run dev / build): el CSS de HeroUI solo de las piezas que usa la app, en su orden. */",
  ...[...lista, ...sobran].map((n) => `@import "@heroui/styles/components/${n}.css";`),
  "",
].join("\n");
if (!fs.existsSync(SALIDA) || fs.readFileSync(SALIDA, "utf8") !== css) {
  if (process.argv.includes("--comprobar")) {          // las pruebas: src/heroui.css tiene que estar al día
    console.error("src/heroui.css no está al día con lo que se usa de HeroUI: npm run build (o node heroui.mjs)");
    process.exit(1);
  }
  fs.writeFileSync(SALIDA, css);
  console.log(`heroui.mjs: src/heroui.css con ${lista.length + sobran.length} piezas de ${orden.length}`);
}
