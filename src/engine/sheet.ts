// Hoja: marco, retícula con marcas de coordenadas, títulos arriba, cuadro de datos, cajetín y aviso.
// Copia la composición del «Airport Diagram» de referencia.
import { Scene } from "./scene";
import { Theme } from "./theme";
import { renderScene, textEl, partir } from "./render";
import { textWidth, upper, esc } from "./text";

export interface Hoja {
  /** A4, A3, A5 o «ajustada» (tamaño según el dibujo, para meter en documentos). */
  formato?: "A3" | "A4" | "A5" | "ajustada";
  orientacion?: "horizontal" | "vertical";
  /** completo: como el plano de referencia. sencillo: marco y título. ninguno: solo el dibujo. */
  marco?: "completo" | "sencillo" | "ninguno";
  /** zonas (por defecto): reglas y zonas numeradas en el borde del marco, sin tocar el dibujo, para dar referencias como «S1 en 3B».
   *  lineas: además, las líneas de la retícula cruzan la hoja por debajo del dibujo, abiertas alrededor de símbolos y textos.
   *  no: solo el marco. */
  reticula?: "zonas" | "lineas" | "no";
}

export interface Cabecera {
  titulo?: string;
  subtitulo?: string;
  lugar?: string;
  /** Cuadro de datos arriba a la izquierda (tensión, sección, protección…). */
  datos?: { k: string; v: string }[];
  /** Aviso abajo, como «CAUTION» en la referencia. La segunda línea sale subrayada. */
  aviso?: string;
  cajetin?: { autor?: string; fecha?: string; escala?: string; hoja?: string; ref?: string; centro?: string };
  /** «completo» (por defecto): dibujó, centro, fecha, escala, hoja y ref. «minimo»: dibujó y fecha. «sin»: ninguno. */
  estiloCajetin?: "completo" | "minimo" | "sin";
}

const PAPEL: Record<string, [number, number]> = { A5: [210, 148], A4: [297, 210], A3: [420, 297] };
const f2 = (n: number) => (Math.round(n * 100) / 100).toString();

export interface Sheet {
  svg: string;
  w: number;
  h: number;
  /** El dibujo salió a su escala máxima (si la escena tiene escala real, es la del cajetín). */
  aEscala?: boolean;
}

export function compose(sc: Scene, th: Theme, cab: Cabecera, hoja: Hoja = {}, o: { grano?: boolean } = {}): Sheet {
  const marco = hoja.marco || "completo";
  const ajustada = hoja.formato === "ajustada" || marco === "ninguno";
  // medir el dibujo a escala 1 para conocer sus proporciones (los textos dependen de la escala: se itera)
  const escMax = sc.escalaMax ?? 0.85;
  let s = escMax;
  let box = renderScene(sc, th, s).box;
  // dentro de un documento: el dibujo ocupa su zona del texto (≈ 165 × 105 mm), no una página entera.
  // La letra no se encoge con el dibujo: por debajo de 0,45 los rótulos de columnas vecinas se pisan, así que ahí se para
  // y la maqueta del documento lo reduce entero o lo pasa a una página horizontal.
  if (ajustada && sc.compacto) {
    for (let i = 0; i < 4; i++) {
      const bw = box[2] - box[0], bh = box[3] - box[1];
      s = Math.max(0.45, Math.min(escMax, 165 / bw, 105 / bh));
      box = renderScene(sc, th, s).box;
    }
  }

  let W = 0, H = 0;
  const m = marco === "ninguno" ? 6 : 9; // margen exterior
  const titleSize = 8.2;
  const top = marco === "ninguno" ? m : m + titleSize + 3.2; // borde superior del marco
  const bottomBand = 0; // sin rótulos repetidos debajo del marco

  // cuadro de datos y cajetín
  const datos = cab.datos || [];
  const ds = th.rotulo * 1.05;
  const dlh = ds * 1.22;
  const datosLines = datos.flatMap((d) => [upper(d.k), upper(d.v)]);
  const datosW = datosLines.length ? Math.max(...datosLines.map((t) => textWidth(t, ds, th.fuente, th.pesoRotulo))) + 7 : 0;
  const datosH = datosLines.length ? datosLines.length * dlh + 5 : 0;
  const caj = cab.cajetin || {};
  const cajLines: [string, string][] = (
    [
      ["Dibujó", caj.autor],
      ["Centro", caj.centro],
      ["Fecha", caj.fecha],
      ["Escala", caj.escala || sc.escala || "S/E"],
      ["Hoja", caj.hoja || "1/1"],
      ["Ref.", caj.ref],
    ] as [string, string | undefined][]
  )
    .filter(([k, v]) => v && (cab.estiloCajetin === "minimo" ? k === "Dibujó" || k === "Fecha" : cab.estiloCajetin !== "sin"))
    .map(([k, v]) => [upper(k), upper(v!)]);
  const cs = th.rotulo * 0.92;
  const clh = cs * 1.3;
  const cajKW = cajLines.length ? Math.max(...cajLines.map(([k]) => textWidth(k, cs, th.fuente, 400))) : 0;
  const cajW = cajLines.length ? cajKW + 3 + Math.max(...cajLines.map(([, v]) => textWidth(v, cs, th.fuente, th.pesoRotulo))) + 7 : 0;
  const cajH = cajLines.length ? cajLines.length * clh + 4 : 0;
  const as = th.rotulo * 1.05;
  // cada línea del aviso se parte para que no pase de ~130 mm; las que siguen a la 1.ª van subrayadas y con sangría
  const avisoLines: { t: string; sub: boolean }[] = (cab.aviso ? cab.aviso.split("\n").map(upper) : []).flatMap((l, i) =>
    partir(l, as, 130, th, th.pesoRotulo).map((t) => ({ t, sub: i > 0 })),
  );
  const avisoH = avisoLines.length ? avisoLines.length * as * 1.3 + 4 : 0;

  const pad = 7;
  if (ajustada) {
    // tamaño de hoja según el dibujo a la escala máxima, con hueco para lo que lleve
    const leftCol = marco === "completo" ? Math.max(datosW, cajW) : 0;
    const medir = () => {
      const dw = (box[2] - box[0]) * s;
      const dh = (box[3] - box[1]) * s;
      W = Math.max(dw + 2 * pad + (leftCol ? leftCol + pad : 0) + 2 * m, marco === "ninguno" ? 0 : 150);
      H = top + dh + 2 * pad + avisoH + bottomBand + m;
      if (marco === "completo") H = Math.max(H, top + datosH + cajH + avisoH + 2 * pad + bottomBand + m + 10);
      return dh;
    };
    const dh = medir();
    // dibujos muy altos (un funcional de una sola rama): primero se reducen un poco y luego se ensancha la hoja,
    // para que la figura no ocupe una página entera de alto
    const maxH = W * 1.05;
    if (H > maxH) {
      const k = Math.max(0.7, (maxH - (H - dh)) / dh);
      s *= k;
      box = renderScene(sc, th, s).box;
      medir();
      W = Math.max(W, H / 1.1);
    }
  } else {
    const [pw, ph] = PAPEL[hoja.formato || "A4"];
    const vertical = hoja.orientacion === "vertical";
    W = vertical ? ph : pw;
    H = vertical ? pw : ph;
  }

  const fx = m;
  const fy = top;
  const fw = W - 2 * m;
  const fh = H - top - m - bottomBand;

  // retícula: dos verticales y dos horizontales, como en la referencia
  const vx = [fx + fw * 0.215, fx + fw * 0.785];
  const hy0 = fy + Math.max(fh * 0.16, datosH + 2);
  const hy = [hy0, fy + fh * 0.74];
  if (cajH) hy[1] = Math.min(hy[1], fy + fh - cajH - 2);
  if (datosW > vx[0] - fx) vx[0] = fx + datosW + 2;

  // zona útil para el dibujo
  type R = [number, number, number, number];
  const inner: R = [fx + pad, fy + pad, fx + fw - pad, fy + fh - pad - avisoH];
  const regions: R[] = [];
  if (marco === "completo" && (datosH || cajH)) {
    const leftEdge = fx + Math.max(datosW, cajW) + pad;
    regions.push([leftEdge, inner[1], inner[2], inner[3]]);
    regions.push([inner[0], datosH ? fy + datosH + pad * 0.6 : inner[1], inner[2], cajH ? fy + fh - cajH - pad * 0.6 - avisoH : inner[3]]);
  } else regions.push(inner);

  let best: R = regions[0];
  let bestS = 0;
  for (let it = 0; it < 3; it++) {
    const bw = box[2] - box[0];
    const bh = box[3] - box[1];
    bestS = 0;
    for (const r of regions) {
      const k = Math.min((r[2] - r[0]) / bw, (r[3] - r[1]) / bh); // mm por unidad que caben
      const kk = Math.min(k, escMax);
      // a la misma escala gana la franja más ancha: el dibujo queda centrado en la hoja y no pegado a las notas
      if (kk > bestS + 1e-6 || (kk > bestS - 1e-6 && r[2] - r[0] > best[2] - best[0])) (bestS = kk), (best = r);
    }
    if (Math.abs(bestS - s) < 0.002) break;
    s = bestS;
    box = renderScene(sc, th, s).box;
  }
  if (ajustada) best = [fx + pad + (marco === "completo" ? Math.max(datosW, cajW) + pad : 0), fy + pad, W - m - pad, fy + fh - pad - avisoH];
  const drawn = renderScene(sc, th, s);
  const aEscala = s >= escMax - 1e-3;
  box = drawn.box;
  const bw = (box[2] - box[0]) * s;
  const bh = (box[3] - box[1]) * s;
  const ox = best[0] + (best[2] - best[0] - bw) / 2 - box[0] * s;
  const oy = best[1] + (best[3] - best[1] - bh) / 2 - box[1] * s;

  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${f2(W)}mm" height="${f2(H)}mm" viewBox="0 0 ${f2(W)} ${f2(H)}">`);
  out.push(`<rect width="${f2(W)}" height="${f2(H)}" fill="${th.papel}"/>`);
  if (o.grano ?? th.grano) {
    out.push(
      `<filter id="grano" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="2.2" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 0.25  0 0 0 0 0.24  0 0 0 0 0.2  0 0 0 0.55 -0.18"/></filter>`,
      `<rect width="${f2(W)}" height="${f2(H)}" filter="url(#grano)" opacity="0.35"/>`,
    );
  }
  const sw = th.trazoMarco;

  if (marco !== "ninguno") {
    // títulos de arriba
    const titulo = upper(cab.titulo || "Esquema");
    out.push(textEl(fx - 0.6, fy - 2.6, titulo, titleSize, th, { peso: th.pesoTitulo, tracking: 0.01 }));
    const rs = [cab.subtitulo, cab.lugar].filter(Boolean).map((t) => upper(t!));
    if (rs.length === 2) {
      out.push(textEl(fx + fw, fy - 2.4 - 4.2, rs[0], 4.6, th, { anchor: "end", peso: 400 }));
      out.push(textEl(fx + fw, fy - 1.5, rs[1], 3.4, th, { anchor: "end", peso: 500 }));
    } else if (rs.length === 1) out.push(textEl(fx + fw, fy - 2.4, rs[0], 4.6, th, { anchor: "end", peso: 400 }));
    // marco
    out.push(`<rect x="${f2(fx)}" y="${f2(fy)}" width="${f2(fw)}" height="${f2(fh)}" fill="none" stroke="${th.reticula}" stroke-width="${sw}"/>`);
  }

  const modoRet = hoja.reticula || "zonas";
  // en mm de papel: lo que ocupa el dibujo, el cuadro de datos, el cajetín y el aviso. Ni reglas ni rótulos los pisan.
  const reservas: R[] = [
    [ox + box[0] * s - 1.5, oy + box[1] * s - 1.5, ox + box[2] * s + 1.5, oy + box[3] * s + 1.5],
    ...(datosH ? [[fx, fy, fx + datosW + 1, fy + datosH + 1] as R] : []),
    ...(cajH ? [[fx, fy + fh - cajH - 1, fx + cajW + 1, fy + fh] as R] : []),
    ...(avisoH ? [[fx + fw * 0.4, fy + fh - avisoH - 1, fx + fw, fy + fh] as R] : []),
  ];
  const libre = (x0: number, y0: number, x1: number, y1: number) =>
    !reservas.some((r) => Math.min(x0, x1) < r[2] && Math.max(x0, x1) > r[0] && Math.min(y0, y1) < r[3] && Math.max(y0, y1) > r[1]);

  if (marco === "completo" && modoRet !== "no") {
    const g = th.reticula;
    const op = th.reticula === th.tinta ? 0.9 : 1;
    const lines: string[] = [];
    const tick = (x1: number, y1: number, x2: number, y2: number) => lines.push(`<line x1="${f2(x1)}" y1="${f2(y1)}" x2="${f2(x2)}" y2="${f2(y2)}"/>`);
    const tickSi = (x1: number, y1: number, x2: number, y2: number) => libre(x1, y1, x2, y2) && tick(x1, y1, x2, y2);
    const labS = th.rotulo * 1.05;
    const lab = (x: number, y: number, t: string) => {
      const w = textWidth(t, labS, th.fuente, th.pesoRotulo);
      if (libre(x - w / 2, y - labS, x + w / 2, y + 0.5)) lines.push(textEl(x, y, t, labS, th, { anchor: "middle" }).replace("<text", `<text stroke="none"`));
    };
    // zonas: columnas numeradas y filas con letra, como en los planos de cuadros (IEC 61082)
    const nc = Math.max(4, Math.round(fw / 48));
    const nf = Math.max(3, Math.round(fh / 48));
    const cw = fw / nc;
    const rh = fh / nf;
    for (let i = 1; i < nc; i++) {
      const x = fx + i * cw;
      tickSi(x, fy, x, fy + 3.6);
      tickSi(x, fy + fh, x, fy + fh - 3.6);
    }
    for (let j = 1; j < nf; j++) {
      const y = fy + j * rh;
      tickSi(fx, y, fx + 3.6, y);
      tickSi(fx + fw, y, fx + fw - 3.6, y);
    }
    for (let i = 0; i < nc; i++) {
      lab(fx + (i + 0.5) * cw, fy + 1.4 + labS * 0.8, String(i + 1));
      lab(fx + (i + 0.5) * cw, fy + fh - 1.6, String(i + 1));
    }
    for (let j = 0; j < nf; j++) {
      const L = String.fromCharCode(65 + j);
      lab(fx + 2.6, fy + (j + 0.5) * rh + labS * 0.36, L);
      lab(fx + fw - 2.6, fy + (j + 0.5) * rh + labS * 0.36, L);
    }
    // reglas finas por dentro del marco (arriba y a la izquierda), con la marca mayor cada 5
    for (let x = fx + 4, k = 0; x < fx + fw - 1; x += 4, k++) tickSi(x, fy, x, fy + (k % 5 === 4 ? 2.2 : 1.1));
    for (let y = fy + 4, k = 0; y < fy + fh - 1; y += 4, k++) tickSi(fx, y, fx + (k % 5 === 4 ? 2.2 : 1.1), y);
    out.push(`<g stroke="${g}" stroke-width="${f2(sw * 0.85)}" opacity="${op}" fill="none">${lines.join("")}</g>`);
    if (modoRet === "lineas") {
      // las dos verticales y las dos horizontales de la referencia, más claras y por debajo del dibujo (el halo las abre)
      const ls = [...hy.map((y) => `<line x1="${f2(fx)}" y1="${f2(y)}" x2="${f2(fx + fw)}" y2="${f2(y)}"/>`), ...vx.map((x) => `<line x1="${f2(x)}" y1="${f2(fy)}" x2="${f2(x)}" y2="${f2(fy + fh)}"/>`)];
      out.push(`<g stroke="${g}" stroke-width="${f2(sw * 0.6)}" opacity="0.38" fill="none">${ls.join("")}</g>`);
    }
    void hy0;
  }

  // el cuadro de datos y el cajetín van con el marco completo, haya retícula o no (con «reticula: no» se perdían)
  if (marco === "completo") {
    // cuadro de datos arriba a la izquierda
    if (datosLines.length) {
      let y = fy + 3.2 + ds * 0.8;
      for (const d of datos) {
        out.push(textEl(fx + 2.6, y, upper(d.k), ds, th, { peso: th.pesoRotulo }));
        y += dlh;
        out.push(textEl(fx + 2.6, y, upper(d.v), ds, th, { peso: 400 }));
        y += dlh;
      }
    }
    // cajetín abajo a la izquierda (como «RWY 02-20» en la referencia)
    if (cajLines.length) {
      let y = fy + fh - cajH + 2 + cs * 0.8;
      for (const [k, v0] of cajLines) {
        // si la hoja tuvo que reducir el dibujo, la escala de la escena ya no es la real
        const v = k === upper("Escala") && !caj.escala && sc.escala && !aEscala ? "S/E" : v0;
        out.push(textEl(fx + 2.6, y, k, cs, th, { peso: 400 }));
        out.push(textEl(fx + 2.6 + cajKW + 3, y, v, cs, th, { peso: th.pesoRotulo }));
        y += clh;
      }
    }
  }

  // aviso abajo a la derecha, segunda línea subrayada
  if (avisoLines.length && marco !== "ninguno") {
    const right = fx + fw - pad;
    let y = fy + fh - avisoH + as * 0.9;
    const l0 = avisoLines[0].t;
    const indent = l0.includes(":") ? textWidth(l0.split(":")[0] + ": ", as, th.fuente, th.pesoRotulo) : 0;
    const w0 = Math.max(...avisoLines.map(({ t, sub }) => textWidth(t, as, th.fuente, th.pesoRotulo) + (sub ? indent : 0)));
    avisoLines.forEach(({ t, sub }) => {
      const x = right - w0;
      const xi = sub ? x + indent : x;
      out.push(textEl(xi, y, t, as, th));
      if (sub) {
        const tw = textWidth(t, as, th.fuente, th.pesoRotulo);
        out.push(`<line x1="${f2(xi)}" y1="${f2(y + 0.9)}" x2="${f2(xi + tw)}" y2="${f2(y + 0.9)}" stroke="${th.tinta}" stroke-width="${f2(sw)}"/>`);
      }
      y += as * 1.3;
    });
  }

  // el dibujo; con líneas de retícula, primero un halo del color del papel que las abre alrededor de todo
  const tr = `translate(${f2(ox)} ${f2(oy)}) scale(${s.toFixed(5)})`;
  if (marco === "completo" && hoja.reticula === "lineas") {
    const hw = 2.4 / s;
    const halo = drawn.svg
      .replace(/stroke="(?!none)[^"]*"/g, `stroke="${th.papel}"`)
      .replace(/fill="(?!none)[^"]*"/g, `fill="${th.papel}"`)
      .replace(/stroke-width="([\d.]+)"/g, (_m, w) => `stroke-width="${f2(Math.max(Number(w), hw))}"`)
      .replace(/<text stroke="none"/g, "<text");
    out.push(`<g transform="${tr}" stroke="${th.papel}" stroke-width="${f2(hw)}" stroke-linejoin="round" stroke-linecap="round">${halo}</g>`);
  }
  out.push(`<g transform="${tr}">${drawn.svg}</g>`);

  out.push(`<desc>${esc("Hecho con Scheme Studio. Símbolos de QElectroTech (CC-BY 3.0).")}</desc>`);
  out.push(`</svg>`);
  return { svg: out.join("\n"), w: W, h: H, aEscala };
}
