// =========================================================
// La página se mudó a https://dressed-pedidos.web.app
// Esta dirección vieja (GitHub) solo manda a la nueva, así siguen
// andando los QR impresos y los links que ya se repartieron.
// =========================================================
'use strict';
const NUEVA = 'https://dressed-pedidos.web.app';
// La página del cliente va a la del cliente; cualquier otra cosa, al inicio
const destino = NUEVA + (/\/tarjeta\.html$/.test(location.pathname) ? '/tarjeta.html' : '/') + location.search + location.hash;
document.getElementById('ir').href = destino;

// El tablero guardaba una copia en ESTE navegador. Si quedó algo sin subir a
// la nube, no lo mandamos a la nueva sin avisar: allá no estaría.
let libreta = null;
try { libreta = JSON.parse(localStorage.getItem('dressed-pedidos-v1')); } catch { /* sin libreta: nada que salvar */ }
const pendientes = Object.keys(libreta?.pendientes || {}).length;

if (!pendientes) location.replace(destino);
else {
  document.getElementById('pendientes').hidden = false;
  document.getElementById('enseguida').hidden = true;
  document.getElementById('cuantos').textContent = pendientes === 1 ? '1 cambio' : `${pendientes} cambios`;
  document.getElementById('copia').addEventListener('click', () => {
    const { pedidos, clientes, promos, proveedores } = libreta;
    const archivo = new Blob([JSON.stringify({ app: 'dressed-pedidos', pedidos, clientes, promos, proveedores }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(archivo);
    a.download = 'dressed-copia-mudanza.json';
    a.click();
  });
}

// Apaga el ayudante sin internet de la página vieja y borra sus copias:
// si no, podría seguir mostrando el tablero viejo.
navigator.serviceWorker?.getRegistrations().then(rs => rs.forEach(r => r.unregister())).catch(() => {});
caches?.keys().then(ks => ks.forEach(k => caches.delete(k))).catch(() => {});
