import { notificar } from "./notify.js";
import { obtenerTemaInicial, aplicarTema } from "./theme.js";

const $ = (id) => document.getElementById(id);
const partesRuta = window.location.pathname.split("/").filter(Boolean);
const slug = partesRuta[1] || new URLSearchParams(window.location.search).get("slug") || "";
const paramsUrl = new URLSearchParams(window.location.search);
let token = paramsUrl.get("token") || sessionStorage.getItem(`bitacora_token_${slug}`) || "";
let tabCliente = "sent"; // "sent" = enviadas por el cliente | "received" = recibidas del ejecutor
let cacheSugerencias = [];

let tema = obtenerTemaInicial();
aplicarTema(tema);
$("btnTemaCliente").textContent = tema === "dark" ? "Modo Claro" : "Modo Oscuro";
$("btnTemaCliente").addEventListener("click", () => {
  tema = tema === "dark" ? "light" : "dark";
  aplicarTema(tema);
  $("btnTemaCliente").textContent = tema === "dark" ? "Modo Claro" : "Modo Oscuro";
});

function semanaISOActual() {
  const d = new Date();
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((date - yearStart) / 86400000) + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

function actualizarCampos() {
  const mode = $("tipoPeriodoCliente").value;
  $("wrapMesCliente").classList.toggle("oculto", mode !== "month");
  $("wrapSemanaCliente").classList.toggle("oculto", mode !== "week");
  $("wrapRangoCliente").classList.toggle("oculto", mode !== "range");
}

function renderMetricasCliente(horas) {
  const objetivo = Number(horas.objetivo || 0);
  const total = Number(horas.total || 0);
  const faltantes = Number(horas.faltantes || 0);
  const extras = Number(horas.extras || 0);
  $("cMeta").textContent = `${objetivo} h`;
  $("cTotal").textContent = `${total} h`;
  $("cFaltan").textContent = `${faltantes} h`;
  $("cExtras").textContent = `${extras} h`;
  const sePaso = total > objetivo && extras > 0;
  $("cardExtrasCliente").classList.toggle("oculto", !sePaso);
  $("cardPendienteCliente").classList.toggle("oculto", sePaso);
}

function cabeceras() {
  const h = { "Content-Type": "application/json" };
  if (token) h["x-client-token"] = token;
  return h;
}

function pintarSugerenciasCliente() {
  const esEnviada = tabCliente === "sent";
  $("tabEnviadasCliente").className = esEnviada ? "btn btn-primario" : "btn btn-secundario";
  $("tabRecibidasCliente").className = !esEnviada ? "btn btn-primario" : "btn btn-secundario";
  $("formNuevaEnviadaCliente").classList.toggle("oculto", !esEnviada);

  const items = cacheSugerencias.filter((s) =>
    esEnviada
      ? s.direction === "client_to_executor"
      : s.direction === "executor_to_client" && s.delivery_status === "delivered"
  );

  const cont = $("listaSugCliente");
  cont.innerHTML = "";
  for (const s of items) {
    const div = document.createElement("div");
    div.className = "tarjeta";
    div.innerHTML = `
      <div class="fila" style="justify-content:space-between;">
        <strong>${s.title}</strong>
        <span class="badge">${s.status}</span>
      </div>
      <div class="etiqueta">${s.author_name}</div>
      <p style="margin:0.4rem 0;">${s.description}</p>
      ${s.response ? `<div class="etiqueta">${s.response}</div>` : ""}
      ${!esEnviada ? `
        <div class="fila" style="margin-top:0.5rem;">
          <input type="text" class="campo" data-reply-input="${s.id}" value="${s.client_reply || ""}" placeholder="Responder..." />
          <button class="btn btn-primario" type="button" data-reply-btn="${s.id}" data-dec="accepted">Aceptar</button>
          <button class="btn btn-secundario" type="button" data-reply-btn="${s.id}" data-dec="adjust">Ajustar</button>
        </div>
      ` : ""}
    `;
    cont.appendChild(div);
  }

  cont.querySelectorAll("[data-reply-btn]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.getAttribute("data-reply-btn");
      const dec = btn.getAttribute("data-dec");
      const input = cont.querySelector(`[data-reply-input="${id}"]`);
      const rRep = await fetch(`/api/projects/${encodeURIComponent(slug)}/suggestions/${id}/client-reply`, {
        method: "POST",
        headers: cabeceras(),
        body: JSON.stringify({ client_decision: dec, client_reply: input?.value || "" }),
      });
      if (rRep.ok) await cargarPortal();
    });
  });
}

async function cargarPortal() {
  if (!slug) {
    $("subtituloCliente").textContent = "Enlace de proyecto no especificado.";
    return;
  }
  const mode = $("tipoPeriodoCliente").value;
  const qs = new URLSearchParams({ mode, month: $("mesCliente").value, week: $("semanaCliente").value });
  if (mode === "range" && $("desdeCliente").value && $("hastaCliente").value) {
    qs.set("from", $("desdeCliente").value);
    qs.set("to", $("hastaCliente").value);
  }

  const r = await fetch(`/api/projects/${encodeURIComponent(slug)}/period-summary?${qs.toString()}`, { headers: cabeceras() });
  if (r.status === 401 || r.status === 403) {
    const err = await r.json().catch(() => ({}));
    $("bloqueTokenCliente").classList.remove("oculto");
    $("errorTokenPortal").textContent = err.error || "Código de acceso requerido.";
    $("subtituloCliente").textContent = "Acceso protegido";
    return;
  }
  if (!r.ok) {
    $("subtituloCliente").textContent = "No se encontró el proyecto.";
    return;
  }

  $("bloqueTokenCliente").classList.add("oculto");
  $("errorTokenPortal").textContent = "";
  const d = await r.json();
  $("tituloCliente").textContent = d.proyecto.name;
  $("subtituloCliente").textContent = d.proyecto.description || "Seguimiento del proyecto";
  renderMetricasCliente(d.resumen.horas);
  $("estadoPeriodoCliente").textContent = `${d.periodo.start_date} a ${d.periodo.end_date} (${d.resumen.porcentaje}%)`;

  const rLogs = await fetch(
    `/api/projects/${encodeURIComponent(slug)}/logs?from=${encodeURIComponent(d.periodo.start_date)}&to=${encodeURIComponent(d.periodo.end_date)}`,
    { headers: cabeceras() }
  );
  if (rLogs.ok) {
    const dl = await rLogs.json();
    const tb = $("tablaCliente");
    tb.innerHTML = "";
    for (const row of dl.registros || []) {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td>${new Date(row.started_at).toLocaleString()}</td><td>${row.ended_at ? new Date(row.ended_at).toLocaleString() : '<span class="badge">En curso</span>'}</td><td>${(row.duration_minutes / 60).toFixed(2)} h</td><td>${row.summary}</td><td>${row.comment || ""}</td>`;
      tb.appendChild(tr);
    }
  }

  const rSug = await fetch(`/api/projects/${encodeURIComponent(slug)}/suggestions?scope=client_portal`, { headers: cabeceras() });
  if (rSug.ok) {
    const ds = await rSug.json();
    cacheSugerencias = ds.sugerencias || [];
    pintarSugerenciasCliente();
  }
}

$("tabRecibidasCliente").addEventListener("click", () => { tabCliente = "received"; pintarSugerenciasCliente(); });
$("tabEnviadasCliente").addEventListener("click", () => { tabCliente = "sent"; pintarSugerenciasCliente(); });

$("btnEntrarPortal").addEventListener("click", async () => {
  token = $("inputTokenPortal").value.trim();
  if (token) sessionStorage.setItem(`bitacora_token_${slug}`, token);
  await cargarPortal();
});

$("btnEnviarSugCliente").addEventListener("click", async () => {
  const r = await fetch(`/api/projects/${encodeURIComponent(slug)}/suggestions`, {
    method: "POST",
    headers: cabeceras(),
    body: JSON.stringify({
      direction: "client_to_executor",
      author_name: $("autorCliente").value.trim() || "Cliente",
      title: $("tituloSugCliente").value.trim(),
      description: $("descSugCliente").value.trim(),
    }),
  });
  const d = await r.json();
  if (!r.ok) return notificar(d.error || "No se pudo enviar.", "err");
  $("tituloSugCliente").value = "";
  $("descSugCliente").value = "";
  await cargarPortal();
});

for (const id of ["tipoPeriodoCliente", "mesCliente", "semanaCliente", "desdeCliente", "hastaCliente"]) {
  $(id).addEventListener("change", async () => { actualizarCampos(); await cargarPortal(); });
}

const hoy = new Date().toISOString().slice(0, 10);
$("mesCliente").value = hoy.slice(0, 7);
$("semanaCliente").value = semanaISOActual();
$("desdeCliente").value = hoy;
$("hastaCliente").value = hoy;
actualizarCampos();
await cargarPortal();