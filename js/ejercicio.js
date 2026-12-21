// Decide qué palabras se ocultan y crea las opciones de respuesta.
import { PALABRAS_COMUNES } from "./palabras-comunes.js";
import { dividir, esComun, mezclar, normalizar, presentar } from "./texto.js";

const RELLENO = new Set("oh ooh oooh uh ah aah eh mm mmm hmm la na da doo ba yeah yea woah whoa hey ha".split(" "));

export const NIVELES = {
  principiante: { nombre: "Principiante", detalle: "10 % de las palabras, cortas y comunes", parte: 0.10,
    peso: (p, n) => (esComun(p) && n.length >= 2 && n.length <= 5 ? 1 : 0) },
  intermedio: { nombre: "Intermedio", detalle: "25 % de las palabras", parte: 0.25,
    peso: (p, n) => (n.length >= 2 && (esComun(p) || n.length <= 7) ? 1 : 0) },
  avanzado: { nombre: "Avanzado", detalle: "45 %, con palabras menos comunes", parte: 0.45,
    peso: (p, n) => (n.length < 2 ? 0 : esComun(p) ? 1 : 4) },
  experto: { nombre: "Experto", detalle: "Todas las palabras", parte: 1, peso: () => 1 },
};

function elegirConPeso(lista, azar) {
  let r = azar() * lista.reduce((s, x) => s + x.peso, 0);
  for (const x of lista) if ((r -= x.peso) < 0) return x;
  return lista.at(-1);
}

/** Devuelve los índices ocultos, repartidos por toda la canción. */
export function elegirHuecos(palabras, nivel, azar = Math.random) {
  if (nivel === "chill") return [];
  if (nivel === "experto") return palabras.map((_, i) => i);
  const { parte, peso } = NIVELES[nivel];
  const meta = Math.max(1, Math.round(palabras.length * parte));
  const lista = palabras.map((p, i) => {
    const n = normalizar(p);
    return { i, largo: n.length, relleno: RELLENO.has(n), peso: RELLENO.has(n) ? 0 : peso(p, n) };
  });
  const elegidos = new Set();

  // 1) Un hueco en cada tramo igual de la canción.
  for (let k = 0; k < meta; k++) {
    const tramo = lista.slice(Math.floor(k * lista.length / meta), Math.floor((k + 1) * lista.length / meta))
      .filter((x) => x.peso > 0);
    if (tramo.length) elegidos.add(elegirConPeso(tramo, azar).i);
  }
  // 2) Si algún tramo no tenía palabras adecuadas, completar lejos de los demás huecos.
  const distancia = (i) => Math.min(...[...elegidos].map((j) => Math.abs(i - j)), Infinity);
  const completar = (candidatos) => {
    while (elegidos.size < meta) {
      const libres = candidatos.filter((x) => !elegidos.has(x.i));
      if (!libres.length) return;
      elegidos.add(libres.reduce((a, b) => (distancia(b.i) > distancia(a.i) ? b : a)).i);
    }
  };
  completar(lista.filter((x) => x.peso > 0));
  completar(lista.filter((x) => !x.relleno && x.largo <= 6));
  completar(lista);
  return [...elegidos].sort((a, b) => a - b);
}

function distanciaEdicion(a, b) {
  let fila = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const nueva = [i];
    for (let j = 1; j <= b.length; j++) {
      nueva[j] = Math.min(fila[j] + 1, nueva[j - 1] + 1, fila[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    fila = nueva;
  }
  return fila[b.length];
}

/** Aproximación muy simple a cómo suena una palabra. */
function sonido(n) {
  return n.replace(/^kn/, "n").replace(/^wr/, "r").replace(/ph/g, "f").replace(/ght/g, "t")
    .replace(/ck|q/g, "k").replace(/c(?=[eiy])/g, "s").replace(/c/g, "k")
    .replace(/(.)e$/, "$1").replace(/[aeiouy]+/g, "a").replace(/(.)\1/g, "$1");
}

// Suenan igual: usarlas como opción incorrecta sería injusto.
const HOMOFONOS = ["to too two", "their there theyre", "your youre", "for four", "no know", "new knew",
  "sea see", "hear here", "by buy bye", "right write", "son sun", "one won", "I eye", "hour our",
  "whole hole", "piece peace", "wear where", "week weak", "meet meat", "blue blew", "through threw",
  "red read", "wood would", "road rode", "night knight", "wait weight", "which witch", "way weigh",
  "in inn", "not knot", "be bee", "dear deer", "sail sale", "so sew", "male mail", "whos whose",
  "break brake", "plane plain", "role roll", "heal heel", "till til", "cause cuz", "theyll there"]
  .map((g) => g.toLowerCase().split(" "));
const suenanIgual = (a, b) => HOMOFONOS.some((g) => g.includes(a) && g.includes(b));

export function crearDistractores(palabrasCancion, azar = Math.random) {
  const banco = new Map();
  for (const p of [...PALABRAS_COMUNES, ...palabrasCancion]) {
    const n = normalizar(p);
    if (n && !/\d/.test(n) && !banco.has(n)) banco.set(n, { n, texto: presentar(p), s: sonido(n) });
  }
  const parecidas = new Map();

  return function distractores(palabra) {
    const n = normalizar(palabra);
    if (/^\d+$/.test(n)) {
      const v = Number(n);
      return mezclar([v + 1, v + 2, v + 10, v > 0 ? v - 1 : v + 3], azar).slice(0, 3).map(String);
    }
    if (!parecidas.has(n)) {
      const s = sonido(n);
      const puntuadas = [];
      for (const c of banco.values()) {
        const dif = Math.abs(c.n.length - n.length);
        if (c.n === n || dif > (n.length > 9 ? 5 : 3) || suenanIgual(c.n, n)) continue;
        const largo = Math.max(c.n.length, n.length);
        puntuadas.push({ texto: c.texto, valor:
          2 * distanciaEdicion(c.n, n) / largo + distanciaEdicion(c.s, s) / Math.max(c.s.length, s.length, 1)
          + dif * 0.2 - (c.n[0] === n[0] ? 0.2 : 0) - (c.n.slice(-2) === n.slice(-2) ? 0.3 : 0) });
      }
      puntuadas.sort((a, b) => a.valor - b.valor);
      parecidas.set(n, puntuadas.slice(0, 9).map((x) => x.texto));
    }
    const lista = parecidas.get(n);
    if (lista.length >= 3) return mezclar(lista, azar).slice(0, 3);
    // Palabras larguísimas: se completa con cualquier otra.
    const resto = mezclar([...banco.values()].filter((c) => c.n !== n && !lista.includes(c.texto)), azar);
    return [...lista, ...resto.map((c) => c.texto)].slice(0, 3);
  };
}

/** Prepara la canción: cada línea lleva sus trozos y cada hueco sus opciones. */
export function crearEjercicio(lineas, nivel, azar = Math.random) {
  const divididas = lineas.map((l) => ({ ...l, trozos: dividir(l.texto) }));
  const palabras = divididas.flatMap((l, linea) =>
    l.trozos.filter((x) => x.esPalabra).map((trozo) => ({ trozo, linea })));
  const textos = palabras.map((p) => p.trozo.texto);
  const distractores = crearDistractores(textos, azar);
  const huecos = elegirHuecos(textos, nivel, azar).map((i, id) => {
    const { trozo, linea } = palabras[i];
    const hueco = { id, linea, palabra: trozo.texto, estado: "pendiente", respuesta: null,
      opciones: mezclar([presentar(trozo.texto), ...distractores(trozo.texto)], azar) };
    trozo.hueco = hueco;
    return hueco;
  });
  return { lineas: divididas, huecos, totalPalabras: palabras.length };
}
