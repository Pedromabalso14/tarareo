// Significado de una palabra: traducción, definición, ejemplo y pronunciación.
import { TRADUCCIONES } from "./traducciones.js";
import { guardar, leer } from "./almacen.js";

const MAXIMO_GUARDADO = 400;
const CLASES = { noun: "sustantivo", verb: "verbo", adjective: "adjetivo", adverb: "adverbio", pronoun: "pronombre",
  preposition: "preposición", conjunction: "conjunción", interjection: "interjección", numeral: "número" };

/** En contracciones (don't) y artículos la definición del diccionario confunde más de lo que ayuda. */
const sinDefinicion = (forma) => /^(a|an|the)$|.'(t|s|m|d|re|ll|ve)$/.test(forma);

/** Formas que se prueban, de la más exacta a la más general. */
export function variantes(palabra) {
  const p = palabra.toLowerCase().replace(/[’‘ʼ`´]/g, "'");
  const lista = [p];
  if (/.in'$/.test(p)) lista.push(p.slice(0, -1) + "g");       // singin' -> singing
  if (/.'s$/.test(p)) lista.push(p.slice(0, -2));              // heart's -> heart
  return lista;
}

async function pedir(url) {
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), 10000);
  try {
    const r = await fetch(url, { signal: control.signal });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(String(r.status));
    return await r.json();
  } finally { clearTimeout(reloj); }
}

/** Limpia la respuesta de MyMemory; devuelve null si no sirve. */
export function limpiarTraduccion(datos, palabra) {
  if (!datos || datos.quotaFinished || Number(datos.responseStatus) !== 200) return null;
  const candidatas = [datos.responseData?.translatedText, ...(datos.matches ?? []).map((m) => m.translation)];
  for (const c of candidatas) {
    const t = String(c ?? "").replace(/\s+/g, " ").replace(/^[\s.,;:¡!¿?"«-]+|[\s.,;:!?"»-]+$/g, "").toLowerCase();
    if (t && t.length <= 40 && t !== palabra && !/mymemory|[<>|{}]/i.test(t)) return t;
  }
  return null;
}

/** Elige la clase de palabra con más usos: así "know" sale como verbo y no como sustantivo raro. */
export function resumirDefinicion(datos) {
  if (!Array.isArray(datos) || !datos.length) return null;
  const mejor = datos.flatMap((d) => d.meanings ?? []).filter((m) => m.definitions?.length)
    .reduce((a, b) => (!a || b.definitions.length > a.definitions.length ? b : a), null);
  const sonidos = datos.flatMap((d) => d.phonetics ?? []);
  const audios = sonidos.map((s) => s.audio).filter((a) => /^https:\/\//.test(a ?? ""));
  return {
    clase: CLASES[mejor?.partOfSpeech] ?? String(mejor?.partOfSpeech ?? ""),
    definicion: String(mejor?.definitions[0].definition ?? "").replace(/^\(heading\)\s*/, ""),
    ejemplo: String(mejor?.definitions.find((d) => d.example)?.example ?? ""),
    fonetica: String(datos.find((d) => d.phonetic)?.phonetic ?? sonidos.find((s) => s.text)?.text ?? ""),
    audio: audios.find((a) => /-us\./.test(a)) ?? audios[0] ?? "",
  };
}

async function traducir(formas) {
  for (const f of formas) if (TRADUCCIONES.has(f)) return TRADUCCIONES.get(f);
  const q = formas.at(-1);
  return limpiarTraduccion(await pedir(`https://api.mymemory.translated.net/get?langpair=en%7Ces&q=${encodeURIComponent(q)}`), q);
}

async function definir(formas) {
  for (const f of formas) {
    const r = resumirDefinicion(await pedir(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(f)}`));
    if (r) return r;
  }
  return null;
}

/** Devuelve { traduccion, definicion, ejemplo, clase, fonetica, audio, aviso }. */
export async function consultar(palabra) {
  const formas = variantes(palabra), clave = formas[0];
  const guardadas = leer("diccionario", {});
  if (Object.hasOwn(guardadas, clave)) return { ...guardadas[clave], aviso: "" };

  const [t, d] = await Promise.allSettled([traducir(formas), definir(formas)]);
  const traduccion = t.status === "fulfilled" ? t.value ?? "" : "";
  const datos = { traduccion, clase: "", definicion: "", ejemplo: "", fonetica: "", audio: "", ...(d.value ?? {}) };
  const fallo = t.status === "rejected" || d.status === "rejected";

  const omitir = TRADUCCIONES.has(clave) && sinDefinicion(clave);
  if (omitir) Object.assign(datos, { clase: "", definicion: "", ejemplo: "" });
  if (!fallo && traduccion) {
    const todas = Object.entries({ ...leer("diccionario", {}), [clave]: datos });
    guardar("diccionario", Object.fromEntries(todas.slice(-MAXIMO_GUARDADO)));
  }
  let aviso = "";
  if (fallo && !navigator.onLine) aviso = "No tienes conexión a internet, así que falta parte de la información.";
  else if (fallo) aviso = "Un diccionario no responde ahora mismo. Vuelve a tocar la palabra en un momento.";
  else if (!traduccion && !datos.definicion) aviso = "No encontramos esta palabra. Puede ser un nombre o una expresión inventada.";
  else if (!traduccion) aviso = "No encontramos la traducción de esta palabra.";
  else if (!datos.definicion && !omitir) aviso = "No hay una definición en inglés para esta forma.";
  return { ...datos, aviso };
}
