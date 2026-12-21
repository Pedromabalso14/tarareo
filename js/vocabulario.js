// Palabras guardadas, repasos e historial. Todo queda en este navegador; nunca se guardan letras.
import { guardar, leer } from "./almacen.js";
import { variantes } from "./diccionario.js";

const DIA = 24 * 60 * 60 * 1000;
/** Días de espera según las veces seguidas que recordaste la palabra. */
export const ESPERAS = [0, 1, 3, 7, 14, 30];
const MAXIMO_HISTORIAL = 100;

const clave = (palabra) => variantes(palabra)[0];
const todas = () => leer("vocabulario", {});

/** Palabras guardadas, de la más reciente a la más antigua. */
export const listar = () => Object.values(todas()).sort((a, b) => b.creada - a.creada);
export const estaGuardada = (palabra) => Object.hasOwn(todas(), clave(palabra));

/** datos: lo que devuelve el diccionario. Devuelve false si el navegador no deja guardar. */
export function guardarPalabra(palabra, datos, cancion = "", ahora = Date.now()) {
  const { traduccion = "", clase = "", definicion = "", ejemplo = "", audio = "" } = datos;
  return guardar("vocabulario", { ...todas(), [clave(palabra)]:
    { palabra, traduccion, clase, definicion, ejemplo, audio, cancion, creada: ahora, nivel: 0, proxima: ahora } });
}

/** Quita una palabra y la devuelve, por si se quiere deshacer. */
export function quitarPalabra(palabra) {
  const { [clave(palabra)]: quitada, ...resto } = todas();
  guardar("vocabulario", resto);
  return quitada;
}
export const devolverPalabra = (ficha) => guardar("vocabulario", { ...todas(), [clave(ficha.palabra)]: ficha });

export const pendientes = (ahora = Date.now()) =>
  listar().filter((f) => f.proxima <= ahora).sort((a, b) => a.proxima - b.proxima);

/** Si la recordaste, vuelve más tarde; si no, empieza de nuevo. */
export function registrarRepaso(palabra, recordada, ahora = Date.now()) {
  const v = todas(), ficha = v[clave(palabra)];
  if (!ficha) return;
  if (recordada && ficha.proxima > ahora) return; // un repaso extra no alarga la espera
  ficha.nivel = recordada ? Math.min(ficha.nivel + 1, ESPERAS.length - 1) : 0;
  ficha.proxima = ahora + ESPERAS[ficha.nivel] * DIA;
  guardar("vocabulario", v);
}

// ---------- Historial ----------
export const historial = () => leer("historial", []);
export const anotarPartida = (partida) =>
  guardar("historial", [{ fecha: Date.now(), ...partida }, ...historial()].slice(0, MAXIMO_HISTORIAL));

export function progreso() {
  const h = historial();
  const respondidas = h.reduce((s, p) => s + p.respondidos, 0), aciertos = h.reduce((s, p) => s + p.aciertos, 0);
  return { partidas: h.length, aciertos, porcentaje: respondidas ? Math.round(100 * aciertos / respondidas) : 0 };
}
