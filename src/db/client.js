// src/db/client.js
// Conexión unificada: usa SQLite local (node:sqlite) o Turso (@libsql/client) según .env.

import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

dotenv.config();

const modoDb = (process.env.DB_MODE || "sqlite").toLowerCase();
const rutaSqlite = process.env.SQLITE_PATH || "./src/db/bitacora.db";
const urlTurso = process.env.TURSO_DATABASE_URL || "";
const tokenTurso = process.env.TURSO_AUTH_TOKEN || "";

let dbLocal = null;
let clienteTurso = null;

// Crea la carpeta contenedora del archivo SQLite si no existe
function asegurarCarpetaSqlite(archivo) {
  const carpeta = path.dirname(path.resolve(archivo));
  if (!fs.existsSync(carpeta)) {
    fs.mkdirSync(carpeta, { recursive: true });
  }
}

// Devuelve el cliente activo según DB_MODE
export async function obtenerDb() {
  if (modoDb === "turso" && urlTurso) {
    if (!clienteTurso) {
      const { createClient } = await import("@libsql/client");
      clienteTurso = createClient({
        url: urlTurso,
        authToken: tokenTurso || undefined,
      });
    }
    return { tipo: "turso", cliente: clienteTurso };
  }

  if (!dbLocal) {
    asegurarCarpetaSqlite(rutaSqlite);
    const { DatabaseSync } = await import("node:sqlite");
    dbLocal = new DatabaseSync(path.resolve(rutaSqlite));
    dbLocal.exec("PRAGMA foreign_keys = ON;");
  }

  return { tipo: "sqlite", cliente: dbLocal };
}

// Ejecuta SELECT y devuelve filas
export async function consultarFilas(sql, parametros = []) {
  const db = await obtenerDb();
  if (db.tipo === "turso") {
    const res = await db.cliente.execute({ sql, args: parametros });
    return res.rows;
  }
  return db.cliente.prepare(sql).all(...parametros);
}

// Ejecuta INSERT / UPDATE / DELETE
export async function ejecutarCambio(sql, parametros = []) {
  const db = await obtenerDb();
  if (db.tipo === "turso") {
    const res = await db.cliente.execute({ sql, args: parametros });
    return {
      ultimoId: res.lastInsertRowid ? Number(res.lastInsertRowid) : null,
      cambios: res.rowsAffected ?? 0,
    };
  }
  const info = db.cliente.prepare(sql).run(...parametros);
  return {
    ultimoId: info.lastInsertRowid ? Number(info.lastInsertRowid) : null,
    cambios: info.changes ?? 0,
  };
}

// Ejecuta un script SQL completo (ej. schema.sql)
export async function ejecutarScriptSql(sqlScript) {
  const db = await obtenerDb();
  if (db.tipo === "turso") {
    await db.cliente.executeMultiple(sqlScript);
    return;
  }
  db.cliente.exec(sqlScript);
}