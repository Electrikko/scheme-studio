// Punto de entrada del servidor MCP por stdio.
import { arrancar } from "./server";

arrancar().catch((e) => {
  console.error(e);
  process.exit(1);
});
