import { Router } from "express";
import { consultarFilas, ejecutarCambio } from "../db/client.js";
import { verificarAccesoCliente } from "../middleware/clientAccess.js";

const router = Router();

async function buscarProyectoPorSlug(slug) {
  const filas = await consultarFilas(
    "SELECT id, slug, name, description, access_mode FROM projects WHERE slug = ?",
    [slug]
  );
  return filas[0] || null;
}

function extraerMes(fechaIso) {
  return String(fechaIso || "").slice(0, 7) || new Date().toISOString().slice(0, 7);
}

router.post("/:slug/logs/start", async (req, res) => {
  try {
    const proyecto = await buscarProyectoPorSlug(req.params.slug);
    if (!proyecto) return res.status(404).json({ error: "Proyecto no encontrado." });

    const abiertas = await consultarFilas(
      "SELECT id, started_at, summary FROM time_logs WHERE project_id = ? AND ended_at IS NULL ORDER BY id DESC LIMIT 1",
      [proyecto.id]
    );
    if (abiertas.length) {
      return res.status(409).json({
        error: "Ya existe una sesión abierta en este proyecto. Ciérrala antes de iniciar otra.",
        sesionAbierta: abiertas[0],
      });
    }

    const { summary = "Sesión en curso", comment = "" } = req.body || {};
    const inicioIso = new Date().toISOString();
    const mes = extraerMes(inicioIso);

    const ins = await ejecutarCambio(
      `INSERT INTO time_logs (project_id, year_month, started_at, ended_at, duration_minutes, summary, comment, is_manual_adjustment)
       VALUES (?, ?, ?, NULL, 0, ?, ?, 0)`,
      [proyecto.id, mes, inicioIso, String(summary).trim(), String(comment || "").trim()]
    );

    return res.status(201).json({
      id: ins.ultimoId,
      started_at: inicioIso,
      summary: String(summary).trim(),
      estado: "abierta",
    });
  } catch (error) {
    console.error("Error iniciando sesión:", error);
    return res.status(500).json({ error: "No se pudo iniciar la sesión." });
  }
});

router.post("/:slug/logs/:id/stop", async (req, res) => {
  try {
    const proyecto = await buscarProyectoPorSlug(req.params.slug);
    if (!proyecto) return res.status(404).json({ error: "Proyecto no encontrado." });

    const logId = Number(req.params.id);
    const filas = await consultarFilas(
      "SELECT * FROM time_logs WHERE id = ? AND project_id = ?",
      [logId, proyecto.id]
    );
    if (!filas.length) return res.status(404).json({ error: "Registro no encontrado." });

    const registro = filas[0];
    const finDate = req.body?.ended_at ? new Date(req.body.ended_at) : new Date();
    const inicioDate = new Date(registro.started_at);

    if (Number.isNaN(finDate.getTime()) || finDate <= inicioDate) {
      return res.status(400).json({ error: "La hora de cierre debe ser posterior a la de inicio." });
    }

    const duracionMin = Math.max(1, Math.round((finDate - inicioDate) / 60000));
    const resumen = req.body?.summary ? String(req.body.summary).trim() : registro.summary;
    const comentario = req.body?.comment !== undefined ? String(req.body.comment).trim() : registro.comment;
    const finIso = finDate.toISOString();

    await ejecutarCambio(
      "UPDATE time_logs SET ended_at = ?, duration_minutes = ?, summary = ?, comment = ? WHERE id = ? AND project_id = ?",
      [finIso, duracionMin, resumen, comentario, logId, proyecto.id]
    );

    return res.json({ id: logId, started_at: registro.started_at, ended_at: finIso, duration_minutes: duracionMin });
  } catch (error) {
    console.error("Error cerrando sesión:", error);
    return res.status(500).json({ error: "No se pudo cerrar la sesión." });
  }
});

router.post("/:slug/logs/manual", async (req, res) => {
  try {
    const proyecto = await buscarProyectoPorSlug(req.params.slug);
    if (!proyecto) return res.status(404).json({ error: "Proyecto no encontrado." });

    const { started_at, ended_at, duration_minutes, summary, comment = "" } = req.body || {};
    if (!started_at || !summary || !String(summary).trim()) {
      return res.status(400).json({ error: "Debes indicar inicio y qué se trabajó." });
    }

    const inicio = new Date(started_at);
    if (Number.isNaN(inicio.getTime())) {
      return res.status(400).json({ error: "Fecha/hora de inicio inválida." });
    }

    let finIso = null;
    let duracionMin = 0;

    if (ended_at) {
      const fin = new Date(ended_at);
      if (Number.isNaN(fin.getTime()) || fin <= inicio) {
        return res.status(400).json({ error: "La hora de fin debe ser mayor a la de inicio." });
      }
      finIso = fin.toISOString();
      duracionMin = Math.max(1, Math.round((fin - inicio) / 60000));
    } else {
      duracionMin = Math.max(1, Math.round(Number(duration_minutes) || 0));
      finIso = new Date(inicio.getTime() + duracionMin * 60000).toISOString();
    }

    const mes = extraerMes(inicio.toISOString());
    const ins = await ejecutarCambio(
      `INSERT INTO time_logs (project_id, year_month, started_at, ended_at, duration_minutes, summary, comment, is_manual_adjustment)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
      [proyecto.id, mes, inicio.toISOString(), finIso, duracionMin, String(summary).trim(), String(comment || "").trim()]
    );

    return res.status(201).json({ id: ins.ultimoId, duration_minutes: duracionMin });
  } catch (error) {
    console.error("Error registrando sesión manual:", error);
    return res.status(500).json({ error: "No se pudo guardar el registro manual." });
  }
});

router.patch("/:slug/logs/:id", async (req, res) => {
  try {
    const proyecto = await buscarProyectoPorSlug(req.params.slug);
    if (!proyecto) return res.status(404).json({ error: "Proyecto no encontrado." });

    const logId = Number(req.params.id);
    const filas = await consultarFilas("SELECT * FROM time_logs WHERE id = ? AND project_id = ?", [logId, proyecto.id]);
    if (!filas.length) return res.status(404).json({ error: "Registro no encontrado." });

    const actual = filas[0];
    const inicio = req.body?.started_at ? new Date(req.body.started_at) : new Date(actual.started_at);
    const fin = req.body?.ended_at ? new Date(req.body.ended_at) : actual.ended_at ? new Date(actual.ended_at) : null;
    if (Number.isNaN(inicio.getTime())) return res.status(400).json({ error: "Inicio inválido." });

    let duracionMin = Number(actual.duration_minutes || 0);
    let finIso = actual.ended_at;
    if (fin) {
      if (Number.isNaN(fin.getTime()) || fin <= inicio) {
        return res.status(400).json({ error: "El fin debe ser posterior al inicio." });
      }
      finIso = fin.toISOString();
      duracionMin = Math.max(1, Math.round((fin - inicio) / 60000));
    } else if (req.body?.duration_minutes !== undefined) {
      duracionMin = Math.max(1, Math.round(Number(req.body.duration_minutes)));
    }

    const resumen = req.body?.summary !== undefined ? String(req.body.summary).trim() : actual.summary;
    const comentario = req.body?.comment !== undefined ? String(req.body.comment).trim() : actual.comment;
    const mes = extraerMes(inicio.toISOString());

    await ejecutarCambio(
      "UPDATE time_logs SET year_month = ?, started_at = ?, ended_at = ?, duration_minutes = ?, summary = ?, comment = ? WHERE id = ? AND project_id = ?",
      [mes, inicio.toISOString(), finIso, duracionMin, resumen, comentario, logId, proyecto.id]
    );
    return res.json({ id: logId, duration_minutes: duracionMin, summary: resumen, comment: comentario });
  } catch (error) {
    console.error("Error editando bloque:", error);
    return res.status(500).json({ error: "No se pudo editar el bloque." });
  }
});

router.delete("/:slug/logs/:id", async (req, res) => {
  try {
    const proyecto = await buscarProyectoPorSlug(req.params.slug);
    if (!proyecto) return res.status(404).json({ error: "Proyecto no encontrado." });

    const r = await ejecutarCambio("DELETE FROM time_logs WHERE id = ? AND project_id = ?", [Number(req.params.id), proyecto.id]);
    if (r.cambios === 0) return res.status(404).json({ error: "Registro no encontrado." });
    return res.json({ eliminado: true });
  } catch (error) {
    console.error("Error eliminando bloque:", error);
    return res.status(500).json({ error: "No se pudo eliminar el bloque." });
  }
});

router.get("/:slug/logs", verificarAccesoCliente, async (req, res) => {
  try {
    const proyecto = req.proyecto;
    const { month, day, from, to, q = "" } = req.query;

    let sql =
      "SELECT id, year_month, started_at, ended_at, duration_minutes, summary, comment, is_manual_adjustment FROM time_logs WHERE project_id = ?";
    const params = [proyecto.id];

    if (day) {
      sql += " AND substr(started_at, 1, 10) = ?";
      params.push(String(day));
    } else if (from && to) {
      sql += " AND substr(started_at, 1, 10) >= ? AND substr(started_at, 1, 10) <= ?";
      params.push(String(from), String(to));
    } else if (month) {
      sql += " AND year_month = ?";
      params.push(String(month));
    }

    if (String(q).trim()) {
      sql += " AND (LOWER(summary) LIKE ? OR LOWER(comment) LIKE ?)";
      const patron = `%${String(q).trim().toLowerCase()}%`;
      params.push(patron, patron);
    }

    sql += " ORDER BY started_at DESC, id DESC";

    const registros = await consultarFilas(sql, params);
    const totalMinutos = registros.reduce((acc, r) => acc + Number(r.duration_minutes || 0), 0);

    return res.json({
      proyecto: proyecto.slug,
      total_minutos: totalMinutos,
      total_horas: Number((totalMinutos / 60).toFixed(2)),
      registros,
    });
  } catch (error) {
    console.error("Error consultando diario:", error);
    return res.status(500).json({ error: "No se pudo cargar el diario." });
  }
});

export default router;