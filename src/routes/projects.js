import crypto from "node:crypto";
import { Router } from "express";
import { consultarFilas, ejecutarCambio } from "../db/client.js";
import { verificarAccesoCliente, hashearToken } from "../middleware/clientAccess.js";
import { verificarEjecutor } from "../middleware/adminAccess.js";
import { calcularResumenMensual, calcularResumenPeriodo } from "../services/hoursSummary.js";

const router = Router();

function crearSlug(nombre) {
  const base = String(nombre || "proyecto")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${base || "proyecto"}-${crypto.randomBytes(3).toString("hex")}`;
}

function rangoDesdeSemanaISO(semanaStr) {
  const match = /^(\d{4})-W(\d{2})$/.exec(String(semanaStr || ""));
  if (!match) return null;
  const year = Number(match[1]);
  const week = Number(match[2]);
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const dayOfWeek = jan4.getUTCDay() || 7;
  const monday = new Date(jan4);
  monday.setUTCDate(jan4.getUTCDate() - dayOfWeek + 1 + (week - 1) * 7);
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  return {
    key: `${year}-W${String(week).padStart(2, "0")}`,
    startDate: monday.toISOString().slice(0, 10),
    endDate: sunday.toISOString().slice(0, 10),
  };
}

function resolverPeriodo(query) {
  const mode = ["month", "week", "range"].includes(query.mode) ? query.mode : "month";
  if (mode === "week") {
    const info = rangoDesdeSemanaISO(query.week);
    if (info) {
      return {
        periodType: "week",
        periodKey: info.key,
        startDate: info.startDate,
        endDate: info.endDate,
        yearMonth: info.startDate.slice(0, 7),
      };
    }
  }
  if (mode === "range" && query.from && query.to) {
    const startDate = String(query.from).slice(0, 10);
    const endDate = String(query.to).slice(0, 10);
    return {
      periodType: "range",
      periodKey: `${startDate}_${endDate}`,
      startDate,
      endDate,
      yearMonth: startDate.slice(0, 7),
    };
  }
  const mes = /^\d{4}-\d{2}$/.test(String(query.month || ""))
    ? String(query.month)
    : new Date().toISOString().slice(0, 7);
  const [y, m] = mes.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    periodType: "month",
    periodKey: mes,
    startDate: `${mes}-01`,
    endDate: `${mes}-${String(lastDay).padStart(2, "0")}`,
    yearMonth: mes,
  };
}

router.post("/", verificarEjecutor, async (req, res) => {
  try {
    const {
      name,
      description = "",
      access_mode = "link_only",
      client_token = "",
      year_month,
      quota_hours = 50,
    } = req.body;

    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: "El nombre del proyecto es obligatorio." });
    }
    if (!["link_only", "link_and_token"].includes(access_mode)) {
      return res.status(400).json({ error: "Modo de acceso inválido." });
    }

    const tokenPlano =
      access_mode === "link_and_token"
        ? client_token || crypto.randomBytes(6).toString("hex")
        : null;
    const tokenHash = tokenPlano ? hashearToken(tokenPlano) : null;
    const slug = crearSlug(name);
    const mesActual = year_month || new Date().toISOString().slice(0, 7);
    const cupoMinutos = Math.max(0, Math.round(Number(quota_hours || 0) * 60));

    const ins = await ejecutarCambio(
      "INSERT INTO projects (slug, name, description, access_mode, access_token_hash) VALUES (?, ?, ?, ?, ?)",
      [slug, name.trim(), description.trim(), access_mode, tokenHash]
    );

    const [y, m] = mesActual.split("-").map(Number);
    const lastDay = new Date(Date.UTC(y || 2026, m || 1, 0)).getUTCDate();

    await ejecutarCambio(
      "INSERT INTO monthly_quotas (project_id, year_month, quota_minutes) VALUES (?, ?, ?)",
      [ins.ultimoId, mesActual, cupoMinutos]
    );
    await ejecutarCambio(
      "INSERT INTO period_targets (project_id, period_type, period_key, start_date, end_date, target_minutes) VALUES (?, 'month', ?, ?, ?, ?)",
      [ins.ultimoId, mesActual, `${mesActual}-01`, `${mesActual}-${String(lastDay).padStart(2, "0")}`, cupoMinutos]
    );

    return res.status(201).json({
      id: ins.ultimoId,
      slug,
      name: name.trim(),
      access_mode,
      client_token_inicial: tokenPlano,
      year_month: mesActual,
      quota_hours: Number((cupoMinutos / 60).toFixed(2)),
    });
  } catch (error) {
    console.error("Error al crear proyecto:", error);
    return res.status(500).json({ error: "No se pudo crear el proyecto." });
  }
});

router.patch("/:slug/access", verificarEjecutor, async (req, res) => {
  try {
    const { slug } = req.params;
    const { access_mode, new_token } = req.body;
    if (!["link_only", "link_and_token"].includes(access_mode)) {
      return res.status(400).json({ error: "Modo de acceso no válido." });
    }
    const tokenPlano =
      access_mode === "link_and_token"
        ? new_token || crypto.randomBytes(6).toString("hex")
        : null;
    const tokenHash = tokenPlano ? hashearToken(tokenPlano) : null;

    const r = await ejecutarCambio(
      "UPDATE projects SET access_mode = ?, access_token_hash = ? WHERE slug = ?",
      [access_mode, tokenHash, slug]
    );
    if (r.cambios === 0) return res.status(404).json({ error: "Proyecto no encontrado." });
    return res.json({ slug, access_mode, nuevo_token_cliente: tokenPlano });
  } catch (error) {
    console.error("Error actualizando acceso:", error);
    return res.status(500).json({ error: "No se pudo actualizar el acceso." });
  }
});

router.put("/:slug/period-target", verificarEjecutor, async (req, res) => {
  try {
    const {
      mode = "month",
      month,
      week,
      from,
      to,
      target_hours,
      reason = "Actualización de meta del periodo",
      approved_by_client = false,
    } = req.body || {};

    if (target_hours === undefined || Number(target_hours) < 0) {
      return res.status(400).json({ error: "Indica una cantidad válida de horas objetivo." });
    }

    const proyectos = await consultarFilas("SELECT id FROM projects WHERE slug = ?", [req.params.slug]);
    if (!proyectos.length) return res.status(404).json({ error: "Proyecto no encontrado." });
    const projectId = proyectos[0].id;

    const periodo = resolverPeriodo({ mode, month, week, from, to });
    const nuevosMin = Math.round(Number(target_hours) * 60);

    const prev = await consultarFilas(
      "SELECT target_minutes FROM period_targets WHERE project_id = ? AND period_type = ? AND period_key = ?",
      [projectId, periodo.periodType, periodo.periodKey]
    );
    const anterioresMin = prev.length ? Number(prev[0].target_minutes) : 0;

    if (prev.length) {
      await ejecutarCambio(
        "UPDATE period_targets SET target_minutes = ?, start_date = ?, end_date = ?, updated_at = CURRENT_TIMESTAMP WHERE project_id = ? AND period_type = ? AND period_key = ?",
        [nuevosMin, periodo.startDate, periodo.endDate, projectId, periodo.periodType, periodo.periodKey]
      );
    } else {
      await ejecutarCambio(
        "INSERT INTO period_targets (project_id, period_type, period_key, start_date, end_date, target_minutes) VALUES (?, ?, ?, ?, ?, ?)",
        [projectId, periodo.periodType, periodo.periodKey, periodo.startDate, periodo.endDate, nuevosMin]
      );
    }

    if (periodo.periodType === "month") {
      const cuotaPrev = await consultarFilas(
        "SELECT id FROM monthly_quotas WHERE project_id = ? AND year_month = ?",
        [projectId, periodo.periodKey]
      );
      if (cuotaPrev.length) {
        await ejecutarCambio(
          "UPDATE monthly_quotas SET quota_minutes = ?, updated_at = CURRENT_TIMESTAMP WHERE project_id = ? AND year_month = ?",
          [nuevosMin, projectId, periodo.periodKey]
        );
      } else {
        await ejecutarCambio(
          "INSERT INTO monthly_quotas (project_id, year_month, quota_minutes) VALUES (?, ?, ?)",
          [projectId, periodo.periodKey, nuevosMin]
        );
      }
    }

    await ejecutarCambio(
      "INSERT INTO quota_adjustments (project_id, year_month, period_type, period_key, previous_minutes, new_minutes, reason, approved_by_client) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [projectId, periodo.yearMonth, periodo.periodType, periodo.periodKey, anterioresMin, nuevosMin, String(reason).trim(), approved_by_client ? 1 : 0]
    );

    return res.json({
      period_type: periodo.periodType,
      period_key: periodo.periodKey,
      previous_hours: Number((anterioresMin / 60).toFixed(2)),
      target_hours: Number((nuevosMin / 60).toFixed(2)),
    });
  } catch (error) {
    console.error("Error guardando meta de periodo:", error);
    return res.status(500).json({ error: "No se pudo guardar la meta del periodo." });
  }
});

router.put("/:slug/quota", verificarEjecutor, async (req, res) => {
  req.body = {
    mode: "month",
    month: req.body?.year_month,
    target_hours: req.body?.quota_hours,
    reason: req.body?.reason,
    approved_by_client: req.body?.approved_by_client,
  };
  return router.handle(req, res, () => {});
});

router.get("/:slug/period-summary", verificarAccesoCliente, async (req, res) => {
  try {
    const proyecto = req.proyecto;
    const periodo = resolverPeriodo(req.query);

    const targets = await consultarFilas(
      "SELECT target_minutes FROM period_targets WHERE project_id = ? AND period_type = ? AND period_key = ?",
      [proyecto.id, periodo.periodType, periodo.periodKey]
    );

    let objetivoMin = targets.length ? Number(targets[0].target_minutes) : 0;
    if (!targets.length && periodo.periodType === "month") {
      const cuotas = await consultarFilas(
        "SELECT quota_minutes FROM monthly_quotas WHERE project_id = ? AND year_month = ?",
        [proyecto.id, periodo.periodKey]
      );
      if (cuotas.length) objetivoMin = Number(cuotas[0].quota_minutes);
    }

    const logs = await consultarFilas(
      "SELECT COALESCE(SUM(duration_minutes), 0) AS total_min FROM time_logs WHERE project_id = ? AND substr(started_at, 1, 10) >= ? AND substr(started_at, 1, 10) <= ?",
      [proyecto.id, periodo.startDate, periodo.endDate]
    );
    const totalMin = Number(logs[0]?.total_min || 0);

    const ajustes = await consultarFilas(
      "SELECT period_type, period_key, previous_minutes, new_minutes, reason, approved_by_client, created_at FROM quota_adjustments WHERE project_id = ? AND period_type = ? AND period_key = ? ORDER BY id DESC",
      [proyecto.id, periodo.periodType, periodo.periodKey]
    );
    const habiaExtrasAntes = ajustes.some((a) => Number(a.new_minutes) > Number(a.previous_minutes));

    return res.json({
      proyecto: {
        slug: proyecto.slug,
        name: proyecto.name,
        description: proyecto.description,
        access_mode: proyecto.access_mode,
      },
      periodo,
      resumen: calcularResumenPeriodo(totalMin, objetivoMin, habiaExtrasAntes),
      historialAjustes: ajustes,
    });
  } catch (error) {
    console.error("Error cargando resumen de periodo:", error);
    return res.status(500).json({ error: "No se pudo cargar el resumen del periodo." });
  }
});

router.get("/:slug/summary", verificarAccesoCliente, async (req, res) => {
  try {
    const proyecto = req.proyecto;
    const mes = req.query.month || new Date().toISOString().slice(0, 7);
    const cuotas = await consultarFilas(
      "SELECT quota_minutes FROM monthly_quotas WHERE project_id = ? AND year_month = ?",
      [proyecto.id, mes]
    );
    const cupoMin = cuotas.length ? Number(cuotas[0].quota_minutes) : 0;
    const totales = await consultarFilas(
      "SELECT COALESCE(SUM(duration_minutes), 0) AS total_min FROM time_logs WHERE project_id = ? AND year_month = ?",
      [proyecto.id, mes]
    );
    const totalMin = Number(totales[0]?.total_min || 0);
    const ajustes = await consultarFilas(
      "SELECT previous_minutes, new_minutes, reason, approved_by_client, created_at FROM quota_adjustments WHERE project_id = ? AND year_month = ? ORDER BY id DESC",
      [proyecto.id, mes]
    );
    const habiaExtrasAntes = ajustes.some((a) => Number(a.new_minutes) > Number(a.previous_minutes));

    return res.json({
      proyecto: {
        slug: proyecto.slug,
        name: proyecto.name,
        description: proyecto.description,
        access_mode: proyecto.access_mode,
      },
      mes,
      resumen: calcularResumenMensual(totalMin, cupoMin, habiaExtrasAntes),
      historialAjustes: ajustes,
    });
  } catch (error) {
    console.error("Error obteniendo resumen:", error);
    return res.status(500).json({ error: "No se pudo cargar el resumen." });
  }
});

export default router;