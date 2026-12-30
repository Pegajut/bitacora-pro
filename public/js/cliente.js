const API_URL = '/api/suggestions';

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
  const rol = String(item.author_role || item.sender || item.origin || 'cliente').toLowerCase();
  return rol === 'cliente' || rol === 'client';
}

function estadoTexto(item) {
  const s = String(item.status || '').toLowerCase();
  if (String(item.reply || item.response || '').trim() || ['replied', 'answered', 'contestada'].includes(s)) {
    return 'Contestada';
  }
  if (['reviewed', 'revisada'].includes(s)) return 'Revisada';
  if (['received', 'recibida'].includes(s)) return 'Recibida';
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
  try {
    const res = await fetch(API_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    items = Array.isArray(data) ? data : (data.items || data.suggestions || []);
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
      const respuesta = String(item.reply || item.response || '').trim();
      const origen = tabActual === 'enviadas' ? 'Enviado' : 'Recibido';

      return `
        <article class="sug-card">
          <div class="sug-meta">
            <span>${origen} · ${estadoTexto(item)}</span>
            <span>${fecha}</span>
          </div>
          ${item.title ? `<strong>${item.title}</strong>` : ''}
          <p style="margin:0.25rem 0 0;white-space:pre-line;">${item.message || item.content || ''}</p>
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
  const payload = {
    author_name: autorEl?.value.trim() || 'Cliente',
    title: tituloEl?.value.trim() || '',
    message: descEl?.value.trim() || '',
    author_role: 'cliente',
  };

  if (!payload.title || !payload.message) return;

  btnEnviarEl.disabled = true;
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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
