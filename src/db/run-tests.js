import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const PORT = 3099;
const BASE = `http://127.0.0.1:${PORT}`;

function esperarServidor(timeoutMs = 8000) {
  const inicio = Date.now();
  return new Promise((resolve, reject) => {
    const tick = async () => {
      try {
        const r = await fetch(`${BASE}/api/projects`);
        if (r.ok) return resolve();
      } catch {}
      if (Date.now() - inicio > timeoutMs) return reject(new Error("Servidor de pruebas no respondió."));
      setTimeout(tick, 200);
    };
    tick();
  });
}

async function main() {
  const srv = spawn(process.execPath, ["src/server.js"], {
    env: { ...process.env, PORT: String(PORT), DB_MODE: "sqlite" },
    stdio: "ignore",
  });

  try {
    await esperarServidor();

    const slug = "demo-bitacora-pro";
    const headersAuth = { "x-client-token": "cliente123", "Content-Type": "application/json" };

    // 1. Bloqueo sin token
    const sinToken = await fetch(`${BASE}/api/projects/${slug}/period-summary?mode=month`);
    assert.equal(sinToken.status, 401, "Debe bloquear sin token");
    console.log("PASS 1: Bloqueo de acceso sin token (401)");

    // 2. Resumen mensual (50h meta, 12.5h trabajadas -> faltan 37.5h, extras 0h)
    const rMes = await fetch(`${BASE}/api/projects/${slug}/period-summary?mode=month`, { headers: headersAuth });
    assert.equal(rMes.status, 200);
    const dMes = await rMes.json();
    assert.equal(dMes.resumen.horas.objetivo, 50);
    assert.equal(dMes.resumen.horas.total, 12.5);
    assert.equal(dMes.resumen.horas.faltantes, 37.5);
    assert.equal(dMes.resumen.horas.extras, 0);
    console.log("PASS 2: Cálculo mensual (meta 50h, total 12.5h, faltan 37.5h, extras 0h)");

    // 3. Rango con extras (10h meta, 12.5h trabajadas -> extras 2.5h, faltantes 0h)
    const hoy = new Date();
    const hace7 = new Date(hoy);
    hace7.setDate(hoy.getDate() - 7);
    const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const rRng = await fetch(
      `${BASE}/api/projects/${slug}/period-summary?mode=range&from=${fmt(hace7)}&to=${fmt(hoy)}`,
      { headers: headersAuth }
    );
    const dRng = await rRng.json();
    assert.equal(dRng.resumen.horas.objetivo, 10);
    assert.equal(dRng.resumen.horas.total, 12.5);
    assert.equal(dRng.resumen.horas.extras, 2.5);
    assert.equal(dRng.resumen.horas.faltantes, 0);
    console.log("PASS 3: Cálculo por rango con extras (meta 10h, total 12.5h, extras 2.5h)");

    // 4. Sugerencias: verificar que la fallida NO aparece como delivered en client_portal
    const rSug = await fetch(`${BASE}/api/projects/${slug}/suggestions?scope=client_portal`, { headers: headersAuth });
    const dSug = await rSug.json();
    const fallidasVisibles = (dSug.sugerencias || []).filter((s) => s.delivery_status !== "delivered");
    assert.equal(fallidasVisibles.length, 0, "No debe exponer sugerencias no entregadas");
    console.log("PASS 4: Filtro de entrega en sugerencias (0 no entregadas visibles)");

    // 5. Ciclo de cronómetro (start -> stop) y limpieza del log de prueba
    const rStart = await fetch(`${BASE}/api/projects/${slug}/logs/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ summary: "Test automático", comment: "QA" }),
    });
    assert.equal(rStart.status, 201);
    const started = await rStart.json();

    const rStop = await fetch(`${BASE}/api/projects/${slug}/logs/${started.id}/stop`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ended_at: new Date(Date.now() + 60 * 60 * 1000).toISOString() }),
    });
    assert.equal(rStop.status, 200);

    await fetch(`${BASE}/api/projects/${slug}/logs/${started.id}`, { method: "DELETE" });
    console.log("PASS 5: Ciclo cronómetro start/stop/delete");

    console.log("\nALL TESTS PASSED ✔");
  } finally {
    srv.kill();
  }
}

main().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});