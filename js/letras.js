// Averigua qué canción es el video y busca su letra en LRCLIB.
// La letra solo vive en memoria mientras juegas.
import { leerLRC } from "./lrc.js";
import { normalizar } from "./texto.js";

const LRCLIB = "https://lrclib.net/api/search";
/** Diferencia de duración (segundos) aceptable entre el video y la letra. */
export const MARGEN_DURACION = 3;
/** Si al video le sobran más segundos que estos, lo normal es que tenga una introducción. */
const INTRO_LARGA = 20;

async function pedir(url, servicio) {
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), 20000);
  try {
    const r = await fetch(url, { signal: control.signal });
    if (r.status === 429) throw new Error("Hiciste muchas búsquedas seguidas. Espera un minuto y vuelve a intentar.");
    if (!r.ok) throw Object.assign(new Error(`${servicio} está fallando. Intenta más tarde.`), { estado: r.status });
    return await r.json();
  } catch (e) {
    if (e.name === "AbortError") throw new Error(`${servicio} tardó demasiado. Vuelve a intentar.`);
    if (e instanceof TypeError || e instanceof SyntaxError) {
      throw new Error(navigator.onLine ? `No se pudo conectar con ${servicio}. Intenta de nuevo.`
        : "No tienes conexión a internet. Conéctate y vuelve a buscar.");
    }
    throw e;
  } finally { clearTimeout(reloj); }
}

// ---------- Título del video ----------
const ADORNO = /\b(official|oficial|video|audio|lyrics?|letra|hd|hq|4k|remaster(ed)?|remasterizad[oa]|visuali[sz]er|m\/?v|sub(s|titulad[oa]|t[ií]tulos)?|traducid[oa]|karaoke|ft|feat)\b/i;

/** "Wham! - Last Christmas (Official Video)" -> { artista: "Wham!", cancion: "Last Christmas" } */
export function separarTitulo(titulo, canal = "") {
  const limpio = titulo
    .replace(/[([][^)\]]*[)\]]/g, (grupo) => (ADORNO.test(grupo) ? " " : grupo))
    .replace(/\s+[|•].*$/, "").replace(/\b(ft|feat)\.?\s.*$/i, "")
    .replace(/\b(official|lyrics?|music)\s+(music\s+)?(video|audio)\b/gi, "").replace(/\s+/g, " ").trim() || titulo;
  // Algunos títulos repiten el artista: "The Beatles - The Beatles - Hey Jude".
  const partes = limpio.split(/\s+[-–—]\s+|:\s+/).filter((p, i, todas) => i === 0 || normalizar(p) !== normalizar(todas[0]));
  const sinComillas = (s) => s.replace(/^["“'‘]+|["”'’]+$/g, "").trim();
  if (partes.length >= 2) return { artista: partes[0].trim(), cancion: sinComillas(partes.slice(1).join(" ")) };
  return { artista: canal.replace(/\s*-\s*Topic$/i, "").replace(/VEVO$/i, "").trim(), cancion: sinComillas(limpio) };
}

/** Pregunta a YouTube el título de un video. */
export async function datosVideo(videoId) {
  const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`;
  try {
    const d = await pedir(url, "YouTube");
    const titulo = String(d.title ?? "");
    return { titulo, ...separarTitulo(titulo, String(d.author_name ?? "")) };
  } catch (e) {
    if ([401, 403].includes(e.estado)) throw Object.assign(new Error("Este video es privado o no permite verse fuera de YouTube. Pega otro enlace."), { video: true });
    if ([400, 404].includes(e.estado)) throw Object.assign(new Error("Ese video no existe. Revisa el enlace o pega otro."), { video: true });
    throw e;
  }
}

// ---------- Búsqueda ----------
const palabras = (s) => s.split(/\s+/).map(normalizar).filter(Boolean);

/** Diferencia típica de tiempos entre dos letras de la misma canción. */
function distancia(a, b) {
  const enB = new Map(b.lineas.map((l) => [normalizar(l.texto), l.t]).reverse()); // primera aparición
  const vistas = new Set(), difs = [];
  for (const l of a.lineas) {
    const n = normalizar(l.texto);
    if (!vistas.has(n) && enB.has(n)) difs.push(Math.abs(l.t - enB.get(n)));
    vistas.add(n);
  }
  if (difs.length < 3) return 5;
  return Math.min(5, difs.sort((x, y) => x - y)[Math.floor(difs.length / 2)]);
}

/**
 * Segundos que le sobran al video respecto a la grabación con la que se hizo la letra.
 * A veces alguien sube los tiempos del disco con la duración del video: se nota porque
 * coinciden con los de versiones bastante más cortas.
 */
function calcularSobra(letra, todas, duracionVideo) {
  if (!duracionVideo || !letra.lineas.length) return 0;
  const cortas = todas.filter((o) => o.relevante && o.lineas.length && o.duracion >= o.lineas.at(-1).t
    && o.duracion < duracionVideo - INTRO_LARGA && distancia(letra, o) < 1.5).map((o) => o.duracion).sort((a, b) => a - b);
  if (cortas.length) return duracionVideo - cortas[Math.floor(cortas.length / 2)];
  return letra.coincide || letra.diferencia === null ? 0 : Math.max(0, -letra.diferencia);
}

/** Ordena las letras: primero las de igual duración que el video y tiempos más confirmados. */
export function ordenarLetras(letras, duracionVideo, { artista = "", cancion = "" } = {}) {
  const buscadas = palabras(`${artista} ${cancion}`);
  for (const l of letras) {
    const texto = normalizar(`${l.artista} ${l.cancion}`);
    l.relevante = !buscadas.length || buscadas.filter((p) => texto.includes(p)).length / buscadas.length >= 0.6;
    l.diferencia = duracionVideo && l.duracion ? l.duracion - duracionVideo : null;
    l.coincide = l.lineas.length > 0 && l.relevante && l.diferencia !== null && Math.abs(l.diferencia) <= MARGEN_DURACION;
  }
  for (const l of letras) {
    l.sobra = calcularSobra(l, letras, duracionVideo);
    l.conIntro = l.sobra > INTRO_LARGA; // conviene sincronizar antes de jugar
  }
  const iguales = letras.filter((l) => l.coincide);
  // La mejor es la que más se parece a las demás: así se descartan las mal sincronizadas.
  for (const l of iguales) l.acuerdo = iguales.reduce((s, o) => s + (o === l ? 0 : distancia(l, o)), 0);
  const lejos = (l) => (l.diferencia === null ? 9999 : Math.abs(l.diferencia));
  return [...letras].sort((a, b) =>
    (b.lineas.length > 0) - (a.lineas.length > 0) || b.coincide - a.coincide || (a.coincide && a.conIntro - b.conIntro) || b.relevante - a.relevante
    || (a.coincide ? a.acuerdo - b.acuerdo : lejos(a) - lejos(b)));
}

/** consulta: { titulo, artista, cancion } del video, o { titulo } si se escribió a mano. */
export async function buscarLetras({ titulo, artista, cancion }) {
  const buscar = async (parametros) => {
    const d = await pedir(`${LRCLIB}?${new URLSearchParams(parametros)}`, "el servicio de letras (LRCLIB)");
    return Array.isArray(d) ? d : [];
  };
  const pedidos = [buscar({ q: titulo })];
  if (cancion) pedidos.push(buscar({ q: `${artista} ${cancion}`.trim() }));
  if (cancion && artista) pedidos.push(buscar({ track_name: cancion, artist_name: artista }));
  const respuestas = await Promise.allSettled(pedidos);
  const buenas = respuestas.filter((r) => r.status === "fulfilled");
  if (!buenas.length) throw respuestas[0].reason;

  const vistos = new Set();
  return buenas.flatMap((r) => r.value)
    .filter((d) => d && !d.instrumental && (d.syncedLyrics || d.plainLyrics))
    .map((d) => ({
      cancion: String(d.trackName ?? d.name ?? ""), artista: String(d.artistName ?? ""),
      album: String(d.albumName ?? ""), duracion: Number(d.duration) || 0,
      lineas: d.syncedLyrics ? leerLRC(d.syncedLyrics) : [] }))
    .filter((d) => { // la misma letra suele repetirse en muchos discos
      const clave = `${Math.round(d.duracion)}|${d.lineas.map((l) => l.t.toFixed(1)).join()}`;
      return !vistos.has(clave) && vistos.add(clave);
    });
}
