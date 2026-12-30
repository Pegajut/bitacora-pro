import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { consultarFilas } from "./db/client.js";
import projectsRouter from "./routes/projects.js";
import logsRouter from "./routes/logs.js";
import suggestionsRouter from "./routes/suggestions.js";
import { calcularResumenMensual } from "./services/hoursSummary.js";

dotenv.config();

const app = express();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "../public")));

app.get("/api/health", (req, res) => {
  return res.json({ ok: true, adminProtected: Boolean((process.env.ADMIN_TOKEN || "").trim()) });
});

app.get("/api/config", (req, res) => {
  const esLocal = ["127.0.0.1", "::1", "localhost"].includes(req.hostname);
  const devPreview =
    process.env.DEV_PREVIEW === "false"
      ? false
      : process.env.DEV_PREVIEW === "true" || esLocal;
  const adminProtected = Boolean((process.env.ADMIN_TOKEN || "").trim());
  return res.json({ devPreview, adminProtected });
});

app.get(["/p/:slug", "/cliente/:slug"], (req, res) => {
  return res.sendFile(path.join(__dirname, "../public/cliente.html"));
});

app.get("/api/projects", async (req, res) => {
  try {
    const proyectos = await consultarFilas(
      "SELECT id, slug, name, description, access_mode, created_at FROM projects ORDER BY id DESC"
    );
    return res.json({ proyectos });
  } catch (error) {
    console.error("Error listando proyectos:", error);
    return res.status(500).json({ error: "No se pudieron listar los proyectos." });
  }
});

app.use("/api/projects", projectsRouter);
app.use("/api/projects", logsRouter);
app.use("/api/projects", suggestionsRouter);

app.post("/api/preview-quota", (req, res) => {
  const { totalMinutes = 0, quotaMinutes = 0, hadOvertimeBefore = false } = req.body;
  res.json(calcularResumenMensual(totalMinutes, quotaMinutes, hadOvertimeBefore));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Bitácora Pro lista en http://localhost:${PORT}`);
});
