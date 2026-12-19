// =========================================================
// CLAVE.JS — Convierte un nombre en la "llave" de su tarjeta
//
// La usan el tablero (al publicar) y la página del cliente (al buscar).
// Está en un solo archivo para que las dos den siempre lo mismo.
//   "Lucas Pérez", "lucas perez" y "PEREZ LUCAS" → "lucas-perez"
// Lo que va entre paréntesis no cuenta: "Juan Gómez (primo)" → "gomez-juan".
// Con una sola palabra devuelve '': pedimos nombre Y apellido, así no
// alcanza con probar nombres sueltos.
// =========================================================
'use strict';

function claveTarjeta(nombre) {
  const palabras = String(nombre || '').replace(/\(.*?\)/g, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/['’´`.]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
  return palabras.length < 2 ? '' : palabras.sort().join('-').slice(0, 120);
}
