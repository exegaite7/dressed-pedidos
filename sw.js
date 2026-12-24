// =========================================================
// SW.JS — Para que la página abra sin internet
//
// Un "service worker" es un ayudante que se para entre la página e
// internet. Guarda una copia de los archivos y, si no hay señal, los
// entrega él. No guarda pedidos: eso lo hace datos.js.
// =========================================================
const CAJA = 'dressed-v29';
const ARCHIVOS = ['./', 'index.html', 'estilos.css', 'datos.js', 'clave.js', 'qr.js', 'pantallas.js', 'avisos.js', 'web.js', 'app.js', 'nube.js', 'firebase-config.js',
  'manifest.webmanifest', 'logo.png', 'icono-64.png', 'icono-180.png', 'icono-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CAJA).then(c => c.addAll(ARCHIVOS.map(a => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CAJA).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// Archivos propios: primero internet (para tener siempre lo último) y, si no
// responde en 3 segundos, la copia guardada.
async function primeroInternet(pedido) {
  const caja = await caches.open(CAJA);
  // 'no-cache' = preguntar siempre si hay algo nuevo. Sin esto, el navegador
  // puede mostrar hasta 10 minutos una versión vieja de la página.
  const red = fetch(pedido, { cache: 'no-cache' }).then(r => { if (r.ok) caja.put(pedido, r.clone()); return r; });
  const copia = await caja.match(pedido, { ignoreSearch: true });
  if (!copia) return red;
  const espera = new Promise(ok => setTimeout(() => ok(copia), 3000));
  return Promise.race([red.catch(() => copia), espera]);
}

// Letra y Firebase: no cambian nunca, así que primero la copia
async function primeroCopia(pedido) {
  const caja = await caches.open(CAJA);
  const copia = await caja.match(pedido);
  if (copia) return copia;
  const r = await fetch(pedido);
  if (r.ok) caja.put(pedido, r.clone());
  return r;
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin === location.origin) e.respondWith(primeroInternet(e.request));
  else if (/^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname) || url.href.startsWith('https://www.gstatic.com/firebasejs/')) e.respondWith(primeroCopia(e.request));
});
