// Reglas del juego: qué línea suena, cuándo pausar y cómo se puntúa.
// No toca la página, por eso se puede probar sin video.
//
// "reproductor" debe tener: tiempo(), estado() -> "suena" | "pausa" | "fin" | "preparando",
// reproducir(), pausar(), buscar(segundos).

const MARGEN_FINAL = 0.05; // pausar justo al terminar la línea, sin cortar la última palabra
const TOLERANCIA = 1.5;    // si se pasó más que esto, se vuelve a la línea

export class Motor {
  constructor({ ejercicio, reproductor, desfase = 0, alCambiar = () => {}, alAvisar = () => {},
    alTerminar = () => {}, ahora = () => Date.now() }) {
    Object.assign(this, { ejercicio, reproductor, desfase, alCambiar, alAvisar, alTerminar, ahora });
    this.lineas = ejercicio.lineas;
    this.huecos = ejercicio.huecos;
    this.pendientes = this.lineas.map(() => []);
    for (const h of this.huecos) this.pendientes[h.linea].push(h);
    this.activa = -1;      // línea resaltada
    this.esperando = -1;   // línea que terminó sin respuesta
    this.sincronizando = false;
    this.leyendo = false;  // hay un significado abierto
    this.terminado = false;
    this.salto = null;     // salto del video en curso
    this.continuarEn = null;
    this.puntos = 0;
    this.racha = 0;
  }

  tiempo() { return this.reproductor.tiempo() - this.desfase; }

  huecoActual() { return this.pendientes[this.activa]?.[0] ?? null; }

  resumen() {
    const respondidos = this.huecos.filter((h) => h.estado !== "pendiente");
    const aciertos = respondidos.filter((h) => h.estado === "bien").length;
    return { puntos: this.puntos, aciertos, respondidos: respondidos.length, total: this.huecos.length,
      pistas: respondidos.filter((h) => h.pista).length,
      porcentaje: respondidos.length ? Math.round(100 * aciertos / respondidos.length) : 0,
      falladas: respondidos.filter((h) => h.estado !== "bien") };
  }

  /** Se llama varias veces por segundo. */
  tick() {
    if (this.terminado || this.sincronizando || this.leyendo) return;
    const rep = this.reproductor;
    if (rep.estado() === "preparando") return;

    if (this.continuarEn !== null) { // breve espera para leer la corrección
      if (this.ahora() < this.continuarEn) return;
      this.continuarEn = null;
      this.esperando = -1;
      if (rep.estado() !== "fin") rep.reproducir();
    }
    if (this.salto) { // el video tarda un poco en llegar al punto pedido
      const llego = Math.abs(rep.tiempo() - this.salto.destino) < 0.6 && this.ahora() - this.salto.desde > 250;
      if (!llego && this.ahora() - this.salto.desde < 2500) return;
      this.salto = null;
    }

    const t = this.tiempo();
    const fin = rep.estado() === "fin";
    const p = this.lineas.findIndex((l, i) =>
      this.pendientes[i].length && (l.fin - MARGEN_FINAL <= t || (fin && l.t <= t)));

    if (p >= 0) {
      if (rep.estado() === "suena") {
        if (t > this.lineas[p].fin + TOLERANCIA) {
          this.alAvisar("Volvimos a una línea que aún tiene palabras sin responder.");
          this.irALinea(p);
          return;
        }
        rep.pausar();
      }
      this.#mover(p, p);
      return;
    }
    if (fin || (this.huecos.length && !this.pendientes.some((x) => x.length) && t > this.lineas.at(-1).fin + 0.5)) {
      this.terminar();
      return;
    }
    let actual = -1;
    this.lineas.forEach((l, i) => { if (l.t <= t) actual = i; });
    this.#mover(actual, -1);
  }

  #mover(activa, esperando) {
    if (activa === this.activa && esperando === this.esperando) return;
    this.activa = activa;
    this.esperando = esperando;
    this.alCambiar();
  }

  /** acierto: true/false. texto: lo que respondió la persona (null si saltó). Con pista vale la mitad. */
  resolver(acierto, texto) {
    const h = this.huecoActual();
    if (!h || this.terminado) return null;
    this.pendientes[this.activa].shift();
    h.respuesta = texto;
    h.estado = acierto ? "bien" : texto === null ? "saltada" : "mal";
    this.racha = acierto ? this.racha + 1 : 0;
    if (acierto) this.puntos += (h.pista ? 50 : 100) + Math.min(this.racha - 1, 5) * 10;
    if (this.esperando === this.activa && !this.pendientes[this.activa].length) {
      this.continuarEn = this.ahora() + (acierto ? 500 : 1500);
    }
    this.alCambiar();
    return h;
  }

  /** Revela la primera letra del hueco actual. */
  pedirPista() {
    const h = this.huecoActual();
    if (!h || this.terminado) return null;
    h.pista = [...h.palabra][0].toLowerCase();
    this.alCambiar();
    return h.pista;
  }

  saltarPalabra() { return this.resolver(false, null); }

  /** Lleva el video a un segundo concreto y sigue reproduciendo. */
  irA(segundoVideo) {
    const destino = Math.max(0, segundoVideo);
    this.continuarEn = null;
    this.esperando = -1;
    this.salto = { destino, desde: this.ahora() };
    this.reproductor.buscar(destino);
    this.reproductor.reproducir();
  }

  irALinea(i) {
    this.irA(this.lineas[i].t + this.desfase);
    this.activa = i;
    this.alCambiar();
  }

  repetirLinea() { this.irALinea(Math.max(0, this.activa)); }

  retroceder(segundos = 5) { this.irA(this.reproductor.tiempo() - segundos); this.alCambiar(); }

  alternarPausa() {
    if (this.reproductor.estado() === "suena") this.reproductor.pausar();
    else if (this.esperando >= 0) this.alAvisar("Responde o salta la palabra para continuar.");
    else this.reproductor.reproducir();
  }

  cambiarDesfase(nuevo) {
    this.desfase = Math.round(nuevo * 10) / 10;
    // Si estaba detenido, repite la línea para comprobar el cambio al oído.
    if (this.esperando >= 0) this.irALinea(this.esperando);
  }

  empezarSincronizacion(desde = 0) {
    this.sincronizando = true;
    this.continuarEn = null;
    this.salto = null;
    this.esperando = -1;
    this.reproductor.buscar(Math.max(0, desde));
    this.reproductor.reproducir();
  }

  /** La persona avisa que justo ahora empieza a cantarse esa línea (0,2 s es lo que tarda en pulsar). */
  marcarLinea(i = 0) {
    this.sincronizando = false;
    this.cambiarDesfase(this.reproductor.tiempo() - this.lineas[i].t - 0.2);
    this.irALinea(i);
  }

  cancelarSincronizacion() { this.sincronizando = false; }

  terminar() {
    if (this.terminado) return;
    this.terminado = true;
    this.reproductor.pausar();
    this.alTerminar(this.resumen());
  }
}
