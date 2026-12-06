// Puente seguro entre la interfaz y el proceso principal.
import { contextBridge, ipcRenderer, webUtils } from "electron";

const llamar = async (canal: string, ...a: unknown[]) => {
  const r = await ipcRenderer.invoke(canal, ...a);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};

contextBridge.exposeInMainWorld("cajetin", {
  llamar,
  alCambiar: (f: () => void) => ipcRenderer.on("cambios", () => f()),
  alVentana: (f: (maximizada: boolean) => void) => ipcRenderer.on("ventana", (_e, m) => f(!!m)),
  // ruta en disco de un archivo soltado desde fuera (gestor de archivos, escritorio)
  rutaDeArchivo: (f: File) => webUtils.getPathForFile(f),
});
