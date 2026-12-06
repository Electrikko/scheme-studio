// SVG → PNG con resvg (WebAssembly: funciona igual en Windows, macOS y Linux, sin binarios nativos).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { assetsDir } from "../engine/paths";
import { fontFiles } from "../engine/text";

// eslint-disable-next-line @typescript-eslint/no-var-requires
const resvg = require("@resvg/resvg-wasm");
let ready: Promise<void> | null = null;
let fonts: Uint8Array[] | null = null;

async function init() {
  if (!ready) ready = resvg.initWasm(readFileSync(join(assetsDir(), "resvg.wasm")));
  await ready;
  if (!fonts) fonts = fontFiles().map((f) => new Uint8Array(readFileSync(f.path)));
}

/** dpi: 200 por defecto (nítido impreso y en pantalla). widthMm: ancho del SVG en mm. */
export async function svgToPng(svg: string, widthMm: number, dpi = 200): Promise<Buffer> {
  await init();
  const px = Math.round((widthMm / 25.4) * dpi);
  const r = new resvg.Resvg(svg, {
    fitTo: { mode: "width", value: px },
    font: { fontBuffers: fonts!, defaultFontFamily: "Stack Sans Text", sansSerifFamily: "Stack Sans Text" },
    shapeRendering: 2,
    textRendering: 2,
  });
  const img = r.render();
  const png = Buffer.from(img.asPng());
  img.free?.();
  r.free();
  return png;
}
