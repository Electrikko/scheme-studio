// Desplazamiento en toda la app, sin tocar cada pantalla:
// · sombra (un fundido) arriba o abajo mientras queda contenido por ese lado; al llegar al tope desaparece.
//   Va en los contenedores marcados con data-sombras.
// · la barra solo se ve mientras se desplaza (clase «desplazando», ver index.css).
// · las flechas desplazan con suavidad lo que tengas delante, como la rueda del ratón, para quien no lo use.
//   No se meten donde las flechas ya hacen algo (campos de texto, menús, listas, opciones, la cuadrícula de archivos).

const PASO = 72;

function sombras(el: HTMLElement) {
  const arriba = el.scrollTop > 1;
  const abajo = el.scrollTop + el.clientHeight < el.scrollHeight - 1;
  el.toggleAttribute("data-arriba", arriba);
  el.toggleAttribute("data-abajo", abajo);
}

function todas() {
  document.querySelectorAll<HTMLElement>("[data-sombras]").forEach(sombras);
}

const quietos = new WeakMap<Element, number>();
function moviendo(el: Element) {
  el.classList.add("desplazando");
  clearTimeout(quietos.get(el));
  quietos.set(el, window.setTimeout(() => el.classList.remove("desplazando"), 700));
}

/** ¿Se puede desplazar en ese eje? */
function desplazable(el: HTMLElement, vertical: boolean) {
  const st = getComputedStyle(el);
  const ov = vertical ? st.overflowY : st.overflowX;
  if (ov !== "auto" && ov !== "scroll") return false;
  return vertical ? el.scrollHeight > el.clientHeight + 1 : el.scrollWidth > el.clientWidth + 1;
}

/** Lo que se desplaza: lo más cercano al foco; si no, el contenedor marcado más grande, dentro del diálogo abierto si lo hay. */
function objetivo(vertical: boolean): HTMLElement | null {
  const dialogos = document.querySelectorAll<HTMLElement>("[role=dialog]");
  const ambito: ParentNode = dialogos.length ? dialogos[dialogos.length - 1] : document;
  const activo = document.activeElement as HTMLElement | null;
  if (activo && activo !== document.body && (ambito === document || (ambito as HTMLElement).contains(activo))) {
    for (let el: HTMLElement | null = activo; el && el !== document.body; el = el.parentElement) if (desplazable(el, vertical)) return el;
  }
  let mejor: HTMLElement | null = null;
  let area = 0;
  // los contenedores marcados (data-sombras / data-desplaza); recorrer todo el DOM en cada tecla sería caro
  ambito.querySelectorAll<HTMLElement>("[data-sombras], [data-desplaza]").forEach((el) => {
    if (el.clientHeight < 40 || !desplazable(el, vertical)) return;
    const r = el.getBoundingClientRect();
    const a = r.width * r.height;
    if (a > area) (area = a), (mejor = el);
  });
  return mejor;
}

const PROPIAS = "input, textarea, select, [contenteditable=true], [role=menu], [role=menuitem], [role=listbox], [role=option], [role=radiogroup], [role=radio], [role=slider], [role=tablist], [role=tab], [role=grid], [role=tree], [data-flechas]";

function flechas(ev: KeyboardEvent) {
  if (ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey) return;
  const d = { ArrowDown: [0, 1], ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowLeft: [-1, 0] }[ev.key];
  if (!d) return;
  const t = ev.target as HTMLElement | null;
  if (t?.closest?.(PROPIAS)) return;
  // la cuadrícula de archivos usa las flechas para elegir, salvo con un diálogo encima
  if (!document.querySelector("[role=dialog]") && document.querySelector("[data-flechas-propias]")) return;
  const el = objetivo(d[1] !== 0);
  if (!el) return;
  ev.preventDefault();
  el.scrollBy({ left: d[0] * PASO, top: d[1] * PASO, behavior: "smooth" });
}

export function activarDesplazamiento() {
  document.addEventListener(
    "scroll",
    (ev) => {
      const el = ev.target;
      if (!(el instanceof HTMLElement)) return;
      moviendo(el);
      if (el.hasAttribute("data-sombras")) sombras(el);
    },
    true,
  );
  // el contenido cambia (llega una lista, se abre un diálogo): se recalculan en el siguiente cuadro
  let pendiente = 0;
  const luego = () => {
    if (pendiente) return;
    pendiente = requestAnimationFrame(() => ((pendiente = 0), todas()));
  };
  new MutationObserver(luego).observe(document.body, { childList: true, subtree: true });
  window.addEventListener("resize", luego);
  // en la fase de burbuja del documento: los onKeyDown de React ya han pasado y han podido decir «esto es mío»
  document.addEventListener("keydown", flechas);
}
