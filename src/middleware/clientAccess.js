// src/middleware/clientAccess.js
// Valida acceso del cliente en modo 'link_only' (solo enlace) o 'link_and_token' (enlace + token).

import crypto from "node:crypto";
import { consultarFilas } from "../db/client.js";

export function hashearToken(tokenPlano) {
  return crypto.createHash("sha256").update(String(tokenPlano)).digest("hex");
}

function compararHashes(hashA, hashB) {
  if (!hashA || !hashB) return false;
  const bufA = Buffer.from(hashA, "utf8");
  const bufB = Buffer.from(hashB, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function verificarAccesoCliente(req, res, next) {
  try {
    const { slug } = req.params;
    const filas = await consultarFilas(
      "SELECT id, slug, name, description, access_mode, access_token_hash, created_at FROM projects WHERE slug = ?",
      [slug]
    );

    if (!filas.length) {
      return res.status(404).json({ error: "Proyecto no encontrado." });
    }

    const proyecto = filas[0];
    req.proyecto = proyecto;

    if (proyecto.access_mode === "link_only") {
      return next();
    }

    const cookieNombre = `bitacora_cliente_${proyecto.slug}`;
    const tokenCookie = req.headers.cookie
      ?.split(";")
      .map((p) => p.trim())
      .find((p) => p.startsWith(`${cookieNombre}=`))
      ?.split("=")[1];

    const tokenRecibido = req.headers["x-client-token"] || req.query.token || tokenCookie || "";
    if (!tokenRecibido) {
      return res.status(401).json({
        error: "Este proyecto requiere un token de acceso para el cliente.",
        requiereToken: true,
      });
    }

    const esValido = compararHashes(hashearToken(tokenRecibido), proyecto.access_token_hash);
    if (!esValido) {
      return res.status(403).json({ error: "El token de acceso no es válido.", requiereToken: true });
    }

    return next();
  } catch (error) {
    console.error("Error verificando acceso de cliente:", error);
    return res.status(500).json({ error: "Error interno al validar acceso." });
  }
}