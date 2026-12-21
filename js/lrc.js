// Convierte un texto LRC en líneas con inicio y fin (en segundos).
const TIEMPO = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;

export function leerLRC(texto) {
  const porTiempo = new Map();
  const ajuste = /\[offset:\s*([+-]?\d+)\s*\]/i.exec(texto);
  const correccion = ajuste ? Number(ajuste[1]) / 1000 : 0;

  for (const fila of texto.replace(/^\uFEFF/, "").split(/\r?\n|\r/)) {
    const marcas = [...fila.matchAll(TIEMPO)];
    if (!marcas.length) continue;
    const letra = fila.replace(TIEMPO, "").replace(/<\d+:\d+(?:[.:]\d+)?>/g, "")
      .replace(/\s+/g, " ").trim();
    for (const [, min, seg, dec] of marcas) {
      const t = Math.max(0, Number(min) * 60 + Number(seg) + Number(`0.${dec || 0}`) - correccion);
      const previa = porTiempo.get(t);
      porTiempo.set(t, previa && letra ? `${previa} ${letra}` : previa || letra);
    }
  }

  const todas = [...porTiempo].sort((a, b) => a[0] - b[0]);
  const lineas = [];
  todas.forEach(([t, letra], i) => {
    if (!/[\p{L}\p{N}]/u.test(letra)) return; // las vacías solo marcan un final
    // Si después hay un solo instrumental, no esperamos hasta que termine.
    const maximo = t + Math.max(8, 4 + letra.split(" ").length * 1.2);
    const siguiente = todas[i + 1]?.[0] ?? Infinity;
    lineas.push({ t, fin: Math.min(siguiente, maximo), texto: letra });
  });
  return lineas;
}
