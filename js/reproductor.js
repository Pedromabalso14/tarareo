// Conexión con la YouTube IFrame Player API.

/** Obtiene el identificador de 11 caracteres de un enlace de YouTube, o null. */
export function idDeYouTube(entrada) {
  const texto = entrada.trim();
  const valido = (id) => (/^[\w-]{11}$/.test(id ?? "") ? id : null);
  if (valido(texto)) return texto;
  let url;
  try { url = new URL(/^https?:\/\//i.test(texto) ? texto : `https://${texto}`); } catch { return null; }
  const sitio = url.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  if (sitio === "youtu.be") return valido(url.pathname.split("/")[1]);
  if (sitio !== "youtube.com" && sitio !== "youtube-nocookie.com") return null;
  if (url.pathname === "/watch") return valido(url.searchParams.get("v"));
  const [, tipo, id] = url.pathname.split("/");
  return ["embed", "shorts", "live", "v"].includes(tipo) ? valido(id) : null;
}

let carga = null;
function cargarAPI() {
  if (window.YT?.Player) return Promise.resolve();
  carga ??= new Promise((listo, fallo) => {
    const script = document.createElement("script");
    const rendirse = () => {
      clearTimeout(reloj);
      script.remove();
      carga = null; // permite reintentar
      fallo(new Error("No se pudo cargar YouTube. Revisa tu conexión a internet o si un bloqueador lo impide."));
    };
    const reloj = setTimeout(rendirse, 15000);
    window.onYouTubeIframeAPIReady = () => { clearTimeout(reloj); listo(); };
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = rendirse;
    document.head.append(script);
  });
  return carga;
}

function mensajeError(codigo) {
  if ([101, 150, 153].includes(codigo)) return "Este video no está disponible o no permite verse fuera de YouTube. Pega otro enlace de la misma canción.";
  if (codigo === 100) return "Este video no existe o es privado. Pega otro enlace.";
  if (codigo === 2) return "El enlace del video no es válido. Pega otro enlace.";
  return "YouTube no pudo reproducir este video. Prueba con otro enlace.";
}

export class Reproductor {
  /** Crea el video dentro de "contenedor". alError recibe un mensaje en español. */
  static async crear(contenedor, videoId, { alListo, alError, alEstado }) {
    await cargarAPI();
    const r = new Reproductor();
    const hueco = document.createElement("div");
    contenedor.replaceChildren(hueco);
    r.yt = new window.YT.Player(hueco, {
      videoId, width: "100%", height: "100%",
      playerVars: { playsinline: 1, rel: 0, origin: location.origin },
      events: {
        onReady: () => { r.listo = true; alListo(r); },
        onError: (e) => alError(mensajeError(e.data)),
        onStateChange: () => alEstado(r.estado()),
      },
    });
    return r;
  }

  tiempo() { return this.listo ? this.yt.getCurrentTime() || 0 : 0; }
  duracion() { return this.listo ? this.yt.getDuration() || 0 : 0; }
  estado() {
    const e = this.listo ? this.yt.getPlayerState() : -1;
    if (e === 1 || e === 3) return "suena";
    if (e === 0) return "fin";
    if (e === 2) return "pausa";
    // YouTube a veces se queda en "no iniciado" aunque el video suene: se mira si el tiempo avanza.
    const t = this.tiempo(), ahora = performance.now();
    if (t !== this.ultimoTiempo) { this.ultimoTiempo = t; this.cambioEn = ahora; }
    if (t === 0) return "preparando";
    return ahora - this.cambioEn < 700 ? "suena" : "pausa";
  }
  reproducir() { if (this.listo) this.yt.playVideo(); }
  pausar() { if (this.listo) this.yt.pauseVideo(); }
  buscar(s) { if (this.listo) this.yt.seekTo(s, true); }
  velocidad(v) { if (this.listo) this.yt.setPlaybackRate(v); }
  destruir() { this.listo = false; try { this.yt.destroy(); } catch { /* ya no existía */ } }
}
