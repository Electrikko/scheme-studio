import { writeFileSync, readFileSync } from "node:fs";
import { dibujar } from "../engine/index";
import { svgToPng } from "../export/png";
(async () => {
  const spec = JSON.parse(readFileSync(process.argv[2], "utf8"));
  const out = process.argv[3];
  const sh = dibujar(spec);
  writeFileSync(out.replace(/\.png$/, ".svg"), sh.svg);
  writeFileSync(out, await svgToPng(sh.svg, sh.w, Number(process.argv[4] || 130)));
  console.log(out, sh.w.toFixed(0) + "x" + sh.h.toFixed(0));
})().catch((e) => { console.error(e); process.exit(1); });
