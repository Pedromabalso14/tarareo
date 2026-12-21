// Une las pantallas con la lógica. Todo texto externo entra con textContent.
import { MARGEN_DURACION, buscarLetras, datosVideo, ordenarLetras } from "./letras.js";
import { leerLRC } from "./lrc.js";
import { NIVELES, crearEjercicio } from "./ejercicio.js";
import { normalizar, presentar } from "./texto.js";
import { Motor } from "./motor.js";
import { Reproductor, idDeYouTube } from "./reproductor.js";
import { consultar } from "./diccionario.js";
import { anotarPartida, devolverPalabra, estaGuardada, guardarPalabra, historial, listar, pendientes, progreso, quitarPalabra,
  registrarRepaso } from "./vocabulario.js";
import { guardarDesfase, leerDesfase } from "./almacen.js";

const $ = (id) => document.getElementById(id);
const crear = (etiqueta, clase, texto) => {
  const e = document.createElement(etiqueta);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
};
const decir = (elemento, texto) => { elemento.textContent = texto; elemento.hidden = !texto; };

const eleccion = { videoId: null, video: null, lineas: null, duracion: 0, sobra: 0, conIntro: false };
let muestra = null; // video pequeño del paso 2
let partida = null; // { motor, reproductor, reloj, ... } mientras se juega
let turno = 0;      // descarta respuestas de búsquedas o videos ya abandonados

// ---------- Navegación ----------
function mostrar(nombre) {
  for (const p of ["inicio", "letra", "config", "juego", "final", "vocabulario", "repaso"]) $(`pantalla-${p}`).hidden = p !== nombre;
  $("salir").hidden = nombre !== "juego";
  $("ir-vocabulario").hidden = ["juego", "vocabulario", "repaso"].includes(nombre);
  $("titulo-cancion").textContent = ["config", "juego", "final"].includes(nombre)
    ? [eleccion.video?.cancion, eleccion.video?.artista].filter(Boolean).join(", ") : "";
  window.scrollTo(0, 0);
  document.querySelector(`#pantalla-${nombre} h1`)?.focus();
}
function cerrarPartida() {
  turno++;
  muestra?.destruir();
  muestra = null;
  $("muestra").replaceChildren();
  if (!partida) return;
  ocultarSignificado(partida);
  clearInterval(partida.reloj);
  clearTimeout(partida.bloqueo);
  partida.reproductor?.destruir();
  $("video").replaceChildren();
  partida = null;
}
function ir(nombre) { callar(); cerrarPartida(); mostrar(nombre); }
for (const b of document.querySelectorAll("[data-ir]")) b.addEventListener("click", () => {
  ir(b.dataset.ir);
  if (b.dataset.ir === "letra") buscar();
  if (b.dataset.ir === "vocabulario") pintarVocabulario();
});
$("ir-inicio").addEventListener("click", () => ir("inicio"));
$("ir-vocabulario").addEventListener("click", () => { ir("vocabulario"); pintarVocabulario(); });

// ---------- Paso 1: enlace y canción ----------
const ENLACE_MALO = "Ese enlace no parece de un video de YouTube. Cópialo desde la barra del navegador o el botón Compartir.";
$("form-buscar").addEventListener("submit", (e) => {
  e.preventDefault();
  const videoId = idDeYouTube($("enlace").value);
  decir($("error-inicio"), videoId ? "" : ENLACE_MALO);
  if (!videoId) return $("enlace").focus();
  Object.assign(eleccion, { videoId, video: null });
  $("nombre").value = "";
  ir("letra");
  buscar();
});

// ---------- Paso 2: elegir la letra ----------
const minutos = (s) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}` : "");

/** Muestra el video en pequeño y devuelve su duración (0 si no se pudo saber). */
function medirVideo(mio) {
  return new Promise((listo) => {
    setTimeout(() => listo(0), 12000);
    Reproductor.crear($("muestra"), eleccion.videoId, {
      alListo: async (r) => {
        for (let i = 0; i < 20 && !r.duracion(); i++) await new Promise((s) => setTimeout(s, 150));
        listo(r.duracion());
      },
      alError: () => listo(0), alEstado: () => {},
    }).then((r) => { if (mio === turno) muestra = r; else r.destruir(); }, () => listo(0));
  });
}

/** Con "nombre" busca ese texto; sin él, usa el título del video. */
async function buscar(nombre = "") {
  cerrarPartida();
  const mio = turno;
  $("resultados").replaceChildren();
  $("reintentar").hidden = true;
  $("lrc-propio").open = $("otro-nombre").open = false;
  decir($("error-lrc"), "");
  const estado = $("estado-busqueda");
  const informar = (texto, error) => { estado.className = error ? "aviso error" : "aviso"; estado.textContent = texto; };
  informar("Buscando la letra de tu video…");
  try {
    const medida = medirVideo(mio);
    if (!eleccion.video) {
      const video = await datosVideo(eleccion.videoId);
      if (mio !== turno) return;
      eleccion.video = video;
    }
    if (!$("nombre").value) $("nombre").value = `${eleccion.video.artista} ${eleccion.video.cancion}`.trim();
    const consulta = nombre ? { titulo: nombre } : eleccion.video;
    const [encontradas, duracion] = await Promise.all([buscarLetras(consulta), medida]);
    if (mio !== turno) return;
    const letras = ordenarLetras(encontradas, duracion, nombre ? { cancion: nombre } : eleccion.video);
    const mejor = letras[0];
    if (mejor?.relevante && mejor.conIntro) informar("Tu video tiene una introducción antes de la canción. Al empezar te ayudaremos a sincronizar la letra.");
    else if (mejor?.coincide) informar("Encontramos una letra que dura lo mismo que tu video.");
    else if (mejor?.lineas.length && mejor.relevante && duracion) {
      informar("Ninguna letra dura lo mismo que tu video, así que puede no coincidir. Para jugar mejor, prueba con el video oficial o el audio original.", true);
    } else if (mejor?.lineas.length && mejor.relevante) {
      informar("No pudimos medir tu video. Elige la versión cuya duración se parezca más.");
    } else {
      informar(mejor && mejor.relevante
        ? "Encontramos la letra, pero sin tiempos, y así no se puede sincronizar. Prueba otro nombre o usa tu propio archivo LRC."
        : "No encontramos esta letra. Prueba escribiendo el artista y la canción, o usa tu propio archivo LRC.", true);
      $("otro-nombre").open = true;
    }
    const visibles = letras.filter((l) => l.relevante).slice(0, 8);
    $("resultados").append(...visibles.map((l, i) => tarjetaResultado(l, i === 0 && (l.coincide || l.conIntro))));
  } catch (error) {
    if (mio !== turno) return;
    informar(error.message, true);
    $("reintentar").hidden = Boolean(error.video);
  }
}
$("reintentar").addEventListener("click", () => buscar());
$("form-nombre").addEventListener("submit", (e) => {
  e.preventDefault();
  const nombre = $("nombre").value.trim();
  if (nombre) buscar(nombre); else $("nombre").focus();
});

function tarjetaResultado(letra, recomendada) {
  const li = crear("li"), b = crear("button", recomendada ? "resultado recomendada" : "resultado");
  const dif = letra.diferencia;
  const nota = !letra.lineas.length ? "Sin tiempos: no se puede usar" : recomendada ? "Recomendada para tu video"
    : dif === null || letra.coincide ? (letra.conIntro ? "Habrá que sincronizarla al empezar" : "") : `Otra grabación: dura ${minutos(Math.abs(dif))} ${dif > 0 ? "más" : "menos"} que tu video`;
  b.type = "button";
  b.disabled = !letra.lineas.length;
  b.append(crear("b", "", letra.cancion), crear("span", "duracion", minutos(letra.duracion)),
    crear("span", "", [letra.artista, letra.album].filter(Boolean).join(" · ")));
  if (nota) b.append(crear("span", "nota", nota));
  b.addEventListener("click", () => usarLetra(letra.lineas, letra));
  li.append(b);
  return li;
}

$("lrc-archivo").addEventListener("change", async (e) => {
  const archivo = e.target.files[0];
  if (!archivo) return;
  if (archivo.size > 1_000_000) return decir($("error-lrc"), "El archivo es demasiado grande para ser una letra LRC.");
  try { $("lrc-texto").value = await archivo.text(); decir($("error-lrc"), ""); }
  catch { decir($("error-lrc"), "No se pudo leer el archivo."); }
});
$("usar-lrc").addEventListener("click", () => {
  const lineas = leerLRC($("lrc-texto").value);
  decir($("error-lrc"), lineas.length ? ""
    : "No encontramos tiempos en ese texto. Cada línea debe empezar así: [00:12.50]");
  if (lineas.length) usarLetra(lineas);
});
function usarLetra(lineas, { duracion = 0, sobra = 0, conIntro = false } = {}) {
  Object.assign(eleccion, { lineas, duracion, sobra, conIntro });
  ir("config");
}

// ---------- Paso 3: modo y nivel ----------
Object.entries(NIVELES).forEach(([clave, n], i) => {
  const label = crear("label", "opcion-radio"), radio = crear("input"), texto = crear("span");
  Object.assign(radio, { type: "radio", name: "nivel", value: clave, defaultChecked: i === 0 });
  texto.append(crear("b", "", n.nombre), n.detalle);
  label.append(radio, texto);
  $("niveles").append(label);
});
$("form-config").addEventListener("change", () => {
  $("niveles").hidden = new FormData($("form-config")).get("modo") === "chill";
});
$("form-config").addEventListener("submit", (e) => { e.preventDefault(); empezar(); });
$("otra-vez").addEventListener("click", () => empezar());

// ---------- Juego ----------
async function empezar() {
  cerrarPartida();
  const mio = turno;
  const config = new FormData($("form-config"));
  const modo = config.get("modo"), nivel = modo === "chill" ? "chill" : config.get("nivel");
  const ejercicio = crearEjercicio(eleccion.lineas, nivel);
  const p = partida = { modo, nivel, intentos: 0, ejercicio, motor: null, reproductor: null, bloqueo: 0, vistos: new Map(), lineasDOM: [] };
  mostrar("juego");
  $("error-video").hidden = true;
  panelSincronizar(false);
  mostrarVelocidad(1);
  mostrarDesfase(leerDesfase(eleccion.videoId, eleccion.lineas) ?? 0);
  pintarLetra(p);
  $("marcador").textContent = "";
  $("opciones").replaceChildren();
  $("pantalla-juego").classList.toggle("chill", modo === "chill");
  $("opciones").hidden = modo !== "seleccion";
  $("saltar").hidden = modo === "chill";
  $("escritura").hidden = $("pista").hidden = modo !== "escritura";
  $("respuesta").value = "";
  $("contexto").textContent = "";
  activarControles(false);
  mensaje("Cargando el video…");

  try {
    const reproductor = await Reproductor.crear($("video"), eleccion.videoId, {
      alListo: (r) => { if (mio === turno) iniciar(p, r); },
      alError: (texto) => { if (mio === turno) fallaVideo(texto); },
      alEstado: () => { if (mio === turno && p.motor) vigilar(p); },
    });
    if (mio !== turno) return reproductor.destruir();
    p.reproductor = reproductor;
  } catch (error) {
    if (mio === turno) fallaVideo(error.message);
  }
}

function iniciar(p, reproductor) {
  p.reproductor = reproductor;
  p.motor = new Motor({
    ejercicio: p.ejercicio, reproductor, desfase: leerDesfase(eleccion.videoId, eleccion.lineas) ?? 0,
    alCambiar: () => pintar(p), alAvisar: (t) => mensaje(t), alTerminar: mostrarFinal,
  });
  activarControles(true);
  mensaje("Si el video no empieza solo, pulsa Continuar.");
  $("pausa").textContent = "Continuar";
  pintar(p);
  reproductor.reproducir();
  p.reloj = setInterval(() => { vigilar(p); p.motor.tick(); }, 100);
}

/** Mantiene la página de acuerdo con lo que hace el video de verdad. */
function vigilar(p) {
  const estado = p.reproductor.estado();
  const texto = estado === "suena" ? "Pausar" : "Continuar";
  if ($("pausa").textContent !== texto) $("pausa").textContent = texto;
  if (estado === "suena") revisarDuracion(p);
  if (!p.motor.leyendo) return;
  if (estado === "pausa") p.pausado = true;
  else if (estado === "suena") {
    if (p.pausado) ocultarSignificado(p); // le dio a reproducir desde el video
    else p.reproductor.pausar();          // YouTube puede ignorar una pausa mientras arranca: se insiste
  }
}

function fallaVideo(texto) {
  if (partida.reloj) clearInterval(partida.reloj);
  activarControles(false);
  $("opciones").replaceChildren();
  mensaje("El juego empezará cuando el video funcione.");
  $("error-video-texto").textContent = texto;
  $("otro-enlace").value = "";
  $("error-video").hidden = false;
}
$("error-video").addEventListener("submit", (e) => {
  e.preventDefault();
  const id = idDeYouTube($("otro-enlace").value);
  if (!id) { $("error-video-texto").textContent = ENLACE_MALO; return; }
  eleccion.videoId = id;
  $("enlace").value = `https://www.youtube.com/watch?v=${id}`;
  // Otro video puede durar distinto: se vuelve a buscar la letra adecuada.
  eleccion.video = null;
  ir("letra");
  buscar();
});

function revisarDuracion(p) {
  if (p.avisoDuracion) return;
  p.avisoDuracion = true;
  const video = p.reproductor.duracion();
  const dif = video && eleccion.duracion ? video - eleccion.duracion : 0;
  if ((Math.abs(dif) > MARGEN_DURACION || eleccion.conIntro) && leerDesfase(eleccion.videoId, eleccion.lineas) === null) {
    // Son grabaciones distintas: primero hay que marcar dónde empieza la voz.
    abrirSincronizacion(p.motor, p);
  } else mensaje("Toca una palabra visible para ver qué significa.");
}

function mensaje(texto, clase = "") { $("mensaje").textContent = texto; $("mensaje").className = clase; }

function activarControles(si) {
  for (const id of ["repetir", "retroceder", "pausa", "velocidad", "saltar", "pista", "comprobar", "desfase-menos", "desfase-mas", "sincronizar"]) $(id).disabled = !si;
}

function botonPalabra(clase, texto) {
  const b = crear("button", clase, texto);
  b.type = "button";
  b.tabIndex = -1;
  return b;
}

function pintarLetra(p) {
  p.lineasDOM = p.ejercicio.lineas.map((linea) => {
    const div = crear("p", "linea");
    for (const trozo of linea.trozos) {
      if (!trozo.hueco) { div.append(trozo.esPalabra ? botonPalabra("palabra", trozo.texto) : trozo.texto); continue; }
      const s = botonPalabra("hueco pendiente", "\u00a0");
      s.setAttribute("aria-label", "palabra oculta");
      p.vistos.set(trozo.hueco, s);
      div.append(s);
    }
    return div;
  });
  $("letra").replaceChildren(...p.lineasDOM);
  $("letra").scrollTop = 0;
}

function pintar(p) {
  const { motor } = p;
  const actual = motor.huecoActual();
  for (const [h, s] of p.vistos) {
    s.className = `hueco ${h.estado === "pendiente" ? (h === actual ? "pendiente actual" : "pendiente") : h.estado}`;
    if (h.estado === "pendiente" && h.pista) s.textContent = `${h.pista}…`;
    if (h.estado !== "pendiente" && s.textContent !== h.palabra) { s.textContent = h.palabra; s.removeAttribute("aria-label"); }
  }
  if (p.activaPintada !== motor.activa) {
    p.lineasDOM[p.activaPintada]?.classList.remove("activa");
    // Con teclado solo se recorren las palabras de la línea actual.
    for (const b of p.lineasDOM[p.activaPintada]?.querySelectorAll("button") ?? []) b.tabIndex = -1;
    for (const b of p.lineasDOM[motor.activa]?.querySelectorAll("button") ?? []) b.tabIndex = 0;
    const linea = p.lineasDOM[motor.activa];
    linea?.classList.add("activa");
    p.activaPintada = motor.activa;
    if (linea) {
      const caja = $("letra");
      caja.scrollTo({ top: linea.offsetTop - (caja.clientHeight - linea.offsetHeight) / 2,
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
  }
  if (motor.esperando >= 0 && p.esperandoPintada !== motor.esperando) mensaje("¿Qué palabra falta? El video te espera.");
  if (p.modo === "escritura") pintarContexto(p);
  p.esperandoPintada = motor.esperando;
  const r = motor.resumen();
  $("marcador").textContent = p.modo === "chill" ? "" : `${r.puntos} puntos, ${r.respondidos} de ${r.total}`;
  if (!p.bloqueo && p.modo !== "chill") pintarOpciones(p, actual);
}

/** En celular el teclado tapa la letra: se repite la línea actual junto al campo. */
function pintarContexto(p) {
  const linea = p.ejercicio.lineas[p.motor.activa];
  $("contexto").textContent = (linea?.trozos ?? []).map(({ hueco: h, texto }) =>
    (h?.estado === "pendiente" ? (h.pista ? `${h.pista}___` : "____") : texto)).join("");
}

function pintarEscritura(p, hueco) {
  $("pista").disabled = !hueco || Boolean(hueco.pista);
  $("comprobar").disabled = !hueco;
  $("respuesta").placeholder = hueco ? (hueco.pista ? `Empieza por ${hueco.pista}` : "") : "Aquí no falta nada, escucha";
  if (p.huecoPintado === hueco) return;
  p.huecoPintado = hueco;
  p.intentos = 0;
  $("escritura").className = "escritura";
  // Con teclado físico se puede escribir enseguida; en celular no se abre el teclado sin permiso.
  if (hueco && matchMedia("(pointer: fine)").matches && $("panel-sincronizar").hidden) $("respuesta").focus({ preventScroll: true });
}

function pintarOpciones(p, hueco) {
  $("saltar").disabled = !hueco;
  if (p.modo === "escritura") return pintarEscritura(p, hueco);
  if (p.huecoPintado === hueco && $("opciones").childElementCount) return;
  p.huecoPintado = hueco;
  $("opciones").replaceChildren(...(hueco ? hueco.opciones.map((texto) => {
    const b = crear("button", "opcion", texto);
    b.lang = "en";
    b.type = "button";
    b.addEventListener("click", () => responder(p, texto));
    return b;
  }) : [crear("p", "sin-hueco", "Aquí no falta nada. Escucha y sigue la letra.")]));
}

function responder(p, texto) {
  if (p.bloqueo || !p.motor) return;
  // Lo que se responde es lo que está en pantalla, aunque la línea acabe de cambiar.
  const hueco = p.huecoPintado;
  if (!hueco || p.motor.huecoActual() !== hueco) return;
  if (p.modo === "escritura" && texto !== null) {
    if (!normalizar(texto)) return mensaje("Escribe una palabra, pide una pista o sáltala.");
    if (normalizar(texto) !== normalizar(hueco.palabra) && ++p.intentos < 2) {
      $("escritura").className = "escritura mal";
      $("respuesta").select();
      return mensaje(`No es «${texto}». Te queda un intento.`, "mal");
    }
  }
  p.bloqueo = -1; // evita que pintar() cambie las opciones antes de mostrar la corrección
  const acierto = texto !== null && normalizar(texto) === normalizar(hueco.palabra);
  p.motor.resolver(acierto, texto);
  const correcta = presentar(hueco.palabra);
  if (acierto) mensaje(p.motor.racha >= 3 ? `¡Bien! Llevas ${p.motor.racha} seguidas.` : "¡Correcto!", "bien");
  else mensaje(texto === null ? `Saltada. Era «${correcta}».` : `Era «${correcta}», no «${texto}».`, "mal");
  for (const b of $("opciones").querySelectorAll("button")) {
    b.disabled = true;
    if (normalizar(b.textContent) === normalizar(hueco.palabra)) b.classList.add("bien");
    else if (b.textContent === texto) b.classList.add("mal");
  }
  $("saltar").disabled = $("pista").disabled = $("comprobar").disabled = true;
  if (p.modo === "escritura") {
    $("escritura").className = `escritura ${acierto ? "bien" : "mal"}`;
    $("respuesta").value = ""; // el campo sigue activo para que no se cierre el teclado del celular
    $("respuesta").placeholder = correcta;
  }
  p.bloqueo = setTimeout(() => { p.bloqueo = 0; pintarOpciones(p, p.motor.huecoActual()); }, acierto ? 450 : 1400);
}

// ---------- Significado de una palabra ----------
let voz = null; // audio de pronunciación en curso
const SIN_GUARDAR = "Tu navegador no permite guardar datos. Revisa si estás en modo incógnito.";
function callar() { voz?.pause(); window.speechSynthesis?.cancel(); }

$("letra").addEventListener("click", (e) => {
  const b = e.target.closest("button"), p = partida;
  if (!b || !p?.motor || p.motor.sincronizando) return;
  if (b.classList.contains("pendiente")) return mensaje("Primero responde esta palabra y luego podrás ver qué significa.");
  verSignificado(p, b);
});

async function verSignificado(p, boton) {
  const palabra = presentar(boton.textContent);
  if (!p.motor.leyendo) {
    const estado = p.reproductor.estado();
    p.reanudar = estado === "suena" || estado === "preparando";
    p.pausado = !p.reanudar;
    p.motor.leyendo = true;
    p.reproductor.pausar();
  }
  p.consultada?.classList.remove("consultada");
  p.consultada = boton;
  boton.classList.add("consultada");
  voz?.pause();
  for (const id of ["fonetica", "definicion", "ejemplo", "aviso"]) $(`sig-${id}`).textContent = "";
  $("sig-palabra").textContent = palabra;
  $("sig-traduccion").textContent = "Buscando…";
  const avisar = (t) => { $("sig-aviso").textContent = t; };
  $("sig-oir").onclick = () => pronunciar(palabra, "", avisar);
  $("sig-guardar").disabled = true;
  $("sig-guardar").textContent = estaGuardada(palabra) ? "Quitar de mi vocabulario" : "Guardar palabra";
  $("significado").hidden = false;
  $("significado").scrollTop = 0;
  $("sig-palabra").focus({ preventScroll: true });

  const d = await consultar(palabra);
  if (p !== partida || p.consultada !== boton) return;
  $("sig-traduccion").textContent = d.traduccion;
  $("sig-fonetica").textContent = d.fonetica;
  $("sig-definicion").textContent = d.definicion && (d.clase ? `(${d.clase}) ${d.definicion}` : d.definicion);
  $("sig-ejemplo").textContent = d.ejemplo && `“${d.ejemplo}”`;
  $("sig-aviso").textContent = d.aviso;
  $("sig-oir").onclick = () => pronunciar(palabra, d.audio, avisar);
  $("sig-guardar").disabled = false;
  $("sig-guardar").onclick = () => {
    if (estaGuardada(palabra)) quitarPalabra(palabra);
    else if (!guardarPalabra(palabra, d, eleccion.video?.cancion)) return avisar(SIN_GUARDAR);
    $("sig-guardar").textContent = estaGuardada(palabra) ? "Quitar de mi vocabulario" : "Guardar palabra";
  };
}

/** Usa la grabación del diccionario o, si no hay, la voz del dispositivo. */
function pronunciar(palabra, audio, avisar) {
  const conVoz = () => {
    if (!window.speechSynthesis) return avisar("Tu navegador no puede pronunciar esta palabra.");
    const frase = new SpeechSynthesisUtterance(palabra);
    frase.lang = "en-US";
    frase.rate = 0.85;
    speechSynthesis.cancel();
    speechSynthesis.speak(frase);
  };
  voz?.pause();
  if (!audio) return conVoz();
  voz = new Audio(audio);
  voz.play().catch((e) => { if (e.name !== "AbortError") conVoz(); });
}

function ocultarSignificado(p) {
  callar();
  $("significado").hidden = true;
  p.consultada?.classList.remove("consultada");
  p.consultada = null;
  if (p.motor) p.motor.leyendo = false;
}
function cerrarSignificado(p) {
  const boton = p.consultada;
  ocultarSignificado(p);
  boton?.focus({ preventScroll: true });
  if (p.reanudar) p.reproductor.reproducir();
}

// ---------- Controles ----------
$("sig-cerrar").addEventListener("click", () => { if (partida) cerrarSignificado(partida); });
const conMotor = (accion) => () => { if (partida?.motor) accion(partida.motor, partida); };
$("saltar").addEventListener("click", conMotor((m, p) => responder(p, null)));
$("escritura").addEventListener("submit", (e) => {
  e.preventDefault();
  if (partida?.motor?.huecoActual()) responder(partida, $("respuesta").value.trim());
});
$("pista").addEventListener("click", conMotor((m) => {
  const letra = m.pedirPista();
  if (!letra) return;
  mensaje(`Empieza por «${letra}». Ahora vale la mitad.`);
  $("respuesta").focus({ preventScroll: true });
}));
// Tocar estos botones no debe cerrar el teclado del celular.
for (const id of ["comprobar", "pista", "saltar"]) {
  $(id).addEventListener("pointerdown", (e) => { if (document.activeElement === $("respuesta")) e.preventDefault(); });
  $(id).addEventListener("mousedown", (e) => { if (document.activeElement === $("respuesta")) e.preventDefault(); });
}
$("repetir").addEventListener("click", conMotor((m) => m.repetirLinea()));
$("retroceder").addEventListener("click", conMotor((m) => m.retroceder(5)));
$("pausa").addEventListener("click", conMotor((m) => m.alternarPausa()));

function mostrarVelocidad(v) {
  $("velocidad").textContent = `Velocidad ${v}x`;
  $("velocidad").setAttribute("aria-pressed", String(v !== 1));
}
$("velocidad").addEventListener("click", conMotor((m, p) => {
  p.velocidad = p.velocidad === 0.75 ? 1 : 0.75;
  p.reproductor.velocidad(p.velocidad);
  mostrarVelocidad(p.velocidad);
}));

function mostrarDesfase(s) {
  $("desfase").textContent = `${s > 0 ? "+" : ""}${s.toLocaleString("es")} s`;
}
function guardarAjuste(m) {
  mostrarDesfase(m.desfase);
  if (!guardarDesfase(eleccion.videoId, eleccion.lineas, m.desfase)) mensaje("El ajuste funciona, pero tu navegador no permite guardarlo.");
}
const mover = (cambio) => conMotor((m) => { m.cambiarDesfase(m.desfase + cambio); guardarAjuste(m); });
$("desfase-menos").addEventListener("click", mover(-0.5));
$("desfase-mas").addEventListener("click", mover(0.5));

function panelSincronizar(abierto) {
  $("panel-sincronizar").hidden = !abierto;
  $("ajuste").hidden = $("linea-estado").hidden = $("zona-respuesta").hidden = abierto;
  $("pantalla-juego").classList.toggle("sincronizando", abierto);
  // Para reconocer una línea hay que poder leerla: los huecos se muestran solo mientras se sincroniza.
  for (const [h, s] of partida?.vistos ?? []) {
    if (h.estado === "pendiente") s.textContent = abierto ? h.palabra : h.pista ? `${h.pista}…` : "\u00a0";
  }
  for (const id of ["repetir", "retroceder", "saltar", "pista", "comprobar"]) $(id).disabled = abierto;
  for (const b of $("opciones").querySelectorAll("button")) b.disabled = abierto;
}

function abrirSincronizacion(m, p) {
  if (m.leyendo) ocultarSignificado(p);
  const primera = eleccion.lineas[0];
  $("primera-linea").textContent = primera.texto;
  // Con una introducción larga no hace falta oírla entera: se empieza poco antes de la voz.
  const cerca = eleccion.conIntro ? primera.t + eleccion.sobra - 8 : 0;
  $("sinc-titulo").textContent = cerca > 0
    ? `Tu video tiene una introducción. Creemos que cantan cerca de ${minutos(primera.t + eleccion.sobra)}.`
    : "Vamos a sincronizar la letra.";
  $("ajuste").open = false;
  m.empezarSincronizacion(cerca);
  panelSincronizar(true);
  $("marcar").focus({ preventScroll: true });
}
function marcar(m, i) {
  panelSincronizar(false);
  m.marcarLinea(i);
  guardarAjuste(m);
  mensaje("Listo. Escucha si coincide; si no, vuelve a ajustarla.");
}
$("sincronizar").addEventListener("click", conMotor(abrirSincronizacion));
$("marcar").addEventListener("click", conMotor((m) => marcar(m, 0)));
$("letra").addEventListener("click", (e) => {
  const linea = e.target.closest(".linea");
  if (linea && partida?.motor?.sincronizando) marcar(partida.motor, partida.lineasDOM.indexOf(linea));
});
$("sinc-inicio").addEventListener("click", conMotor((m) => m.empezarSincronizacion(0)));
$("sinc-adelantar").addEventListener("click", conMotor((m) => m.empezarSincronizacion(m.reproductor.tiempo() + 10)));
$("cancelar-sinc").addEventListener("click", conMotor((m, p) => {
  panelSincronizar(false);
  m.cancelarSincronizacion();
  m.irA(0);
  pintar(p);
}));

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && partida?.motor?.leyendo) return cerrarSignificado(partida);
  if (!partida || e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
  if (/^[1-4]$/.test(e.key)) $("opciones").children[e.key - 1]?.click();
});

// ---------- Final ----------
$("salir").addEventListener("click", () => {
  const m = partida?.motor;
  if (m && m.resumen().respondidos) m.terminar(); else ir("config");
});

function mostrarFinal(r) {
  if (r.respondidos) {
    anotarPartida({ cancion: eleccion.video?.cancion ?? "", artista: eleccion.video?.artista ?? "", modo: partida.modo, nivel: partida.nivel,
      puntos: r.puntos, porcentaje: r.porcentaje, aciertos: r.aciertos, respondidos: r.respondidos, total: r.total });
  }
  ir("final");
  $("final-titulo").textContent = !r.respondidos ? "La canción terminó"
    : r.porcentaje >= 90 ? "¡Te la sabes!" : r.porcentaje >= 60 ? "¡Buen oído!" : "Buen comienzo";
  $("final-cifras").hidden = !r.respondidos;
  $("final-puntos").textContent = r.puntos;
  $("final-porcentaje").textContent = `${r.porcentaje} %`;
  $("final-detalle").textContent = !r.respondidos ? "Si quieres, ahora intenta completar la letra en el modo Selección." : `Acertaste ${r.aciertos} de ${r.respondidos} palabras respondidas.`
    + (r.pistas ? ` Usaste ${r.pistas} ${r.pistas === 1 ? "pista" : "pistas"}.` : "")
    + (r.respondidos < r.total ? ` Quedaron ${r.total - r.respondidos} sin jugar.` : "");
  const unicas = new Map();
  for (const h of r.falladas) {
    const n = normalizar(h.palabra);
    const x = unicas.get(n) ?? { palabra: presentar(h.palabra), dichas: new Set() };
    x.dichas.add(h.estado === "saltada" ? "saltada" : `respondiste «${h.respuesta}»`);
    unicas.set(n, x);
  }
  $("final-falladas").hidden = !unicas.size;
  $("lista-falladas").replaceChildren(...[...unicas.values()].map((x) => {
    const li = crear("li"), b = crear("b", "", x.palabra);
    b.lang = "en";
    li.append(b, crear("span", "", [...x.dichas].join(", ")), botonGuardar(x.palabra));
    return li;
  }));
}

function botonGuardar(palabra) {
  const b = crear("button", "boton", "Guardar");
  b.type = "button";
  b.setAttribute("aria-label", `Guardar ${palabra} en mi vocabulario`);
  const marcar = () => { b.textContent = "Guardada"; b.disabled = true; };
  if (estaGuardada(palabra)) marcar();
  const cancion = eleccion.video?.cancion;
  b.addEventListener("click", async () => {
    b.disabled = true;
    b.textContent = "Guardando…";
    const ok = guardarPalabra(palabra, await consultar(palabra), cancion);
    if (ok) marcar(); else b.textContent = "No se pudo guardar";
  });
  return b;
}

// ---------- Mi vocabulario ----------
const NOMBRE_MODO = { seleccion: "Selección", escritura: "Escritura" };
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
let quitada = null; // última palabra quitada, para poder deshacer

function avisoVocabulario(texto, deshacer = false) {
  $("voc-aviso").hidden = !texto;
  $("voc-aviso").firstElementChild.textContent = texto;
  $("voc-deshacer").hidden = !deshacer;
}

function pintarVocabulario(aviso = "", deshacer = false) {
  const fichas = listar(), hoy = pendientes().length;
  avisoVocabulario(aviso, deshacer);
  $("voc-resumen").textContent = !fichas.length
    ? "Aún no guardaste palabras. Durante una canción, toca una palabra y pulsa «Guardar palabra»."
    : `Tienes ${plural(fichas.length, "palabra guardada", "palabras guardadas")}. ${hoy ? `Hoy te toca repasar ${hoy}.` : "Hoy no te toca repasar ninguna."}`;
  $("voc-repasar").hidden = !fichas.length;
  $("voc-repasar").textContent = hoy ? `Repasar ${plural(hoy, "palabra", "palabras")}` : "Repasar todas igualmente";
  $("voc-lista").replaceChildren(...fichas.map((f) => {
    const li = crear("li"), datos = crear("div"), b = crear("b", "", f.palabra);
    b.lang = "en";
    datos.append(b, crear("span", "", f.traduccion || "Sin traducción"));
    if (f.cancion) datos.append(crear("small", "", `De ${f.cancion}`));
    const oir = crear("button", "boton-texto", "Escuchar"), quitar = crear("button", "boton-texto", "Quitar");
    oir.type = quitar.type = "button";
    oir.setAttribute("aria-label", `Escuchar ${f.palabra}`);
    quitar.setAttribute("aria-label", `Quitar ${f.palabra}`);
    oir.addEventListener("click", () => pronunciar(f.palabra, f.audio, avisoVocabulario));
    quitar.addEventListener("click", () => {
      quitada = quitarPalabra(f.palabra);
      pintarVocabulario(`Quitaste «${f.palabra}».`, true);
      $("voc-deshacer").focus();
    });
    li.append(datos, oir, quitar);
    return li;
  }));

  const partidas = historial(), p = progreso();
  $("his-resumen").textContent = partidas.length
    ? `${plural(p.partidas, "partida", "partidas")}, ${plural(p.aciertos, "palabra acertada", "palabras acertadas")} y ${p.porcentaje} % de aciertos en total.`
    : "Cuando termines una canción, tu resultado aparecerá aquí.";
  $("his-lista").replaceChildren(...partidas.slice(0, 20).map((x) => {
    const li = crear("li"), fecha = new Date(x.fecha).toLocaleDateString("es", { day: "numeric", month: "short" });
    li.append(crear("b", "", x.cancion || "Canción"),
      crear("span", "", `${x.porcentaje} %, ${x.puntos} puntos`),
      crear("span", "", `${NOMBRE_MODO[x.modo] ?? ""} ${NIVELES[x.nivel]?.nombre ?? ""}, ${fecha}`));
    return li;
  }));
}
$("voc-deshacer").addEventListener("click", () => {
  if (quitada) devolverPalabra(quitada);
  quitada = null;
  pintarVocabulario("Palabra recuperada.");
});

// ---------- Tarjetas de repaso ----------
let repaso = null; // { cola, total, falladas }

$("voc-repasar").addEventListener("click", () => {
  const hoy = pendientes();
  const cola = hoy.length ? hoy : listar();
  repaso = { cola, total: cola.length, falladas: new Set() };
  ir("repaso");
  pintarTarjeta();
});

function pintarTarjeta() {
  callar();
  const f = repaso.cola[0];
  if (!f) {
    ir("vocabulario");
    return pintarVocabulario(`¡Repaso terminado! Recordaste a la primera ${repaso.total - repaso.falladas.size} de ${repaso.total}.`);
  }
  $("rep-avance").textContent = `Quedan ${plural(repaso.cola.length, "tarjeta", "tarjetas")}`;
  $("rep-palabra").textContent = f.palabra;
  $("rep-traduccion").textContent = f.traduccion || "Sin traducción guardada";
  $("rep-definicion").textContent = f.definicion && (f.clase ? `(${f.clase}) ${f.definicion}` : f.definicion);
  $("rep-ejemplo").textContent = f.ejemplo && `“${f.ejemplo}”`;
  $("rep-respuesta").hidden = $("rep-botones").hidden = true;
  $("rep-mostrar").hidden = false;
  $("rep-palabra").focus({ preventScroll: true });
}
$("rep-oir").addEventListener("click", () => {
  const f = repaso?.cola[0];
  if (f) pronunciar(f.palabra, f.audio, (t) => { $("rep-avance").textContent = t; });
});
$("rep-mostrar").addEventListener("click", () => {
  $("rep-respuesta").hidden = $("rep-botones").hidden = false;
  $("rep-mostrar").hidden = true;
  $("rep-si").focus({ preventScroll: true });
});
function calificar(sabida) {
  const f = repaso.cola.shift();
  if (!sabida) { // vuelve a salir al final de este mismo repaso
    repaso.falladas.add(f.palabra);
    repaso.cola.push(f);
  }
  registrarRepaso(f.palabra, sabida);
  pintarTarjeta();
}
$("rep-si").addEventListener("click", () => calificar(true));
$("rep-no").addEventListener("click", () => calificar(false));
