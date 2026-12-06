// Instala las fuentes de los esquemas (Stack Sans Text y Jost, OFL, gratuitas) en la cuenta del usuario para que los DOCX se vean igual al editarlos en Word o LibreOffice.
import { join } from "node:path";
import { homedir } from "node:os";
import { existsSync, mkdirSync, copyFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { fontFiles } from "../engine/text";

const PESOS: Record<number, string> = { 300: "Light", 400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold" };

export function instalarFuentes(): number {
  let n = 0;
  const dir =
    process.platform === "win32"
      ? join(process.env.LOCALAPPDATA || join(homedir(), "AppData/Local"), "Microsoft/Windows/Fonts")
      : process.platform === "darwin"
        ? join(homedir(), "Library/Fonts")
        : join(process.env.XDG_DATA_HOME || join(homedir(), ".local/share"), "fonts");
  mkdirSync(dir, { recursive: true });
  for (const f of fontFiles()) {
    const nombre = `${f.family.replace(/\s+/g, "")}-${PESOS[f.weight] || f.weight}.ttf`;
    const dst = join(dir, nombre);
    if (existsSync(dst)) continue;
    copyFileSync(f.path, dst);
    n++;
    if (process.platform === "win32")
      execFile("reg", ["add", "HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Fonts", "/v", `${f.family} ${PESOS[f.weight] || f.weight} (TrueType)`, "/t", "REG_SZ", "/d", dst, "/f"], () => {});
  }
  if (n && process.platform === "linux") execFile("fc-cache", ["-f", dir], () => {});
  return n;
}
