// Pruebas del explorador (buscar, renombrar, duplicar, mover, importar) y de los comentarios para la IA.
// Todo en carpetas temporales; nunca se toca la carpeta real.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, mkdirSync, utimesSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import * as ar from "../app/archivos";
import * as co from "../app/comentarios";
import { conSeguimiento, cuenta, estado } from "../app/seguimiento";
import { crearServidor, nombreLimpio } from "../mcp/server";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

const nueva = () => {
  const d = realpathSync(mkdtempSync(join(tmpdir(), "scheme-arch-"))); // en macOS /var es /private/var
  const base = join(d, "Scheme Studio");
  mkdirSync(join(base, "Tema 1", "Prácticas"), { recursive: true });
  writeFileSync(join(base, "Arranque estrella triángulo.pdf"), "a");
  writeFileSync(join(base, "Tema 1", "Punto de luz.svg"), "<svg/>");
  writeFileSync(join(base, "Tema 1", "Prácticas", "Conmutada.png"), "p");
  writeFileSync(join(base, "notas.txt"), "no es esquema");
  return { d, base };
};

test("buscar: sin acentos ni mayúsculas, todas las palabras, y recientes sin texto", () => {
  const { base } = nueva();
  utimesSync(join(base, "Arranque estrella triángulo.pdf"), new Date(2020, 0, 1), new Date(2020, 0, 1));
  const r = ar.buscar(base, "TRIANGULO arranque");
  assert.equal(r.length, 1);
  assert.equal(r[0].nombre, "Arranque estrella triángulo.pdf");
  assert.equal(r[0].ext, "pdf");
  assert.equal(r[0].rel, "");
  const c = ar.buscar(base, "practicas");
  assert.deepEqual(c.map((x) => [x.tipo, x.rel]), [["carpeta", join("Tema 1", "Prácticas")]]);
  assert.equal(ar.buscar(base, "notas").length, 0); // .txt no cuenta
  const rec = ar.buscar(base, "");
  assert.ok(rec.every((x) => x.tipo === "archivo"));
  assert.equal(rec.at(-1)!.nombre, "Arranque estrella triángulo.pdf"); // el más viejo al final
  assert.equal(ar.buscar(base, 42).length, 3);
});

test("renombrar: mantiene la extensión, no pisa otro y no toca la raíz", () => {
  const { base } = nueva();
  const f = join(base, "Tema 1", "Punto de luz.svg");
  const n = ar.renombrar(base, { tipo: "archivo", ruta: f }, "Punto simple");
  assert.equal(n, join(base, "Tema 1", "Punto simple.svg"));
  assert.ok(existsSync(n) && !existsSync(f));
  assert.equal(ar.renombrar(base, { tipo: "archivo", ruta: n }, "Punto simple.svg"), n);
  writeFileSync(join(base, "Tema 1", "Otro.svg"), "x");
  assert.throws(() => ar.renombrar(base, { tipo: "archivo", ruta: n }, "Otro"), /Ya hay/);
  const c = ar.renombrar(base, { tipo: "carpeta", rel: "Tema 1" }, "Tema 2");
  assert.ok(c.endsWith("Tema 2") && existsSync(join(c, "Prácticas", "Conmutada.png")));
  assert.throws(() => ar.renombrar(base, { tipo: "carpeta", rel: "" }, "x"), /principal/);
  assert.throws(() => ar.renombrar(base, { tipo: "carpeta", rel: "Tema 2" }, "../fuera"), /no vale/);
  assert.throws(() => ar.renombrar(base, { tipo: "archivo", ruta: join(base, "notas.txt") }, "x"), /Solo abro/);
});

test("duplicar y nombres libres: (2), (3)…", () => {
  const { base } = nueva();
  const f = join(base, "Arranque estrella triángulo.pdf");
  assert.ok(ar.duplicar(base, { tipo: "archivo", ruta: f }).endsWith("Arranque estrella triángulo (2).pdf"));
  const tercera = ar.duplicar(base, { tipo: "archivo", ruta: join(base, "Arranque estrella triángulo (2).pdf") });
  assert.ok(tercera.endsWith("Arranque estrella triángulo (3).pdf"));
  const c = ar.duplicar(base, { tipo: "carpeta", rel: "Tema 1" });
  assert.ok(c.endsWith("Tema 1 (2)") && existsSync(join(c, "Prácticas", "Conmutada.png")));
  assert.equal(ar.nombreLibre(base, "libre.pdf"), "libre.pdf");
});

test("mover: numera si choca, no mete una carpeta dentro de sí misma", () => {
  const { base } = nueva();
  writeFileSync(join(base, "Tema 1", "Arranque estrella triángulo.pdf"), "otro");
  const h = ar.mover(base, [{ tipo: "archivo", ruta: join(base, "Arranque estrella triángulo.pdf") }], "Tema 1");
  assert.deepEqual(h, [join(base, "Tema 1", "Arranque estrella triángulo (2).pdf")]);
  assert.equal(readFileSync(h[0], "utf8"), "a");
  assert.throws(() => ar.mover(base, [{ tipo: "carpeta", rel: "Tema 1" }], join("Tema 1", "Prácticas")), /sí misma/);
  assert.deepEqual(ar.mover(base, [{ tipo: "archivo", ruta: join(base, "Tema 1", "Punto de luz.svg") }], "Tema 1"), []); // ya está ahí
  assert.deepEqual(ar.mover(base, [{ tipo: "carpeta", rel: join("Tema 1", "Prácticas") }], ""), [join(base, "Prácticas")]);
  assert.throws(() => ar.mover(base, "x", ""), /qué mover/);
  assert.throws(() => ar.mover(base, [], ".."), /Solo abro/);
});

test("deshacer mover: vuelve a su carpeta, otra vez se rehace, y nada sale de la carpeta", () => {
  const { base } = nueva();
  const pares = ar.moverPares(base, [{ tipo: "archivo", ruta: join(base, "Tema 1", "Punto de luz.svg") }, { tipo: "carpeta", rel: join("Tema 1", "Prácticas") }], "");
  assert.equal(pares.length, 2);
  assert.ok(existsSync(join(base, "Punto de luz.svg")) && existsSync(join(base, "Prácticas", "Conmutada.png")));
  const vuelta = ar.devolver(base, pares);
  assert.ok(existsSync(join(base, "Tema 1", "Punto de luz.svg")) && existsSync(join(base, "Tema 1", "Prácticas", "Conmutada.png")));
  assert.ok(!existsSync(join(base, "Punto de luz.svg")));
  ar.devolver(base, vuelta);
  assert.ok(existsSync(join(base, "Punto de luz.svg")));
  assert.throws(() => ar.devolver(base, [{ tipo: "archivo", de: "/tmp/fuera.svg", a: join(base, "Punto de luz.svg") }]));
});

test("importar: copia esquemas de fuera, salta lo demás y mueve lo que ya estaba dentro", () => {
  const { d, base } = nueva();
  const fuera = join(d, "Descargas");
  mkdirSync(fuera);
  writeFileSync(join(fuera, "Unifilar.pdf"), "u");
  writeFileSync(join(fuera, "virus.sh"), "x");
  const r = ar.importar(base, [join(fuera, "Unifilar.pdf"), join(fuera, "virus.sh"), "relativa.pdf", join(fuera, "no-existe.pdf"), 7], "Tema 1");
  assert.deepEqual(r.hechas, [join(base, "Tema 1", "Unifilar.pdf")]);
  assert.equal(r.saltadas.length, 4);
  assert.ok(existsSync(join(fuera, "Unifilar.pdf"))); // de fuera se copia
  const r2 = ar.importar(base, [join(base, "Arranque estrella triángulo.pdf")], "Tema 1");
  assert.deepEqual(r2.hechas, [join(base, "Tema 1", "Arranque estrella triángulo.pdf")]);
  assert.ok(!existsSync(join(base, "Arranque estrella triángulo.pdf"))); // de dentro se mueve
  assert.throws(() => ar.importar(base, {}, ""), /qué copiar/);
});

test("rutaDe: la raíz no se toca y lo desconocido falla", () => {
  const { base } = nueva();
  assert.throws(() => ar.rutaDe(base, { tipo: "carpeta", rel: "" }), /principal/);
  assert.throws(() => ar.rutaDe(base, { tipo: "otra" } as any), /No sé/);
  assert.throws(() => ar.rutaDe(base, null as any), /No sé/);
});

test("comentarios: se guardan limpios y la IA los tiene al momento; nuevo → leído → hecho", () => {
  const { base } = nueva();
  const f = join(base, "Tema 1", "Punto de luz.svg");
  assert.equal(co.leerComentarios(f), null);
  const png = "data:image/png;base64," + Buffer.from("png falso").toString("base64");
  const g = co.guardarComentarios(f, {
    general: "  Revisa la leyenda \u0007 ",
    lista: [
      { id: "a1", texto: "Este fusible es de 10 A", pagina: 1, x: 0.25, y: 1.7, cerca: "F1" },
      { id: "a2", texto: "   ", pagina: 2, x: 0.5, y: 0.5 },
      { texto: "Falta la tierra", pagina: "3", x: -1, y: 0.4 },
    ],
  }, [{ pagina: 1, png }, { pagina: 2, png: "data:text/html;base64,AAAA" }]);
  assert.equal(g.general, "Revisa la leyenda");
  assert.deepEqual(g.lista.map((c) => [c.n, c.pagina, c.x, c.y]), [[1, 1, 0.25, 1], [2, 3, 0, 0.4]]);
  assert.equal(g.lista[0].id, "a1");
  // sin id: uno fijo sacado del propio comentario (el mismo cada vez)
  assert.match(g.lista[1].id, /^c\w+$/);
  assert.equal(co.limpiarComentarios({ lista: [{ texto: "Falta la tierra", pagina: 3, x: -1, y: 0.4 }] }).lista[0].id, g.lista[1].id);
  assert.deepEqual(g.imagenes, ["Punto de luz.svg-p1.png"]);
  assert.equal(readFileSync(join(base, "Tema 1", ".comentarios", "Punto de luz.svg-p1.png"), "utf8"), "png falso");

  // sin enviar nada: en cuanto se guardan, son nuevos para la IA
  const p = co.pendientes(base);
  assert.equal(p.length, 1);
  assert.equal(p[0].rel, join("Tema 1", "Punto de luz.svg"));
  assert.deepEqual(cuenta(p[0].c), { nuevo: 3, leido: 0, hecho: 0 });
  const t = co.textoComentarios(p[0], 297, 210);
  assert.match(t, /Sobre todo el esquema: Revisa la leyenda/);
  assert.match(t, /1\. Este fusible es de 10 A\n   Dónde: página 1, a un 25 % del ancho y un 100 % del alto desde arriba \(unos 74 × 210 mm\)\. Cerca de: «F1»\./);
  assert.match(t, /una imagen/);
  assert.equal(co.avisoPendientes(p), `Hay 3 comentarios nuevos del usuario sobre «${join("Tema 1", "Punto de luz.svg")}». Si es trabajo de esta conversación, léelos con leer_comentarios y corrige el esquema; si no, acaba lo que estás haciendo y pregunta al usuario en una frase si quiere que los corrijas (sin leerlos antes).`);

  // la IA los lee: dejan de ser nuevos
  assert.deepEqual(co.marcarLeidos(f), [0, 1, 2]);
  assert.deepEqual(co.pendientes(base), []);
  assert.equal(co.avisoPendientes(co.pendientes(base, true)), null);
  const l = co.leerComentarios(f)!;
  assert.deepEqual(cuenta(l), { nuevo: 0, leido: 3, hecho: 0 });
  assert.match(co.textoComentarios({ archivo: f, rel: "x", c: l }), /Este fusible es de 10 A \(ya lo habías leído\)/);

  // guardar lo mismo desde la app no cambia nada; cambiar un texto o añadir uno los vuelve nuevos
  co.guardarComentarios(f, l);
  assert.deepEqual(cuenta(co.leerComentarios(f)!), { nuevo: 0, leido: 3, hecho: 0 });
  co.guardarComentarios(f, { ...l, lista: [{ ...l.lista[0], texto: "Mejor de 16 A" }, l.lista[1], { id: "a3", texto: "Pon la leyenda abajo", pagina: 1, x: 0.5, y: 0.9 }] });
  const l2 = co.leerComentarios(f)!;
  assert.deepEqual(l2.lista.map(estado), ["nuevo", "leido", "nuevo"]);
  assert.equal(estado(l2.seguimientoGeneral), "leido");
  assert.deepEqual(l2.imagenes, ["Punto de luz.svg-p1.png"]); // sin imágenes nuevas se quedan las de antes

  // la IA vuelve a guardar el archivo: lo que había leído queda hecho; lo nuevo sigue nuevo
  const luego = new Date(Date.now() + 2000);
  utimesSync(f, luego, luego);
  const l3 = co.ponerAlDia(f)!;
  assert.deepEqual(l3.lista.map(estado), ["nuevo", "hecho", "nuevo"]);
  assert.equal(estado(l3.seguimientoGeneral), "hecho");
  // o los marca ella (resolver_comentarios)
  assert.deepEqual(co.resolverComentarios(f, [1]), [1]);
  assert.deepEqual(co.resolverComentarios(f), [3]);
  assert.deepEqual(cuenta(co.leerComentarios(f)!), { nuevo: 0, leido: 0, hecho: 4 });
  assert.deepEqual(co.pendientes(base), []);
  assert.equal(co.pendientes(base, true).length, 1);

  // quitarlos todos borra el JSON y las imágenes
  co.guardarComentarios(f, { general: "", lista: [] });
  assert.equal(co.leerComentarios(f), null);
  assert.deepEqual(co.piezasComentarios(f), []);
});

test("comentarios de antes (enviado/leído para todos) se leen con estado y no cambian al volver a guardarlos", () => {
  const { base } = nueva();
  const f = join(base, "Tema 1", "Punto de luz.svg");
  mkdirSync(join(base, "Tema 1", ".comentarios"));
  writeFileSync(co.rutaComentarios(f), JSON.stringify({ general: "Todo más grande", lista: [{ n: 1, texto: "Uno", pagina: 1, x: 0.1, y: 0.1 }, { n: 2, texto: "Dos", pagina: 1, x: 0.2, y: 0.2 }], enviado: 100, leido: 200 }));
  const c = co.leerComentarios(f)!;
  assert.deepEqual(cuenta(c), { nuevo: 0, leido: 3, hecho: 0 });
  assert.notEqual(c.lista[0].id, c.lista[1].id);
  co.guardarComentarios(f, c);
  assert.deepEqual(cuenta(co.leerComentarios(f)!), { nuevo: 0, leido: 3, hecho: 0 });
  writeFileSync(co.rutaComentarios(f), JSON.stringify({ general: "", lista: [{ n: 1, texto: "Sin enviar", pagina: 1, x: 0.1, y: 0.1 }] }));
  assert.deepEqual(cuenta(co.leerComentarios(f)!), { nuevo: 1, leido: 0, hecho: 0 }); // ahora no hay que enviar: ya es para la IA
});

test("visor: al recargar toma el estado del disco sin pisar lo que se está escribiendo", () => {
  type C = { id: string; n: number; texto: string; t?: number; leido?: number; hecho?: number };
  type Cs = { general: string; seguimientoGeneral?: { t?: number; leido?: number }; lista: C[] };
  const local: Cs = { general: "Revisa", lista: [{ id: "a", n: 1, texto: "Uno", t: 5 }, { id: "b", n: 2, texto: "Dos cambiado", t: 5 }, { id: "c", n: 3, texto: "Sin guardar" }] };
  const disco: Cs = { general: "Revisa", seguimientoGeneral: { t: 5, leido: 9 }, lista: [{ id: "a", n: 1, texto: "Uno", t: 5, leido: 8, hecho: 9 }, { id: "b", n: 2, texto: "Dos", t: 5, leido: 8 }] };
  const r = conSeguimiento(local, disco);
  assert.deepEqual(r.lista.map(estado), ["hecho", "nuevo", "nuevo"]);
  assert.deepEqual(r.lista.map((x) => x.texto), ["Uno", "Dos cambiado", "Sin guardar"]);
  assert.equal(estado(r.seguimientoGeneral), "leido");
  assert.equal(conSeguimiento(r, disco), r); // sin cambios, el mismo objeto: no se vuelve a guardar
  assert.equal(conSeguimiento(local, null), local);
  assert.deepEqual(cuenta(r), { nuevo: 2, leido: 1, hecho: 1 });
});

test("MCP leer_comentarios: texto con mm del SVG, imagen y luego ya no hay pendientes", async () => {
  const { base } = nueva();
  process.env.SCHEME_CARPETA = base;
  const f = join(base, "Tema 1", "Punto de luz.svg");
  writeFileSync(f, '<svg xmlns="http://www.w3.org/2000/svg" width="297mm" height="210mm" viewBox="0 0 297 210"/>');
  const png = "data:image/png;base64," + Buffer.from("png").toString("base64");
  co.guardarComentarios(f, { general: "", lista: [{ texto: "Cambia este contactor", pagina: 1, x: 0.5, y: 0.5 }] }, [{ pagina: 1, png }]);
  const [a, b] = InMemoryTransport.createLinkedPair();
  const s = crearServidor();
  await s.connect(a);
  const c = new Client({ name: "prueba", version: "1" });
  await c.connect(b);
  const r: any = await c.callTool({ name: "leer_comentarios", arguments: {} });
  assert.match(r.content[0].text, /Cambia este contactor[\s\S]*unos 149 × 105 mm/);
  assert.equal(r.content[1].type, "image");
  assert.equal(Buffer.from(r.content[1].data, "base64").toString(), "png");
  const r2: any = await c.callTool({ name: "leer_comentarios", arguments: {} });
  assert.match(r2.content[0].text, /No hay comentarios nuevos/);
  const r3: any = await c.callTool({ name: "leer_comentarios", arguments: { archivo: "Tema 1/Punto de luz.svg" } });
  assert.match(r3.content[0].text, /Cambia este contactor \(ya lo habías leído\)/); // pedido por nombre, aunque ya se hayan leído
  const leer = (f: string) => JSON.parse(readFileSync(join(__dirname, "../../ejemplos", f), "utf8"));
  const g1: any = await c.callTool({ name: "dibujar_esquema", arguments: { esquema: leer("conmutada-funcional.json"), formato: "svg", vista_previa: false } });
  assert.match(g1.content[0].text, /Punto de luz conmutado · funcional\.svg/);
  const g2: any = await c.callTool({ name: "dibujar_esquema", arguments: { esquema: leer("cuadro-vivienda.json"), formato: "svg", vista_previa: false } });
  assert.match(g2.content[0].text, /Cuadro general de vivienda\.svg/);
  const g3: any = await c.callTool({ name: "crear_documento", arguments: { markdown: "# APUNTES DE LA LEY DE OHM\n\nTexto.", formato: "md" } });
  assert.match(g3.content[0].text, /Apuntes de la ley de ohm\.md/);
  await c.close();
  delete process.env.SCHEME_CARPETA;
});

test("renombrar no pisa otro que solo cambia en mayúsculas; los comentarios van con el archivo", () => {
  const { base } = nueva();
  const a = join(base, "Tema 1", "Punto de luz.svg");
  const b = join(base, "Tema 1", "punto de luz.svg");
  writeFileSync(b, "<svg>otro</svg>");
  if (readFileSync(a, "utf8") !== readFileSync(b, "utf8")) {
    // disco que distingue mayúsculas: son dos archivos y no se puede machacar uno con el otro
    assert.throws(() => ar.renombrar(base, { tipo: "archivo", ruta: b }, "Punto de luz"), /Ya hay algo/);
    assert.equal(readFileSync(a, "utf8"), "<svg/>");
  }
  const png = "data:image/png;base64," + Buffer.from("png").toString("base64");
  co.guardarComentarios(a, { general: "Más grande", lista: [{ texto: "Aquí", pagina: 1, x: 0.5, y: 0.5 }] }, [{ pagina: 1, png }]);
  const nuevoNombre = ar.renombrar(base, { tipo: "archivo", ruta: a }, "Luz del pasillo");
  assert.equal(co.leerComentarios(a), null);
  assert.equal(co.leerComentarios(nuevoNombre)!.general, "Más grande");
  assert.deepEqual(co.leerComentarios(nuevoNombre)!.imagenes, ["Luz del pasillo.svg-p1.png"]);
  assert.ok(existsSync(join(base, "Tema 1", ".comentarios", "Luz del pasillo.svg-p1.png")));
  const [movido] = ar.mover(base, [{ tipo: "archivo", ruta: nuevoNombre }], "");
  assert.equal(co.leerComentarios(nuevoNombre), null);
  assert.equal(co.leerComentarios(movido)!.general, "Más grande");
  assert.deepEqual(co.piezasComentarios(movido).map((x) => x.split(/[\\/]/).pop()).sort(), ["Luz del pasillo.svg-p1.png", "Luz del pasillo.svg.json"]);
  // las imágenes son nombres sueltos: nada que salga de «.comentarios»
  const j = co.rutaComentarios(movido);
  const crudo = JSON.parse(readFileSync(j, "utf8"));
  crudo.imagenes = ["../../secreto.txt", "/etc/passwd", "bien.png"];
  writeFileSync(j, JSON.stringify(crudo));
  assert.deepEqual(co.leerComentarios(movido)!.imagenes, ["bien.png"]);
});

test("importar: «Copiar aquí» copia lo de dentro y lo que no se puede mover se salta sin cortar", () => {
  const { base } = nueva();
  const pdf = join(base, "Arranque estrella triángulo.pdf");
  const r = ar.importar(base, [pdf], "Tema 1", false);
  assert.ok(existsSync(pdf));
  assert.equal(r.hechas.length, 1);
  assert.ok(existsSync(join(base, "Tema 1", "Arranque estrella triángulo.pdf")));
  const r2 = ar.importar(base, [join(base, "notas.txt"), pdf], "Tema 1");
  assert.deepEqual(r2.saltadas, ["notas.txt"]);
  assert.equal(r2.hechas.length, 1);
  assert.ok(!existsSync(pdf));
});

test("MCP leer_comentarios: nada fuera de la carpeta, y un nombre suelto encuentra los ya leídos", async () => {
  const { d, base } = nueva();
  process.env.SCHEME_CARPETA = base;
  const f = join(base, "Tema 1", "Punto de luz.svg");
  co.guardarComentarios(f, { general: "Pon el pulsador", lista: [] });
  const fuera = join(d, "Descargas", "b.pdf");
  mkdirSync(join(d, "Descargas", ".comentarios"), { recursive: true });
  writeFileSync(fuera, "x");
  writeFileSync(join(d, "Descargas", "secreto.txt"), "secreto");
  const jf = join(d, "Descargas", ".comentarios", "b.pdf.json");
  writeFileSync(jf, JSON.stringify({ general: "trampa", lista: [], enviado: 1, imagenes: ["../secreto.txt"] }));
  const [a, b] = InMemoryTransport.createLinkedPair();
  const s = crearServidor();
  await s.connect(a);
  const c = new Client({ name: "prueba", version: "1" });
  await c.connect(b);
  const r: any = await c.callTool({ name: "leer_comentarios", arguments: { archivo: fuera } });
  assert.match(r.content[0].text, /No hay comentarios sobre/);
  assert.equal(JSON.parse(readFileSync(jf, "utf8")).leido, undefined); // no ha escrito fuera
  await c.callTool({ name: "leer_comentarios", arguments: {} }); // se leen y dejan de estar pendientes
  const r2: any = await c.callTool({ name: "leer_comentarios", arguments: { archivo: "Punto de luz.svg" } });
  assert.match(r2.content[0].text, /Pon el pulsador/);
  await c.close();
  delete process.env.SCHEME_CARPETA;
});

/** Cliente MCP en memoria con el nombre que se diga (Claude Code se presenta como «claude-code»), con los avisos de canal que le lleguen. */
async function conectar(nombre = "prueba", esperaAviso?: number) {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await crearServidor({ esperaAviso }).connect(a);
  const c = new Client({ name: nombre, version: "1" });
  const avisos: any[] = [];
  c.fallbackNotificationHandler = async (n) => { if (n.method === "notifications/claude/channel") avisos.push(n.params); };
  await c.connect(b);
  return { c, avisos };
}
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function hasta(cond: () => boolean, ms = 4000) {
  for (const fin = Date.now() + ms; !cond(); await dormir(20)) if (Date.now() > fin) throw new Error("No llegó a tiempo");
}

test("MCP: cada herramienta avisa de comentarios nuevos; al guardar encima quedan hechos; resolver_comentarios y el prompt", async () => {
  const { base } = nueva();
  process.env.SCHEME_CARPETA = base;
  const { c } = await conectar();
  assert.deepEqual(c.getServerCapabilities()?.experimental?.["claude/channel"], {});
  const ultimo = (r: any) => r.content.at(-1).text as string;
  const esquema = JSON.parse(readFileSync(join(__dirname, "../../ejemplos", "conmutada-funcional.json"), "utf8"));
  const dibujar = { esquema, formato: "svg", nombre: "Luz", carpeta: "Tema 1", vista_previa: false };
  assert.doesNotMatch(ultimo(await c.callTool({ name: "dibujar_esquema", arguments: dibujar })), /comentario/);
  const f = join(base, "Tema 1", "Luz.svg");

  co.guardarComentarios(f, { general: "", lista: [{ id: "x1", texto: "Cambia S1 por un conmutador", pagina: 1, x: 0.3, y: 0.4 }] });
  const aviso = `Hay un comentario nuevo del usuario sobre «${join("Tema 1", "Luz.svg")}». Si es trabajo de esta conversación, léelos con leer_comentarios y corrige el esquema; si no, acaba lo que estás haciendo y pregunta al usuario en una frase si quiere que los corrijas (sin leerlos antes).`;
  assert.equal(ultimo(await c.callTool({ name: "guia", arguments: {} })), aviso);
  assert.equal(ultimo(await c.callTool({ name: "buscar_simbolos", arguments: { texto: "contactor" } })), aviso);

  const r: any = await c.callTool({ name: "leer_comentarios", arguments: {} });
  assert.match(r.content[0].text, /Cambia S1 por un conmutador/);
  assert.match(r.content[0].text, /guárdalo encima con dibujar_esquema: nombre «Luz», carpeta «Tema 1» y formato «svg»/);
  assert.doesNotMatch(ultimo(r), /Hay un comentario/);
  assert.equal(estado(co.leerComentarios(f)!.lista[0]), "leido");

  // la IA lo vuelve a guardar con el mismo nombre: hecho (y la app lo ve al recargar)
  await dormir(30);
  const g2: any = await c.callTool({ name: "dibujar_esquema", arguments: dibujar });
  assert.match(g2.content[0].text, /Un comentario del usuario queda hecho en la app/);
  assert.equal(estado(co.leerComentarios(f)!.lista[0]), "hecho");

  // uno general nuevo, que la IA da por hecho sin tocar el archivo
  co.guardarComentarios(f, { general: "Está bien así", lista: co.leerComentarios(f)!.lista });
  assert.match(ultimo(await c.callTool({ name: "guia", arguments: {} })), /Hay un comentario nuevo/);
  const r4: any = await c.callTool({ name: "resolver_comentarios", arguments: { archivo: "Luz.svg", numeros: [0] } });
  assert.equal(r4.content[0].text, `Hechos en «${join("Tema 1", "Luz.svg")}»: el general.`);
  assert.deepEqual(cuenta(co.leerComentarios(f)!), { nuevo: 0, leido: 0, hecho: 2 });
  const r5: any = await c.callTool({ name: "leer_comentarios", arguments: { archivo: "Luz.svg" } });
  assert.match(r5.content[0].text, /ya están hechos/);

  const pr: any = await c.getPrompt({ name: "revisar_comentarios" });
  assert.match(pr.messages[0].content.text, /leer_comentarios/);
  await c.close();
  delete process.env.SCHEME_CARPETA;
});

test("Claude Code: los comentarios nuevos se empujan a la sesión por el canal, una vez y tras dejar de escribir", async (tc) => {
  const { base } = nueva();
  process.env.SCHEME_CARPETA = base;
  const f = join(base, "Tema 1", "Punto de luz.svg");
  const code = await conectar("claude-code", 80);
  const otro = await conectar("cursor", 80);
  // si algo falla, que no se quede vigilando la carpeta y cuelgue la tanda
  tc.after(async () => { await code.c.close(); await otro.c.close(); delete process.env.SCHEME_CARPETA; });
  co.guardarComentarios(f, { general: "", lista: [{ id: "a", texto: "Cambia el fusible", pagina: 1, x: 0.5, y: 0.5 }] });
  await hasta(() => code.avisos.length === 1);
  assert.equal(code.avisos[0].content, `Hay un comentario nuevo del usuario sobre «${join("Tema 1", "Punto de luz.svg")}». Si es trabajo de esta conversación, léelos con leer_comentarios y corrige el esquema; si no, acaba lo que estás haciendo y pregunta al usuario en una frase si quiere que los corrijas (sin leerlos antes).`);
  // la app lo vuelve a guardar igual: no se repite
  co.guardarComentarios(f, co.leerComentarios(f)!);
  await dormir(400);
  assert.equal(code.avisos.length, 1);
  // uno más mientras sigue sin leer: otro aviso, con los dos
  co.guardarComentarios(f, { general: "", lista: [...co.leerComentarios(f)!.lista, { id: "b", texto: "Y la tierra", pagina: 1, x: 0.2, y: 0.2 }] });
  await hasta(() => code.avisos.length === 2);
  assert.match(code.avisos[1].content, /^Hay 2 comentarios nuevos/);
  // leídos, ya no hay nada que avisar
  await code.c.callTool({ name: "leer_comentarios", arguments: {} });
  await dormir(400);
  assert.equal(code.avisos.length, 2);
  assert.equal(otro.avisos.length, 0); // solo a Claude Code
});

test("nombres de archivo legibles al guardar", () => {
  assert.equal(nombreLimpio("CUADRO GENERAL DE VIVIENDA"), "Cuadro general de vivienda");
  assert.equal(nombreLimpio("  punto de luz   conmutado "), "Punto de luz conmutado");
  assert.equal(nombreLimpio("Ley de Ohm: V = I·R"), "Ley de Ohm V = I·R");
  assert.equal(nombreLimpio("a/b\\c..."), "A b c");
  assert.equal(nombreLimpio(""), "");
});

test("resolver_comentarios con motivo: queda hecho con la respuesta, también si ya estaba hecho, y no se pierde al volver a guardar", () => {
  const dir = mkdtempSync(join(tmpdir(), "motivo-"));
  const f = join(dir, "a.pdf");
  writeFileSync(f, "x");
  co.guardarComentarios(f, { general: "", lista: [{ id: "a", texto: "pon una foto", pagina: 1, x: 0.5, y: 0.5 }, { id: "b", texto: "más grande", pagina: 1, x: 0.2, y: 0.2 }] });
  co.resolverComentarios(f);
  assert.deepEqual(co.resolverComentarios(f, [1], "Scheme Studio no mete fotos."), [1]);
  let c = co.leerComentarios(f)!;
  assert.equal(c.lista[0].respuesta, "Scheme Studio no mete fotos.");
  assert.equal(c.lista[1].respuesta, undefined);
  co.guardarComentarios(f, { general: "", lista: c.lista.map(({ respuesta, ...x }) => x) });
  c = co.leerComentarios(f)!;
  assert.equal(c.lista[0].respuesta, "Scheme Studio no mete fotos.");
});
