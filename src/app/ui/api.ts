// Puente con el proceso principal (preload: window.cajetin) y lo que se comparte entre pantallas.
export interface Programa { instalado: boolean; conectado: boolean; comando?: string }
export interface Estado { version: string; plataforma: string; carpeta: string; desktop: Programa; code: Programa & { comando: string }; ajustes: Ajustes }
export interface Ajustes { onboarding?: boolean; uso?: string; autor?: string; centro?: string; tema?: string; colores?: string; modo?: string; apariencia?: "oscuro" | "claro"; [k: string]: unknown }
export interface Archivo { nombre: string; ruta: string; ext: string; fecha: number; tam: number }
export interface Carpeta { nombre: string; rel: string; n: number; fecha: number }
export interface Listado { rel: string; ruta: string; migas: { nombre: string; rel: string }[]; carpetas: Carpeta[]; archivos: Archivo[] }
export interface Hallazgo { tipo: "carpeta" | "archivo"; nombre: string; rel: string; ruta: string; fecha: number; ext: string }
export type Ref = { tipo: "carpeta"; rel: string } | { tipo: "archivo"; ruta: string };
export interface Tema { nombre: string; descripcion: string; papel: string; tinta: string }

declare global {
  interface Window {
    cajetin: { llamar: (canal: string, ...a: unknown[]) => Promise<any>; alCambiar: (f: () => void) => void; alVentana: (f: (maximizada: boolean) => void) => void; rutaDeArchivo: (f: File) => string };
  }
}

export const api = window.cajetin;
export const llamar = <T = any>(canal: string, ...a: unknown[]) => api.llamar(canal, ...a) as Promise<T>;

// un solo oyente del proceso principal (algo cambió en la carpeta o la ventana volvió), repartido a quien se suscriba
const oyentes = new Set<() => void>();
api.alCambiar(() => oyentes.forEach((f) => f()));
export function alCambiar(f: () => void) {
  oyentes.add(f);
  return () => void oyentes.delete(f);
}

export const fecha = (ms: number) => new Date(ms).toLocaleString("es-ES", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
export function haceCuanto(ms: number) {
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return "ahora";
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  return fecha(ms);
}
