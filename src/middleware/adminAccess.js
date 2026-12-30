export function verificarEjecutor(req, res, next) {
  const tokenEsperado = (process.env.ADMIN_TOKEN || "").trim();
  if (!tokenEsperado) return next();
  const recibido = (req.headers["x-admin-token"] || req.query.admin_token || "").toString().trim();
  if (recibido !== tokenEsperado) {
    return res.status(401).json({ error: "Autorización de ejecutor requerida." });
  }
  return next();
}
