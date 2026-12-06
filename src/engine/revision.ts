// Revisión eléctrica de lo que pide la IA, antes de darlo por bueno. No cambia el dibujo: devuelve avisos
// para que la IA los corrija o se los cuente al usuario. Criterios: REBT (ITC-BT-19, 25 y 23) y UNE-HD 60364-5-52.
import type { Esquema } from "./index";

/** Intensidad admisible (A), cobre, PVC, 2 conductores cargados en tubo empotrado (método B1). */
const IZ: Record<number, number> = { 1.5: 15, 2.5: 21, 4: 27, 6: 36, 10: 50, 16: 66, 25: 84, 35: 104, 50: 125, 70: 160, 95: 194, 120: 225 };

const amperios = (t?: string): number | undefined => {
  const m = t?.replace(",", ".").match(/(\d+(?:\.\d+)?)\s*A\b/i);
  return m ? Number(m[1]) : undefined;
};
const mm2 = (t?: string): number | undefined => {
  const m = t?.replace(",", ".").match(/(\d+(?:\.\d+)?)\s*mm/i);
  return m ? Number(m[1]) : undefined;
};
const ma = (t?: string): number | undefined => {
  const m = t?.replace(",", ".").match(/(\d+(?:\.\d+)?)\s*mA/i);
  return m ? Number(m[1]) : undefined;
};

export function revisar(e: Esquema): string[] {
  const av: string[] = [];
  const c = (e as any).cuadro;
  if (e.tipo === "cuadro" && c?.diferenciales) {
    const iga = amperios(c.general);
    const icp = (c.acometida || []).map((a: string) => (/^icp/i.test(a) ? amperios(a) : undefined)).find((x: number | undefined) => x);
    if (!c.general) av.push("El cuadro no tiene interruptor general (IGA): es obligatorio (ITC-BT-17).");
    if (iga && icp && icp > iga) av.push(`El ICP (${icp} A) es mayor que el IGA (${iga} A): lo normal es ICP ≤ IGA.`);
    c.diferenciales.forEach((d: any, i: number) => {
      const nd = `Diferencial ${i + 1}${d.valor ? ` (${d.valor})` : ""}`;
      const id = amperios(d.valor);
      const s = ma(d.valor);
      if (s === undefined) av.push(`${nd}: falta la sensibilidad (30 mA en circuitos de vivienda, ITC-BT-25).`);
      else if (s > 30) av.push(`${nd}: ${s} mA no protege a las personas; en vivienda tiene que ser de 30 mA (ITC-BT-25).`);
      if (id && iga && id < iga) av.push(`${nd}: su calibre (${id} A) es menor que el del IGA (${iga} A); puede sobrecargarse sin que salte nada. Ponlo igual o mayor.`);
      if ((d.circuitos || []).length > 5) av.push(`${nd}: tiene ${(d.circuitos || []).length} circuitos; en vivienda se pone un diferencial por cada 5 como máximo (ITC-BT-25).`);
      for (const ci of d.circuitos || []) {
        const n = `Circuito «${ci.nombre}»`;
        const In = amperios(ci.pia);
        const S = mm2(ci.seccion);
        if (In === undefined) av.push(`${n}: falta el calibre del PIA.`);
        if (S === undefined) av.push(`${n}: falta la sección del cable.`);
        if (In && S) {
          const iz = IZ[S];
          if (iz === undefined) av.push(`${n}: ${S} mm² no es una sección normalizada.`);
          else if (In > iz) av.push(`${n}: PIA de ${In} A con cable de ${S} mm² (admite ${iz} A): el cable no queda protegido. Sube la sección o baja el PIA.`);
        }
        if (In && iga && In > iga) av.push(`${n}: el PIA (${In} A) es mayor que el IGA (${iga} A).`);
        if (In && id && In > id) av.push(`${n}: el PIA (${In} A) es mayor que su diferencial (${id} A).`);
      }
    });
  }
  return av;
}
