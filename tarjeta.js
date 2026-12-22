// =========================================================
// TARJETA.JS — Lo que ve el cliente al escanear el QR
//
// Escribe su nombre y apellido y le pedimos a Firebase ESA tarjeta. Las
// reglas de Firebase no dejan ver la lista de clientes ni cambiar nada.
// =========================================================
'use strict';

const PROYECTO = 'dressed-pedidos';
const zona = document.getElementById('tarjeta');
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const RAYO = 'M2 14 30 0 26 58 46 49 28 166 26 85 0 97Z';

// Crea un elemento. El texto entra como texto, nunca como código.
function el(tipo, clase = '', contenido = '', hijos = []) {
  const e = document.createElement(tipo);
  if (clase) e.className = clase;
  if (contenido) e.textContent = contenido;
  e.append(...hijos);
  return e;
}

function logo() {
  const i = el('img', 'logo');
  Object.assign(i, { src: 'logo.png', width: 373, height: 148, alt: 'Dressed' });
  return i;
}

function rayo(lleno) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', `rayo ${lleno ? 'lleno' : ''}`);
  svg.setAttribute('viewBox', '-3 -3 52 172');
  svg.setAttribute('aria-hidden', 'true');
  const t = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  t.setAttribute('d', RAYO);
  svg.append(t);
  return svg;
}

const campo = document.getElementById('nombre');
const boton = document.getElementById('buscar');
const error = t => { document.getElementById('error').textContent = t; };
let actual = ''; // a quién estamos mostrando

// Qué decir de cada premio, según las compras y si ya lo usó
function estadoPremio(puntos, meta, usado) {
  if (usado) return ['Ya lo usaste', 'usado'];
  if (puntos >= meta) return ['Listo para usar', 'listo'];
  return [`${meta - puntos === 1 ? 'Te falta' : 'Te faltan'} ${plural(meta - puntos, 'compra', 'compras')}`, ''];
}

function dibujar({ puntos, uso10, usoRemera, meta10, metaRemera, tarjetaN, previo10, previoRemera }) {
  const fila = el('div', 'rayos grandes', '', Array.from({ length: metaRemera }, (_, i) => {
    const premio = i + 1 === meta10 ? '10%' : i + 1 === metaRemera ? 'Remera' : '';
    return el('span', 'sello', '', [rayo(i < puntos), el('small', '', premio)]);
  }));
  fila.setAttribute('role', 'img');
  fila.setAttribute('aria-label', `${Math.min(puntos, metaRemera)} de ${metaRemera} compras`);

  const renglones = [['10% de descuento', meta10, uso10], ['Remera gratis', metaRemera, usoRemera]].map(([premio, meta, usado]) => {
    const [texto, clase] = estadoPremio(puntos, meta, usado);
    return el('li', '', '', [el('span', '', premio), el('span', clase, texto)]);
  });
  // Lo que le quedó de la tarjeta anterior también es suyo
  for (const [premio, hay] of [['10% de tu tarjeta anterior', previo10], ['Remera de tu tarjeta anterior', previoRemera]]) {
    if (hay) renglones.push(el('li', '', '', [el('span', '', premio), el('span', 'listo', 'Listo para usar')]));
  }
  const hayPremio = (puntos >= meta10 && !uso10) || (puntos >= metaRemera && !usoRemera) || previo10 > 0 || previoRemera > 0;
  const otro = el('button', 'boton', 'Consultar otro nombre');
  otro.addEventListener('click', () => { mostrar(false); campo.value = ''; campo.focus(); });

  zona.replaceChildren(
    el('h1', '', 'Tu tarjeta de fidelidad'),
    // Desde la segunda, para que vea que es cliente de hace rato
    ...(tarjetaN > 1 ? [el('p', 'numero-tarjeta', `Tarjeta N.º ${tarjetaN}`)] : []),
    el('div', 'tarjeta', '', [logo(), fila, el('p', 'tarjeta-pie', '', [el('span', '', actual), el('strong', '', plural(puntos, 'compra', 'compras'))])]),
    el('ul', 'premios', '', renglones),
    el('p', 'bajada', hayPremio ? 'Tenés un premio: avisanos en tu próxima compra.' : 'Seguí sumando compras para tu próximo premio.'),
    otro,
  );
}

function mostrar(tarjeta) {
  zona.hidden = !tarjeta;
  document.getElementById('buscador').hidden = tarjeta;
  if (!tarjeta) actual = '';
}

// Primero lo que escribió, tal cual. Si no está, probamos parecidos:
//   "Juan Cruz Pérez" → "Juan Pérez"      "Santiago Pérez" → "Santi Pérez"
async function pedir(nombre) {
  const p = palabrasDe(nombre);
  const formas = [p];
  if (p.length > 2) formas.push([p[0], p[p.length - 1]]);
  if (p.length > 3) formas.push([p[0], p[p.length - 2]]); // dos apellidos
  for (const forma of formas) {
    const exacta = await pedirUna(forma.join(' '));
    if (exacta) return exacta;
  }
  // Puede haber puesto primero el apellido, así que miramos todas las palabras
  const parecidas = new Map();
  for (const forma of formas) forma.forEach((palabra, i) => {
    for (const otro of nombresParecidos(palabra)) {
      const x = forma.map((y, j) => (j === i ? otro : y)).join(' ');
      parecidas.set(claveTarjeta(x), x);
    }
  });
  const halladas = (await Promise.all([...parecidas.values()].slice(0, 60).map(pedirUna))).filter(Boolean);
  // Si aparecen dos distintas no sabemos cuál es: mejor ninguna que la de otro
  return new Set(halladas.map(t => JSON.stringify(t))).size === 1 ? halladas[0] : null;
}

// Devuelve los datos de la tarjeta, o null si no existe
async function pedirUna(nombre) {
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${PROYECTO}/databases/(default)/documents/tarjetas/${claveTarjeta(nombre)}`, { cache: 'no-store' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Firebase respondió ${r.status}`);
  const c = (await r.json()).fields || {};
  const numero = (dato, siFalta) => Number(c[dato]?.integerValue ?? siFalta);
  return {
    puntos: numero('puntos', 0),
    uso10: !!c.uso10?.booleanValue,
    usoRemera: !!c.usoRemera?.booleanValue,
    meta10: numero('meta10', 4),
    metaRemera: Math.min(20, numero('metaRemera', 8)),
    tarjetaN: Math.max(1, numero('numero', 1)), // cuántas tarjetas lleva, contando esta
    previo10: numero('previo10', 0),         // premios que le quedaron de tarjetas anteriores
    previoRemera: numero('previoRemera', 0),
  };
}

document.getElementById('form').addEventListener('submit', async e => {
  e.preventDefault();
  const nombre = campo.value.trim().replace(/\s+/g, ' ');
  error('');
  if (!claveTarjeta(nombre)) { error('Escribí tu nombre y tu apellido.'); return campo.focus(); }
  boton.disabled = true;
  boton.textContent = 'Buscando…';
  try {
    const t = await pedir(nombre);
    if (!t) { error('No encontramos una tarjeta con ese nombre. Revisá que tu nombre y apellido estén completos y bien escritos. Si sigue sin aparecer, escribinos.'); return campo.focus(); }
    actual = nombre;
    dibujar(t);
    mostrar(true);
    scrollTo(0, 0);
  } catch (falla) {
    console.error(falla);
    error('No pudimos buscar tu tarjeta. Fijate si tenés internet y probá de nuevo.');
  } finally {
    boton.disabled = false;
    boton.textContent = 'Ver mi tarjeta';
  }
});
campo.addEventListener('input', () => error(''));

// Si vuelve a la pestaña más tarde, que vea el número de ahora
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !actual) return;
  try { const t = await pedir(actual); if (t && actual) dibujar(t); } catch { /* sin internet: queda lo que estaba */ }
});
