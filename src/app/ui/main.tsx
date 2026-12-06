import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { App } from "./App";
import { activarDesplazamiento } from "./desplazar";

window.addEventListener("unhandledrejection", (e) => console.error("promesa:", e.reason?.message || e.reason));
window.addEventListener("error", (e) => console.error("error:", e.message));
activarDesplazamiento();
createRoot(document.getElementById("raiz")!).render(<StrictMode><App /></StrictMode>);
