// Dibuja una escena en SVG con el estilo del tema. Las medidas de trazo y texto del tema van en mm de papel;
// la escena va en unidades de QElectroTech y se escala de forma uniforme (s = mm por unidad).
import { Scene, Part, Pt, sym, pins, bodyBox, partBox, routeAll, junctions } from "./scene";
import { Theme } from "./theme";
import { textWidth, upper, escalaLetra, familiaCss, textoSvg } from "./text";
import type { NotaEsc, Grupo } from "./scene";

const f2 = (n: number) => (Math.round(n * 100) / 100).toString();

export interface Drawn {
  svg: string;
  /** Caja que ocupa todo lo dibujado (unidades de escena). */
  box: [number, number, number, number];
}

function dashArr(kind: number, sw: number): string {
  if (!kind) return "";
  const d = kind === 1 ? [4, 2.4] : kind === 2 ? [0.6, 1.8] : [4, 1.6, 0.6, 1.6];
  return ` stroke-dasharray="${d.map((v) => f2(v * sw * 3)).join(" ")}"`;
}

export function textEl(x: number, y: number, t: string, size: number, th: Theme, o: { anchor?: string; peso?: number; rot?: number; fill?: string; tracking?: number } = {}): string {
  const tr = o.rot ? ` transform="rotate(${f2(o.rot)} ${f2(x)} ${f2(y)})"` : "";
  const ls = o.tracking ? ` letter-spacing="${f2(o.tracking * size)}"` : "";
  const peso = o.peso ?? th.pesoRotulo;
  return `<text x="${f2(x)}" y="${f2(y)}" font-family="${familiaCss(th.fuente)}" font-weight="${peso}" font-size="${f2(size * escalaLetra(th.fuente))}" fill="${o.fill || th.tinta}"${o.anchor && o.anchor !== "start" ? ` text-anchor="${o.anchor}"` : ""}${ls}${tr}>${textoSvg(t, size, th.fuente, peso)}</text>`;
}

function renderSymbol(p: Part, th: Theme, s: number): string {
  const S = sym(p);
  // grosores de QElectroTech (0 fino, 1 normal, 2 grueso, 3+ muy grueso) comprimidos para que no salten a la vista;
  // en un símbolo reducido, el trazo sigue siendo el de los demás
  const base = th.trazo / s / (p.k ?? 1);
  const kw = (w: number) => (w <= 0 ? 0.7 : w >= 2 ? 1.35 : w);
  const ink = th.tinta;
  const fillOf = (f: number) => (f === 0 ? "none" : f === 1 ? th.papel : ink);
  const out: string[] = [];
  for (const pr of S.p) {
    switch (pr[0]) {
      case "l": {
        const [, x1, y1, x2, y2, w, dash, e1, e2] = pr;
        if (!w) break;
        out.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke-width="${f2(base * kw(w))}"${dashArr(dash, base * kw(w))}/>`);
        for (const [end, ax, ay, bx, by] of [
          [e1, x1, y1, x2, y2],
          [e2, x2, y2, x1, y1],
        ] as [string, number, number, number, number][]) {
          if (end === "simple" || end === "triangle") {
            const L = Math.hypot(bx - ax, by - ay) || 1;
            const ux = (bx - ax) / L;
            const uy = (by - ay) / L;
            const k = 3;
            const pts = [
              [ax + ux * k - uy * k * 0.5, ay + uy * k + ux * k * 0.5],
              [ax, ay],
              [ax + ux * k + uy * k * 0.5, ay + uy * k - ux * k * 0.5],
            ];
            out.push(`<polyline points="${pts.map((q) => q.map(f2).join(",")).join(" ")}" stroke-width="${f2(base * kw(w))}"${end === "triangle" ? ` fill="${ink}"` : ""}/>`);
          } else if (end === "circle") out.push(`<circle cx="${ax}" cy="${ay}" r="1.5" stroke-width="${f2(base * kw(w))}"/>`);
        }
        break;
      }
      case "r": {
        const [, x, y, w, h, rx, sw, fill, dash] = pr;
        out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}"${rx ? ` rx="${rx}"` : ""} fill="${fillOf(fill)}" stroke-width="${f2(base * (sw ? kw(sw) : 0.0001))}"${sw ? "" : ' stroke="none"'}${dashArr(dash, base * sw)}/>`);
        break;
      }
      case "e": {
        const [, cx, cy, rx, ry, sw, fill, dash] = pr;
        out.push(`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fillOf(fill)}" stroke-width="${f2(base * (sw ? kw(sw) : 0.0001))}"${sw ? "" : ' stroke="none"'}${dashArr(dash, base * sw)}/>`);
        break;
      }
      case "p": {
        const [, closed, pts, sw, fill, dash] = pr;
        const tag = closed ? "polygon" : "polyline";
        out.push(`<${tag} points="${pts.map((q) => q.join(",")).join(" ")}" fill="${closed ? fillOf(fill) : "none"}" stroke-width="${f2(base * (sw ? kw(sw) : 0.0001))}"${sw ? "" : ' stroke="none"'}${dashArr(dash, base * sw)}/>`);
        break;
      }
      case "a": {
        const [, d, sw, dash] = pr;
        // arco de ángulo 0 (QElectroTech no lo dibuja): con extremos redondos saldría un punto suelto
        const m = d.match(/^M(\S+) (\S+)A.* (\S+) (\S+)$/);
        if (m && m[1] === m[3] && m[2] === m[4]) break;
        out.push(`<path d="${d}" fill="none" stroke-width="${f2(base * kw(sw))}"${dashArr(dash, base * kw(sw))}/>`);
        break;
      }
      case "t": {
        const [, x, y, size, t, rot] = pr;
        // los textos fijos del símbolo (M, 3~, kWh…) a tamaño de rótulo pequeño, sin deformar
        const sz = Math.min(size, 9) * 0.95;
        let tt = `<text x="${x}" y="${y}" font-family="${familiaCss(th.fuente)}" font-weight="${th.pesoRotulo}" font-size="${f2(sz * escalaLetra(th.fuente))}" fill="${ink}" stroke="none"${rot ? ` transform="rotate(${rot} ${x} ${y})"` : ""}>${textoSvg(t, sz, th.fuente, th.pesoRotulo)}</text>`;
        // un símbolo girado no debe dejar el texto boca abajo
        if (p.rot === 180 || p.flip) {
          const w = textWidth(t, sz, th.fuente, th.pesoRotulo);
          const cx = x + w / 2;
          const cy = y - sz * 0.35;
          tt = `<g transform="rotate(${p.rot === 180 ? 180 : 0} ${f2(cx)} ${f2(cy)})${p.flip ? ` translate(${f2(2 * cx)} 0) scale(-1 1)` : ""}">${tt}</g>`;
        }
        out.push(tt);
        break;
      }
    }
  }
  const tf = `translate(${f2(p.x)} ${f2(p.y)})${p.rot ? ` rotate(${p.rot})` : ""}${p.flip ? " scale(-1 1)" : ""}${p.k && p.k !== 1 ? ` scale(${f2(p.k)})` : ""}`;
  return `<g transform="${tf}" stroke="${ink}" fill="none" stroke-linecap="round" stroke-linejoin="round">${out.join("")}</g>`;
}

function partLabel(p: Part, th: Theme, s: number): { svg: string; box: [number, number, number, number] } | null {
  if (p.rotulo === "no" || (!p.ref && !p.valor)) return null;
  const size = th.rotulo / s;
  const small = size * 0.86;
  const b = bodyBox(p);
  const ps = pins(p);
  const vertical = ps.length ? ps.every((q) => q.dir[0] === 0) : b[3] - b[1] >= b[2] - b[0];
  const pos = p.rotulo || (vertical ? "izq" : "arriba");
  const lines: [string, number, number][] = [];
  if (p.ref) lines.push([upper(p.ref), size, th.pesoRotulo]);
  if (p.valor) for (const v of p.valor.split("\n")) lines.push([upper(v), small, 400]);
  const lh = size * 1.15;
  const tw = Math.max(...lines.map(([t, sz, w]) => textWidth(t, sz, th.fuente, w)));
  const th_ = lines.length * lh;
  const gap = size * 0.6;
  let x: number, y: number, anchor: string;
  const cy = (b[1] + b[3]) / 2;
  const cx = (b[0] + b[2]) / 2;
  if (pos === "izq") {
    x = b[0] - gap;
    y = cy - th_ / 2 + size * 0.85;
    anchor = "end";
  } else if (pos === "der") {
    x = b[2] + gap;
    y = cy - th_ / 2 + size * 0.85;
    anchor = "start";
  } else if (pos === "arriba") {
    x = cx;
    y = b[1] - gap - th_ + size * 0.85;
    anchor = "middle";
  } else {
    x = cx;
    y = b[3] + gap + size * 0.85;
    anchor = "middle";
  }
  const svg = lines.map(([t, sz, w], i) => textEl(x, y + i * lh, t, sz, th, { anchor, peso: w })).join("");
  const x0 = anchor === "end" ? x - tw : anchor === "middle" ? x - tw / 2 : x;
  return { svg, box: [x0, y - size, x0 + tw, y - size + th_] };
}

function arrowHead(tip: Pt, from: Pt, len: number, sw: number, th: Theme): string {
  const L = Math.hypot(tip[0] - from[0], tip[1] - from[1]) || 1;
  const ux = (tip[0] - from[0]) / L;
  const uy = (tip[1] - from[1]) / L;
  const a: Pt = [tip[0] - ux * len - uy * len * 0.32, tip[1] - uy * len + ux * len * 0.32];
  const b: Pt = [tip[0] - ux * len + uy * len * 0.32, tip[1] - uy * len - ux * len * 0.32];
  return `<polygon points="${[a, tip, b].map((q) => q.map(f2).join(",")).join(" ")}" fill="${th.tinta}" stroke="${th.tinta}" stroke-width="${f2(sw)}" stroke-linejoin="round"/>`;
}

/** Colores de los conductores (ITC-BT-19): fases marrón, negro y gris; neutro azul; protección verde-amarillo. */
function colorConductor(c: string, th: Theme): string {
  const oscuro = luz(th.papel) < 0.4;
  const negro = oscuro ? "#d9d9d9" : "#1b1b1b";
  switch (c) {
    case "fase":
    case "L1":
      return "#8a4b1f";
    case "L2":
    case "retorno":
      return negro;
    case "L3":
    case "puente":
      return "#8c8c8c";
    case "neutro":
      return "#1d8fe3";
    case "pe":
      return "pe";
    default:
      return th.tinta;
  }
}

/** Color entre la tinta y el papel: «k» de tinta. Sin colores en hexadecimal, la tinta. */
function mezcla(tinta: string, papel: string, k: number): string {
  const a = /^#?([0-9a-f]{6})$/i.exec(tinta || "");
  const b = /^#?([0-9a-f]{6})$/i.exec(papel || "");
  if (!a || !b) return tinta;
  const [x, y] = [parseInt(a[1], 16), parseInt(b[1], 16)];
  const c = [16, 8, 0].map((sh) => Math.round(((x >> sh) & 255) * k + ((y >> sh) & 255) * (1 - k)));
  return "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
}

function luz(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return 1;
  const n = parseInt(m[1], 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

export function renderScene(sc: Scene, th: Theme, s: number): Drawn {
  const out: string[] = [];
  const sw = th.trazo / s;
  const swF = th.trazoFuerte / s;
  const xs: number[] = [];
  const ys: number[] = [];
  const grow = (b: [number, number, number, number]) => {
    xs.push(b[0], b[2]);
    ys.push(b[1], b[3]);
  };
  /** Cajas ocupadas (símbolos, rótulos, textos) para que las notas no se pongan encima. */
  const ocupado: Caja[] = [];

  // polígonos sueltos (paredes, barras…), detrás de todo
  for (const p of sc.polys) {
    const w = p.grosor ? p.grosor / s : p.fuerte ? swF : sw;
    const tag = p.cerrado ? "polygon" : "polyline";
    const fill = p.relleno === "tenue" ? mezcla(th.tinta, th.papel, 0.42) : p.relleno ? th.tinta : "none";
    const trazo = p.sinTrazo ? `stroke="none"` : `stroke="${p.papel ? th.papel : th.tinta}" stroke-width="${f2(w)}" stroke-linejoin="miter" stroke-linecap="butt"${p.discontinuo ? dashArr(1, w) : ""}`;
    out.push(`<${tag} points="${p.pts.map((q) => q.map(f2).join(",")).join(" ")}" fill="${fill}" ${trazo}/>`);
    for (const q of p.pts) xs.push(q[0]), ys.push(q[1]);
  }
  for (const a of sc.arcs) {
    if (Math.abs(a.a1 - a.a0) >= Math.PI * 2 - 0.01) {
      out.push(`<circle cx="${f2(a.cx)}" cy="${f2(a.cy)}" r="${f2(a.r)}" fill="none" stroke="${th.tinta}" stroke-width="${f2(sw)}"/>`);
      grow([a.cx - a.r, a.cy - a.r, a.cx + a.r, a.cy + a.r]);
      continue;
    }
    const p0: Pt = [a.cx + a.r * Math.cos(a.a0), a.cy + a.r * Math.sin(a.a0)];
    const p1: Pt = [a.cx + a.r * Math.cos(a.a1), a.cy + a.r * Math.sin(a.a1)];
    const large = Math.abs(a.a1 - a.a0) > Math.PI ? 1 : 0;
    const sweep = a.a1 > a.a0 ? 1 : 0;
    out.push(`<path d="M${f2(p0[0])} ${f2(p0[1])}A${f2(a.r)} ${f2(a.r)} 0 ${large} ${sweep} ${f2(p1[0])} ${f2(p1[1])}" fill="none" stroke="${th.tinta}" stroke-width="${f2(sw * 0.8)}"/>`);
    grow([a.cx - a.r, a.cy - a.r, a.cx + a.r, a.cy + a.r]);
  }

  for (const bx of sc.boxes) {
    const w = bx.fuerte ? swF : sw;
    out.push(`<rect x="${f2(bx.x)}" y="${f2(bx.y)}" width="${f2(bx.w)}" height="${f2(bx.h)}"${bx.radio ? ` rx="${f2(bx.radio)}"` : ""} fill="none" stroke="${th.tinta}" stroke-width="${f2(w)}"${bx.discontinuo ? dashArr(1, w) : ""}/>`);
    if (bx.rotulo) {
      const size = (th.rotulo * 0.9) / s;
      out.push(textEl(bx.x + size * 0.5, bx.y - size * 0.45, upper(bx.rotulo), size, th));
      ys.push(bx.y - size * 1.3);
    }
    grow([bx.x, bx.y, bx.x + bx.w, bx.y + bx.h]);
  }

  // conductores
  const paths = routeAll(sc);
  sc.wires.forEach((w, i) => {
    const pts = paths[i];
    const width = w.fuerte ? swF : sw;
    if (pts.length < 2) return; // tramo de longitud cero: nada que dibujar
    if (w.curva !== undefined && pts.length === 2) {
      const [a, b] = pts;
      const mx = (a[0] + b[0]) / 2;
      const my = (a[1] + b[1]) / 2;
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const nx = -(b[1] - a[1]) / (L || 1);
      const ny = (b[0] - a[0]) / (L || 1);
      const c: Pt = [mx + nx * L * w.curva, my + ny * L * w.curva];
      out.push(`<path d="M${f2(a[0])} ${f2(a[1])}Q${f2(c[0])} ${f2(c[1])} ${f2(b[0])} ${f2(b[1])}" fill="none" stroke="${th.tinta}" stroke-width="${f2(width)}"${w.discontinuo ? dashArr(1, width) : ""}/>`);
      // punto medio de la curva cuadrática y su tangente, para las marcas
      const mid: Pt = [0.25 * a[0] + 0.5 * c[0] + 0.25 * b[0], 0.25 * a[1] + 0.5 * c[1] + 0.25 * b[1]];
      const tan: Pt = [b[0] - a[0], b[1] - a[1]];
      if (w.marcas) out.push(ticks(mid, tan, w.marcas, th, s));
      grow([Math.min(a[0], b[0], mid[0]), Math.min(a[1], b[1], mid[1]), Math.max(a[0], b[0], mid[0]), Math.max(a[1], b[1], mid[1])]);
      return;
    }
    const col = sc.colores && w.conductor ? colorConductor(w.conductor, th) : null;
    const ptsS = pts.map((q) => q.map(f2).join(",")).join(" ");
    if (col === "pe") {
      // verde-amarillo: verde continuo con rayas amarillas encima
      out.push(`<polyline points="${ptsS}" fill="none" stroke="#2f9a4a" stroke-width="${f2(width * 1.25)}" stroke-linejoin="round"/>`);
      out.push(`<polyline points="${ptsS}" fill="none" stroke="#e9c418" stroke-width="${f2(width * 1.25)}" stroke-linejoin="round" stroke-dasharray="${f2(width * 5)} ${f2(width * 5)}"/>`);
    } else
      out.push(`<polyline points="${ptsS}" fill="none" stroke="${col || th.tinta}" stroke-width="${f2(col ? width * 1.25 : width)}" stroke-linejoin="round" stroke-linecap="round"${w.discontinuo && !col ? dashArr(1, width) : ""}/>`);
    for (const q of pts) xs.push(q[0]), ys.push(q[1]);
    // tramo más largo para marcas y rótulo
    let li = 1;
    let ll = -1;
    for (let k = 1; k < pts.length; k++) {
      const L = Math.abs(pts[k][0] - pts[k - 1][0]) + Math.abs(pts[k][1] - pts[k - 1][1]);
      if (L > ll) (ll = L), (li = k);
    }
    const a = pts[li - 1];
    const b = pts[li];
    const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (w.marcas) out.push(ticks(mid, [b[0] - a[0], b[1] - a[1]], w.marcas, th, s));
    if (w.rotulo) {
      const size = (th.rotulo * 0.85) / s;
      const horiz = a[1] === b[1];
      const off = (w.marcas ? 2.6 : 1.2) / s;
      if (horiz) out.push(textEl(mid[0], mid[1] - off - size * 0.2, upper(w.rotulo), size, th, { anchor: "middle", peso: 400 }));
      else out.push(textEl(mid[0] + off + size * 0.2, mid[1] + size * 0.35, upper(w.rotulo), size, th, { peso: 400 }));
    }
    if (w.hilo) {
      const size = (th.rotulo * 0.78) / s;
      for (const [e, n] of [[pts[0], pts[1]]] as [Pt, Pt][]) {
        const horiz = e[1] === n[1];
        const dir = horiz ? Math.sign(n[0] - e[0]) : Math.sign(n[1] - e[1]);
        if (horiz) out.push(textEl(e[0] + dir * (2.2 / s) + (dir < 0 ? -size * 0.6 : 0), e[1] - size * 0.35, w.hilo, size, th, { peso: 400, anchor: dir < 0 ? "end" : "start" }));
        else out.push(textEl(e[0] + size * 0.35, e[1] + dir * (2.2 / s) + (dir > 0 ? size * 0.8 : 0), w.hilo, size, th, { peso: 400 }));
      }
    }
  });

  // puntos de unión
  const dots = [...sc.dots, ...(sc.autoDots === false ? [] : junctions(paths, sc))];
  for (const d of dots) out.push(`<circle cx="${f2(d[0])}" cy="${f2(d[1])}" r="${f2(0.65 / s)}" fill="${th.tinta}"/>`);

  // símbolos y sus rótulos
  for (const p of sc.parts) {
    out.push(renderSymbol(p, th, s));
    grow(partBox(p));
    ocupado.push(partBox(p));
    const l = partLabel(p, th, s);
    if (l) {
      out.push(l.svg);
      grow(l.box);
      ocupado.push(l.box);
    }
  }

  // textos sueltos
  for (const t of sc.texts) {
    const size = (t.size ?? th.rotulo) / s;
    const lines = t.t.split("\n").map(upper);
    const lh = size * 1.2;
    lines.forEach((ln, i) => out.push(textEl(t.x, t.y + i * lh, ln, size, th, { anchor: t.anchor, peso: t.peso, rot: t.rot })));
    const tw = Math.max(...lines.map((ln) => textWidth(ln, size, th.fuente, t.peso ?? th.pesoRotulo)));
    const x0 = t.anchor === "end" ? t.x - tw : t.anchor === "middle" ? t.x - tw / 2 : t.x;
    if (t.caja) {
      const pad = 1.2 / s;
      out.push(`<rect x="${f2(x0 - pad)}" y="${f2(t.y - size - pad * 0.4)}" width="${f2(tw + 2 * pad)}" height="${f2(lines.length * lh + pad * 0.8)}" fill="none" stroke="${th.tinta}" stroke-width="${f2(sw)}"/>`);
    }
    if (t.subrayado) out.push(`<line x1="${f2(x0)}" y1="${f2(t.y + size * 0.25)}" x2="${f2(x0 + tw)}" y2="${f2(t.y + size * 0.25)}" stroke="${th.tinta}" stroke-width="${f2(sw)}"/>`);
    if (!t.rot) {
      grow([x0, t.y - size, x0 + tw, t.y + (lines.length - 1) * lh + size * 0.3]);
      ocupado.push([x0, t.y - size, x0 + tw, t.y + (lines.length - 1) * lh + size * 0.3]);
    }
  }

  // llamadas con flecha (como «HANGARS» en la referencia)
  for (const c of sc.callouts) {
    const size = th.rotulo / s;
    const lines = c.t.split("\n").map(upper);
    const lh = size * 1.15;
    const tw = Math.max(...lines.map((ln) => textWidth(ln, size, th.fuente, th.pesoRotulo)));
    const right = c.x >= c.tx;
    const anchor = right ? "end" : "start";
    const top = c.ty - ((lines.length - 1) * lh) / 2;
    lines.forEach((ln, i) => out.push(textEl(c.tx, top + i * lh, ln, size, th, { anchor })));
    const x0 = right ? c.tx - tw : c.tx;
    const pad = 1 / s;
    if (c.caja) out.push(`<rect x="${f2(x0 - pad * 1.4)}" y="${f2(top - size - pad * 0.3)}" width="${f2(tw + pad * 2.8)}" height="${f2(lines.length * lh + pad)}" fill="none" stroke="${th.tinta}" stroke-width="${f2(sw)}"/>`);
    const start: Pt = [right ? c.tx + pad * 2.2 : c.tx - pad * 2.2, c.ty - size * 0.35];
    const tip: Pt = [c.x, c.y];
    const L = Math.hypot(tip[0] - start[0], tip[1] - start[1]);
    if (L > 3 / s) {
      out.push(`<line x1="${f2(start[0])}" y1="${f2(start[1])}" x2="${f2(tip[0])}" y2="${f2(tip[1])}" stroke="${th.tinta}" stroke-width="${f2(sw)}"/>`);
      out.push(arrowHead(tip, start, 2 / s, sw, th));
    }
    grow([x0 - pad * 1.4, top - size, x0 + tw + pad * 1.4, top + (lines.length - 1) * lh + size * 0.4]);
    grow([c.x, c.y, c.x, c.y]);
  }

  // cotas
  for (const d of sc.dims) {
    const [a, b] = [d.a, d.b];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const ux = (b[0] - a[0]) / L;
    const uy = (b[1] - a[1]) / L;
    const nx = -uy;
    const ny = ux;
    const a2: Pt = [a[0] + nx * d.off, a[1] + ny * d.off];
    const b2: Pt = [b[0] + nx * d.off, b[1] + ny * d.off];
    const ext = 1.2 / s;
    const sgn = Math.sign(d.off) || 1;
    out.push(`<line x1="${f2(a[0] + nx * sgn * ext)}" y1="${f2(a[1] + ny * sgn * ext)}" x2="${f2(a2[0] + nx * sgn * ext)}" y2="${f2(a2[1] + ny * sgn * ext)}" stroke="${th.tinta}" stroke-width="${f2(sw * 0.7)}"/>`);
    out.push(`<line x1="${f2(b[0] + nx * sgn * ext)}" y1="${f2(b[1] + ny * sgn * ext)}" x2="${f2(b2[0] + nx * sgn * ext)}" y2="${f2(b2[1] + ny * sgn * ext)}" stroke="${th.tinta}" stroke-width="${f2(sw * 0.7)}"/>`);
    out.push(`<line x1="${f2(a2[0])}" y1="${f2(a2[1])}" x2="${f2(b2[0])}" y2="${f2(b2[1])}" stroke="${th.tinta}" stroke-width="${f2(sw * 0.7)}"/>`);
    out.push(arrowHead(a2, b2, 1.8 / s, sw * 0.5, th), arrowHead(b2, a2, 1.8 / s, sw * 0.5, th));
    let ang = (Math.atan2(uy, ux) * 180) / Math.PI;
    if (ang > 90) ang -= 180;
    if (ang < -90) ang += 180;
    const size = (th.rotulo * 0.85) / s;
    const m: Pt = [(a2[0] + b2[0]) / 2, (a2[1] + b2[1]) / 2];
    const tOff = size * 0.45;
    const side = ny > 0 === sgn > 0 ? -1 : -1;
    const tp: Pt = [m[0] + Math.sin((ang * Math.PI) / 180) * tOff * -side * 0, m[1]];
    out.push(textEl(tp[0], tp[1] - tOff, upper(d.t), size, th, { anchor: "middle", peso: 400, rot: Math.abs(ang) < 0.01 ? 0 : ang }));
    grow([Math.min(a2[0], b2[0]) - size, Math.min(a2[1], b2[1]) - size * 1.6, Math.max(a2[0], b2[0]) + size, Math.max(a2[1], b2[1]) + size * 0.5]);
  }

  if (sc.notas?.length) {
    const dib: Caja = xs.length ? [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] : [0, 0, 10, 10];
    const r = colocarNotas(sc, th, s, dib, ocupado, paths);
    out.unshift(...r.fondo);
    out.push(...r.frente);
    r.cajas.forEach(grow);
  }

  const box: [number, number, number, number] = xs.length ? [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] : [0, 0, 10, 10];
  return { svg: out.join("\n"), box };
}

/** Marcas oblicuas de número de conductores (unifilar). */
function ticks(mid: Pt, dir: Pt, n: number, th: Theme, s: number): string {
  const L = Math.hypot(dir[0], dir[1]) || 1;
  const ux = dir[0] / L;
  const uy = dir[1] / L;
  const nx = -uy;
  const ny = ux;
  const gap = 1.1 / s;
  const half = 1.5 / s;
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i - (n - 1) / 2) * gap;
    const c: Pt = [mid[0] + ux * t, mid[1] + uy * t];
    // inclinadas 45° respecto al conductor
    const a: Pt = [c[0] + (nx - ux) * half * 0.75, c[1] + (ny - uy) * half * 0.75];
    const b: Pt = [c[0] - (nx - ux) * half * 0.75, c[1] - (ny - uy) * half * 0.75];
    out.push(`<line x1="${f2(a[0])}" y1="${f2(a[1])}" x2="${f2(b[0])}" y2="${f2(b[1])}" stroke="${th.tinta}" stroke-width="${f2(th.trazo / s)}" stroke-linecap="round"/>`);
  }
  return out.join("");
}

/** Primera pasada sin dibujar: medir la escena a una escala dada. */
export function measure(sc: Scene, th: Theme, s: number) {
  return renderScene(sc, th, s).box;
}

type Caja = [number, number, number, number];

/** Colores por función, legibles sobre papel claro y oscuro e impresos en color. */
export const COLORES_GRUPO: Record<Grupo, [string, string]> = {
  proteccion: ["#d6332a", "Protección"],
  mando: ["#d99a00", "Mando"],
  maniobra: ["#2f6fde", "Maniobra"],
  receptor: ["#1f9d55", "Receptor"],
  senalizacion: ["#8b5cf6", "Señalización"],
  otro: ["#6b7280", "Otros"],
};

const cruza = (a: Caja, b: Caja) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
/** ¿El segmento p→q pasa por la caja? (los conductores son horizontales o verticales casi siempre) */
function segCaja(p: Pt, q: Pt, c: Caja): boolean {
  const b: Caja = [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])];
  return b[0] <= c[2] && c[0] <= b[2] && b[1] <= c[3] && c[1] <= b[3];
}

/** Parte un texto en líneas que caben en «ancho». */
export function partir(t: string, size: number, ancho: number, th: Theme, peso: number): string[] {
  const out: string[] = [];
  let ln = "";
  for (const w of t.split(/\s+/).filter(Boolean)) {
    const prueba = ln ? ln + " " + w : w;
    if (ln && textWidth(prueba, size, th.fuente, peso) > ancho) {
      out.push(ln);
      ln = w;
    } else ln = prueba;
  }
  if (ln) out.push(ln);
  return out;
}

/** Notas explicativas al estilo de una interfaz (insignia numerada, tarjeta con título y texto):
 *  la insignia va junto al aparato donde no pisa nada; las tarjetas, fuera del dibujo y apiladas sin solaparse. */
function colocarNotas(sc: Scene, th: Theme, s: number, dib: Caja, ocupado: Caja[], paths: Pt[][]) {
  const mm = (v: number) => v / s;
  const sw = (th.trazo * 0.85) / s;
  const fondo: string[] = [];
  const frente: string[] = [];
  const cajas: Caja[] = [];
  const notas = sc.notas!;
  const llamadas = sc.estiloNotas === "llamadas";

  // 0. en «llamadas», cada nota sale por el lado (izquierda o derecha) cuya línea cruza menos cosas
  const r = mm(2.1);
  const W = mm(sc.notasCompactas ? 46 : 56);
  const xIzq = dib[0] - mm(12) - W, xDer = dib[2] + mm(12);
  const cuenta = (y: number, xa: number, xb: number, propia: Caja) => {
    const seg: Caja = [Math.min(xa, xb), y - r, Math.max(xa, xb), y + r];
    let k = ocupado.filter((o) => o !== propia && cruza(o, seg) && !(o[0] <= propia[0] && o[2] >= propia[2] && o[1] <= propia[1] && o[3] >= propia[3])).length * 3;
    for (const pts of paths) for (let i = 1; i < pts.length; i++) if (segCaja(pts[i - 1], pts[i], [seg[0], y, seg[2], y])) k++;
    return k;
  };
  const lados = notas.map((n) => {
    if (!llamadas) return 1;
    const [x0, y0, x1, y1] = n.ancla;
    const cy = (y0 + y1) / 2;
    const ci = cuenta(cy, x0 - r * 2, xIzq + W, n.ancla), cd = cuenta(cy, x1 + r * 2, xDer, n.ancla);
    if (ci !== cd) return ci < cd ? -1 : 1;
    return x0 - dib[0] < dib[2] - x1 ? -1 : 1;
  });

  // 1. insignias: prueba posiciones alrededor del aparato (primero del lado de su tarjeta) y coge la primera libre
  const libres = [...ocupado];
  // en «llamadas» se colocan primero las más cercanas a su lado, y cada línea necesita su propio carril:
  // el tramo horizontal hasta el borde no puede pasar por otra insignia ni ir por el carril de otra línea
  const carriles: Caja[] = [];
  const borde = (k: number) => (lados[k] < 0 ? xIzq + W : xDer);
  const orden = notas.map((_, k) => k).sort((a, b) => (llamadas ? Math.abs(notas[a].ancla[lados[a] < 0 ? 0 : 2] - borde(a)) - Math.abs(notas[b].ancla[lados[b] < 0 ? 0 : 2] - borde(b)) : a - b));
  const insignias: Pt[] = new Array(notas.length);
  for (const k of orden) {
    const n = notas[k];
    const [x0, y0, x1, y1] = n.ancla;
    const g = mm(1.4) + r;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const der: Pt[] = [[x1 + g, cy], [x1 + g, y0 + r], [x1 + g, y1 - r], [x1 + g, y0 - g], [x1 + g, y1 + g], [x1 + 2 * g, cy], [x1 + 2 * g, y0 - g], [x1 + 2 * g, y1 + g]];
    const izq: Pt[] = der.map(([x, y]) => [x0 - (x - x1), y]);
    const centro: Pt[] = [[cx, y0 - g], [cx, y1 + g]];
    const cand: Pt[] = lados[k] < 0 ? [...izq, ...centro, ...der] : [...der, ...centro, ...izq];
    const libre = (c: Pt) => {
      const b: Caja = [c[0] - r * 1.25, c[1] - r * 1.25, c[0] + r * 1.25, c[1] + r * 1.25];
      if (libres.some((o) => cruza(o, b))) return false;
      for (const pts of paths) for (let i = 1; i < pts.length; i++) if (segCaja(pts[i - 1], pts[i], b)) return false;
      return true;
    };
    const carril = (c: Pt): Caja => [Math.min(c[0], borde(k)), c[1] - r * 1.4, Math.max(c[0], borde(k)), c[1] + r * 1.4];
    const propio: Caja = [x0 - mm(1), y0 - mm(1), x1 + mm(1), y1 + mm(1)];
    const despejado = (c: Pt) => {
      if (!llamadas) return true;
      const cr = carril(c);
      if (carriles.some((o) => cruza(o, cr))) return false;
      const fino: Caja = [cr[0], c[1] - r * 0.4, cr[2], c[1] + r * 0.4];
      return !ocupado.some((o) => !cruza(o, propio) && cruza(o, fino));
    };
    const c = cand.find((c) => libre(c) && despejado(c)) || cand.find(libre) || cand.find((c) => !libres.some((o) => cruza(o, [c[0] - r, c[1] - r, c[0] + r, c[1] + r]))) || cand[0];
    libres.push([c[0] - r * 1.3, c[1] - r * 1.3, c[0] + r * 1.3, c[1] + r * 1.3]);
    carriles.push(carril(c));
    insignias[k] = c;
  }
  const col = (n: NotaEsc) => (sc.colorNotas ? COLORES_GRUPO[n.grupo || "otro"][0] : th.tinta);
  const insignia = (c: Pt, n: NotaEsc, k = 1) => {
    const rr = r * k;
    const aviso = n.tipo === "aviso";
    const tinta = col(n);
    const forma = aviso
      ? `<path d="M${f2(c[0])} ${f2(c[1] - rr * 1.15)}L${f2(c[0] + rr * 1.15)} ${f2(c[1] + rr * 0.85)}H${f2(c[0] - rr * 1.15)}Z" fill="${tinta}"/>`
      : `<circle cx="${f2(c[0])}" cy="${f2(c[1])}" r="${f2(rr)}" fill="${tinta}"/>`;
    const sz = mm(2.15) * k;
    return forma + textEl(c[0], c[1] + sz * (aviso ? 0.55 : 0.36), aviso ? "!" : String(n.num), sz, th, { anchor: "middle", peso: 700, fill: th.papel });
  };
  insignias.forEach((c, i) => frente.push(insignia(c, notas[i])));
  // con color: un halo suave detrás de cada aparato explicado, del color de su función
  if (sc.colorNotas) {
    const hechos = new Set<string>();
    for (const n of notas) {
      const key = n.ancla.join(",");
      if (hechos.has(key)) continue;
      hechos.add(key);
      const m = mm(1.3);
      const [x0, y0, x1, y1] = n.ancla;
      fondo.push(`<rect x="${f2(x0 - m)}" y="${f2(y0 - m)}" width="${f2(x1 - x0 + 2 * m)}" height="${f2(y1 - y0 + 2 * m)}" rx="${f2(mm(1.2))}" fill="${col(n)}" fill-opacity="0.13" stroke="${col(n)}" stroke-opacity="0.55" stroke-width="${f2(sw * 0.8)}"/>`);
    }
  }

  // 2. tarjetas: insignia, título en negrita y texto en minúsculas partido a lo ancho
  const pad = mm(sc.notasCompactas ? 0.8 : 2.4), tsz = mm(2.35), bsz = mm(2.15), lh = 1.32;
  const tarjetas = notas.map((n) => {
    const inner = W - pad * 2 - r * 2 - mm(2);
    const t = n.titulo ? partir(n.titulo, tsz, inner, th, 600) : [];
    const b = partir(n.texto, bsz, inner, th, 400);
    const h = pad * 2 + t.length * tsz * lh + b.length * bsz * lh - (t.length || b.length ? (t.length ? tsz : bsz) * (lh - 1) : 0) + (t.length && b.length ? mm(0.8) : 0);
    return { n, t, b, h: Math.max(h, r * 2 + pad * 2) };
  });
  const pintar = (k: number, x: number, y: number) => {
    const { n, t, b, h } = tarjetas[k];
    const aviso = n.tipo === "aviso";
    const c = col(n);
    if (!sc.notasCompactas) frente.push(`<rect x="${f2(x)}" y="${f2(y)}" width="${f2(W)}" height="${f2(h)}" rx="${f2(mm(1.6))}" fill="${th.papel}" stroke="${c}" stroke-width="${f2(sw)}"${aviso ? "" : ` stroke-opacity="0.55"`}/>`);
    if (sc.colorNotas && !sc.notasCompactas) frente.push(`<rect x="${f2(x)}" y="${f2(y)}" width="${f2(W)}" height="${f2(h)}" rx="${f2(mm(1.6))}" fill="${c}" fill-opacity="0.07"/>`);
    if ((aviso || sc.colorNotas) && !sc.notasCompactas) frente.push(`<rect x="${f2(x)}" y="${f2(y + mm(1.6))}" width="${f2(mm(0.9))}" height="${f2(h - mm(3.2))}" fill="${c}"/>`);
    frente.push(insignia([x + pad + r, y + pad + r], n));
    const tx = x + pad + r * 2 + mm(2);
    let yy = y + pad + (t.length ? tsz : bsz) * 0.82;
    for (const ln of t) (frente.push(textEl(tx, yy, ln, tsz, th, { peso: 600 })), (yy += tsz * lh));
    if (t.length) yy += mm(0.8) - tsz * lh + bsz * lh * 0.98;
    for (const ln of b) (frente.push(textEl(tx, yy, ln, bsz, th, { peso: 400 })), (yy += bsz * lh));
    cajas.push([x, y, x + W, y + h]);
  };
  const gap = mm(sc.notasCompactas ? 1.6 : 2.6);
  /** Línea de una tarjeta a su insignia: «codo» (ángulos rectos con esquinas redondeadas), «curva» (Bézier con salida
   *  y llegada horizontales) o «recta». «dx» separa el tramo vertical de cada línea para que no compartan camino. */
  const conector = (a: Pt, b: Pt, dir: number, dx: number, color: string) => {
    const estilo = sc.lineaNotas || "codo";
    const op = sc.colorNotas ? 0.8 : 0.6;
    const trazo = `fill="none" stroke="${color}" stroke-width="${f2(sw * 0.9)}" stroke-opacity="${op}" stroke-linecap="round" stroke-linejoin="round"`;
    const punto = `<circle cx="${f2(a[0])}" cy="${f2(a[1])}" r="${f2(mm(0.65))}" fill="${color}" fill-opacity="${op}"/>`;
    let d: string;
    if (estilo === "recta" || Math.abs(a[1] - b[1]) < mm(0.3)) d = `M${f2(a[0])} ${f2(a[1])}L${f2(b[0])} ${f2(b[1])}`;
    else if (estilo === "curva") {
      const t = Math.max(mm(6), Math.abs(b[0] - a[0]) * 0.45);
      d = `M${f2(a[0])} ${f2(a[1])}C${f2(a[0] + dir * t)} ${f2(a[1])} ${f2(b[0] - dir * t)} ${f2(b[1])} ${f2(b[0])} ${f2(b[1])}`;
    } else {
      const cx = a[0] + dir * dx;
      const sy = Math.sign(b[1] - a[1]);
      const rr = Math.min(mm(1.6), Math.abs(b[1] - a[1]) / 2, dx / 2);
      d = `M${f2(a[0])} ${f2(a[1])}H${f2(cx - dir * rr)}Q${f2(cx)} ${f2(a[1])} ${f2(cx)} ${f2(a[1] + sy * rr)}V${f2(b[1] - sy * rr)}Q${f2(cx)} ${f2(b[1])} ${f2(cx + dir * rr)} ${f2(b[1])}H${f2(b[0])}`;
    }
    return `<path d="${d}" ${trazo}/>` + punto;
  };

  if (!llamadas) {
    // columna a la derecha con encabezado
    const x = dib[2] + mm(sc.notasCompactas ? 6 : 10);
    let y = dib[1];
    const cab = sc.tituloNotas || "Cómo funciona";
    frente.push(textEl(x, y + mm(2.4), upper(cab), mm(2.4), th, { peso: 600, tracking: 0.08 }));
    frente.push(`<line x1="${f2(x)}" y1="${f2(y + mm(4.2))}" x2="${f2(x + W)}" y2="${f2(y + mm(4.2))}" stroke="${th.tinta}" stroke-width="${f2(sw)}"/>`);
    cajas.push([x, y, x + W, y + mm(4.2)]);
    y += mm(7);
    if (sc.colorNotas) {
      // leyenda: un punto de color por cada función que sale en las notas
      const usados = [...new Set(notas.map((n) => n.grupo || "otro"))];
      let lx = x, ly = y + mm(1.2);
      const lsz = mm(2.05);
      for (const g of usados) {
        const [c, nombre] = COLORES_GRUPO[g];
        const w = mm(2.6) + textWidth(nombre, lsz, th.fuente, 500) + mm(3.2);
        if (lx + w > x + W) (lx = x), (ly += mm(4));
        frente.push(`<circle cx="${f2(lx + mm(1))}" cy="${f2(ly)}" r="${f2(mm(1))}" fill="${c}"/>`);
        frente.push(textEl(lx + mm(2.6), ly + lsz * 0.36, nombre, lsz, th, { peso: 500 }));
        lx += w;
      }
      cajas.push([x, y, x + W, ly + mm(1.5)]);
      y = ly + mm(4.5);
    }
    tarjetas.forEach((_, k) => {
      pintar(k, x, y);
      y += tarjetas[k].h + gap;
    });
    return { fondo, frente, cajas };
  }

  // llamadas: cada tarjeta al lado más cercano del dibujo, a la altura de su aparato, apiladas sin solaparse
  for (const lado of [-1, 1]) {
    const ks = notas.map((_, k) => k).filter((k) => lados[k] === lado).sort((a, b) => insignias[a][1] - insignias[b][1]);
    const x = lado < 0 ? xIzq : xDer;
    let suelo = -Infinity;
    const ys = ks.map((k) => {
      const y = Math.max(insignias[k][1] - pad - r, suelo); // alineada con su insignia: línea recta si cabe
      suelo = y + tarjetas[k].h + gap;
      return y;
    });
    // si se pasa por abajo, sube el bloque lo justo (sin pasar del borde de arriba)
    const exceso = suelo - gap - Math.max(dib[3], ...ks.map((k) => insignias[k][1]));
    if (exceso > 0) for (let i = ys.length - 1, lim = dib[3] - exceso; i >= 0; i--) ys[i] = Math.max(dib[1], ys[i] - exceso);
    for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + tarjetas[ks[i - 1]].h + gap);
    ks.forEach((k, i) => {
      const y = ys[i];
      pintar(k, x, y);
      // conector (como en Miro o Whimsical): sale del borde de la tarjeta con un punto y llega a la insignia del aparato
      const a: Pt = [lado < 0 ? x + W : x, y + pad + r];
      const c = insignias[k];
      const fin: Pt = [c[0] - lado * r, c[1]];
      fondo.push(conector(a, fin, -lado, mm(3 + 1.6 * i), col(notas[k])));
    });
  }
  return { fondo, frente, cajas };
}
