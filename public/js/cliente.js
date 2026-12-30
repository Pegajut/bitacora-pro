function obtenerSlug() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('slug')) return params.get('slug');
  const partes = window.location.pathname.split('/').filter(Boolean);
  const idx = partes.indexOf('p');
  if (idx !== -1 && partes[idx + 1]) return partes[idx + 1];
  return partes[partes.length - 1] || '';
}

const SLUG = obtenerSlug();
const API_URL = `/api/projects/${encodeURIComponent(SLUG)}/suggestions`;

const tabsEl = document.getElementById('tabsCliente');
const formEl = document.getElementById('formNuevaEnviadaCliente');
const listaEl = document.getElementById('listaSugCliente');

const autorEl = document.getElementById('autorCliente');
const tituloEl = document.getElementById('tituloSugCliente');
const descEl = document.getElementById('descSugCliente');
const btnEnviarEl = document.getElementById('btnEnviarSugCliente');

let items = [];
let tabActual = 'enviar';

function esEnviada(item) {
  return item.direction === 'client_to_executor';
}

function estadoTexto(item) {
  if (String(item.response || '').trim() || String(item.client_reply || '').trim()) {
    return 'Contestada';
  }
  if (item.status === 'accepted_quota') return 'Aceptada';
  if (item.status === 'out_of_scope') return 'Fuera de alcance';
  if (item.status === 'rejected') return 'Rechazada';
  if (item.delivery_status === 'delivered') return 'Recibida';
  return 'Enviada';
}

function setTab(tab) {
  tabActual = tab;
  tabsEl?.querySelectorAll('button[data-tab]').forEach((btn) => {
    const activa = btn.dataset.tab === tab;
    btn.classList.toggle('btn-primario', activa);
    btn.classList.toggle('btn-secundario', !activa);
  });

  const esEnvio = tab === 'enviar';
  formEl?.classList.toggle('oculto', !esEnvio);
  listaEl?.classList.toggle('oculto', esEnvio);

  if (!esEnvio) renderLista();
}

async function cargarItems() {
  if (!SLUG) return;
  try {
    const token = localStorage.getItem(`portal_token_${SLUG}`) || '';
    const headers = token ? { 'x-client-token': token } : {};
    const res = await fetch(`${API_URL}?scope=client_portal`, { headers });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    items = Array.isArray(data.sugerencias) ? data.sugerencias : [];
    if (tabActual !== 'enviar') renderLista();
  } catch (err) {
    console.error(err);
    if (listaEl) listaEl.innerHTML = '<p class="etiqueta texto-alerta">No se pudieron cargar los registros.</p>';
  }
}

function renderLista() {
  if (!listaEl) return;
  const filtrados = items.filter((item) =>
    tabActual === 'enviadas' ? esEnviada(item) : !esEnviada(item)
  );

  if (!filtrados.length) {
    listaEl.innerHTML = '<p class="etiqueta">Sin registros.</p>';
    return;
  }

  listaEl.innerHTML = filtrados
    .map((item) => {
      const fecha = item.created_at ? new Date(item.created_at).toLocaleDateString('es-CO') : '';
      const respuesta = String(item.response || '').trim();
      const origen = tabActual === 'enviadas' ? 'Enviado por ti' : 'Recibido del ejecutor';

      return `
        <article class="sug-card">
          <div class="sug-meta">
            <span>${origen} · ${estadoTexto(item)}</span>
            <span>${fecha}</span>
          </div>
          ${item.title ? `<strong>${item.title}</strong>` : ''}
          <p style="margin:0.25rem 0 0;white-space:pre-line;">${item.description || ''}</p>
          ${respuesta ? `<div class="sug-respuesta">${respuesta}</div>` : ''}
        </article>
      `;
    })
    .join('');
}

tabsEl?.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-tab]');
  if (!btn) return;
  setTab(btn.dataset.tab);
});

btnEnviarEl?.addEventListener('click', async () => {
  if (!SLUG) return;
  const payload = {
    direction: 'client_to_executor',
    author_name: autorEl?.value.trim() || 'Cliente',
    title: tituloEl?.value.trim() || '',
    description: descEl?.value.trim() || '',
  };

  if (!payload.title || !payload.description) return;

  btnEnviarEl.disabled = true;
  try {
    const token = localStorage.getItem(`portal_token_${SLUG}`) || '';
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['x-client-token'] = token;

    const res = await fetch(API_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (autorEl) autorEl.value = '';
    if (tituloEl) tituloEl.value = '';
    if (descEl) descEl.value = '';
    await cargarItems();
    setTab('enviadas');
  } catch (err) {
    console.error(err);
  } finally {
    btnEnviarEl.disabled = false;
  }
});

setTab('enviar');
cargarItems();
