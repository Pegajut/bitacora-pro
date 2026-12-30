import { obtenerTemaInicial, aplicarTema } from "./theme.js";
import { notificar, confirmarAccion, editarBloqueModal } from "./notify.js";

const estado = {
  slugActual: "",
  vistaCliente: false,
  sesionAbierta: null,
  tokenCliente: "",
  adminToken: (sessionStorage.getItem("bitacora_admin_token") || localStorage.getItem("bitacora_admin_token") || "") || "",
  devPreview: false,
  tabSugerencias: "received",
  ultimoPeriodo: null,
  ultimosLogs: [],
  historialMetas: [],
};
const $ = (id) => document.getElementById(id);

function semanaISOActual() {
  const d = new Date();
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((date - yearStart) / 86400000) + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

function periodoQuery() {
  const mode = $("selectPeriodoTipo").value || "month";
  const month = $("inputMes").value || new Date().toISOString().slice(0, 7);
  const week = $("inputSemana").value || semanaISOActual();
  const from = $("filtroDesde").value;
  const to = $("filtroHasta").value;
  const params = new URLSearchParams({ mode, month, week });
  if (mode === "range" && from && to) {
    params.set("from", from);
    params.set("to", to);
  }
  return { mode, month, week, from, to, qs: params.toString() };
}

function renderMetricasCondicionales(horas) {
  const objetivo = Number(horas.objetivo || 0);
  const total = Number(horas.total || 0);
  const faltantes = Number(horas.faltantes || 0);
  const extras = Number(horas.extras || 0);

  $("metricaCupo").textContent = `${objetivo} h`;
  $("metricaTotal").textContent = `${total} h`;
  $("metricaFaltantes").textContent = `${faltantes} h`;
  $("metricaExtras").textContent = `${extras} h`;

  const sePaso = total > objetivo && extras > 0;
  $("cardExtras").classList.toggle("oculto", !sePaso);
  $("cardFaltantes").classList.toggle("oculto", sePaso);
}

function actualizarAlertaUmbral(porcentaje, horas) {
  const alerta = $("alertaUmbral");
  if (horas.objetivo <= 0) return alerta.classList.add("oculto");
  if (horas.extras > 0) {
    alerta.textContent = `Meta superada en ${horas.extras} h (${porcentaje}%).`;
    alerta.classList.remove("oculto");
  } else if (porcentaje >= 100) {
    alerta.textContent = "Meta del periodo completada al 100%.";
    alerta.classList.remove("oculto");
  } else if (porcentaje >= 80) {
    alerta.textContent = `Avance al ${porcentaje}% de la meta del periodo.`;
    alerta.classList.remove("oculto");
  } else {
    alerta.classList.add("oculto");
  }
}

function formatearDuracionViva(isoInicio) {
  const diffSeg = Math.max(0, Math.floor((Date.now() - new Date(isoInicio).getTime()) / 1000));
  const h = String(Math.floor(diffSeg / 3600)).padStart(2, "0");
  const m = String(Math.floor((diffSeg % 3600) / 60)).padStart(2, "0");
  const s = String(diffSeg % 60).padStart(2, "0");
  return `${h}:${m}:${s}`;
}

setInterval(() => {
  if (!estado.sesionAbierta) {
    $("cronometroVivo").textContent = "Sin sesiÃ³n activa";
    return;
  }
  $("cronometroVivo").textContent = `En curso ${formatearDuracionViva(estado.sesionAbierta.started_at)}`;
}, 1000);

const cabeceras = (incluirAdmin = false) => {
  const h = { "Content-Type": "application/json" };
  if (estado.tokenCliente) h["x-client-token"] = estado.tokenCliente;
  if (incluirAdmin && estado.adminToken) h["x-admin-token"] = estado.adminToken;
  return h;
};

let tema = obtenerTemaInicial();
aplicarTema(tema);
$("btnTema").textContent = tema === "dark" ? "Modo Claro" : "Modo Oscuro";
$("btnTema").addEventListener("click", () => {
  tema = tema === "dark" ? "light" : "dark";
  aplicarTema(tema);
  $("btnTema").textContent = tema === "dark" ? "Modo Claro" : "Modo Oscuro";
});

$("btnModoVista").addEventListener("click", async () => {
  estado.vistaCliente = !estado.vistaCliente;
  $("btnModoVista").textContent = estado.vistaCliente ? "Vista: Cliente" : "Vista: Ejecutor";
  $("panelEjecutor").classList.toggle("oculto", estado.vistaCliente);
  await cargarTodo();
});

$("projAcceso").addEventListener("change", (e) => $("projToken").classList.toggle("oculto", e.target.value !== "link_and_token"));

function actualizarCamposPeriodo() {
  const mode = $("selectPeriodoTipo").value;
  $("grupoMes").classList.toggle("oculto", mode !== "month");
  $("grupoSemana").classList.toggle("oculto", mode !== "week");
  $("grupoRango").classList.toggle("oculto", mode !== "range");
}

function urlPortalCliente() {
  if (!estado.slugActual) return "";
  const base = `${window.location.origin}/p/${encodeURIComponent(estado.slugActual)}`;
  return estado.tokenCliente ? `${base}?token=${encodeURIComponent(estado.tokenCliente)}` : base;
}

function refrescarPreview() {
  if (!estado.devPreview || !estado.slugActual) {
    $("panelPreviewQA").classList.add("oculto");
    return;
  }
  $("panelPreviewQA").classList.remove("oculto");
  const url = urlPortalCliente();
  $("enlaceClienteTexto").textContent = `Portal cliente: ${url}`;
  if (!$("marcoPreviewWrap").classList.contains("oculto")) {
    $("iframePreviewCliente").src = url;
  }
}

async function cargarConfig() {
  try {
    const r = await fetch("/api/config");
    if (r.ok) {
      const d = await r.json();
      estado.devPreview = Boolean(d.devPreview);
      const wrapFallo = $("checkSimularFallo")?.closest("label");
      if (wrapFallo) wrapFallo.classList.toggle("oculto", !estado.devPreview);
    }
  } catch {
    estado.devPreview = false;
  }
}

async function cargarProyectos() {
  const res = await fetch("/api/projects");
  const data = await res.json();
  const sel = $("selectorProyecto");
  sel.innerHTML = "";
  const proyectos = data.proyectos || [];
  if (!proyectos.length) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = "Sin proyectos aÃºn";
    sel.appendChild(opt);
    sel.disabled = true;
    estado.slugActual = "";
    renderMetricasCondicionales({ objetivo: 0, total: 0, faltantes: 0, extras: 0 });
    $("panelPreviewQA").classList.add("oculto");
    return;
  }
  sel.disabled = false;
  for (const p of proyectos) {
    const opt = document.createElement("option");
    opt.value = p.slug;
    opt.textContent = `${p.name} (${p.access_mode})`;
    sel.appendChild(opt);
  }
  if (!estado.slugActual || !proyectos.some((p) => p.slug === estado.slugActual)) {
    estado.slugActual = proyectos[0].slug;
  }
  sel.value = estado.slugActual;
}

function renderHistorialMetas() {
  const cont = $("listaHistorialMetas");
  cont.innerHTML = "";
  if (!estado.historialMetas.length) {
    cont.innerHTML = `<div class="etiqueta">Sin ajustes registrados en este periodo.</div>`;
    return;
  }
  for (const a of estado.historialMetas) {
    const div = document.createElement("div");
    div.className = "tarjeta";
    div.innerHTML = `<div class="etiqueta">${(a.previous_minutes / 60).toFixed(2)} h â†’ ${(a.new_minutes / 60).toFixed(2)} h Â· ${a.reason || "Ajuste"}</div>`;
    cont.appendChild(div);
  }
}

async function cargarTodo() {
  if (!estado.slugActual) return;
  const p = periodoQuery();
  const r = await fetch(`/api/projects/${estado.slugActual}/period-summary?${p.qs}`, { headers: cabeceras() });
  if (r.status === 401 || r.status === 403) {
    $("panelTokenCliente").classList.remove("oculto");
    refrescarPreview();
    return;
  }
  $("panelTokenCliente").classList.add("oculto");
  const d = await r.json();
  estado.ultimoPeriodo = d.periodo;
  estado.historialMetas = d.historialAjustes || [];
  renderHistorialMetas();

  $("subtituloProyecto").textContent = `${d.proyecto.name} â€” ${d.proyecto.description || "Sin descripciÃ³n"}`;
  renderMetricasCondicionales(d.resumen.horas);
  actualizarAlertaUmbral(d.resumen.porcentaje, d.resumen.horas);
  $("inputMetaHoras").value = d.resumen.horas.objetivo;
  $("estadoMeta").textContent = `Periodo: ${d.periodo.period_type} (${d.periodo.start_date} a ${d.periodo.end_date}) â€” ${d.resumen.porcentaje}%`;
  $("avisoReclasificacion").classList.toggle("oculto", !d.resumen.extrasReclasificadasANormales);
  if (d.resumen.extrasReclasificadasANormales) {
    $("avisoReclasificacion").textContent = "Meta actualizada: las horas extras pasaron a normales con historial.";
  }
  refrescarPreview();
  await cargarLogs(d.periodo);
  await cargarSugerencias();
}

async function cargarLogs(periodo = estado.ultimoPeriodo) {
  if (!periodo || !estado.slugActual) return;
  const q = new URLSearchParams({
    from: periodo.start_date,
    to: periodo.end_date,
    q: $("buscarLogs").value.trim(),
  });
  const r = await fetch(`/api/projects/${estado.slugActual}/logs?${q.toString()}`, { headers: cabeceras() });
  if (!r.ok) return;
  const d = await r.json();
  estado.ultimosLogs = d.registros || [];
  const tb = $("tablaLogs");
  tb.innerHTML = "";
  estado.sesionAbierta = null;

  for (const row of estado.ultimosLogs) {
    if (!row.ended_at) estado.sesionAbierta = row;
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${new Date(row.started_at).toLocaleString()}</td>
      <td>${row.ended_at ? new Date(row.ended_at).toLocaleString() : '<span class="badge">En curso</span>'}</td>
      <td>${(row.duration_minutes / 60).toFixed(2)} h</td>
      <td>${row.summary}</td>
      <td>${row.comment || ""}</td>
      <td class="fila">
        <button class="btn btn-secundario" type="button" data-edit-log="${row.id}">Editar</button>
        <button class="btn btn-secundario" type="button" data-del-log="${row.id}">Borrar</button>
      </td>
    `;
    tb.appendChild(tr);
  }

  tb.querySelectorAll("[data-edit-log]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.getAttribute("data-edit-log"));
      const reg = estado.ultimosLogs.find((x) => x.id === id);
      if (!reg) return;
      const editado = await editarBloqueModal(reg.summary, reg.comment || "");
      if (!editado) return;
      const rUpd = await fetch(`/api/projects/${estado.slugActual}/logs/${id}`, {
        method: "PATCH",
        headers: cabeceras(true),
        body: JSON.stringify(editado),
      });
      if (!rUpd.ok) return notificar("No se pudo editar el bloque.", "err");
      notificar("Bloque actualizado.");
      await cargarTodo();
    });
  });

  tb.querySelectorAll("[data-del-log]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.getAttribute("data-del-log"));
      const ok = await confirmarAccion("Â¿Eliminar este bloque de tiempo?", "Eliminar");
      if (!ok) return;
      const rDel = await fetch(`/api/projects/${estado.slugActual}/logs/${id}`, {
        method: "DELETE",
        headers: cabeceras(true),
      });
      if (!rDel.ok) return notificar("No se pudo eliminar el bloque.", "err");
      notificar("Bloque eliminado.");
      await cargarTodo();
    });
  });
}

function actualizarTabsSugerencias() {
  const esRecibida = estado.tabSugerencias === "received";
  $("tabRecibidas").className = esRecibida ? "btn btn-primario" : "btn btn-secundario";
  $("tabEnviadas").className = !esRecibida ? "btn btn-primario" : "btn btn-secundario";
  $("formSugCliente").classList.toggle("oculto", !esRecibida);
  $("formSugEjecutor").classList.toggle("oculto", esRecibida);
}

async function cargarSugerencias() {
  actualizarTabsSugerencias();
  const r = await fetch(`/api/projects/${estado.slugActual}/suggestions`, { headers: cabeceras() });
  if (!r.ok) return;
  const d = await r.json();
  const todas = d.sugerencias || [];
  const esRecibida = estado.tabSugerencias === "received";

  const fallidas = todas.filter((s) => s.direction === "executor_to_client" && s.delivery_status === "failed");
  const aviso = $("avisoReintentoEntrega");
  if (!esRecibida && fallidas.length) {
    aviso.classList.remove("oculto");
    aviso.innerHTML = "";
    const fila = document.createElement("div");
    fila.className = "fila";
    fila.style.justifyContent = "space-between";
    const span = document.createElement("span");
    span.textContent = `${fallidas.length} sugerencia(s) sin entregar al cliente.`;
    fila.appendChild(span);

    for (const f of fallidas) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-primario";
      btn.textContent = `Reintentar: ${f.title}`;
      btn.addEventListener("click", async () => {
        const rr = await fetch(`/api/projects/${estado.slugActual}/suggestions/${f.id}/retry`, {
          method: "POST",
          headers: cabeceras(true),
        });
        if (!rr.ok) return notificar("No se pudo reintentar la entrega.", "err");
        notificar("Sugerencia entregada al cliente.");
        await cargarSugerencias();
      });
      fila.appendChild(btn);
    }
    aviso.appendChild(fila);
  } else {
    aviso.classList.add("oculto");
    aviso.innerHTML = "";
  }

  const filtradas = todas.filter((s) =>
    esRecibida
      ? s.direction === "client_to_executor"
      : s.direction === "executor_to_client" && s.delivery_status === "delivered"
  );

  const cont = $("listaSugerencias");
  cont.innerHTML = "";
  for (const s of filtradas) {
    const div = document.createElement("div");
    div.className = "tarjeta";
    div.innerHTML = `
      <div class="fila" style="justify-content:space-between;">
        <strong>${s.title}</strong>
        <span class="badge">${s.status}</span>
      </div>
      <div class="etiqueta">${s.author_name}</div>
      <p style="margin:0.4rem 0;">${s.description}</p>
      ${s.client_reply ? `<div class="etiqueta">Respuesta (${s.client_decision || "nota"}): ${s.client_reply}</div>` : ""}
      ${esRecibida ? `
        <div class="fila" style="margin-top:0.4rem;">
          <button class="btn btn-secundario" type="button" data-tpl="${s.id}" data-txt="Se integra dentro del periodo actual.">En periodo</button>
          <button class="btn btn-secundario" type="button" data-tpl="${s.id}" data-txt="Requiere ajuste de horas o aprobaciÃ³n.">Ajuste</button>
        </div>
        <div class="fila" style="margin-top:0.4rem;">
          <select class="campo" data-resp-status="${s.id}" style="max-width:190px;">
            <option value="pending" ${s.status === "pending" ? "selected" : ""}>Pendiente</option>
            <option value="accepted_quota" ${s.status === "accepted_quota" ? "selected" : ""}>Aceptada con cupo</option>
            <option value="out_of_scope" ${s.status === "out_of_scope" ? "selected" : ""}>Fuera de alcance</option>
            <option value="rejected" ${s.status === "rejected" ? "selected" : ""}>Rechazada</option>
          </select>
          <input type="text" class="campo" data-resp-txt="${s.id}" value="${s.response || ""}" placeholder="Responder..." />
          <button class="btn btn-primario" type="button" data-resp-save="${s.id}">Responder</button>
        </div>
      ` : (s.response ? `<div class="etiqueta">${s.response}</div>` : "")}
    `;
    cont.appendChild(div);
  }

  cont.querySelectorAll("[data-tpl]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-tpl");
      const inp = cont.querySelector(`[data-resp-txt="${id}"]`);
      if (inp) inp.value = btn.getAttribute("data-txt");
    });
  });

  cont.querySelectorAll("[data-resp-save]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.getAttribute("data-resp-save");
      const status = cont.querySelector(`[data-resp-status="${id}"]`)?.value || "pending";
      const response = cont.querySelector(`[data-resp-txt="${id}"]`)?.value || "";
      const rPatch = await fetch(`/api/projects/${estado.slugActual}/suggestions/${id}`, {
        method: "PATCH",
        headers: cabeceras(true),
        body: JSON.stringify({ status, response }),
      });
      if (!rPatch.ok) return notificar("No se pudo guardar la respuesta.", "err");
      notificar("Respuesta guardada.");
      await cargarSugerencias();
    });
  });
}

async function guardarMeta(horas, razon, aprobadoCliente) {
  if (!estado.slugActual) return notificar("Primero crea o selecciona un proyecto.", "warn");
  const p = periodoQuery();
  const r = await fetch(`/api/projects/${estado.slugActual}/period-target`, {
    method: "PUT",
    headers: cabeceras(true),
    body: JSON.stringify({
      mode: p.mode, month: p.month, week: p.week, from: p.from, to: p.to,
      target_hours: Number(horas),
      reason: razon || "EdiciÃ³n de meta en base de datos",
      approved_by_client: Boolean(aprobadoCliente),
    }),
  });
  const d = await r.json();
  if (!r.ok) return notificar(d.error || "No se pudo guardar la meta.", "err");
  notificar("Meta guardada.");
  await cargarTodo();
}

$("btnCopiarEnlace").addEventListener("click", async () => {
  const url = urlPortalCliente();
  if (!url) return;
  await navigator.clipboard?.writeText(url).catch(() => {});
  notificar("Enlace del cliente copiado.");
});

$("btnRotarToken").addEventListener("click", async () => {
  if (!estado.slugActual) return;
  const r = await fetch(`/api/projects/${estado.slugActual}/access`, {
    method: "PATCH",
    headers: cabeceras(true),
    body: JSON.stringify({ access_mode: "link_and_token" }),
  });
  const d = await r.json();
  if (r.ok && d.nuevo_token_cliente) {
    estado.tokenCliente = d.nuevo_token_cliente;
    notificar(`Nuevo token generado: ${d.nuevo_token_cliente}`);
    await cargarTodo();
  } else {
    notificar(d.error || "No se pudo rotar el token.", "err");
  }
});

$("btnAbrirPortal").addEventListener("click", () => {
  const url = urlPortalCliente();
  if (url) window.open(url, "_blank", "noopener");
});

$("btnTogglePreview").addEventListener("click", () => {
  const wrap = $("marcoPreviewWrap");
  const abrir = wrap.classList.contains("oculto");
  wrap.classList.toggle("oculto", !abrir);
  $("btnTogglePreview").textContent = abrir ? "Ocultar vista previa" : "Ver lado a lado";
  if (abrir) $("iframePreviewCliente").src = urlPortalCliente();
});

$("btnToggleHistorial").addEventListener("click", () => {
  $("listaHistorialMetas").classList.toggle("oculto");
});

$("btnExportarCsv").addEventListener("click", () => {
  const filas = [["Inicio", "Fin", "Horas", "Resumen", "Comentario"]];
  for (const row of estado.ultimosLogs) {
    filas.push([row.started_at, row.ended_at || "", (row.duration_minutes / 60).toFixed(2), row.summary, row.comment || ""]);
  }
  const csv = filas.map((f) => f.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `bitacora-${estado.slugActual || "periodo"}.csv`;
  a.click();
  notificar("CSV exportado.");
});

$("tabRecibidas").addEventListener("click", () => { estado.tabSugerencias = "received"; cargarSugerencias(); });
$("tabEnviadas").addEventListener("click", () => { estado.tabSugerencias = "sent"; cargarSugerencias(); });

$("selectPeriodoTipo").addEventListener("change", async () => { actualizarCamposPeriodo(); await cargarTodo(); });
$("inputMes").addEventListener("change", cargarTodo);
$("inputSemana").addEventListener("change", cargarTodo);
$("filtroDesde").addEventListener("change", cargarTodo);
$("filtroHasta").addEventListener("change", cargarTodo);
$("buscarLogs").addEventListener("input", () => cargarLogs());
$("btnGuardarMeta").addEventListener("click", () => guardarMeta($("inputMetaHoras").value, "Meta editada", false));
$("btnActualizarCupo").addEventListener("click", () => guardarMeta($("inputNuevoCupo").value, $("inputRazonCupo").value.trim(), $("checkAprobadoCliente").checked));
$("selectorProyecto").addEventListener("change", async (e) => { estado.slugActual = e.target.value; estado.sesionAbierta = null; await cargarTodo(); });
$("btnValidarToken").addEventListener("click", async () => { estado.tokenCliente = $("inputTokenCliente").value.trim(); await cargarTodo(); });

$("btnCrearProyecto").addEventListener("click", async () => {
  const r = await fetch("/api/projects", {
    method: "POST", headers: cabeceras(true),
    body: JSON.stringify({
      name: $("projNombre").value.trim(),
      description: $("projDescripcion").value.trim(),
      access_mode: $("projAcceso").value,
      client_token: $("projToken").value.trim(),
      year_month: $("inputMes").value || new Date().toISOString().slice(0, 7),
      quota_hours: Number($("projCupo").value || 50),
    }),
  });
  const d = await r.json();
  if (!r.ok) return notificar(d.error || "Error al crear.", "err");
  estado.slugActual = d.slug;
  if (d.client_token_inicial) estado.tokenCliente = d.client_token_inicial;
  $("resultadoProyecto").textContent = d.client_token_inicial ? `Slug: ${d.slug} | Token: ${d.client_token_inicial}` : `Slug: ${d.slug} (acceso libre)`;
  notificar("Proyecto creado.");
  await cargarProyectos(); await cargarTodo();
});

$("btnIniciar").addEventListener("click", async () => {
  if (!estado.slugActual) return notificar("Primero crea o selecciona un proyecto.", "warn");
  const r = await fetch(`/api/projects/${estado.slugActual}/logs/start`, {
    method: "POST", headers: cabeceras(true),
    body: JSON.stringify({ summary: $("logResumen").value.trim() || "SesiÃ³n", comment: $("logComentario").value.trim() }),
  });
  const d = await r.json();
  if (!r.ok) return notificar(d.error || "No se pudo iniciar.", "err");
  notificar("SesiÃ³n iniciada.");
  await cargarTodo();
});

$("btnDetener").addEventListener("click", async () => {
  if (!estado.slugActual || !estado.sesionAbierta) return notificar("No hay sesiÃ³n abierta.", "warn");
  const r = await fetch(`/api/projects/${estado.slugActual}/logs/${estado.sesionAbierta.id}/stop`, {
    method: "POST", headers: cabeceras(true),
    body: JSON.stringify({ summary: $("logResumen").value.trim() || undefined, comment: $("logComentario").value.trim() || undefined }),
  });
  const d = await r.json();
  if (!r.ok) return notificar(d.error || "No se pudo cerrar.", "err");
  estado.sesionAbierta = null;
  notificar("SesiÃ³n finalizada.");
  await cargarTodo();
});

$("btnAgregarManual").addEventListener("click", async () => {
  if (!estado.slugActual) return notificar("Primero crea o selecciona un proyecto.", "warn");
  const horas = Number($("manualHoras").value || 0);
  if (horas <= 0) return notificar("Indica las horas del bloque.", "warn");
  const inicio = new Date();
  const r = await fetch(`/api/projects/${estado.slugActual}/logs/manual`, {
    method: "POST", headers: cabeceras(true),
    body: JSON.stringify({
      started_at: inicio.toISOString(),
      duration_minutes: Math.round(horas * 60),
      summary: $("logResumen").value.trim() || "Registro manual",
      comment: $("logComentario").value.trim(),
    }),
  });
  if (r.ok) { $("manualHoras").value = ""; notificar("Bloque agregado."); await cargarTodo(); }
  else { notificar("No se pudo agregar el bloque.", "err"); }
});

$("btnFiltrar").addEventListener("click", cargarTodo);

$("btnEnviarSugerencia").addEventListener("click", async () => {
  if (!estado.slugActual) return notificar("Primero crea o selecciona un proyecto.", "warn");
  const r = await fetch(`/api/projects/${estado.slugActual}/suggestions`, {
    method: "POST", headers: cabeceras(),
    body: JSON.stringify({
      direction: "client_to_executor",
      author_name: $("sugAutor").value.trim() || "Cliente",
      title: $("sugTitulo").value.trim(),
      description: $("sugDescripcion").value.trim(),
    }),
  });
  const d = await r.json();
  if (!r.ok) return notificar(d.error || "No se pudo enviar.", "err");
  $("sugTitulo").value = ""; $("sugDescripcion").value = "";
  notificar("Sugerencia registrada.");
  await cargarSugerencias();
});

$("btnEnviarPropuesta").addEventListener("click", async () => {
  if (!estado.slugActual) return notificar("Primero crea o selecciona un proyecto.", "warn");
  const r = await fetch(`/api/projects/${estado.slugActual}/suggestions`, {
    method: "POST", headers: cabeceras(true),
    body: JSON.stringify({
      direction: "executor_to_client",
      author_name: "Ejecutor",
      title: $("propTitulo").value.trim(),
      description: $("propDescripcion").value.trim(),
      simulate_delivery_failure: $("checkSimularFallo").checked,
    }),
  });
  const d = await r.json();
  if (!r.ok) {
    notificar(d.error || "QuedÃ³ pendiente para reintentar.", "warn");
    await cargarSugerencias();
    return;
  }
  $("propTitulo").value = ""; $("propDescripcion").value = ""; $("checkSimularFallo").checked = false;
  notificar("Propuesta enviada al cliente.");
  await cargarSugerencias();
});

const hoy = new Date().toISOString().slice(0, 10);
$("inputMes").value = hoy.slice(0, 7);
$("inputSemana").value = semanaISOActual();
$("filtroDesde").value = hoy;
$("filtroHasta").value = hoy;
actualizarCamposPeriodo();
await cargarConfig();
await cargarProyectos();
await cargarTodo();


// --- Sesión rápida de Ejecutor (ADMIN_TOKEN) ---
(function initBarraAdmin() {
  const input = document.getElementById("inputAdminTokenBar");
  const btnGuardar = document.getElementById("btnGuardarAdminTokenBar");
  const btnSalir = document.getElementById("btnLimpiarAdminTokenBar");
  const lbl = document.getElementById("estadoAdminTokenBar");
  if (!input || !btnGuardar || !btnSalir || !lbl) return;

  const clave = "bitacora_admin_token";
  const actual = localStorage.getItem(clave) || "";
  if (typeof estado === "object" && estado !== null && actual) {
    estado.adminToken = actual;
  }
  lbl.textContent = actual ? "Sesión activa" : "Sin token";

  btnGuardar.addEventListener("click", () => {
    const val = input.value.trim();
    if (!val) return;
    localStorage.setItem(clave, val); sessionStorage.setItem(clave, val);
    if (typeof estado === "object" && estado !== null) {
      estado.adminToken = val;
    }
    input.value = "";
    lbl.textContent = "Sesión activa";
    location.reload();
  });

  btnSalir.addEventListener("click", () => {
    localStorage.removeItem(clave); sessionStorage.removeItem(clave);
    if (typeof estado === "object" && estado !== null) {
      estado.adminToken = "";
    }
    lbl.textContent = "Sin token";
    location.reload();
  });
})();

