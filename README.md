# Tarareo

Aprende inglés completando la letra de tus canciones, con el video de YouTube al lado.

**Abrir la app:** https://pedromabalso14.github.io/tarareo/

## Cómo se juega

1. Pega un enlace de YouTube.
2. Elige la letra. La recomendada dura lo mismo que tu video.
3. Elige modo y nivel, y empieza.
4. Al final verás tu puntaje, tus aciertos y las palabras para repasar.

Si la línea termina y no has respondido, el video te espera. También puedes repetir la línea, volver 5 segundos, saltar la palabra o bajar la velocidad.

| Modo | Qué haces |
|---|---|
| Selección | Eliges entre 4 palabras. En el computador sirven las teclas 1 a 4. |
| Chill | No adivinas nada: escuchas y lees toda la letra. |
| Escritura | Escribes la palabra. Tienes dos intentos y una pista. |

| Nivel | Palabras ocultas |
|---|---|
| Principiante | 10 %, cortas y comunes |
| Intermedio | 25 % |
| Avanzado | 45 %, con palabras menos comunes |
| Experto | Todas |

## Significado de las palabras

Toca una palabra visible o ya respondida. El video se detiene y ves su traducción, definición en inglés, ejemplo y pronunciación.

Usa traducciones propias para las palabras más comunes, y [MyMemory](https://mymemory.translated.net) y [dictionaryapi.dev](https://dictionaryapi.dev) para el resto. Son servicios gratuitos con límite de uso, así que a veces puede faltar algún dato.

## Mi vocabulario

Pulsa «Guardar palabra» al ver un significado, o guarda las que fallaste al terminar. En «Mi vocabulario» están tus palabras, las tarjetas de repaso y tus partidas.

Cada palabra que recuerdas vuelve a salir más tarde: al día siguiente, a los 3, 7, 14 y 30 días. Si la olvidas, empieza de nuevo.

Todo se guarda solo en el navegador que usas. No pasa de un dispositivo a otro y se pierde si borras los datos del navegador.

## Si algo falla

- **El video empieza con otra cosa (una charla, una escena):** Tarareo suele detectarlo y te pide sincronizar. Pulsa «¡Empieza ahora!» cuando canten la primera línea, o toca cualquier otra línea justo cuando la canten.
- **La letra no coincide con la voz:** abre «¿La letra no coincide? Ajústala». El ajuste se guarda en tu navegador para ese video.
- **¿Por qué no usa los subtítulos de YouTube?** YouTube los muestra en el video, pero no deja que otras páginas lean su texto ni sus tiempos. Los tiempos vienen de LRCLIB.
- **No aparece la letra:** busca con otro nombre o pega tu propio archivo LRC.
- **El video no se puede ver:** algunos no permiten abrirse fuera de YouTube. Prueba con otro enlace.

## Probarla en tu computador

Necesitas [Python](https://www.python.org/). Desde esta carpeta:

```
python -m http.server 8000
```

Abre http://localhost:8000. No abras `index.html` con doble clic, porque el navegador bloquea parte de la app.

Pruebas automáticas (necesitan [Node.js](https://nodejs.org/)):

```
node --test pruebas/pruebas.mjs
```

## Cómo está hecha

HTML, CSS y JavaScript, sin frameworks, servidor propio ni claves.

| Archivo | Para qué sirve |
|---|---|
| `js/app.js` | Pantallas y botones |
| `js/motor.js` | Reglas del juego, pausas y puntaje |
| `js/letras.js` | Título del video y búsqueda de letras |
| `js/lrc.js` | Lectura de letras con tiempos |
| `js/ejercicio.js` | Palabras ocultas y opciones |
| `js/diccionario.js` | Significado de las palabras |
| `js/traducciones.js` | Traducciones de las palabras más comunes |
| `js/vocabulario.js` | Palabras guardadas, repasos e historial |
| `js/reproductor.js` | Video de YouTube |
| `js/almacen.js` | Datos guardados en el navegador |

Las letras se consultan en [LRCLIB](https://lrclib.net) al jugar y no se guardan. La única letra de este repositorio es inventada y sirve para las pruebas.
