// =========================================================
// WEB.JS — Anota acá las ventas de la tienda web
//
// nube.js va a buscarlas a la tienda (con tu sesión de Google) y este
// archivo las convierte en pedidos, igual que si los cargaras a mano.
// Cada venta se anota UNA sola vez: el pedido se llama "web-<venta>", y si
// ya existe (aunque lo hayas editado o borrado) no se anota de nuevo.
// Lo único que cambia después es la plata, si devolvés una venta en la tienda.
// =========================================================
'use strict';

const TIENDA_WEB = 'https://dressed-tienda.dressed7.workers.dev'; // si cambia, cambiala también en el CSP de index.html
const ENVIOS_WEB = { mano: 'Entrega en mano', sucursal: 'Correo a sucursal', domicilio: 'Correo a domicilio' };

// Los últimos 10 números: "+54 9 3548 12-3456" y "3548123456" son el mismo celular
const numeroCorto = t => { const n = String(t ?? '').replace(/\D/g, ''); return n.length >= 10 ? n.slice(-10) : ''; };

// Primero por celular y después por nombre exacto, que es como la app reconoce a un cliente
function clienteDeVenta(comprador) {
  const cel = numeroCorto(comprador.celular);
  return (cel && clientes().find(c => numeroCorto(c.contacto) === cel)) || clienteExacto(comprador.nombre) || clientePorApodo(comprador.nombre);
}

function fechaDe(iso) { // el día en Argentina, no en Londres
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? hoy() : new Date(d.getTime() - 3 * 3600000).toISOString().slice(0, 10);
}

/** Devuelve cuántas ventas nuevas anotó. */
function anotarVentas(ventas) {
  // De la más vieja a la más nueva, para que los números queden en orden
  const nuevas = ventas.filter(v => /^[0-9a-f-]{36}$/.test(v?.id) && v.comprador?.nombre && Array.isArray(v.items) && !datos.pedidos[`web-${v.id}`])
    .sort((a, b) => String(a.creado).localeCompare(String(b.creado)));
  for (const v of nuevas) {
    const nombre = String(v.comprador.nombre).trim().replace(/\s+/g, ' ');
    const contacto = String(v.comprador.celular ?? '');
    const cambios = [];
    let c = clienteDeVenta({ nombre, celular: contacto });
    const otroCelular = c && numeroCorto(c.contacto) && numeroCorto(contacto) && numeroCorto(c.contacto) !== numeroCorto(contacto);
    if (!c) {
      c = limpiarCliente({ id: `web-${v.id}`, nombre, contacto, tarjeta: true });
      cambios.push(['clientes', c]);
    } else if (!c.contacto || !c.tarjeta) cambios.push(['clientes', { ...c, contacto: c.contacto || contacto, tarjeta: true }]);

    const prendas = v.items.reduce((a, i) => a + entero(i.cantidad), 0);
    const direccion = [v.comprador.calle, v.comprador.localidad, v.comprador.provincia, v.cp && `CP ${v.cp}`].filter(Boolean).join(', ');
    const fechaVenta = fechaDe(v.creado);
    cambios.push(['pedidos', {
      id: `web-${v.id}`, num: proximoNumero(), clienteId: c.id, contacto,
      nombre: simple(c.nombre) === simple(nombre) ? '' : nombre, // compró con otro nombre: lo dejamos a la vista
      producto: v.items.map(i => `${entero(i.cantidad)} ${i.nombre}`).join('\n'),
      talle: v.items.map(i => i.talle).filter(Boolean).join('\n'),
      prendas, suma: prendas, tarjeta: true, estado: 'Pendiente', metodo: 'Por la web', fecha: fechaVenta, total: v.total,
      pagos: [{ id: `web-${v.id}`, fecha: fechaVenta, monto: v.total, metodo: 'Por la web' }],
      recordatorio: [v.revisar && `REVISAR: ${v.revisar}`, otroCelular && 'REVISAR: el celular no es el de la ficha, fijate que sea la misma persona',
        `Venta web ${v.numero}`, direccion ? `${ENVIOS_WEB[v.modo]}: ${direccion}` : ENVIOS_WEB[v.modo], v.envio > 0 && `Incluye ${plata(v.envio)} de envío`].filter(Boolean).join('\n'),
    }]);
    if (!guardar(cambios)) break; // sin lugar en el dispositivo: se reintenta después
  }
  return nuevas.length;
}

/**
 * Descuenta lo que devolviste en la tienda. Devuelve cuántos pedidos cambió.
 * Bajan el total Y el pago: si bajara solo el pago, al cliente le figuraría una deuda.
 */
function anotarDevoluciones(devoluciones) {
  const cambios = [];
  for (const d of devoluciones) {
    const p = datos.pedidos[`web-${d?.id}`];
    if (!p || p.borrado || !(d.devuelto > p.devueltoWeb) || !(d.devuelto <= d.total)) continue;
    // Restamos solo lo nuevo, así se respeta lo que hayas corregido a mano. Se redondea
    // lo que QUEDA de la venta, igual que al anotarla: si no, los centavos dejarían $1 suelto.
    const baja = entero(d.total - p.devueltoWeb) - entero(d.total - d.devuelto);
    const nota = `Devolviste ${plata(d.devuelto)} de ${plata(d.total)} por la web`;
    const anterior = /Devolviste \$[\d.]+ de \$[\d.]+ por la web/;
    const tarjeta = d.devuelto === d.total && puntosDelPedido(p) ? `REVISAR: esta compra devuelta sigue sumando ${p.suma} en su tarjeta` : '';
    const resto = anterior.test(p.recordatorio) ? p.recordatorio.replace(anterior, () => nota) : [nota, p.recordatorio].filter(Boolean).join('\n');
    cambios.push(['pedidos', {
      ...p, devueltoWeb: d.devuelto, total: Math.max(0, p.total - baja),
      pagos: p.pagos.map(x => (x.id === p.id ? { ...x, monto: Math.max(0, x.monto - baja) } : x)),
      recordatorio: [tarjeta, resto].filter(Boolean).join('\n'),
    }]);
  }
  if (cambios.length) guardar(cambios);
  return cambios.length;
}
