function asegurarContenedorToast() {
  let el = document.getElementById("toastStack");
  if (!el) {
    el = document.createElement("div");
    el.id = "toastStack";
    el.className = "toast-stack";
    document.body.appendChild(el);
  }
  return el;
}

export function notificar(mensaje, tipo = "ok") {
  const stack = asegurarContenedorToast();
  const item = document.createElement("div");
  const clase = tipo === "err" ? "toast-err" : tipo === "warn" ? "toast-warn" : "toast-ok";
  item.className = `toast-item ${clase}`;
  item.textContent = mensaje;
  stack.appendChild(item);
  setTimeout(() => item.remove(), 3400);
}

export function confirmarAccion(mensaje, textoConfirmar = "Confirmar") {
  return new Promise((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.innerHTML = `
      <div class="modal-card">
        <h3 style="margin:0 0 0.5rem;">Confirmar acción</h3>
        <p style="margin:0 0 1rem;">${mensaje}</p>
        <div class="fila" style="justify-content:flex-end;">
          <button type="button" class="btn btn-secundario" data-cancel>Cancelar</button>
          <button type="button" class="btn btn-primario" data-ok>${textoConfirmar}</button>
        </div>
      </div>
    `;
    const cerrar = (res) => { backdrop.remove(); resolve(res); };
    backdrop.querySelector("[data-cancel]").addEventListener("click", () => cerrar(false));
    backdrop.querySelector("[data-ok]").addEventListener("click", () => cerrar(true));
    document.body.appendChild(backdrop);
  });
}

export function editarBloqueModal(resumenInicial, comentarioInicial) {
  return new Promise((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.innerHTML = `
      <div class="modal-card">
        <h3 style="margin:0 0 0.65rem;">Editar bloque de trabajo</h3>
        <div class="columna">
          <input type="text" class="campo" data-resumen placeholder="Resumen" />
          <input type="text" class="campo" data-comentario placeholder="Comentario" />
          <div class="fila" style="justify-content:flex-end; margin-top:0.4rem;">
            <button type="button" class="btn btn-secundario" data-cancel>Cancelar</button>
            <button type="button" class="btn btn-primario" data-save>Guardar</button>
          </div>
        </div>
      </div>
    `;
    const inpR = backdrop.querySelector("[data-resumen]");
    const inpC = backdrop.querySelector("[data-comentario]");
    inpR.value = resumenInicial || "";
    inpC.value = comentarioInicial || "";
    const cerrar = (val) => { backdrop.remove(); resolve(val); };
    backdrop.querySelector("[data-cancel]").addEventListener("click", () => cerrar(null));
    backdrop.querySelector("[data-save]").addEventListener("click", () => cerrar({ summary: inpR.value.trim(), comment: inpC.value.trim() }));
    document.body.appendChild(backdrop);
  });
}