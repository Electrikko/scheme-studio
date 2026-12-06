// Las aplicaciones de IA que pueden usar Scheme Studio por MCP (servidor local por stdio) y cómo se conecta cada una.
// Sin Electron: lo prueban los tests con una carpeta personal falsa (SCHEME_HOME).
// Reglas al tocar la configuración de otra app:
//  - se lee entera y, si no es JSON válido, no se toca (se avisa y se ofrece copiar el bloque a mano);
//  - la primera vez se guarda una copia «.antes-de-scheme-studio»;
//  - se escribe en un archivo temporal y se renombra, para no dejarla a medias;
//  - solo se cambia la entrada «scheme-studio»; lo demás se queda igual.
import { join, dirname } from "node:path";
import { homedir } from "node:os";
import { existsSync, readFileSync, writeFileSync, mkdirSync, copyFileSync, renameSync } from "node:fs";

export const NOMBRE = "scheme-studio";
export interface Entrada { command: string; args: string[]; env: Record<string, string> }
export type Formato = "mcpServers" | "vscode" | "toml";

export interface Cliente {
  id: string;
  nombre: string;
  /** Qué es, en pocas palabras */
  que: string;
  formato: Formato;
  /** Archivo de configuración (en la carpeta del usuario) */
  archivo: () => string;
  /** Carpeta que existe si la app está instalada o se ha usado */
  señal: () => string;
  /** Qué hacer después de conectar */
  despues: string;
}

export const casa = () => process.env.SCHEME_HOME || homedir();
function datosApp(): string {
  if (process.platform === "win32") return process.env.APPDATA || join(casa(), "AppData/Roaming");
  if (process.platform === "darwin") return join(casa(), "Library/Application Support");
  return process.env.SCHEME_HOME ? join(casa(), ".config") : process.env.XDG_CONFIG_HOME || join(casa(), ".config");
}

/** Las que se conectan escribiendo su archivo. Claude Desktop y Claude Code van aparte (conexion.ts). */
export const CLIENTES: Cliente[] = [
  {
    id: "cursor", nombre: "Cursor", que: "Editor de código con IA", formato: "mcpServers",
    archivo: () => join(casa(), ".cursor", "mcp.json"), señal: () => join(casa(), ".cursor"),
    despues: "Reinicia Cursor. En Ajustes → MCP verás scheme-studio; pide el esquema en el chat en modo Agent.",
  },
  {
    id: "vscode", nombre: "VS Code · GitHub Copilot", que: "Copilot Chat en modo Agente", formato: "vscode",
    archivo: () => join(datosApp(), "Code", "User", "mcp.json"), señal: () => join(datosApp(), "Code", "User"),
    despues: "Reinicia VS Code y abre el chat de Copilot en modo Agente: scheme-studio sale en la lista de herramientas.",
  },
  {
    id: "windsurf", nombre: "Windsurf", que: "Editor con Cascade", formato: "mcpServers",
    archivo: () => join(casa(), ".codeium", "windsurf", "mcp_config.json"), señal: () => join(casa(), ".codeium", "windsurf"),
    despues: "En Cascade, abre el panel de MCP (icono del martillo) y pulsa Refresh.",
  },
  {
    id: "gemini", nombre: "Gemini CLI", que: "Gemini en la terminal", formato: "mcpServers",
    archivo: () => join(casa(), ".gemini", "settings.json"), señal: () => join(casa(), ".gemini"),
    despues: "Abre una sesión nueva de gemini y escribe /mcp para verlo en la lista.",
  },
  {
    id: "codex", nombre: "Codex CLI", que: "El agente de OpenAI en la terminal", formato: "toml",
    archivo: () => join(casa(), ".codex", "config.toml"), señal: () => join(casa(), ".codex"),
    despues: "Abre una sesión nueva de codex y escribe /mcp para verlo en la lista.",
  },
  {
    id: "lmstudio", nombre: "LM Studio", que: "Modelos locales en tu ordenador", formato: "mcpServers",
    archivo: () => join(casa(), ".lmstudio", "mcp.json"), señal: () => join(casa(), ".lmstudio"),
    despues: "En el chat de LM Studio activa scheme-studio en Integraciones. Hace falta un modelo que sepa usar herramientas.",
  },
];

/** Las que no pueden: se explica por qué en vez de esconderlas. */
export const NO_COMPATIBLES = [
  { id: "chatgpt", nombre: "ChatGPT", motivo: "Solo admite conectores remotos por internet, y Scheme Studio funciona solo en tu ordenador. Usa Codex CLI, que sí lo admite." },
  { id: "gemini-web", nombre: "Gemini (web y app)", motivo: "No admite conectores MCP. Usa Gemini CLI." },
  { id: "copilot-web", nombre: "Copilot (web y Windows)", motivo: "No admite conectores locales. Usa VS Code con GitHub Copilot." },
];

// ───────── lectura y escritura seguras ─────────
export function leerConfig(f: string): { ok: true; datos: any; texto: string } | { ok: false; error: string } {
  if (!existsSync(f)) return { ok: true, datos: {}, texto: "" };
  const texto = readFileSync(f, "utf8");
  if (f.endsWith(".toml")) return { ok: true, datos: null, texto };
  if (!texto.trim()) return { ok: true, datos: {}, texto };
  try {
    const d = JSON.parse(texto);
    if (!d || typeof d !== "object" || Array.isArray(d)) return { ok: false, error: `${f} no tiene la forma esperada (un objeto JSON).` };
    return { ok: true, datos: d, texto };
  } catch {
    return { ok: false, error: `${f} no es JSON válido (puede tener comentarios). No lo toco: copia el bloque y pégalo tú.` };
  }
}

/** Copia de la configuración antes del primer cambio (no se pisa nunca) y escritura atómica. */
export function escribirSeguro(f: string, texto: string): string | undefined {
  mkdirSync(dirname(f), { recursive: true });
  let copia: string | undefined;
  if (existsSync(f)) {
    copia = f.replace(/(\.[a-z]+)?$/, (e) => `.antes-de-scheme-studio${e || ""}`);
    if (!existsSync(copia)) copyFileSync(f, copia);
  }
  const tmp = `${f}.${process.pid}.tmp`;
  writeFileSync(tmp, texto, { mode: 0o600 });
  renameSync(tmp, f);
  return copia;
}

const tomlTexto = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
// el bloque [mcp_servers.scheme-studio] y sus subtablas, hasta la siguiente tabla que no sea suya
const RE_TOML = new RegExp(String.raw`(^|\n)\[mcp_servers\.(?:"${NOMBRE}"|${NOMBRE})(?:\.[^\]]*)?\][\s\S]*?(?=\n\[(?!mcp_servers\.(?:"${NOMBRE}"|${NOMBRE})[\].])|$)`, "g");

export function bloqueToml(e: Entrada): string {
  const env = Object.entries(e.env).map(([k, v]) => `${k} = ${tomlTexto(v)}`).join(", ");
  return `[mcp_servers.${NOMBRE}]\ncommand = ${tomlTexto(e.command)}\nargs = [${e.args.map(tomlTexto).join(", ")}]\nenv = { ${env} }\n`;
}

/** El bloque que habría que pegar a mano, en el formato de cada cliente. */
export function bloque(c: Pick<Cliente, "formato">, e: Entrada): string {
  if (c.formato === "toml") return bloqueToml(e);
  if (c.formato === "vscode") return JSON.stringify({ servers: { [NOMBRE]: { type: "stdio", ...e } } }, null, 2);
  return JSON.stringify({ mcpServers: { [NOMBRE]: e } }, null, 2);
}

export function estado(c: Cliente) {
  const f = c.archivo();
  const instalado = existsSync(c.señal());
  const r = leerConfig(f);
  let conectado = false;
  if (r.ok) conectado = c.formato === "toml" ? (r.texto.match(RE_TOML) || []).length > 0 : !!(c.formato === "vscode" ? r.datos.servers : r.datos.mcpServers)?.[NOMBRE];
  return { id: c.id, nombre: c.nombre, que: c.que, instalado, conectado, archivo: f, despues: c.despues, error: r.ok ? undefined : r.error };
}

export function conectar(c: Cliente, e: Entrada): { archivo: string; copia?: string } {
  const f = c.archivo();
  const r = leerConfig(f);
  if (!r.ok) throw new Error(r.error);
  let texto: string;
  if (c.formato === "toml") {
    const resto = r.texto.replace(RE_TOML, "").replace(/\n{3,}/g, "\n\n").trimEnd();
    texto = (resto ? resto + "\n\n" : "") + bloqueToml(e);
  } else {
    const d = r.datos;
    const clave = c.formato === "vscode" ? "servers" : "mcpServers";
    if (d[clave] !== undefined && (typeof d[clave] !== "object" || Array.isArray(d[clave]))) throw new Error(`«${clave}» en ${f} no es un objeto. No lo toco.`);
    d[clave] = { ...(d[clave] || {}), [NOMBRE]: c.formato === "vscode" ? { type: "stdio", ...e } : e };
    texto = JSON.stringify(d, null, 2) + "\n";
  }
  return { archivo: f, copia: escribirSeguro(f, texto) };
}

export function desconectar(c: Cliente): void {
  const f = c.archivo();
  if (!existsSync(f)) return;
  const r = leerConfig(f);
  if (!r.ok) throw new Error(r.error);
  if (c.formato === "toml") {
    if (!(r.texto.match(RE_TOML) || []).length) return;
    escribirSeguro(f, r.texto.replace(RE_TOML, "").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n");
    return;
  }
  const clave = c.formato === "vscode" ? "servers" : "mcpServers";
  if (!r.datos[clave]?.[NOMBRE]) return;
  delete r.datos[clave][NOMBRE];
  escribirSeguro(f, JSON.stringify(r.datos, null, 2) + "\n");
}
