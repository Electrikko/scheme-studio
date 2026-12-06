// Compila con esbuild: motor + exportadores + servidor MCP + app de Electron + pruebas.
import { build } from "esbuild";
import { readdirSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
const common = { bundle: true, platform: "node", target: "node20", format: "cjs", sourcemap: false, logLevel: "warning",
  external: ["electron", "fontkit", "pdfkit", "svg-to-pdfkit", "@resvg/resvg-wasm"] };
const entries = {
  "dist/mcp/server": "src/mcp/main.ts",
  "dist/cli": "src/cli.ts",
  "dist/app/main": "src/app/main.ts",
  "dist/app/preload": "src/app/preload.ts",
};
for (const [out, src] of Object.entries(entries))
  if (existsSync(src)) await build({ ...common, entryPoints: [src], outfile: out + ".js" });
if (existsSync("src/test")) for (const f of readdirSync("src/test").filter((f) => f.endsWith(".ts")))
  await build({ ...common, entryPoints: ["src/test/" + f], outfile: "dist/test/" + f.replace(/\.ts$/, ".js") });
if (existsSync("src/dev")) for (const f of readdirSync("src/dev").filter((f) => f.endsWith(".ts")))
  await build({ ...common, entryPoints: ["src/dev/" + f], outfile: "dist/dev/" + f.replace(/\.ts$/, ".js") });
// interfaz de la app: React + HeroUI con Vite (vite.ui.config.mjs)
if (existsSync("src/app/ui/main.tsx")) {
  execFileSync(process.execPath, ["scripts/heroui.mjs"], { stdio: "inherit" });
  execFileSync(process.execPath, ["node_modules/vite/bin/vite.js", "build", "-c", "vite.ui.config.mjs"], { stdio: "inherit" });
}
console.log("compilado");
