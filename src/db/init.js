import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { consultarFilas, ejecutarCambio } from "./client.js";

dotenv.config();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function asegurarColumna(tabla, columna, definicion) {
  try {
    const cols = await consultarFilas(`PRAGMA table_info(${tabla})`);
    if (cols.length && !cols.some((c) => c.name === columna)) {
      await ejecutarCambio(`ALTER TABLE ${tabla} ADD COLUMN ${columna} ${definicion}`);
    }
  } catch {
    // Ignorar si no aplica
  }
}

async function inicializar() {
  const schemaPath = path.join(__dirname, "schema.sql");
  const sql = fs.readFileSync(schemaPath, "utf8");
  const sentencias = sql
    .split(/;\s*(?:\r?\n|$)/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const sentencia of sentencias) {
    await ejecutarCambio(sentencia);
  }

  if ((process.env.DB_MODE || "sqlite") === "sqlite") {
    await asegurarColumna("quota_adjustments", "period_type", "TEXT NOT NULL DEFAULT 'month'");
    await asegurarColumna("quota_adjustments", "period_key", "TEXT NOT NULL DEFAULT ''");
    await asegurarColumna("suggestions", "direction", "TEXT NOT NULL DEFAULT 'client_to_executor'");
    await asegurarColumna("suggestions", "delivery_status", "TEXT NOT NULL DEFAULT 'delivered'");
    await asegurarColumna("suggestions", "client_reply", "TEXT DEFAULT ''");
    await asegurarColumna("suggestions", "client_decision", "TEXT DEFAULT ''");
    await asegurarColumna("suggestions", "updated_at", "TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP");
  }
  console.log("Base de datos inicializada correctamente.");
}

inicializar().catch((err) => {
  console.error("Error inicializando BD:", err);
  process.exit(1);
});