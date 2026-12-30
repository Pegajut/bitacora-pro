// public/js/theme.js - Persistencia de modo claro/oscuro en localStorage
const CLAVE_TEMA = "bitacora_theme";

export function obtenerTemaInicial() {
  const guardado = localStorage.getItem(CLAVE_TEMA);
  if (guardado === "light" || guardado === "dark") return guardado;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function aplicarTema(tema) {
  document.documentElement.setAttribute("data-theme", tema);
  localStorage.setItem(CLAVE_TEMA, tema);
}