import { existsSync } from "node:fs";
import { join, dirname } from "node:path";

/** Carpeta assets/: junto al código empaquetado (dist/…), en el .mcpb o en la app de Electron. */
export function assetsDir(): string {
  if (process.env.SCHEME_ASSETS) return process.env.SCHEME_ASSETS;
  let d = __dirname;
  for (let i = 0; i < 6; i++) {
    for (const c of [join(d, "assets"), join(d, "app.asar.unpacked", "assets")]) {
      if (existsSync(join(c, "symbols", "qet.json"))) return c;
    }
    d = dirname(d);
  }
  throw new Error("No encuentro la carpeta assets de Scheme Studio");
}
