// Ejecutar con: node --test pruebas/pruebas.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { leerLRC } from "../js/lrc.js";
import { dividir, normalizar } from "../js/texto.js";
import { crearDistractores, crearEjercicio } from "../js/ejercicio.js";
import { idDeYouTube } from "../js/reproductor.js";
import { ordenarLetras, separarTitulo } from "../js/letras.js";
import { limpiarTraduccion, resumirDefinicion, variantes } from "../js/diccionario.js";
import { TRADUCCIONES } from "../js/traducciones.js";
import * as voc from "../js/vocabulario.js";
import { Motor } from "../js/motor.js";

const LRC = readFileSync(new URL("./cancion-inventada.lrc", import.meta.url), "utf8");
const lineas = leerLRC(LRC);

test("lee tiempos, finales vacíos, marcas repetidas y offset", () => {
  assert.equal(lineas.length, 8);
  assert.deepEqual([lineas[0].t, lineas[0].fin, lineas[3].fin], [2, 6, 18]);
  const r = leerLRC("[offset:500]\n[00:10.5][00:20.50]hi <00:11.0>there\r\nsin tiempo\n[01:02:25]bye");
  assert.deepEqual(r.map((l) => [l.t, l.texto]), [[10, "hi there"], [20, "hi there"], [61.75, "bye"]]);
  assert.equal(leerLRC("solo texto").length, 0);
});

test("separa y normaliza palabras", () => {
  const p = (s) => dividir(s).filter((x) => x.esPalabra).map((x) => x.texto);
  assert.deepEqual(p("Don’t stop singin' (oh-oh), 'baby'!"), ["Don’t", "stop", "singin'", "oh", "oh", "baby"]);
  assert.equal(dividir("(Hey) you!").map((x) => x.texto).join(""), "(Hey) you!");
  assert.equal(normalizar("DON’T!"), normalizar("don't"));
});

test("cantidad y reparto de huecos por nivel", () => {
  const larga = Array.from({ length: 10 }, (_, k) => lineas.map((l) => ({ ...l, t: l.t + 40 * k, fin: l.fin + 40 * k }))).flat();
  for (const [nivel, parte] of [["principiante", 0.1], ["intermedio", 0.25], ["avanzado", 0.45], ["experto", 1]]) {
    const e = crearEjercicio(larga, nivel);
    assert.equal(e.huecos.length, Math.round(e.totalPalabras * parte), nivel);
    for (let k = 0; k < 10; k++) assert.ok(e.huecos.some((h) => h.linea >= k * 8 && h.linea < k * 8 + 8), `${nivel} parte ${k}`);
    if (nivel === "principiante") assert.ok(e.huecos.every((h) => normalizar(h.palabra).length <= 5));
  }
});

test("4 opciones distintas con una sola correcta", () => {
  for (const h of crearEjercicio(lineas, "experto").huecos) {
    assert.equal(new Set(h.opciones.map(normalizar)).size, 4);
    assert.equal(h.opciones.filter((o) => normalizar(o) === normalizar(h.palabra)).length, 1);
  }
  const d = crearDistractores([]);
  for (const p of ["99", "0", "I", "supercalifragilisticexpialidocious", "ñandú"]) assert.equal(new Set(d(p)).size, 3);
  assert.ok(!d("their").includes("there"));
});

test("enlaces de YouTube", () => {
  const id = "aqz-KE-bpKQ";
  for (const u of [`https://www.youtube.com/watch?v=${id}&t=3s`, `youtu.be/${id}?si=x`, `https://m.youtube.com/watch?app=x&v=${id}`,
    `https://youtube.com/shorts/${id}`, `https://music.youtube.com/watch?v=${id}`, id]) assert.equal(idDeYouTube(u), id, u);
  for (const u of ["", "hola", "https://vimeo.com/1", "https://youtube.com/watch?v=corto", `https://malo.com/watch?v=${id}`]) assert.equal(idDeYouTube(u), null, u);
});

test("separa artista y canción del título del video", () => {
  const casos = [["Wham! - Last Christmas (Official Video)", "WhamVEVO", "Wham!", "Last Christmas"],
    ["Tarareo - Tarareo - Paper Boat (Official Music Video) [Remastered 2015]", "x", "Tarareo", "Paper Boat"],
    ["Paper Boat", "Tarareo - Topic", "Tarareo", "Paper Boat"],
    ["Ana – River (Live) [Official Music Video] ft. Leo", "x", "Ana", "River (Live)"],
    ["Ana - River (Lyrics) | Letra en español", "x", "Ana", "River"], ["Ana: River", "x", "Ana", "River"]];
  for (const [t, canal, artista, cancion] of casos) assert.deepEqual(separarTitulo(t, canal), { artista, cancion });
});

test("elige la letra que dura como el video y descarta la mal sincronizada", () => {
  const con = (duracion, mover, nombre) => ({ duracion, nombre, cancion: "Paper Boat", artista: "Tarareo",
    lineas: lineas.map((l) => ({ ...l, t: l.t + mover })) });
  const r = ordenarLetras([con(400, 0, "remix"), con(201, 9, "mala"), con(200, 0, "buena"), con(202, 0.3, "parecida"),
    { ...con(200, 0, "otra"), cancion: "Nada que ver", artista: "Nadie" }], 200, { artista: "Tarareo", cancion: "Paper Boat" });
  assert.ok(["buena", "parecida"].includes(r[0].nombre));
  assert.deepEqual(r.slice(2).map((l) => l.nombre), ["mala", "remix", "otra"]);
});

// Video simulado: el reloj avanza a mano.
function partida(nivel = "experto", desfase = 0, duracion = 60) {
  let reloj = 0, pos = 0, est = "suena", fin = null;
  const avisos = [];
  const reproductor = { tiempo: () => pos, estado: () => est, reproducir: () => { est = "suena"; },
    pausar: () => { if (est !== "fin") est = "pausa"; }, buscar: (s) => { pos = s; est = "suena"; } };
  const m = new Motor({ ejercicio: crearEjercicio(lineas, nivel), reproductor, desfase, ahora: () => reloj,
    alAvisar: (a) => avisos.push(a), alTerminar: (r) => { fin = r; } });
  const avanzar = (s) => { for (let i = 0; i < s * 10; i++) {
    reloj += 100; if (est === "suena") pos += 0.1; if (pos >= duracion) est = "fin"; m.tick(); } };
  return { m, avanzar, avisos, reproductor, mover: (s) => { pos = s; }, get fin() { return fin; } };
}
const responder = (m) => m.resolver(true, m.huecoActual().palabra);

test("pausa al final de la línea y continúa al responder todo", () => {
  const { m, avanzar, reproductor } = partida();
  avanzar(10);
  assert.equal(reproductor.estado(), "pausa");
  assert.equal(m.esperando, 0);
  assert.ok(Math.abs(reproductor.tiempo() - 6) < 0.15);
  while (m.huecoActual()) responder(m);
  avanzar(1);
  assert.equal(reproductor.estado(), "suena");
  assert.equal(m.activa, 1);
});

test("desfase, repetir, retroceder 5 s y saltar", () => {
  const { m, avanzar, reproductor } = partida("experto", 3);
  avanzar(20);
  assert.ok(Math.abs(reproductor.tiempo() - 9) < 0.15);
  m.repetirLinea();
  assert.equal(reproductor.tiempo(), 5);
  assert.equal(reproductor.estado(), "suena");
  avanzar(20);
  m.retroceder(5);
  assert.ok(Math.abs(reproductor.tiempo() - 4) < 0.15);
  avanzar(20);
  assert.equal(m.saltarPalabra().estado, "saltada");
  assert.equal(m.resumen().aciertos, 0);
});

test("la pista revela la primera letra y vale la mitad", () => {
  const { m, avanzar } = partida();
  avanzar(10);
  const h = m.huecoActual();
  assert.equal(m.pedirPista(), h.palabra[0].toLowerCase());
  responder(m);
  assert.equal(m.puntos, 50);
  assert.equal(m.resumen().pistas, 1);
});

test("modo Chill: sin huecos ni pausas, hasta el final del video", () => {
  const p = partida("chill", 0, 60);
  p.avanzar(55);
  assert.equal(p.m.huecos.length, 0);
  assert.equal(p.reproductor.estado(), "suena");
  assert.equal(p.fin, null);
  p.avanzar(6);
  assert.equal(p.fin.respondidos, 0);
});

test("mientras YouTube prepara el video la letra no avanza", () => {
  const { m, reproductor, mover } = partida();
  reproductor.estado = () => "preparando";
  mover(15);
  m.tick();
  assert.equal(m.activa, -1);
});

test("con un significado abierto el juego espera", () => {
  const { m, avanzar } = partida();
  avanzar(3);
  m.leyendo = true;
  const antes = m.activa;
  avanzar(8);
  assert.equal(m.activa, antes);
});

test("diccionario: formas, traducciones y respuestas dudosas", () => {
  assert.deepEqual(variantes("Singin’"), ["singin'", "singing"]);
  assert.deepEqual(variantes("heart's"), ["heart's", "heart"]);
  for (const [k, v] of TRADUCCIONES) assert.ok(k && v && !/[=;]/.test(v), `${k}=${v}`);
  for (const w of ["the", "i'm", "don't", "gonna", "left", "'cause"]) assert.ok(TRADUCCIONES.has(w), w);
  const r = (t, extra) => ({ responseStatus: 200, responseData: { translatedText: t }, matches: [{ translation: "Izquierda." }], ...extra });
  assert.equal(limpiarTraduccion(r("left"), "left"), "izquierda");
  assert.equal(limpiarTraduccion(r("x", { quotaFinished: true }), "left"), null);
  const d = resumirDefinicion([{ word: "know", meanings: [{ partOfSpeech: "noun", definitions: [{ definition: "a" }] },
    { partOfSpeech: "verb", definitions: [{ definition: "b" }, { definition: "c", example: "e" }] }] }]);
  assert.deepEqual([d.clase, d.definicion, d.ejemplo, d.audio], ["verbo", "b", "e", ""]);
  assert.equal(resumirDefinicion(null), null);
});

test("vocabulario: guardar, repasar por fechas, quitar y deshacer", () => {
  const datos = new Map();
  globalThis.localStorage = { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, v) };
  const dia = 864e5, t0 = 1e12;
  voc.guardarPalabra("Don’t", { traduccion: "no" }, "Paper Boat", t0);
  voc.guardarPalabra("river", { traduccion: "río" }, "", t0 + 1);
  voc.guardarPalabra("constructor", { traduccion: "constructor" }, "", t0 + 2);
  assert.ok(voc.estaGuardada("don't") && !voc.estaGuardada("toString"));
  assert.equal(voc.pendientes(t0 + 5).length, 3);
  let hoy = t0 + 10;
  for (const dias of [1, 3, 7, 14, 30, 30]) {
    voc.registrarRepaso("river", true, hoy);
    voc.registrarRepaso("river", true, hoy); // repaso extra: no cambia nada
    assert.equal(voc.pendientes(hoy + dias * dia - 1).length, 2, `antes de ${dias} días`);
    hoy += dias * dia;
    assert.equal(voc.pendientes(hoy).length, 3, `a los ${dias} días`);
  }
  voc.registrarRepaso("river", true, hoy);
  voc.registrarRepaso("river", false, hoy);
  assert.equal(voc.pendientes(hoy).length, 3);
  const ficha = voc.quitarPalabra("river");
  assert.ok(!voc.estaGuardada("river"));
  voc.devolverPalabra(ficha);
  assert.ok(voc.estaGuardada("river"));
  for (let i = 0; i < 105; i++) voc.anotarPartida({ aciertos: 3, respondidos: 4 });
  assert.deepEqual(voc.progreso(), { partidas: 100, aciertos: 300, porcentaje: 75 });
  delete globalThis.localStorage;
});

test("adelantar el video no evita las palabras pendientes", () => {
  const { m, avanzar, avisos, mover, reproductor } = partida();
  avanzar(3); mover(30); avanzar(0.2);
  assert.equal(m.activa, 0);
  assert.equal(avisos.length, 1);
  assert.ok(reproductor.tiempo() < 3);
});

test("partida completa y puntaje; también si el video es más corto", () => {
  for (const [nivel, duracion] of [["experto", 60], ["principiante", 60], ["experto", 24]]) {
    const p = partida(nivel, 0, duracion);
    for (let i = 0; i < 2000 && !p.fin; i++) { p.avanzar(0.5); if (p.m.huecoActual()) responder(p.m); }
    assert.ok(p.fin, `${nivel} ${duracion}`);
    assert.equal(p.fin.porcentaje, 100);
    if (duracion === 60) assert.equal(p.fin.aciertos, p.fin.total); else assert.ok(p.fin.respondidos < p.fin.total);
  }
});

test("detecta que el video tiene introducción aunque la letra diga durar lo mismo", () => {
  const con = (duracion, mover) => ({ duracion, cancion: "Paper Boat", artista: "Tarareo", lineas: lineas.map((l) => ({ ...l, t: l.t + mover })) });
  const info = { artista: "Tarareo", cancion: "Paper Boat" };
  // Tiempos del disco (200 s) subidos con la duración del video (260 s).
  const [mala] = ordenarLetras([con(260, 0), con(200, 0.2), con(201, 0)], 260, info);
  assert.ok(mala.coincide && mala.conIntro && Math.abs(mala.sobra - 60) <= 1);
  // Si además hay una hecha para el video, gana esa.
  const [buena] = ordenarLetras([con(260, 0), con(260, 59), con(200, 0.2)], 260, info);
  assert.ok(buena.lineas[0].t > 50 && !buena.conIntro);
  // Una diferencia pequeña al final (como en Last Christmas) no molesta.
  assert.ok(!ordenarLetras([con(278, 0), con(265, 0.3)], 278, info)[0].conIntro);
});

test("sincronizar tocando cualquier línea", () => {
  const { m, mover, reproductor } = partida();
  m.empezarSincronizacion(50);
  assert.equal(reproductor.tiempo(), 50);
  mover(71.2);
  m.marcarLinea(4);
  assert.equal(m.desfase, 50);
  assert.equal(m.activa, 4);
});

test("sincronizar marcando la primera línea", () => {
  const { m, avanzar, reproductor } = partida();
  m.empezarSincronizacion();
  avanzar(12);
  assert.equal(reproductor.estado(), "suena");
  m.marcarLinea();
  assert.equal(m.desfase, 9.8);
  assert.ok(Math.abs(reproductor.tiempo() - 11.8) < 0.01);
});
