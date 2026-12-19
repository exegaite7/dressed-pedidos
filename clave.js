// =========================================================
// CLAVE.JS — Convierte un nombre en la "llave" de su tarjeta
//
// La usan el tablero (al publicar) y la página del cliente (al buscar).
// Está en un solo archivo para que las dos den siempre lo mismo.
//   "Lucas Pérez", "lucas perez" y "PEREZ LUCAS" → "lucas-perez"
// Lo que va entre paréntesis no cuenta: "Juan Gómez (primo)" → "gomez-juan".
// "De Luca" y "Deluca" dan lo mismo: lo que se escribe junto o separado se une.
// Con una sola palabra devuelve '': pedimos nombre Y apellido, así no
// alcanza con probar nombres sueltos.
// =========================================================
'use strict';

const SE_UNEN = ['de', 'del', 'la', 'las', 'los', 'di', 'da', 'do', 'dos', 'van', 'von', 'mc', 'mac'];
function palabrasDe(nombre) {
  const sueltas = String(nombre || '').replace(/\(.*?\)/g, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/['’´`.]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
  const juntas = [];
  let antes = '';
  for (const [i, p] of sueltas.entries()) {
    if (SE_UNEN.includes(p) && i < sueltas.length - 1) antes += p;
    else { juntas.push(antes + p); antes = ''; }
  }
  return juntas;
}
function claveTarjeta(nombre) {
  const palabras = palabrasDe(nombre);
  return palabras.length < 2 ? '' : palabras.sort().join('-').slice(0, 120);
}
