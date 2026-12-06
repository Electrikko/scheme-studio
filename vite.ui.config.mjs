// La interfaz de la app (React + HeroUI + Tailwind) → dist/app/ui, con rutas relativas para file://.
import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const raiz = path.dirname(fileURLToPath(import.meta.url)); // en Windows .pathname da /D:/…
export default defineConfig({
  root: path.join(raiz, "src/app/ui"),
  base: "./",
  plugins: [react(), tailwindcss()],
  logLevel: "warn",
  build: { outDir: path.join(raiz, "dist/app/ui"), emptyOutDir: true, target: "chrome130", assetsInlineLimit: 0, modulePreload: false, chunkSizeWarningLimit: 2000 },
});
