// =========================================================
// DATOS.JS — Qué se guarda y cómo se hacen las cuentas
//
// Idea principal: los datos viven SIEMPRE en este dispositivo
// (localStorage, una "libreta" que tiene el navegador). Por eso la
// página anda sin internet. La nube (nube.js) es una copia que se
// pone al día cuando hay conexión.
//
// Este archivo no toca la pantalla: solo datos y cálculos.
// =========================================================
'use strict';

const CLAVE = 'dressed-pedidos-v1';
const ESTADOS = ['Pendiente', 'En proceso', 'Entregado'];
const METODOS = ['Transferencia', 'Efectivo', 'Mercado Pago', 'Mixto', 'Por la web'];
const META_DIEZ = 4;   // compras para el 10% de descuento
const META_REMERA = 8; // compras para la remera gratis
// Las "cajas" donde guardamos cosas. Si algún día sumás otra, se agrega acá
// y también en firestore.rules: si no, la nube la rechaza.
const TIPOS = ['pedidos', 'clientes', 'promos', 'proveedores'];
const PRODUCTOS = ['Remeras', 'Buzos', 'Jeans', 'Bermudas', 'Jogging', 'Camisas', 'Chombas', 'Accesorios'];

// ---------- Utilidades ----------
const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// No usamos toISOString(): da la hora de Londres, y en Argentina
// después de las 21 h te anotaría el pedido con fecha de mañana.
function hoy() {
  const d = new Date();
  const dos = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

const plata = n => '$' + Math.round(n || 0).toLocaleString('es-AR');

// "$80.000,50" → 80000 (los centavos se ignoran)
const aNumero = t => Number(String(t ?? '').split(',')[0].replace(/\D/g, '')) || 0;

function fechaCorta(iso) {
  if (!iso) return '';
  const [a, m, d] = iso.split('-').map(Number);
  const opciones = { day: 'numeric', month: 'short' };
  if (a !== new Date().getFullYear()) opciones.year = 'numeric';
  return new Date(a, m - 1, d).toLocaleDateString('es-AR', opciones);
}

// Para comparar nombres: "José Pérez " y "jose perez" tienen que ser iguales
const simple = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/\s+/g, ' ').trim();

// "2 buzos + 1 jean" → 3.  "Buzo + remera" → 2.  "4 jeans 2x1" → 4
function contarPrendas(descripcion) {
  // Cada renglón es una cosa aparte, igual que si pusieras "+"
  const limpio = simple(String(descripcion || '').replace(/\n+/g, ' + ')).replace(/\(.*?\)/g, ' ').replace(/\d+\s*x\s*\d+/g, ' ');
  let total = 0;
  limpio.split(/\+|,|\sy\s/).forEach(parte => {
    const numeros = parte.match(/\d+/g);
    if (numeros) total += numeros.reduce((a, n) => a + Number(n), 0);
    else if (/[a-z]/.test(parte)) total += 1;
  });
  return total;
}

// ---------- Limpieza ----------
// Todo lo que entra (archivo importado, nube, libreta) pasa por acá. Así un
// dato roto no puede romper la página.
const texto = (v, max = 300) => (v == null ? '' : String(v).slice(0, max));
const entero = v => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0);
const fecha = v => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');

function limpiarPedido(p) {
  return {
    id: texto(p.id, 80),
    num: Math.max(0, entero(p.num)),
    clienteId: texto(p.clienteId, 80),
    nombre: texto(p.nombre),               // cómo lo habías escrito en Notion
    producto: texto(p.producto, 1000),     // puede tener varios renglones
    talle: texto(p.talle, 1000),
    prendas: Math.max(0, entero(p.prendas)),
    // Lista vacía = sin promoción. Antes se guardaba una sola (promoId): la pasamos a lista.
    promoIds: [...new Set((Array.isArray(p.promoIds) ? p.promoIds : [p.promoId || (entero(p.promos) ? 'promo-2x1' : '')]).map(x => texto(x, 80)).filter(Boolean))].slice(0, 20),
    // Cuántas compras le suma a la tarjeta. La primera versión guardaba
    // "promos" en vez de "suma": si falta, la calculamos desde ahí.
    suma: p.suma == null ? Math.max(0, entero(p.prendas) - entero(p.promos)) : Math.max(0, entero(p.suma)),
    tarjeta: !!p.tarjeta,
    puntosEnBase: !!p.puntosEnBase,        // sus puntos ya venían sumados de Notion
    estado: ESTADOS.includes(p.estado) ? p.estado : 'Pendiente',
    total: Math.max(0, entero(p.total)),
    pagos: (Array.isArray(p.pagos) ? p.pagos : []).slice(0, 100).map(x => ({
      id: texto(x?.id, 80) || nuevoId(),
      fecha: fecha(x?.fecha),
      monto: Math.max(0, entero(x?.monto)),
      metodo: texto(x?.metodo, 40),
    })),
    // Cuánto de lo devuelto en la tienda web ya se descontó acá: evita restarlo dos veces
    devueltoWeb: Math.max(0, Number(p.devueltoWeb) || 0),
    metodo: texto(p.metodo, 40),
    contacto: texto(p.contacto),
    recordatorio: texto(p.recordatorio, 1000),
    fecha: fecha(p.fecha),
    actualizado: Math.max(0, entero(p.actualizado)),
    borrado: !!p.borrado,
  };
}

// Una tarjeta terminada. Si vino solo la fecha (versión anterior), damos los premios por usados.
function limpiarCompleta(t) {
  if (typeof t === 'string') return { fecha: fecha(t), uso10: true, usoRemera: true };
  return { fecha: fecha(t?.fecha), uso10: !!t?.uso10, usoRemera: !!t?.usoRemera };
}
// Lo que le quedó sin usar de tarjetas anteriores
const viejosSinUsar = c => ({ diez: c.completas.filter(t => !t.uso10).length, remera: c.completas.filter(t => !t.usoRemera).length });

function limpiarCliente(c) {
  return {
    id: texto(c.id, 80),
    nombre: texto(c.nombre) || 'Sin nombre',
    contacto: texto(c.contacto),
    notas: texto(c.notas, 1000),
    otrosNombres: texto(c.otrosNombres),   // separados por coma, para que se encuentre en la página del QR
    tarjeta: !!c.tarjeta,
    puntosBase: entero(c.puntosBase),      // los que traía de Notion + ajustes a mano
    uso10: !!c.uso10,
    usoRemera: !!c.usoRemera,
    aceptaAvisos: !!c.aceptaAvisos,        // nos dijo que sí a recibir WhatsApp
    // Las tarjetas que ya llenó: cuándo y si usó cada premio. Fecha '' = cargada a mano.
    completas: (Array.isArray(c.completas) ? c.completas : []).map(limpiarCompleta).slice(0, 50),
    // Qué avisos ya le mandaste, para no repetirlos
    avisos: (Array.isArray(c.avisos) ? c.avisos : []).map(a => ({ clave: texto(a?.clave, 80), fecha: fecha(a?.fecha) })).filter(a => a.clave).slice(-20),
    actualizado: Math.max(0, entero(c.actualizado)),
    borrado: !!c.borrado,
  };
}

// Una promoción dice cuánto suma: "cada 2 prendas suma 1 compra"
function limpiarPromo(x) {
  return {
    id: texto(x.id, 80),
    nombre: texto(x.nombre, 60) || 'Promoción',
    cada: Math.max(1, entero(x.cada)),
    suma: Math.max(0, entero(x.suma)),
    actualizado: Math.max(0, entero(x.actualizado)),
    borrado: !!x.borrado,
  };
}

function limpiarProveedor(v) {
  return {
    id: texto(v.id, 80),
    nombre: texto(v.nombre) || 'Sin nombre',
    localidad: texto(v.localidad),
    whatsapp: texto(v.whatsapp, 60),
    instagram: texto(v.instagram, 100),
    web: texto(v.web),
    otro: texto(v.otro),                   // dirección, mail, Facebook...
    productos: [...new Set((Array.isArray(v.productos) ? v.productos : []).map(x => texto(x, 40).trim()).filter(Boolean))].slice(0, 30),
    notas: texto(v.notas, 2000),
    actualizado: Math.max(0, entero(v.actualizado)),
    borrado: !!v.borrado,
  };
}
const LIMPIAR = { pedidos: limpiarPedido, clientes: limpiarCliente, promos: limpiarPromo, proveedores: limpiarProveedor };

// ---------- La libreta ----------
// pedidos y clientes se guardan como { id: registro } para encontrarlos al toque.
// pendientes: qué cambios todavía no llegaron a la nube.
const vacio = () => ({
  pedidos: {}, clientes: {}, proveedores: {}, pendientes: {}, dueno: '',
  promos: { 'promo-2x1': limpiarPromo({ id: 'promo-2x1', nombre: '2x1', cada: 2, suma: 1, actualizado: 1 }) },
});
let datos = leerLibreta();

function leerLibreta() {
  const d = vacio();
  try {
    const crudo = JSON.parse(localStorage.getItem(CLAVE));
    if (!crudo) return d;
    for (const tipo of TIPOS) {
      for (const r of Object.values(crudo[tipo] || {})) if (r?.id) d[tipo][r.id] = LIMPIAR[tipo](r);
    }
    d.pendientes = crudo.pendientes || {};
    d.dueno = texto(crudo.dueno, 200);
  } catch (e) { console.error('No se pudo leer la libreta', e); }
  return d;
}

function escribirLibreta() {
  try { localStorage.setItem(CLAVE, JSON.stringify(datos)); return true; }
  catch (e) {
    console.error(e);
    window.app?.aviso('No se pudo guardar en este dispositivo. Descargá una copia desde Ajustes.');
    return false;
  }
}

// Único camino para modificar algo. Recibe [['pedidos', registro], ...]
function guardar(cambios) {
  for (const [tipo, registro] of cambios) {
    const r = LIMPIAR[tipo](registro);
    // "actualizado" decide quién gana si hay dos versiones: la más nueva.
    // El +1 cubre el caso de un reloj atrasado.
    r.actualizado = Math.max(Date.now(), (datos[tipo][r.id]?.actualizado || 0) + 1);
    datos[tipo][r.id] = r;
    datos.pendientes[`${tipo}/${r.id}`] = true;
  }
  const ok = escribirLibreta();
  window.nube?.subir();
  return ok;
}

// Junta datos de afuera con los de acá. Gana siempre el más nuevo, por eso
// importar dos veces el mismo archivo no duplica ni pisa nada.
function fusionar(nuevos, vienenDeLaNube = false) {
  let cambiados = 0;
  for (const tipo of TIPOS) {
    for (const crudo of Object.values(nuevos[tipo] || {})) {
      if (!crudo?.id) continue;
      const r = LIMPIAR[tipo](crudo);
      const local = datos[tipo][r.id];
      const clave = `${tipo}/${r.id}`;
      if (!local || r.actualizado > local.actualizado) {
        datos[tipo][r.id] = r;
        cambiados++;
        if (vienenDeLaNube) delete datos.pendientes[clave];
        else datos.pendientes[clave] = true;
      } else if (vienenDeLaNube && r.actualizado === local.actualizado) {
        delete datos.pendientes[clave]; // la nube ya tiene esta versión
        // Misma versión, pero este dispositivo pudo guardarla con la página vieja,
        // que descartaba los campos que no conocía. La completa es la de la nube.
        if (JSON.stringify(local) !== JSON.stringify(r)) { datos[tipo][r.id] = r; cambiados++; }
      }
    }
  }
  escribirLibreta();
  if (!vienenDeLaNube) window.nube?.subir();
  return cambiados;
}

// ---------- Consultas y cuentas ----------
// Nada de esto se guarda: se calcula en el momento. Si guardáramos "cuánto
// debe", podría quedar distinto de los pagos. Calculándolo, nunca se contradice.
const pedidos = () => Object.values(datos.pedidos).filter(p => !p.borrado).sort((a, b) => b.num - a.num);
const clientes = () => Object.values(datos.clientes).filter(c => !c.borrado)
  .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
const cliente = id => (datos.clientes[id] && !datos.clientes[id].borrado ? datos.clientes[id] : null);

const pagado = p => p.pagos.reduce((a, x) => a + x.monto, 0);
const resta = p => Math.max(0, p.total - pagado(p));
const ultimoPago = p => p.pagos.map(x => x.fecha).sort().pop() || '';
const nombreDe = p => p.nombre || cliente(p.clienteId)?.nombre || 'Sin nombre';
const proximoNumero = () => pedidos().reduce((a, p) => Math.max(a, p.num), 0) + 1;

const promos = () => Object.values(datos.promos).filter(x => !x.borrado).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

// Cuántas compras conviene sumar. Con 2x1: 2 prendas = 1 compra, y 3 prendas = 2
// (el par cuenta 1 y la que sobra cuenta 1). Es una sugerencia: en el pedido se puede cambiar.
// Con varias promos usamos cada una una vez y repetimos mientras alcancen las prendas.
// Ej.: 2x1 de buzos y 2x1 de jeans con 4 prendas = 2 compras.
function sugerirSuma(prendas, usadas) {
  if (!usadas.length) return prendas;
  const juntas = usadas.reduce((a, x) => a + x.cada, 0);
  let suma = Math.floor(prendas / juntas) * usadas.reduce((a, x) => a + x.suma, 0);
  let quedan = prendas % juntas;
  for (const x of [...usadas].sort((a, b) => b.cada - a.cada)) {
    suma += Math.floor(quedan / x.cada) * x.suma;
    quedan %= x.cada;
  }
  return suma + quedan; // las que quedaron sueltas cuentan 1 cada una
}
// El detalle del pedido en un solo renglón, para mensajes y lugares angostos
const enLinea = t => t.split(/\s*\n\s*/).filter(Boolean).join(' + ');
const puntosDelPedido = p => (p.tarjeta && !p.puntosEnBase ? p.suma : 0);

const pedidosDe = id => pedidos().filter(p => p.clienteId === id);
const puntosNuevos = id => pedidosDe(id).reduce((a, p) => a + puntosDelPedido(p), 0);
const puntosDe = c => Math.max(0, c.puntosBase + puntosNuevos(c.id));
const ultimaCompra = id => pedidosDe(id).map(p => p.fecha || ultimoPago(p)).sort().pop() || '';
const deudaDe = id => pedidosDe(id).reduce((a, p) => a + resta(p), 0);

// Pasa todo lo de un cliente repetido (a) al que queda (b) y borra el repetido.
// Devuelve los cambios sin guardarlos, para poder deshacerlos juntos.
function unirClientes(a, b) {
  const juntar = (x, y) => [...new Set([x, y].filter(Boolean))].join(' · ');
  return [
    ...pedidosDe(a.id).map(p => ['pedidos', { ...p, clienteId: b.id }]),
    ['clientes', {
      ...b,
      contacto: b.contacto || a.contacto,
      notas: juntar(b.notas, a.notas),
      otrosNombres: [b.otrosNombres, a.otrosNombres].filter(Boolean).join(', '),
      tarjeta: b.tarjeta || a.tarjeta,
      uso10: b.uso10 || a.uso10,
      usoRemera: b.usoRemera || a.usoRemera,
      // El permiso es del número que queda, no del otro
      aceptaAvisos: b.contacto ? b.aceptaAvisos : a.aceptaAvisos,
      avisos: [...a.avisos, ...b.avisos],
      completas: [...a.completas, ...b.completas].sort((x, y) => x.fecha.localeCompare(y.fecha)),
      // Las compras de los pedidos viajan con cada pedido: acá sumamos solo las
      // que estaban anotadas a mano o venían de Notion, para no contar doble.
      puntosBase: puntosDe(b) + puntosDe(a) - puntosNuevos(b.id) - puntosNuevos(a.id),
    }],
    ['clientes', { ...a, borrado: true }],
  ];
}

function premiosDe(c) {
  if (!c.tarjeta) return [];
  const pts = puntosDe(c);
  const lista = [];
  if (pts >= META_REMERA && !c.usoRemera) lista.push('Remera gratis');
  if (pts >= META_DIEZ && !c.uso10) lista.push('10% de descuento');
  // Lo que quedó de tarjetas anteriores también se puede usar
  const viejos = viejosSinUsar(c);
  if (viejos.remera) lista.push('Remera de la tarjeta anterior');
  if (viejos.diez) lista.push('10% de la tarjeta anterior');
  return lista;
}

// Una entrada por persona, con todos sus pedidos impagos juntos
function deudores() {
  const grupos = new Map();
  for (const p of pedidos()) {
    if (!resta(p)) continue;
    const c = cliente(p.clienteId);
    const clave = c ? c.id : 'nombre:' + simple(p.nombre);
    if (!grupos.has(clave)) grupos.set(clave, { nombre: c ? c.nombre : nombreDe(p), cliente: c, pedidos: [], deuda: 0 });
    const g = grupos.get(clave);
    g.pedidos.push(p);
    g.deuda += resta(p);
  }
  return [...grupos.values()];
}

// Busca por nombre y también por los apodos usados en pedidos viejos
// ("Pepe" encuentra a José Pérez)
function buscarClientes(q) {
  const buscado = simple(q);
  if (!buscado) return [];
  const apodos = {};
  pedidos().forEach(p => { if (p.clienteId) (apodos[p.clienteId] ??= new Set()).add(simple(p.nombre)); });
  return clientes().map(c => {
    const nombre = simple(c.nombre);
    let puntaje = 0;
    if (nombre.startsWith(buscado)) puntaje = 3;
    else if (nombre.includes(buscado)) puntaje = 2;
    else if ([...(apodos[c.id] || [])].some(a => a.includes(buscado))) puntaje = 1;
    return { c, puntaje };
  }).filter(x => x.puntaje).sort((a, b) => b.puntaje - a.puntaje).map(x => x.c);
}
// "Lucas mathe" no está en Clientes, pero varios pedidos de Lucas Matte dicen
// así: seguramente es la misma persona. Sirve para avisar antes de repetirla.
const clientePorApodo = nombre => cliente(pedidos().find(p => cliente(p.clienteId) && simple(p.nombre) === simple(nombre))?.clienteId);
const clienteExacto = nombre => clientes().find(c => simple(c.nombre) === simple(nombre)) || null;

// Arma el link de WhatsApp si el contacto tiene un número (no un @ de Instagram)
// ---------- Tarjetas que consultan los clientes ----------
const linkTarjetas = () => new URL('tarjeta.html', location.href).href;
// TODO lo que se hace público. Ni teléfono, ni pedidos, ni deudas, ni notas.
const tarjetaPublica = c => ({
  puntos: puntosDe(c), uso10: c.uso10, usoRemera: c.usoRemera, meta10: META_DIEZ, metaRemera: META_REMERA,
  ...(c.completas.length ? { numero: c.completas.length + 1 } : {}), // "Tarjeta N.º 2"
  // Premios que le quedaron de tarjetas anteriores, solo si hay
  ...(viejosSinUsar(c).diez ? { previo10: viejosSinUsar(c).diez } : {}),
  ...(viejosSinUsar(c).remera ? { previoRemera: viejosSinUsar(c).remera } : {}),
});

// Otras llaves para buscar a este cliente: sin el segundo nombre, usando ese
// como primero, o con los "Otros nombres" de su ficha. De los apodos comunes
// (Santi = Santiago) se ocupa la página del cliente, con apodos.js.
function llavesPosibles(c) {
  const [nombre, ...resto] = palabrasDe(c.nombre);
  const apellido = resto[resto.length - 1];
  const personas = resto.length > 1 ? [`${nombre} ${apellido}`, `${resto[0]} ${apellido}`] : [];
  for (const otro of c.otrosNombres.split(',').map(palabrasDe)) {
    if (otro.length === 1) personas.push(`${otro[0]} ${apellido}`); // solo el nombre: le ponemos su apellido
    else if (otro.length) personas.push(otro.join(' '));
  }
  return [...new Set(personas.map(claveTarjeta).filter(Boolean))];
}

// Separa quién se puede consultar y quién no, con el motivo.
//   listas: un cliente por nombre principal    llaves: todo lo que se publica
function tarjetasPublicas() {
  const listas = new Map();
  const problemas = new Map(); // id del cliente → motivo
  const primero = new Map();
  for (const c of clientes().filter(x => x.tarjeta)) {
    const k = claveTarjeta(c.nombre);
    if (!k) { problemas.set(c.id, 'Falta el apellido: todavía no puede consultar su tarjeta.'); continue; }
    const otro = primero.get(k);
    if (!otro) { primero.set(k, c); listas.set(k, c); continue; }
    // Dos con el mismo nombre: mejor no mostrar ninguna que mostrar la de otro
    listas.delete(k);
    for (const x of [otro, c]) problemas.set(x.id, 'Hay dos clientes con este nombre: agregale algo para distinguirlos, como el segundo nombre.');
  }
  const llaves = new Map(listas);
  const dudosas = new Set();
  for (const c of listas.values()) {
    for (const k of llavesPosibles(c)) {
      if (primero.has(k) || dudosas.has(k)) continue; // es el nombre exacto de alguien: ese manda
      const otro = llaves.get(k);
      // Si le sirve a dos clientes, no es de ninguno: no mostramos la de otro
      if (otro && otro !== c) { llaves.delete(k); dudosas.add(k); } else llaves.set(k, c);
    }
  }
  return { listas, llaves, problemas };
}

// Sin mensaje abre el chat vacío
function linkWhatsApp(contacto, mensaje = '') {
  const escrito = String(contacto || '').trim();
  let n = escrito.replace(/\D/g, '').replace(/^0+/, '');
  if (n.length < 10) return '';
  // WhatsApp pide 54 (Argentina) + 9 (celular) + característica + número, sin el 15.
  // Con otro código de país ("+598...") lo dejamos como está.
  if (!escrito.startsWith('+') || n.startsWith('54')) {
    if (n.length > 11 && n.startsWith('54')) n = n.slice(2).replace(/^0/, '');
    if (n.length > 10 && n.startsWith('9')) n = n.slice(1);
    if (n.length === 12) n = n.replace(/^(11|[23]\d{2}|[23]\d{3})15(?=\d{6,8}$)/, '$1'); // "341 15 512-3456"
    n = '549' + n;
  }
  return `https://wa.me/${n}${mensaje ? `?text=${encodeURIComponent(mensaje)}` : ''}`;
}

// ---------- Proveedores ----------
const proveedores = () => Object.values(datos.proveedores).filter(v => !v.borrado).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
// Los tipos de siempre y después los que hayas inventado vos
const tiposDeProducto = () => [...new Set([...PRODUCTOS, ...proveedores().flatMap(v => v.productos)])];

// Solo dejamos pasar direcciones web de verdad. Un link "javascript:..."
// ejecutaría código al tocarlo. Si no sirve, devuelve ''.
function linkWeb(web) {
  const t = String(web || '').trim();
  if (!t) return '';
  try {
    const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(t) ? t : 'https://' + t);
    return /^https?:$/.test(u.protocol) && u.hostname.includes('.') ? u.href : '';
  } catch { return ''; }
}
// "@marca", "marca" o el link entero → el link al perfil
function linkInstagram(ig) {
  const usuario = String(ig || '').trim().replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, '').replace(/^@/, '').split(/[/?#]/)[0];
  return /^[\w.]{1,30}$/.test(usuario) ? `https://www.instagram.com/${usuario}/` : '';
}

// ---------- Números del Dashboard y de Reportes ----------
// En Notion solo estaba la fecha del pago, así que los pedidos viejos usan esa.
// Los que nunca tuvieron ninguna fecha quedan en '' y no entran en los gráficos.
const fechaVenta = p => p.fecha || p.pagos.map(x => x.fecha).filter(Boolean).sort()[0] || '';

const aFecha = iso => { const [a, m, d] = iso.split('-').map(Number); return new Date(a, m - 1, d); };
const aISO = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const sumarDias = (iso, n) => { const d = aFecha(iso); d.setDate(d.getDate() + n); return aISO(d); };
const diasEntre = (a, b) => Math.round((aFecha(b) - aFecha(a)) / 864e5);

const PERIODOS = { 30: 'Últimos 30 días', mes: 'Este mes', 90: 'Últimos 90 días', anio: 'Este año', todo: 'Desde el principio' };

const medir = lista => ({
  ventas: lista.reduce((a, p) => a + p.total, 0),
  pedidos: lista.length,
  clientes: new Set(lista.map(p => p.clienteId || simple(p.nombre))).size,
});

// Corta el período en pedacitos (3 días, semanas o meses) y mide cada uno.
// Día por día serían puros picos y ceros, y no se vería si vas subiendo o bajando.
const agrupado = (desde, hasta) => { const n = diasEntre(desde, hasta) + 1; return n <= 31 ? 'cada 3 días' : n <= 120 ? 'por semana' : 'por mes'; };
function armarSerie(lista, desde, hasta) {
  const grupo = agrupado(desde, hasta);
  const serie = [];
  for (let a = desde; a <= hasta;) {
    let b, nombre, corto;
    if (grupo !== 'por mes') {
      b = sumarDias(a, grupo === 'por semana' ? 6 : 2);
      if (b > hasta) b = hasta;
      corto = fechaCorta(a);
      nombre = a === b ? corto : `${corto} al ${fechaCorta(b)}`;
    }
    else {
      const d = aFecha(a);
      b = aISO(new Date(d.getFullYear(), d.getMonth() + 1, 0)); // día 0 del mes que viene = último de este
      nombre = d.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
      corto = d.toLocaleDateString('es-AR', { month: 'short' });
    }
    serie.push({ nombre, corto, ...medir(lista.filter(p => fechaVenta(p) >= a && fechaVenta(p) <= b && fechaVenta(p) <= hasta)) });
    a = sumarDias(b, 1);
  }
  return serie;
}

function resumen(periodo) {
  const hasta = hoy();
  const conFecha = pedidos().filter(p => fechaVenta(p) && fechaVenta(p) <= hasta);
  const primera = conFecha.map(fechaVenta).sort()[0] || hasta;
  const desde = periodo === 'mes' ? hasta.slice(0, 8) + '01'
    : periodo === 'anio' ? hasta.slice(0, 5) + '01-01'
    : periodo === 'todo' ? primera
    : sumarDias(hasta, 1 - Number(periodo));
  const entre = (a, b) => conFecha.filter(p => fechaVenta(p) >= a && fechaVenta(p) <= b);
  const lista = periodo === 'todo' ? pedidos() : entre(desde, hasta);
  // Comparamos contra la misma cantidad de días, justo antes. Si la marca
  // todavía no vendía en esos días, no comparamos: el % sería mentiroso.
  const antesDesde = sumarDias(desde, -(diasEntre(desde, hasta) + 1));
  const antes = periodo !== 'todo' && primera <= antesDesde ? medir(entre(antesDesde, sumarDias(desde, -1))) : null;
  return {
    desde, hasta, lista, antes,
    ahora: medir(lista),
    serie: armarSerie(conFecha, desde, hasta),
    sinFecha: pedidos().filter(p => !fechaVenta(p)).length,
  };
}

// Los últimos 12 meses, del más viejo al más nuevo
function ventasPorMes() {
  const d = aFecha(hoy());
  return armarSerie(pedidos(), aISO(new Date(d.getFullYear(), d.getMonth() - 11, 1)), hoy());
}
