// Datos guardados en este navegador (localStorage). Nunca se guardan letras.
const PREFIJO = "tarareo:";

export function leer(clave, porDefecto) {
  try { return JSON.parse(localStorage.getItem(PREFIJO + clave)) ?? porDefecto; } catch { return porDefecto; }
}
export function guardar(clave, valor) {
  try { localStorage.setItem(PREFIJO + clave, JSON.stringify(valor)); return true; } catch { return false; }
}

// El ajuste depende del video y de la versión de la letra: si cambias de versión, no se mezcla.
const claveDesfase = (videoId, lineas) => `${videoId}|${lineas.length}|${lineas[0].t}`;

/** Devuelve el ajuste guardado, o null si nunca se ajustó. */
export const leerDesfase = (videoId, lineas) => leer("desfases", {})[claveDesfase(videoId, lineas)] ?? null;
export function guardarDesfase(videoId, lineas, segundos) {
  return guardar("desfases", { ...leer("desfases", {}), [claveDesfase(videoId, lineas)]: segundos });
}
