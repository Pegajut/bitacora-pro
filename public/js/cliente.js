function obtenerSlug() {
  const params = new URLSearchParams(window.location.search);
  if (params.get("slug")) return params.get("slug");
  const partes = window.location.pathname.split("/").filter(Boolean);
  const idx = partes.indexOf("p");
  if (idx !== -1 && partes[idx + 1]) return partes[idx + 1];
  return partes[partes.length - 1] || "";
}

const SLUG = obtenerSlug();
const API_URL = `/api/projects/${encodeURIComponent(SLUG)}/suggestions`;

const tabsEl = document.getElementById("tabsCliente");
const formEl = document.getElementById("formNuevaEnviadaCliente");
const listaEl = document.getElementById("listaSugCliente");
const autorEl = document.getElementById("autorCliente");
const tituloEl = document.getElementById("tituloSugCliente");
const descEl = document.getElementById("descSugCliente");
const btnEnviarEl = document.getElementById("btnEnviarSugCliente");

let items = [];
let tabActual = "enviar";

function esEnviada(item) {
  return item.direction === "client_to_executor";
}

function estadoTexto(item) {
  if (String(item.client_reply || "").trim()) return "Respondida por ti";
  if (String(item.response || "").trim()) return "Contestada";
  if (item.status === "accepted_quota") return "Aceptada";
  if (item.status === "out_of_scope") return "Fuera de alcance";
  if (item.status === "rejected") return "Rechazada";
  if (item.delivery_status === "delivered") return "Entregada";
  return "Pendiente";
}

function setTab(tab) {
  tabActual = tab;
  tabsEl?.querySelectorAll("button[data-tab]").forEach((btn) => {
    const activa = btn.dataset.tab === tab;
    btn.classList.toggle("btn-primario", activa);
    btn.classList.toggle("btn-secundario", !activa);
  });

  const esEnvio = tab === "enviar";
  formEl?.classList.toggle("oculto", !esEnvio);
  listaEl?.classList.toggle("oculto", esEnvio);
  if (!esEnvio) renderLista();
}

function headersCliente(json = false) {
  const token = localStorage.getItem(`portal_token_${SLUG}`) || "";
  const h = {};
  if (json) h["Content-Type"] = "application/json";
  if (token) h["x-client-token"] = token;
  return h;
}

async function cargarResumen() {
  if (!SLUG) return;
  try {
    const res = await fetch(`/api/projects/${encodeURIComponent(SLUG)}/summary`, {
      headers: headersCliente(false),
    });
    if (!res.ok) return;
    const data = await res.json();
    const meta = Number(data.quota_hours ?? data.meta_hours ?? 0);
    const trab = Number(data.worked_hours ?? data.llevas_trabajado_hours ?? 0);
    const rest = Math.max(0, meta - trab);
    const setTxt = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.textContent = `${v.toFixed(1)} h`;
    };
    setTxt("metaCliente", meta);
    setTxt("trabajadoCliente", trab);
    setTxt("restanteCliente", rest);
    if (data.name) {
      const t = document.getElementById("tituloProyectoCliente");
      if (t) t.textContent = data.name;
    }
    if (data.description) {
      const d = document.getElementById("descProyectoCliente");
      if (d) d.textContent = data.description;
    }
  } catch (err) {
    console.error(err);
  }
}

async function cargarItems() {
  if (!SLUG) return;
  try {
    const res = await fetch(`${API_URL}?scope=client_portal`, {
      headers: headersCliente(false),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    items = Array.isArray(data.sugerencias) ? data.sugerencias : [];
    if (tabActual !== "enviar") renderLista();
  } catch (err) {
    console.error(err);
    if (listaEl) listaEl.innerHTML = '<p class="etiqueta texto-alerta">No se pudieron cargar los registros.</p>';
  }
}

async function enviarRespuestaCliente(id, decision, reply) {
  const res = await fetch(`${API_URL}/${id}/client-reply`, {
    method: "POST",
    headers: headersCliente(true),
    body: JSON.stringify({ client_decision: decision, client_reply: reply }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  await cargarItems();
}

function renderLista() {
  if (!listaEl) return;
  const filtrados = items.filter((item) =>
    tabActual === "enviadas" ? esEnviada(item) : !esEnviada(item)
  );

  if (!filtrados.length) {
    listaEl.innerHTML = '<p class="etiqueta">Sin registros.</p>';
    return;
  }

  listaEl.innerHTML = filtrados
    .map((item) => {
      const fecha = item.created_at ? new Date(item.created_at).toLocaleDateString("es-CO") : "";
      const respuestaEjecutor = String(item.response || "").trim();
      const respuestaCliente = String(item.client_reply || "").trim();
      const esRecibida = tabActual === "recibidas";

      return `
        <article class="sug-card" data-id="${item.id}">
          <div class="sug-meta">
            <span>${esRecibida ? "Del ejecutor" : "Enviada por ti"} · ${estadoTexto(item)}</span>
            <span>${fecha}</span>
          </div>
          <strong>${item.title || ""}</strong>
          <p class="sug-desc">${item.description || ""}</p>
          ${respuestaEjecutor ? `<div class="sug-respuesta">Ejecutor: ${respuestaEjecutor}</div>` : ""}
          ${respuestaCliente ? `<div class="sug-respuesta">Tu respuesta: ${respuestaCliente}</div>` : ""}
          ${esRecibida ? `
            <div class="reply-box">
              <input type="text" class="reply-input" placeholder="Escribe tu respuesta o comentario..." value="${respuestaCliente.replace(/"/g, "&quot;")}">
              <button type="button" class="btn-secundario btn-reply" data-decision="commented">Responder</button>
              <button type="button" class="btn-primario btn-reply" data-decision="accepted">Aceptar</button>
            </div>
          ` : ""}
        </article>
      `;
    })
    .join("");

  listaEl.querySelectorAll(".btn-reply").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const card = btn.closest(".sug-card");
      const id = card?.dataset.id;
      const input = card?.querySelector(".reply-input");
      const decision = btn.dataset.decision || "commented";
      const reply = input ? input.value.trim() : "";
      if (!id) return;
      btn.disabled = true;
      try {
        await enviarRespuestaCliente(id, decision, reply);
      } catch (err) {
        console.error(err);
      } finally {
        btn.disabled = false;
      }
    });
  });
}

tabsEl?.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-tab]");
  if (!btn) return;
  setTab(btn.dataset.tab);
});

btnEnviarEl?.addEventListener("click", async () => {
  if (!SLUG) return;
  const payload = {
    author_name: autorEl?.value.trim() || "Cliente",
    title: tituloEl?.value.trim() || "",
    description: descEl?.value.trim() || "",
  };
  if (!payload.title || !payload.description) return;

  btnEnviarEl.disabled = true;
  try {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: headersCliente(true),
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (autorEl) autorEl.value = "";
    if (tituloEl) tituloEl.value = "";
    if (descEl) descEl.value = "";
    await cargarItems();
    setTab("enviadas");
  } catch (err) {
    console.error(err);
  } finally {
    btnEnviarEl.disabled = false;
  }
});

setTab("enviar");
cargarResumen();
cargarItems();
