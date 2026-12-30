import { Router } from "express";
import { consultarFilas, ejecutarCambio } from "../db/client.js";
import { verificarAccesoCliente } from "../middleware/clientAccess.js";
import { verificarEjecutor } from "../middleware/adminAccess.js";

const router = Router();

router.get("/:slug/suggestions", verificarAccesoCliente, async (req, res) => {
  try {
    const scope = req.query.scope || "executor";
    let sql = `SELECT id, direction, delivery_status, author_name, title, description, status, response, client_reply, client_decision, updated_at, created_at
               FROM suggestions WHERE project_id = ?`;
    const params = [req.proyecto.id];

    if (scope === "client_portal") {
      sql += " AND (direction = 'client_to_executor' OR (direction = 'executor_to_client' AND delivery_status = 'delivered'))";
    }

    sql += " ORDER BY id DESC";
    const filas = await consultarFilas(sql, params);
    return res.json({ sugerencias: filas });
  } catch (error) {
    console.error("Error listando sugerencias:", error);
    return res.status(500).json({ error: "No se pudieron cargar las sugerencias." });
  }
});

// Cliente: SIEMPRE fuerza direction = 'client_to_executor'
router.post("/:slug/suggestions", verificarAccesoCliente, async (req, res) => {
  try {
    const { author_name = "Cliente", title, description } = req.body || {};

    if (!title || !String(title).trim() || !description || !String(description).trim()) {
      return res.status(400).json({ error: "Título y descripción son obligatorios." });
    }

    const ins = await ejecutarCambio(
      `INSERT INTO suggestions (project_id, direction, delivery_status, author_name, title, description, status)
       VALUES (?, 'client_to_executor', 'delivered', ?, ?, ?, 'pending')`,
      [req.proyecto.id, String(author_name).trim(), String(title).trim(), String(description).trim()]
    );

    return res.status(201).json({
      id: ins.ultimoId,
      direction: "client_to_executor",
      delivery_status: "delivered",
      status: "pending",
    });
  } catch (error) {
    console.error("Error creando sugerencia:", error);
    return res.status(500).json({ error: "No se pudo enviar la sugerencia." });
  }
});

// Ejecutor: SIEMPRE fuerza direction = 'executor_to_client'
router.post("/:slug/suggestions/executor", verificarEjecutor, async (req, res) => {
  try {
    const proyectos = await consultarFilas("SELECT id FROM projects WHERE slug = ?", [req.params.slug]);
    if (!proyectos.length) return res.status(404).json({ error: "Proyecto no encontrado." });

    const {
      author_name = "Ejecutor",
      title,
      description,
      simulate_delivery_failure = false,
    } = req.body || {};

    if (!title || !String(title).trim() || !description || !String(description).trim()) {
      return res.status(400).json({ error: "Título y descripción son obligatorios." });
    }

    const permitirSimulacion = process.env.DEV_PREVIEW !== "false";
    const deliveryStatus = permitirSimulacion && simulate_delivery_failure ? "failed" : "delivered";

    const ins = await ejecutarCambio(
      `INSERT INTO suggestions (project_id, direction, delivery_status, author_name, title, description, status)
       VALUES (?, 'executor_to_client', ?, ?, ?, ?, 'pending')`,
      [proyectos[0].id, deliveryStatus, String(author_name).trim(), String(title).trim(), String(description).trim()]
    );

    if (deliveryStatus === "failed") {
      return res.status(502).json({
        id: ins.ultimoId,
        delivery_status: "failed",
        error: "No se pudo confirmar la entrega. Quedó pendiente para reintentar.",
      });
    }

    return res.status(201).json({
      id: ins.ultimoId,
      direction: "executor_to_client",
      delivery_status: deliveryStatus,
      status: "pending",
    });
  } catch (error) {
    console.error("Error creando propuesta del ejecutor:", error);
    return res.status(500).json({ error: "No se pudo enviar la propuesta." });
  }
});

router.post("/:slug/suggestions/:id/retry", verificarEjecutor, async (req, res) => {
  try {
    const proyectos = await consultarFilas("SELECT id FROM projects WHERE slug = ?", [req.params.slug]);
    if (!proyectos.length) return res.status(404).json({ error: "Proyecto no encontrado." });

    const r = await ejecutarCambio(
      "UPDATE suggestions SET delivery_status = 'delivered', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND project_id = ?",
      [Number(req.params.id), proyectos[0].id]
    );
    if (r.cambios === 0) return res.status(404).json({ error: "Sugerencia no encontrada." });
    return res.json({ id: Number(req.params.id), delivery_status: "delivered" });
  } catch (error) {
    console.error("Error reintentando entrega:", error);
    return res.status(500).json({ error: "No se pudo reintentar la entrega." });
  }
});

router.patch("/:slug/suggestions/:id", verificarEjecutor, async (req, res) => {
  try {
    const proyectos = await consultarFilas("SELECT id FROM projects WHERE slug = ?", [req.params.slug]);
    if (!proyectos.length) return res.status(404).json({ error: "Proyecto no encontrado." });

    const estadosValidos = ["pending", "accepted_quota", "out_of_scope", "rejected"];
    const { status = "pending", response = "" } = req.body || {};
    if (!estadosValidos.includes(status)) return res.status(400).json({ error: "Estado no válido." });

    const r = await ejecutarCambio(
      "UPDATE suggestions SET status = ?, response = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND project_id = ?",
      [status, String(response).trim(), Number(req.params.id), proyectos[0].id]
    );
    if (r.cambios === 0) return res.status(404).json({ error: "Sugerencia no encontrada." });
    return res.json({ id: Number(req.params.id), status, response: String(response).trim() });
  } catch (error) {
    console.error("Error actualizando sugerencia:", error);
    return res.status(500).json({ error: "No se pudo actualizar la sugerencia." });
  }
});

router.post("/:slug/suggestions/:id/client-reply", verificarAccesoCliente, async (req, res) => {
  try {
    const { client_decision = "commented", client_reply = "" } = req.body || {};
    const validas = ["accepted", "adjust", "commented"];
    const decision = validas.includes(client_decision) ? client_decision : "commented";
    const statusMap = { accepted: "accepted_quota", adjust: "pending", commented: "pending" };

    const r = await ejecutarCambio(
      "UPDATE suggestions SET client_decision = ?, client_reply = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND project_id = ? AND direction = 'executor_to_client'",
      [decision, String(client_reply).trim(), statusMap[decision], Number(req.params.id), req.proyecto.id]
    );
    if (r.cambios === 0) return res.status(404).json({ error: "Sugerencia no encontrada." });
    return res.json({ id: Number(req.params.id), client_decision: decision, client_reply: String(client_reply).trim() });
  } catch (error) {
    console.error("Error guardando respuesta:", error);
    return res.status(500).json({ error: "No se pudo guardar la respuesta." });
  }
});

export default router;
