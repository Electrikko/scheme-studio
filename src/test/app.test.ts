// Pruebas de lo que toca archivos del usuario: configuraciones de otras apps de IA, ajustes, rutas y enlaces.
// Todo en una carpeta personal falsa (SCHEME_HOME); nunca se toca la real.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, mkdirSync, symlinkSync } from "node:fs";
import { join, normalize } from "node:path";
import { homedir, tmpdir } from "node:os";

const casa = mkdtempSync(join(tmpdir(), "scheme-casa-"));
process.env.SCHEME_HOME = casa;
import * as cl from "../app/clientes";
import { limpiarAjustes, rutaDeEsquema, rutaDeCarpeta, nombreDeCarpeta, enlacePermitido } from "../app/seguridad";
import { guardarMiniatura, valoresRaros, textoPlanta } from "../mcp/server";
import { carpetaSalida, rutaMiniatura } from "../engine/salida";

const E: cl.Entrada = { command: "/opt/Scheme Studio/scheme-studio", args: ["/home/x/.local/share/servidor.js"], env: { ELECTRON_RUN_AS_NODE: "1", SCHEME_AJUSTES: '/home/x/.config/Scheme "Studio"/ajustes.json' } };
const c = (id: string) => cl.CLIENTES.find((x) => x.id === id)!;

test("Cursor: añade la entrada sin tocar los demás servidores y guarda una copia una sola vez", () => {
  const f = c("cursor").archivo();
  mkdirSync(join(casa, ".cursor"), { recursive: true });
  const antes = { mcpServers: { otro: { command: "x" } }, tema: "oscuro" };
  writeFileSync(f, JSON.stringify(antes));
  const r = cl.conectar(c("cursor"), E);
  const d = JSON.parse(readFileSync(f, "utf8"));
  assert.deepEqual(d.mcpServers.otro, { command: "x" });
  assert.equal(d.tema, "oscuro");
  assert.deepEqual(d.mcpServers[cl.NOMBRE], E);
  assert.ok(r.copia && existsSync(r.copia));
  assert.deepEqual(JSON.parse(readFileSync(r.copia!, "utf8")), antes);
  cl.conectar(c("cursor"), E); // la segunda vez la copia sigue siendo la original
  assert.deepEqual(JSON.parse(readFileSync(r.copia!, "utf8")), antes);
  assert.equal(cl.estado(c("cursor")).conectado, true);
  cl.desconectar(c("cursor"));
  const d2 = JSON.parse(readFileSync(f, "utf8"));
  assert.equal(d2.mcpServers[cl.NOMBRE], undefined);
  assert.deepEqual(d2.mcpServers.otro, { command: "x" });
});

test("JSON con comentarios o roto: no se toca", () => {
  const f = c("gemini").archivo();
  mkdirSync(join(casa, ".gemini"), { recursive: true });
  const texto = '{ // mi config\n "theme": "x" }';
  writeFileSync(f, texto);
  assert.throws(() => cl.conectar(c("gemini"), E), /no es JSON válido/);
  assert.equal(readFileSync(f, "utf8"), texto);
  assert.ok(cl.estado(c("gemini")).error);
  writeFileSync(f, "[1,2]");
  assert.throws(() => cl.conectar(c("gemini"), E), /forma esperada/);
  writeFileSync(f, '{"mcpServers": [1]}');
  assert.throws(() => cl.conectar(c("gemini"), E), /no es un objeto/);
  assert.equal(readFileSync(f, "utf8"), '{"mcpServers": [1]}');
});

test("VS Code: formato «servers» con type stdio", () => {
  cl.conectar(c("vscode"), E);
  const d = JSON.parse(readFileSync(c("vscode").archivo(), "utf8"));
  assert.equal(d.servers[cl.NOMBRE].type, "stdio");
  assert.equal(d.servers[cl.NOMBRE].command, E.command);
  assert.equal(d.mcpServers, undefined);
});

test("Codex: bloque TOML con comillas escapadas, reemplazo y borrado sin tocar lo demás", () => {
  const f = c("codex").archivo();
  mkdirSync(join(casa, ".codex"), { recursive: true });
  const resto = 'model = "o4"\n\n[mcp_servers.otro]\ncommand = "y"\n';
  writeFileSync(f, resto + '\n[mcp_servers.scheme-studio]\ncommand = "viejo"\n\n[mcp_servers.scheme-studio.env]\nA = "1"\n\n[perfil]\nx = 1\n');
  cl.conectar(c("codex"), E);
  const t = readFileSync(f, "utf8");
  assert.equal((t.match(/\[mcp_servers\.scheme-studio/g) || []).length, 1, t);
  assert.ok(!t.includes("viejo"));
  assert.ok(t.includes('[mcp_servers.otro]\ncommand = "y"'));
  assert.ok(t.includes("[perfil]\nx = 1"));
  assert.ok(t.includes('Scheme \\"Studio\\"'), "comillas escapadas");
  assert.equal(cl.estado(c("codex")).conectado, true);
  cl.desconectar(c("codex"));
  const t2 = readFileSync(f, "utf8");
  assert.ok(!t2.includes("scheme-studio"));
  assert.ok(t2.includes("[perfil]") && t2.includes("[mcp_servers.otro]") && t2.startsWith('model = "o4"'));
});

test("bloque para pegar a mano en cada formato", () => {
  assert.ok(JSON.parse(cl.bloque({ formato: "mcpServers" }, E)).mcpServers[cl.NOMBRE]);
  assert.ok(JSON.parse(cl.bloque({ formato: "vscode" }, E)).servers[cl.NOMBRE]);
  assert.match(cl.bloque({ formato: "toml" }, E), /^\[mcp_servers\.scheme-studio\]/);
});

test("ajustes: solo claves conocidas y con su tipo", () => {
  const a = limpiarAjustes({
    tema: "tinta", modo: "blueprint", colores: "conductores", uso: "clase", onboarding: true,
    autor: "  Ana\u0007 ", centro: "x".repeat(500), ias: ["cursor", "<script>", 3],
    posiciones: { "/a.png": { x: 10, y: -5 } },
    __proto__: { malo: 1 }, comando: "rm -rf /",
  });
  assert.deepEqual(Object.keys(a).sort(), ["autor", "centro", "colores", "ias", "modo", "onboarding", "tema", "uso"]);
  assert.equal(a.autor, "Ana");
  assert.equal((a.centro as string).length, 80);
  assert.deepEqual(a.ias, ["cursor"]);
  assert.deepEqual(limpiarAjustes({ tema: "inventado", modo: "x", colores: 1 }), {});
  assert.deepEqual(limpiarAjustes(null), {});
  assert.deepEqual(limpiarAjustes([1]), {});
});

test("rutas: solo esquemas dentro de la carpeta, sin «..» ni enlaces que salgan", () => {
  const dir = join(casa, "Scheme Studio");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "bien.pdf"), "x");
  writeFileSync(join(dir, "malo.sh"), "x");
  writeFileSync(join(casa, "fuera.pdf"), "x");
  symlinkSync(join(casa, "fuera.pdf"), join(dir, "enlace.pdf"));
  mkdirSync(join(casa, "Scheme Studio-otra"), { recursive: true });
  writeFileSync(join(casa, "Scheme Studio-otra", "x.pdf"), "x");
  assert.ok(rutaDeEsquema(dir, join(dir, "bien.pdf")).endsWith("bien.pdf"));
  assert.throws(() => rutaDeEsquema(dir, join(dir, "malo.sh")), /Solo abro esquemas/);
  assert.throws(() => rutaDeEsquema(dir, join(dir, "../fuera.pdf")), /carpeta/);
  assert.throws(() => rutaDeEsquema(dir, join(dir, "enlace.pdf")), /carpeta/);
  assert.throws(() => rutaDeEsquema(dir, join(casa, "Scheme Studio-otra", "x.pdf")), /carpeta/);
  assert.throws(() => rutaDeEsquema(dir, 42), /no válida/);
  assert.throws(() => rutaDeEsquema(dir, join(dir, "a\0.pdf")), /no válida/);
});

test("carpetas: solo dentro de la de Scheme Studio, y nombres nuevos limpios", () => {
  const dir = join(casa, "Scheme Studio");
  mkdirSync(join(dir, "Tema 1", "prácticas"), { recursive: true });
  symlinkSync(casa, join(dir, "salida"));
  assert.ok(rutaDeCarpeta(dir, "").endsWith("Scheme Studio"));
  assert.ok(rutaDeCarpeta(dir, "Tema 1/prácticas").endsWith("prácticas"));
  assert.throws(() => rutaDeCarpeta(dir, ".."), /Solo abro/);
  assert.throws(() => rutaDeCarpeta(dir, "/etc"), /Solo abro|no existe/);
  assert.throws(() => rutaDeCarpeta(dir, "salida"), /Solo abro/);
  assert.throws(() => rutaDeCarpeta(dir, "bien.pdf"), /No es una carpeta/);
  assert.throws(() => rutaDeCarpeta(dir, 3), /no válida/);
  assert.equal(nombreDeCarpeta("  Tema 2 "), "Tema 2");
  for (const n of ["", "../x", "a/b", ".oculta", "con:dos", "x".repeat(81), 5]) assert.throws(() => nombreDeCarpeta(n), /no vale/, String(n));
});

test("enlaces: https y hosts conocidos, nada más", () => {
  assert.ok(enlacePermitido("https://claude.ai/download"));
  assert.ok(enlacePermitido("https://github.com/x/y"));
  for (const u of ["http://claude.ai/", "https://claude.ai.malo.com/", "https://user:pw@claude.ai/", "file:///etc/passwd", "javascript:alert(1)", "https://claude.ai:8443/", "smb://x/y", 3])
    assert.equal(enlacePermitido(u), false, String(u));
});

test("miniatura de PDF: el servidor la deja en la carpeta de datos de la app", async () => {
  const datos = mkdtempSync(join(tmpdir(), "scheme-datos-"));
  process.env.SCHEME_AJUSTES = join(datos, "ajustes.json");
  const pdf = join(datos, "x.pdf");
  await guardarMiniatura(pdf, JSON.parse(readFileSync(join(__dirname, "../../ejemplos/cuadro-vivienda.json"), "utf8")));
  const m = rutaMiniatura(datos, pdf);
  assert.ok(existsSync(m));
  assert.equal(readFileSync(m).subarray(1, 4).toString(), "PNG");
  delete process.env.SCHEME_AJUSTES;
});

test("carpeta de salida: «${DOCUMENTS}» sin sustituir (Claude Desktop en Linux) va a Documentos, nunca a una carpeta con ese nombre", () => {
  const antes = process.env.SCHEME_CARPETA;
  try {
    delete process.env.SCHEME_CARPETA;
    const normal = carpetaSalida();
    process.env.SCHEME_CARPETA = "${DOCUMENTS}/Scheme Studio";
    assert.equal(carpetaSalida(), normal);
    process.env.SCHEME_CARPETA = "${HOME}/Esquemas";
    assert.equal(carpetaSalida(), join(homedir(), "Esquemas"));
    process.env.SCHEME_CARPETA = "~/Esquemas";
    assert.equal(carpetaSalida(), join(homedir(), "Esquemas"));
    process.env.SCHEME_CARPETA = "${OTRA}/x";
    assert.equal(carpetaSalida(), normal);
    process.env.SCHEME_CARPETA = "relativa";
    assert.equal(carpetaSalida(), normal);
    process.env.SCHEME_CARPETA = "/tmp/esquemas";
    assert.equal(carpetaSalida(), normalize("/tmp/esquemas"));
  } finally {
    if (antes === undefined) delete process.env.SCHEME_CARPETA; else process.env.SCHEME_CARPETA = antes;
  }
});

test("valores que no existen: se avisa a la IA en vez de ignorarlos callando", () => {
  const r = valoresRaros({ tipo: "funcional", colores: "uno", hoja: { formato: "A4", reticula: "si" } } as never);
  assert.equal(r.length, 2);
  assert.match(r[0], /«colores»: "uno" \(vale "conductores"\)/);
  assert.match(r[1], /«hoja.reticula»: "si"/);
  assert.deepEqual(valoresRaros({ tipo: "funcional", modo: "explicativo", hoja: { marco: "completo" } } as never), []);
});

test("planta: la respuesta dice qué se ajustó solo y qué hay que corregir", () => {
  const e = {
    tipo: "planta",
    planta: {
      estancias: [{ nombre: "Cocina", x: 0, y: 0, ancho: 4, largo: 3 }],
      puertas: [{ x: 1.1, y: 3, ancho: 0.8, pared: "h" }],
      elementos: [
        { ref: "S1", tipo: "interruptor", x: 0.5, y: 2.9 },
        { ref: "X1", tipo: "toma", x: 2, y: 1.5 },
        { ref: "X2", tipo: "toma", x: 3.9, y: 0.1, giro: 0 },
        { ref: "X3", tipo: "toma", x: 3.95, y: 0.2 },
        { ref: "E1", tipo: "lampara", x: 6, y: 1 },
      ],
      lineas: [],
    },
  } as any;
  const t = textoPlanta([e], "1:25");
  assert.match(t, /Escala 1:25/);
  assert.match(t, /S1 estaba a 0,1 m de la pared de abajo/);
  assert.match(t, /S1 está junto a las bisagras/);
  assert.match(t, /X1 \(toma\) está en medio de Cocina/);
  assert.match(t, /X2 y X3 están a/);
  assert.match(t, /E1 está fuera de las estancias/);
  assert.match(t, /«lineas» venía vacío/);
  const bien = { tipo: "planta", planta: { estancias: [{ nombre: "A", x: 0, y: 0, ancho: 3, largo: 3 }], elementos: [{ ref: "E1", tipo: "lampara", x: 1.5, y: 1.5 }, { ref: "S1", tipo: "interruptor", x: 0, y: 1, giro: 270 }] } } as any;
  assert.match(textoPlanta([bien]), /sin problemas/);
});
