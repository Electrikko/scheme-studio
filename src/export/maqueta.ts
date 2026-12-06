// Maqueta de los documentos: tamaño y orientación de cada figura y qué líneas son fórmulas.
// Lo usan el DOCX y el PDF para que salgan iguales.

/** A4 con márgenes de 20 mm. */
export const PAGINA = { ancho: 210, alto: 297, margen: 20 };
const UTIL_V = { w: PAGINA.ancho - 2 * PAGINA.margen, h: PAGINA.alto - 2 * PAGINA.margen }; // 170 × 257
const UTIL_H = { w: PAGINA.alto - 2 * PAGINA.margen, h: PAGINA.ancho - 2 * PAGINA.margen }; // 257 × 170
/** En una página vertical la figura deja sitio al texto de alrededor; en una horizontal va sola con su pie. */
const ALTO_MAX_V = 150;
const ALTO_MAX_H = UTIL_H.h - 14;
/** El motor dibuja a escala 1:1 en mm: por debajo de esta reducción los rótulos dejan de leerse impresos. */
export const REDUCCION_MIN = 0.7;
/** Nunca se amplía más que esto: un circuito sencillo no debe ocupar media página. */
const AMPLIACION_MAX = 1.15;

export interface Medida {
  orientacion: "vertical" | "horizontal";
  /** Tamaño final en mm, sin deformar. */
  wmm: number;
  hmm: number;
  escala: number;
}

/**
 * Elige el tamaño mirando el tamaño natural del dibujo (mm a escala 1:1):
 * 1. En vertical, la mayor escala ≤ 1,15 que cabe en 170 × 150 mm.
 * 2. Si eso obliga a reducir por debajo de 0,7 (los rótulos no se leerían) y en horizontal cabe más grande,
 *    la figura va en una página horizontal propia (257 × 156 mm).
 * 3. Si ni así llega, se queda la orientación en la que sale más grande.
 */
export function medirFigura(wmm: number, hmm: number): Medida {
  if (!(wmm > 0 && hmm > 0)) return { orientacion: "vertical", wmm: UTIL_V.w, hmm: UTIL_V.w * 0.6, escala: 1 };
  const sv = Math.min(AMPLIACION_MAX, UTIL_V.w / wmm, ALTO_MAX_V / hmm);
  const sh = Math.min(AMPLIACION_MAX, UTIL_H.w / wmm, ALTO_MAX_H / hmm);
  const horizontal = sv < REDUCCION_MIN && sh > sv * 1.05;
  const s = horizontal ? sh : sv;
  return { orientacion: horizontal ? "horizontal" : "vertical", wmm: wmm * s, hmm: hmm * s, escala: s };
}

/** Una línea que es solo una fórmula («I = U / R», «P = U · I»): va centrada y aparte. */
export function esFormula(t: string): boolean {
  const s = t.trim();
  if (s.length > 48 || /[.:;?!]$/.test(s) || /\s(de|la|el|que|con|para|y|en)\s/i.test(s)) return false;
  return /^[A-Za-zΔφωηΩ][\w₀-₉]{0,3}\s*=\s*\S/.test(s);
}
