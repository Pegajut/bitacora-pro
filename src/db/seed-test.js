import crypto from "node:crypto";
import dotenv from "dotenv";
import { consultarFilas, ejecutarCambio } from "./client.js";

dotenv.config();

function fechaLocalISO(offsetDias = 0, hora = 9, minuto = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDias);
  d.setHours(hora, minuto, 0, 0);
  return d.toISOString();
}

function yyyyMmDdLocal(offsetDias = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDias);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

async function seed() {
  const slug = "demo-bitacora-pro";
  await ejecutarCambio("DELETE FROM projects WHERE slug = ?", [slug]);

  const tokenHash = crypto.createHash("sha256").update("cliente123").digest("hex");
  const ins = await ejecutarCambio(
    "INSERT INTO projects (slug, name, description, access_mode, access_token_hash) VALUES (?, ?, ?, 'link_and_token', ?)",
    [slug, "Proyecto Demo Bitácora", "Datos de prueba completos: horas, metas, extras y sugerencias.", tokenHash]
  );
  const projectId = ins.ultimoId;

  const hoy = yyyyMmDdLocal(0);
  const mes = hoy.slice(0, 7);
  const hace7 = yyyyMmDdLocal(-7);

  // Meta mensual: 50 h
  await ejecutarCambio(
    "INSERT INTO monthly_quotas (project_id, year_month, quota_minutes) VALUES (?, ?, ?)",
    [projectId, mes, 50 * 60]
  );
  await ejecutarCambio(
    "INSERT INTO period_targets (project_id, period_type, period_key, start_date, end_date, target_minutes) VALUES (?, 'month', ?, ?, ?, ?)",
    [projectId, mes, `${mes}-01`, `${mes}-31`, 50 * 60]
  );

  // Meta de rango reciente: 10 h (para probar estado "faltan" y luego "extras")
  await ejecutarCambio(
    "INSERT INTO period_targets (project_id, period_type, period_key, start_date, end_date, target_minutes) VALUES (?, 'range', ?, ?, ?, ?)",
    [projectId, `${hace7}_${hoy}`, hace7, hoy, 10 * 60]
  );

  // Historial de ajuste de meta
  await ejecutarCambio(
    "INSERT INTO quota_adjustments (project_id, year_month, period_type, period_key, previous_minutes, new_minutes, reason, approved_by_client) VALUES (?, ?, 'month', ?, ?, ?, 'Ajuste inicial de prueba', 1)",
    [projectId, mes, mes, 40 * 60, 50 * 60]
  );

  // Sesiones de trabajo cerradas (suman 12.5 h = 750 min)
  const sesiones = [
    [-4, 8, 12, 240, "Arquitectura y esquema SQL", "Tablas y migraciones listas"],
    [-2, 9, 14, 300, "Endpoints de periodos y métricas", "Cálculo de faltantes y extras"],
    [0, 8, 10, 210, "Pruebas de portal cliente", "Revisión de pestañas y token"],
  ];
  for (const [dOff, hIni, hFin, dur, sum, com] of sesiones) {
    await ejecutarCambio(
      "INSERT INTO time_logs (project_id, year_month, started_at, ended_at, duration_minutes, summary, comment) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [projectId, mes, fechaLocalISO(dOff, hIni, 0), fechaLocalISO(dOff, hFin, 0), dur, sum, com]
    );
  }

  // Sugerencias: recibidas del cliente, enviadas entregadas y 1 fallida (no debe salir en Enviadas)
  await ejecutarCambio(
    `INSERT INTO suggestions (project_id, direction, delivery_status, author_name, title, description, status, response)
     VALUES (?, 'client_to_executor', 'delivered', 'María', 'Vista de rango de fechas', '¿Podemos revisar el avance de los últimos 7 días?', 'pending', '')`,
    [projectId]
  );
  await ejecutarCambio(
    `INSERT INTO suggestions (project_id, direction, delivery_status, author_name, title, description, status, client_decision, client_reply)
     VALUES (?, 'executor_to_client', 'delivered', 'Ejecutor', 'Aumentar meta del rango a 15 h', 'Si sumamos exportación y filtros extra, propongo 15 h.', 'pending', 'adjust', 'Revisemos primero el avance de hoy.')`,
    [projectId]
  );
  await ejecutarCambio(
    `INSERT INTO suggestions (project_id, direction, delivery_status, author_name, title, description, status)
     VALUES (?, 'executor_to_client', 'failed', 'Ejecutor', 'Propuesta sin confirmar', 'Esta no debe aparecer como entregada hasta reintentar.', 'pending')`,
    [projectId]
  );

  console.log("✔ Seed completo aplicado:");
  console.log("  - Proyecto: demo-bitacora-pro (token: cliente123)");
  console.log("  - Meta mes: 50 h | Horas cargadas: 12.5 h (faltan 37.5 h)");
  console.log("  - Rango 7 días: meta 10 h vs 12.5 h (extras 2.5 h -> oculta 'Te faltan')");
  console.log("  - Sugerencias: 1 recibida, 1 enviada entregada, 1 fallida (oculta en Enviadas)");
}

seed().catch((e) => { console.error(e); process.exit(1); });