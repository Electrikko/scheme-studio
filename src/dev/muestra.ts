// Hoja de muestra: símbolos de QElectroTech redibujados, para elegir alias.
import { writeFileSync } from "node:fs";
import { emptyScene } from "../engine/scene";
import { compose } from "../engine/sheet";
import { TEMAS } from "../engine/theme";
import { svgToPng } from "../export/png";
import { getSymbol } from "../engine/symbols";

(async () => {
  const ids = process.argv.slice(3);
  const sc = emptyScene();
  ids.forEach((id, i) => {
    const s = getSymbol(id);
    sc.parts.push({ id: "p" + i, sym: id, x: (i % 8) * 80, y: Math.floor(i / 8) * 90, ref: String(i + 1), valor: id.split("/").pop()!.slice(0, 16) + " " + s.t.map((t) => t[2]).join(""), rotulo: "abajo" });
  });
  const sh = compose(sc, TEMAS.plano, { titulo: "Muestra" }, { formato: "ajustada", marco: "sencillo" });
  writeFileSync(process.argv[2], await svgToPng(sh.svg, sh.w, 150));
})();
