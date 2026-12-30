let todasLasSugerencias = [];
let filtroActual = 'todas';

const formSug = document.getElementById('form-sugerencia');
const listaSug = document.getElementById('lista-sugerencias');
const filtrosContainer = document.getElementById('filtros-sugerencias');

const API_URL = '/api/suggestions';

async function cargarSugerencias() {
  try {
    const res = await fetch(API_URL);
    if (!res.ok) throw new Error('No se pudieron cargar las sugerencias');
    todasLasSugerencias = await res.json();
    renderizarSugerencias();
  } catch (err) {
    listaSug.innerHTML = `<p style="color:#b91c1c;">Error cargando los mensajes.</p>`;
    console.error(err);
  }
}

function esDelCliente(item) {
  const rol = (item.author_role || item.sender || item.origin || 'cliente').toLowerCase();
  return rol === 'cliente' || rol === 'client';
}

function estaRespondida(item) {
  return Boolean((item.reply || item.response || '').trim());
}

function renderizarSugerencias() {
  const filtradas = todasLasSugerencias.filter((item) => {
    if (filtroActual === 'cliente') return esDelCliente(item);
    if (filtroActual === 'admin') return !esDelCliente(item);
    if (filtroActual === 'respondidas') return estaRespondida(item);
    return true;
  });

  if (filtradas.length === 0) {
    listaSug.innerHTML = `<p style="color:#6b7280;">No hay elementos en esta vista.</p>`;
    return;
  }

  listaSug.innerHTML = filtradas
    .map((item) => {
      const delCliente = esDelCliente(item);
      const respondida = estaRespondida(item);
      const fecha = item.created_at
        ? new Date(item.created_at).toLocaleDateString('es-CO')
        : '';

      return `
        <article class="sug-card">
          <div class="sug-meta">
            <div style="display:flex; gap:0.4rem; flex-wrap:wrap; align-items:center;">
              <span class="sug-badge ${delCliente ? 'cliente' : 'admin'}">
                ${delCliente ? 'Enviada por ti' : 'Enviada por el equipo'}
              </span>
              ${respondida ? '<span class="sug-badge respondida">Respondida</span>' : ''}
              <span>• ${item.type || 'sugerencia'}</span>
            </div>
            <span>${fecha}</span>
          </div>

          ${item.title ? `<strong style="display:block; margin-bottom:0.25rem;">${item.title}</strong>` : ''}
          <p style="margin:0; color:#1f2937; white-space:pre-line;">${item.message || item.content || ''}</p>

          ${
            respondida
              ? `<div class="sug-respuesta">
                   <strong style="display:block; font-size:0.8rem; color:#166534; margin-bottom:0.2rem;">Respuesta:</strong>
                   <span>${item.reply || item.response}</span>
                 </div>`
              : ''
          }
        </article>
      `;
    })
    .join('');
}

filtrosContainer?.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-filtro]');
  if (!btn) return;
  filtroActual = btn.dataset.filtro;

  filtrosContainer.querySelectorAll('.filtro-btn').forEach((b) => b.classList.remove('activo'));
  btn.classList.add('activo');
  renderizarSugerencias();
});

formSug?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = {
    type: document.getElementById('sug-tipo').value,
    title: document.getElementById('sug-titulo').value.trim(),
    message: document.getElementById('sug-mensaje').value.trim(),
    author_role: 'cliente',
  };

  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error('Error al enviar');
    formSug.reset();
    await cargarSugerencias();
  } catch (err) {
    console.error(err);
    alert('No se pudo enviar. Intenta de nuevo.');
  }
});

cargarSugerencias();
