// Funciones para trabajar con palabras. No tocan la página.
import { PALABRAS_COMUNES } from "./palabras-comunes.js";

const APOSTROFOS = "'’‘ʼ`´";
// Una palabra puede llevar apóstrofo dentro (don't).
const PALABRA = new RegExp(
  `[\\p{L}\\p{M}\\p{N}]+(?:[${APOSTROFOS}][\\p{L}\\p{M}\\p{N}]+)*`, "gu");

/** Deja solo letras y números en minúscula: "Don’t!" -> "dont". */
export function normalizar(texto) {
  return texto.normalize("NFD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

/** Divide una línea en trozos: { texto, esPalabra }. */
export function dividir(linea) {
  const trozos = [];
  let fin = 0;
  for (const m of linea.matchAll(PALABRA)) {
    if (m.index > fin) trozos.push({ texto: linea.slice(fin, m.index), esPalabra: false });
    fin = m.index + m[0].length;
    // El apóstrofo final de singin' o lovin' también es parte de la palabra.
    if (/.in$/i.test(m[0]) && linea[fin] && APOSTROFOS.includes(linea[fin])) fin++;
    trozos.push({ texto: linea.slice(m.index, fin), esPalabra: true });
  }
  if (fin < linea.length) trozos.push({ texto: linea.slice(fin), esPalabra: false });
  return trozos;
}

const comunes = new Set(PALABRAS_COMUNES.map(normalizar));
export const esComun = (palabra) => comunes.has(normalizar(palabra));

/** Minúsculas, salvo el pronombre I (I, I'm, I'll...). */
export function presentar(palabra) {
  return palabra.toLowerCase().replace(new RegExp(`^i(?=$|[${APOSTROFOS}])`), "I");
}

export function mezclar(lista, azar = Math.random) {
  const r = [...lista];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}
