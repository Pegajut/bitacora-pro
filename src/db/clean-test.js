import dotenv from "dotenv";
import { ejecutarCambio } from "./client.js";
dotenv.config();

async function clean() {
  await ejecutarCambio("DELETE FROM projects WHERE slug = 'demo-bitacora-pro'");
  console.log("Datos de prueba eliminados.");
}

clean().catch((e) => { console.error(e); process.exit(1); });