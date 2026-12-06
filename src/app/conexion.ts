// Conectar Scheme Studio con Claude Desktop (claude_desktop_config.json) y Claude Code (claude mcp add).
// El servidor se copia a la carpeta de datos de la app para que su ruta no cambie entre versiones
// (en AppImage la app se monta cada vez en una carpeta temporal distinta).
import { app, shell } from "electron";
import { join, dirname, basename, sep } from "node:path";
import { homedir } from "node:os";
import { existsSync, readFileSync, writeFileSync, cpSync, rmSync, renameSync } from "node:fs";
import { execFile } from "node:child_process";

import { NOMBRE, leerConfig, escribirSeguro } from "./clientes";
export { NOMBRE };

/** Carpeta del servidor empaquetado (build/servidor en desarrollo, resources/servidor instalado). */
export function servidorOrigen(): string {
  const c = [join(process.resourcesPath || "", "servidor"), join(app.getAppPath(), "build/servidor-app")];
  const d = c.find((p) => existsSync(join(p, "server/index.js")));
  if (!d) throw new Error("No encuentro el servidor de Scheme Studio dentro de la app.");
  return d;
}

export function servidorInstalado(): string {
  return join(app.getPath("userData"), "servidor");
}

export function archivoAjustes(): string {
  return join(app.getPath("userData"), "ajustes.json");
}

/** Copia el servidor a la carpeta de datos si falta o es de otra versión. */
export function instalarServidor(): string {
  const dst = servidorInstalado();
  const vSrc = leerJson(join(servidorOrigen(), "manifest.json"))?.version;
  const vDst = leerJson(join(dst, "manifest.json"))?.version;
  if (vSrc !== vDst || !app.isPackaged) {
    rmSync(dst, { recursive: true, force: true });
    cpSync(servidorOrigen(), dst, { recursive: true });
    if (existsSync(join(dst, "dependencias"))) renameSync(join(dst, "dependencias"), join(dst, "node_modules"));
  }
  return join(dst, "server/index.js");
}

/** Ejecutable que hace de Node: la propia app con ELECTRON_RUN_AS_NODE=1.
 *  En AppImage la app vive en un montaje temporal que cambia cada vez (y sin FUSE ni arranca),
 *  así que se copia el motor de Electron a la carpeta de datos una vez. */
export function ejecutable(): string {
  if (!process.env.APPIMAGE) return process.execPath;
  const dst = join(app.getPath("userData"), "motor");
  const bin = join(dst, basename(process.execPath));
  const marca = join(dst, "version.txt");
  const v = `${app.getVersion()} ${process.versions.electron}`;
  if (!existsSync(bin) || (existsSync(marca) ? readFileSync(marca, "utf8") : "") !== v) {
    rmSync(dst, { recursive: true, force: true });
    // solo el ejecutable y sus bibliotecas: la app (resources) no hace falta para hacer de Node
    cpSync(dirname(process.execPath), dst, { recursive: true, filter: (f) => !f.includes(`${sep}resources${sep}`) && !f.endsWith(`${sep}resources`) });
    writeFileSync(marca, v);
  }
  return bin;
}

export function entradaMcp() {
  return {
    command: ejecutable(),
    args: [join(servidorInstalado(), "server/index.js")],
    env: { ELECTRON_RUN_AS_NODE: "1", SCHEME_AJUSTES: archivoAjustes() },
  };
}

// ───────── Claude Desktop ─────────
export function configDesktop(): string {
  if (process.env.SCHEME_CLAUDE_CONFIG) return process.env.SCHEME_CLAUDE_CONFIG;
  const base =
    process.platform === "win32"
      ? process.env.APPDATA || join(homedir(), "AppData/Roaming")
      : process.platform === "darwin"
        ? join(homedir(), "Library/Application Support")
        : process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
  return join(base, "Claude", "claude_desktop_config.json");
}

export function estadoDesktop() {
  const f = configDesktop();
  const instalado = existsSync(dirname(f));
  const cfg = leerJson(f);
  const e = cfg?.mcpServers?.[NOMBRE];
  const esperado = process.env.APPIMAGE ? join(app.getPath("userData"), "motor", basename(process.execPath)) : process.execPath;
  return { instalado, conectado: !!e, actual: !!e && e.command === esperado && existsSync(esperado), config: f };
}

export function conectarDesktop(): { copia?: string; config: string } {
  instalarServidor();
  const f = configDesktop();
  const r = leerConfig(f);
  if (!r.ok) throw new Error(`El archivo de configuración de Claude no es JSON válido (${f}). Arréglalo o bórralo y vuelve a probar.`);
  const cfg = r.datos;
  if (cfg.mcpServers !== undefined && (typeof cfg.mcpServers !== "object" || Array.isArray(cfg.mcpServers))) throw new Error(`«mcpServers» en ${f} no es un objeto. No lo toco.`);
  cfg.mcpServers = { ...(cfg.mcpServers || {}), [NOMBRE]: entradaMcp() };
  const copia = escribirSeguro(f, JSON.stringify(cfg, null, 2) + "\n");
  return { copia, config: f };
}

export function desconectarDesktop() {
  const f = configDesktop();
  const cfg = leerJson(f);
  if (cfg?.mcpServers?.[NOMBRE]) {
    delete cfg.mcpServers[NOMBRE];
    escribirSeguro(f, JSON.stringify(cfg, null, 2) + "\n");
  }
}

/** Alternativa: abrir el .mcpb con Claude Desktop (usa el Node que trae Claude). */
export async function abrirMcpb(): Promise<string> {
  const c = [join(process.resourcesPath || "", "scheme-studio.mcpb"), join(app.getAppPath(), "release/scheme-studio.mcpb")].find(existsSync);
  if (!c) throw new Error("No encuentro scheme-studio.mcpb.");
  const r = await shell.openPath(c);
  if (r) throw new Error(r);
  return c;
}

// ───────── Claude Code ─────────
function candidatosClaude(): string[] {
  const h = homedir();
  if (process.platform === "win32")
    return [join(h, ".local/bin/claude.exe"), join(process.env.APPDATA || "", "npm/claude.cmd"), join(h, ".claude/local/claude.exe")];
  return [join(h, ".local/bin/claude"), join(h, ".claude/local/claude"), "/usr/local/bin/claude", "/opt/homebrew/bin/claude", "/usr/bin/claude", join(h, ".npm-global/bin/claude")];
}

function correr(cmd: string, args: string[]): Promise<{ ok: boolean; out: string }> {
  return new Promise((res) => {
    // claude.cmd (npm en Windows) necesita la consola: cada argumento entre comillas, que en Windows no pueden ir en una ruta
    const consola = process.platform === "win32" && /\.(cmd|bat)$/i.test(cmd);
    if (consola) args = args.map((x) => `"${x.replace(/"/g, "")}"`);
    execFile(consola ? `"${cmd}"` : cmd, args, { timeout: 30000, shell: consola, env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined } }, (err, so, se) =>
      res({ ok: !err, out: (so || "") + (se || "") }),
    );
  });
}

export async function buscarClaudeCode(): Promise<string | null> {
  for (const c of candidatosClaude()) if (existsSync(c)) return c;
  // la terminal del usuario puede tenerlo en otro sitio
  if (process.platform !== "win32") {
    const r = await correr(process.env.SHELL || "/bin/bash", ["-lc", "command -v claude"]);
    const p = r.out.trim().split("\n").pop();
    if (r.ok && p && existsSync(p)) return p;
  } else {
    const r = await correr("where", ["claude"]);
    const p = r.out.trim().split(/\r?\n/)[0];
    if (r.ok && p && existsSync(p)) return p;
  }
  return null;
}

export function comandoClaudeCode(): string {
  const e = entradaMcp();
  // para pegar en la terminal: comillas simples en macOS y Linux (nada se expande), dobles en Windows
  const q = (s: string) => (process.platform === "win32" ? (/[\s&^|<>()]/.test(s) ? `"${s}"` : s) : /^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`);
  return `claude mcp add --scope user ${NOMBRE} -e ELECTRON_RUN_AS_NODE=1 -e ${q("SCHEME_AJUSTES=" + e.env.SCHEME_AJUSTES)} -- ${q(e.command)} ${q(e.args[0])}`;
}

export async function estadoCode() {
  const bin = await buscarClaudeCode();
  if (!bin) return { instalado: false, conectado: false, comando: comandoClaudeCode() };
  // ~/.claude.json guarda los servidores de ámbito usuario
  const cfg = leerJson(join(homedir(), ".claude.json"));
  return { instalado: true, conectado: !!cfg?.mcpServers?.[NOMBRE], bin, comando: comandoClaudeCode() };
}

export async function conectarCode(): Promise<{ ok: boolean; salida: string; comando: string }> {
  instalarServidor();
  const bin = await buscarClaudeCode();
  const comando = comandoClaudeCode();
  if (!bin) return { ok: false, salida: "No encuentro Claude Code en este ordenador. Copia el comando y pégalo en la terminal donde usas Claude Code.", comando };
  await correr(bin, ["mcp", "remove", "--scope", "user", NOMBRE]);
  const e = entradaMcp();
  const r = await correr(bin, ["mcp", "add", "--scope", "user", NOMBRE, "-e", "ELECTRON_RUN_AS_NODE=1", "-e", `SCHEME_AJUSTES=${e.env.SCHEME_AJUSTES}`, "--", e.command, e.args[0]]);
  return { ok: r.ok, salida: r.out.trim(), comando };
}

function leerJson(f: string): any {
  try {
    return JSON.parse(readFileSync(f, "utf8"));
  } catch {
    return null;
  }
}
