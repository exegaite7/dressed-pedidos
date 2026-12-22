// =========================================================
// APP.JS — Qué pasa cuando tocás algo
//
// El ciclo es siempre el mismo:
//   tocás un botón → se cambia el dato (datos.js) → dibujar() vuelve
//   a armar la pantalla con los datos nuevos (pantallas.js)
// =========================================================
'use strict';

const $ = s => document.querySelector(s);
const modal = $('#modal');

// Estado de la pantalla: qué estás mirando. No se guarda.
const ui = {
  vista: 'dashboard', filtro: '', busqueda: '', periodo: '30',
  nube: { estado: 'cargando', usuario: '', error: '' },
};

// ---------- Dibujar ----------
function dibujar() {
  // Al reemplazar el HTML se pierde dónde estaba el foco (importante si
  // usás el teclado), así que lo anotamos y lo devolvemos al final.
  const foco = document.activeElement?.dataset?.foco;
  dibujarPortada(); // antes que nada: tapado no se puede medir el gráfico
  const v = VISTAS[ui.vista](ui);
  $('#cabecera').innerHTML = v.cabecera;
  serie = v.serie;
  $('#panel-titulo').hidden = !v.titulo;
  $('#panel-titulo').textContent = v.titulo || '';
  $('#panel').classList.toggle('sin-marco', !v.filtros && !v.titulo);
  $('#buscar').placeholder = v.buscar || 'Buscar cliente';
  $('#barra').hidden = !v.filtros;
  $('#filtros').innerHTML = (v.filtros || []).map(([id, nombre, n], i) => {
    const activo = ui.filtro ? ui.filtro === id : i === 0;
    return `<button data-accion="filtrar" data-filtro="${esc(id)}" data-foco="fil-${esc(id)}" aria-pressed="${activo}">${esc(nombre)}${n == null ? '' : ` <span>${n}</span>`}</button>`;
  }).join('');
  $('#lista').innerHTML = v.lista;
  pintarGraficos();
  const deben = deudores().length;
  $('#cuantos-deben').textContent = deben || '';
  // Cuántos avisos hay para mandar, en el menú (y en "Más", en el celular)
  const avisos = cerrado() ? 0 : avisosListos().length;
  document.querySelectorAll('.cuantos-avisos').forEach(b => { b.textContent = avisos || ''; });
  document.querySelectorAll('[data-nav]').forEach(b => {
    if (b.dataset.nav.split(' ').includes(ui.vista)) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  dibujarNube();
  if (foco) document.querySelector(`[data-foco="${CSS.escape(foco)}"]`)?.focus();
}

// El gráfico necesita saber cuánto mide su lugar en pantalla, así que se
// dibuja después de poner el HTML, y otra vez si cambia el tamaño.
let serie = null;
function pintarGraficos() {
  const caja = $('[data-grafico]');
  if (caja?.clientWidth && serie) caja.innerHTML = grafico(serie, caja.clientWidth, caja.dataset.grafico);
}
addEventListener('resize', pintarGraficos);

// El tablero está cerrado si en este dispositivo no entró nadie con la cuenta.
// Si ya habías entrado, "dueno" queda anotado y abre aunque no haya internet.
// (Esto es la puerta que se ve. La cerradura de verdad son las reglas de
// Firebase: aunque alguien la saltee, no hay ningún dato detrás.)
const cerrado = () => ui.nube.estado !== 'dentro' && !datos.dueno && !TIPOS.some(t => t !== 'promos' && Object.keys(datos[t]).length);
function dibujarPortada() {
  document.body.classList.toggle('cerrado', cerrado());
  $('#portada').hidden = !cerrado();
  $('#entrar').hidden = ui.nube.estado !== 'fuera';
}

function dibujarNube() {
  dibujarPortada();
  const n = Object.keys(datos.pendientes).length;
  const e = ui.nube.estado;
  let t = 'Solo en este dispositivo';
  if (e === 'cargando') t = 'Conectando…';
  if (e === 'dentro') t = !navigator.onLine ? `Sin internet${n ? `, ${plural(n, 'cambio', 'cambios')} por subir` : ''}` : ui.nube.bajando ? 'Bajando tus datos…' : n ? 'Subiendo cambios…' : 'Sincronizado';
  if (ui.nube.error) t = 'Revisar conexión';
  // Sin sesión, ese mismo lugar es el botón para entrar: en Ajustes quedaba
  // escondido y nadie lo encontraba.
  const entrar = e === 'fuera' && !ui.nube.error;
  if (entrar) t = 'Entrar con Google';
  document.querySelectorAll('.nube').forEach(x => {
    x.textContent = t;
    const boton = x.closest('button');
    boton.dataset.accion = entrar ? 'entrar' : 'ir';
    boton.classList.toggle('falta-entrar', entrar);
  });
}

function ir(vista, filtro = '', busqueda = '') {
  if (!Object.hasOwn(VISTAS, vista)) vista = 'dashboard';
  Object.assign(ui, { vista, filtro, busqueda });
  $('#buscar').value = busqueda;
  if ($('#menu-mas').matches(':popover-open')) $('#menu-mas').hidePopover();
  if (location.hash.slice(1) !== vista) history.replaceState(null, '', '#' + vista);
  dibujar();
  scrollTo(0, 0);
}

// ---------- Aviso de abajo, con opción de deshacer ----------
let relojAviso;
let deshacer = null;
function aviso(mensaje, volverAtras = null) {
  deshacer = volverAtras;
  const a = $('#aviso');
  a.innerHTML = `<span>${esc(mensaje)}</span>${volverAtras ? '<button data-accion="deshacer">Deshacer</button>' : ''}`;
  a.hidden = false;
  clearTimeout(relojAviso);
  relojAviso = setTimeout(() => { a.hidden = true; deshacer = null; }, volverAtras ? 8000 : 4000);
}

// ---------- Ventana ----------
let abierto = null;  // { tipo, registro, esNuevo }: con qué estamos trabajando
let tocado = false;  // ¿escribiste algo? Para no perderlo si cerrás sin querer

function abrirModal(html, info) {
  abierto = info;
  tocado = false;
  modal.innerHTML = html;
  if (!modal.open) modal.showModal();
  modal.querySelector('.modal-cuerpo').scrollTop = 0;
}
function cerrarModal(forzar = false) {
  if (!forzar && tocado && !confirm('Hay cambios sin guardar. ¿Cerrar igual?')) return;
  modal.close();
}
// El aviso "close" llega un instante después: si ya se abrió otra ventana, no la vaciamos
modal.addEventListener('close', () => { if (modal.open) return; abierto = null; modal.innerHTML = ''; });
modal.addEventListener('cancel', e => { e.preventDefault(); cerrarModal(); }); // tecla Esc

const error = t => { $('#error').textContent = t; };
const f = nombre => modal.querySelector('form').elements[nombre];

function nuevoPedido() {
  if (cerrado()) return;
  abrirModal(formPedido(limpiarPedido({ id: nuevoId(), num: proximoNumero(), tarjeta: true, metodo: METODOS[0], fecha: hoy() }), true),
    { tipo: 'pedido', esNuevo: true, prendasAMano: false, tarjetaAMano: false, sumaAMano: false });
  cambiarTipoCliente();
  f('cliente').focus();
}
function editarPedido(id) {
  const p = datos.pedidos[id];
  if (!p) return;
  // Copia: si cancelás, el original queda como estaba
  const copia = structuredClone(p);
  abrirModal(formPedido(copia, false), { tipo: 'pedido', esNuevo: false, registro: copia, prendasAMano: true, tarjetaAMano: true, sumaAMano: true });
  cambiarTipoCliente();
}

const esClienteNuevo = () => f('tipoCliente').value === 'nuevo';
function cambiarTipoCliente() {
  f('cliente').placeholder = esClienteNuevo() ? 'Nombre y apellido' : 'Buscá o elegí de la lista';
  cerrarSugerencias();
  refrescarPedido();
}

const promosElegidas = () => [...modal.querySelectorAll('[name=promo]:checked')].map(x => x.value);

// Textos que cambian mientras completás el formulario
function refrescarPedido() {
  const nombre = f('cliente').value.trim();
  const c = clienteExacto(nombre);
  const info = $('#info-cliente');
  if (!nombre) info.textContent = '';
  else if (!c && clientePorApodo(nombre)) info.innerHTML = `<strong>¿No es ${esc(clientePorApodo(nombre).nombre)}?</strong> Tiene pedidos anotados como “${esc(nombre)}”.`;
  else if (!c) info.textContent = esClienteNuevo() ? 'Se va a registrar en Clientes al guardar.' : 'No está registrado. Elegí uno de la lista o tocá “Cliente nuevo”.';
  else if (esClienteNuevo()) info.innerHTML = `<strong>${esc(c.nombre)} ya está registrado.</strong> Tocá “Ya registrado” para usarlo.`;
  else {
    const deuda = deudaDe(c.id) - (abierto.registro?.clienteId === c.id ? resta(datos.pedidos[abierto.registro.id]) : 0);
    const premios = premiosDe(c);
    info.innerHTML = [
      c.tarjeta ? plural(puntosDe(c), 'compra', 'compras') : 'Sin tarjeta',
      premios.length ? `<strong>Tiene ${esc(premios.join(' y ').toLowerCase())}</strong>` : '',
      deuda > 0 ? `<span class="rojo">Ya te debe ${plata(deuda)}</span>` : '',
    ].filter(Boolean).join(' · ');
  }
  const total = aNumero(f('total').value);
  const yaPago = abierto.registro ? pagado(abierto.registro) : 0;
  const saldo = total - yaPago - aNumero(f('paga').value);
  let puntos = 'ya contado desde Notion';
  if (f('suma')) {
    // Sugerimos cuánto sumar, salvo que ya lo hayas elegido vos
    if (!abierto.sumaAMano) f('suma').value = sugerirSuma(aNumero(f('prendas').value), promosElegidas().map(id => datos.promos[id]).filter(Boolean));
    $('#zona-suma').hidden = !f('tarjeta').checked;
    puntos = f('tarjeta').checked ? `suma ${plural(aNumero(f('suma').value), 'compra', 'compras')}` : 'sin tarjeta, no suma';
  }
  $('#resumen').innerHTML = `${!total ? 'Falta el total' : saldo > 0 ? `<strong class="rojo">Queda debiendo ${plata(saldo)}</strong>` : saldo < 0 ? `<strong class="rojo">Sobran ${plata(-saldo)}</strong>` : '<strong class="pago-ok">Pagado completo</strong>'} · ${puntos}`;
}

function refrescarPago() {
  const queda = resta(abierto.registro) - aNumero(f('monto').value);
  $('#resumen').innerHTML = queda > 0 ? `Queda debiendo <strong>${plata(queda)}</strong>` : queda === 0 ? '<strong class="pago-ok">Salda toda la deuda</strong>' : '';
}

// ---------- Lista de sugerencias de clientes ----------
let marcada = -1; // cuál está resaltada con las flechas
function sugerir() {
  const q = f('cliente').value;
  if (esClienteNuevo()) return cerrarSugerencias();
  // Sin escribir nada (o con uno ya elegido) mostramos a todos para elegir
  const lista = !q.trim() || clienteExacto(q) ? clientes() : buscarClientes(q);
  const ul = $('#sugerencias');
  marcada = -1;
  const mostrar = lista.length > 0 || !!q.trim();
  ul.hidden = !mostrar;
  f('cliente').setAttribute('aria-expanded', mostrar);
  f('cliente').removeAttribute('aria-activedescendant');
  ul.innerHTML = lista.map((c, i) => `<li id="sug-${i}" role="option" aria-selected="false" data-accion="elegir-cliente" data-id="${esc(c.id)}"><span>${esc(c.nombre)}</span><span class="sublinea">${c.tarjeta ? plural(puntosDe(c), 'compra', 'compras') : 'Sin tarjeta'}</span></li>`).join('')
    + (q.trim() && !clienteExacto(q) ? `<li id="sug-${lista.length}" role="option" aria-selected="false" data-accion="registrar-nuevo"><strong>+ Registrar “${esc(q.trim())}” como cliente nuevo</strong></li>` : '');
  ul.scrollTop = 0;
}
function cerrarSugerencias() {
  if (!$('#sugerencias')) return;
  $('#sugerencias').hidden = true;
  f('cliente').setAttribute('aria-expanded', 'false');
  f('cliente').removeAttribute('aria-activedescendant');
}
function elegirCliente(id) {
  const c = cliente(id);
  f('cliente').value = c.nombre;
  if (!f('contacto').value) f('contacto').value = c.contacto;
  if (!abierto.tarjetaAMano) f('tarjeta').checked = c.tarjeta;
  cerrarSugerencias();
  refrescarPedido();
}
function teclasSugerencias(e) {
  const ul = $('#sugerencias');
  if (ul.hidden) return;
  const items = [...ul.children];
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    marcada = (marcada + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items.forEach((li, i) => li.setAttribute('aria-selected', i === marcada));
    items[marcada].scrollIntoView({ block: 'nearest' });
    f('cliente').setAttribute('aria-activedescendant', 'sug-' + marcada);
  } else if (e.key === 'Enter' && marcada >= 0) {
    e.preventDefault(); // que Enter elija y no envíe el formulario
    ACCIONES[items[marcada].dataset.accion](items[marcada]);
  } else if (e.key === 'Escape') {
    e.preventDefault(); e.stopPropagation();
    cerrarSugerencias();
  }
}

// ---------- Guardar formularios ----------
function guardarPedido() {
  const nombre = f('cliente').value.trim().replace(/\s+/g, ' ');
  const total = aNumero(f('total').value);
  const paga = aNumero(f('paga').value);
  const num = aNumero(f('num').value);
  const base = abierto.registro || { id: nuevoId(), pagos: [], fecha: f('fecha').value || hoy() };

  if (!nombre) { error('Falta el nombre del cliente.'); return f('cliente').focus(); }
  if (!f('producto').value.trim()) { error('Falta qué compró.'); return f('producto').focus(); }
  if (pagado(base) + paga > total) { error('Lo que pagó supera el total del pedido.'); return f('total').focus(); }
  if (!num) { error('Falta el número de pedido.'); return f('num').focus(); }
  const repetido = pedidos().find(p => p.num === num && p.id !== base.id);
  if (repetido) { error(`El #${num} ya es de ${nombreDe(repetido)}.`); return f('num').focus(); }

  const yaExiste = clienteExacto(nombre);
  if (!yaExiste && !esClienteNuevo()) { error(`${nombre} no está registrado. Elegí uno de la lista o tocá “Cliente nuevo”.`); return f('cliente').focus(); }
  if (yaExiste && esClienteNuevo()) { error(`${yaExiste.nombre} ya está registrado. Tocá “Ya registrado” para usarlo.`); return f('cliente').focus(); }

  const cambios = [];
  // Acá se hace solo lo que en Notion hacías a mano con "Cliente vinculado":
  // si el cliente existe lo usamos, y si no, lo creamos.
  let c = yaExiste;
  const contacto = f('contacto').value.trim();
  const recienCreado = !c;
  if (!c) {
    c = limpiarCliente({ id: nuevoId(), nombre, contacto, tarjeta: f('tarjeta').checked });
    cambios.push(['clientes', c]);
  } else if ((contacto && contacto !== c.contacto) || (abierto.esNuevo && f('tarjeta').checked && !c.tarjeta)) {
    // Dejamos anotado en la ficha lo que aprendimos en este pedido
    cambios.push(['clientes', { ...c, contacto: contacto || c.contacto, tarjeta: c.tarjeta || f('tarjeta').checked }]);
  }

  const pagos = [...base.pagos];
  if (paga) pagos.push({ id: nuevoId(), fecha: f('fecha').value || hoy(), monto: paga, metodo: f('metodo').value });

  const p = {
    ...base, num, total, pagos, contacto,
    clienteId: c.id,
    // El apodo viejo se conserva solo si el pedido sigue siendo de la misma persona
    nombre: base.clienteId === c.id ? base.nombre : '',
    producto: f('producto').value.trim(),
    talle: f('talle').value.trim(),
    prendas: aNumero(f('prendas').value),
    promoIds: promosElegidas(),
    suma: f('suma') ? aNumero(f('suma').value) : base.suma,
    tarjeta: f('tarjeta').checked,
    metodo: f('metodo').value,
    estado: f('estado').value,
    recordatorio: f('recordatorio').value.trim(),
  };
  cambios.push(['pedidos', p]);
  const eraNuevo = abierto.esNuevo;
  if (!guardar(cambios)) return;
  cerrarModal(true);
  dibujar();
  aviso(eraNuevo ? `Pedido #${num} guardado${recienCreado ? `. ${nombre} ya está en Clientes` : ''}` : 'Cambios guardados');
}

function guardarPago() {
  const antes = datos.pedidos[abierto.registro.id];
  const monto = aNumero(f('monto').value);
  if (!monto) { error('Poné cuánto pagó.'); return f('monto').focus(); }
  if (monto > resta(antes)) { error(`Debe ${plata(resta(antes))}: el pago no puede ser mayor.`); return f('monto').focus(); }
  const metodo = f('metodo').value;
  guardar([['pedidos', { ...antes, metodo, pagos: [...antes.pagos, { id: nuevoId(), fecha: f('fecha').value || hoy(), monto, metodo }] }]]);
  cerrarModal(true);
  dibujar();
  aviso(`Pago de ${plata(monto)} registrado`, () => guardar([['pedidos', antes]]));
}

// Las que sumás a mano van sin fecha y con los premios usados: si no, destildalos
const cuantasCompletas = (lista, n) => (n <= lista.length ? lista.slice(0, n)
  : [...lista, ...Array.from({ length: Math.min(50, n) - lista.length }, () => ({ fecha: '', uso10: true, usoRemera: true }))]);

function guardarCliente() {
  const { registro: c, esNuevo } = abierto;
  const nombre = f('nombre').value.trim().replace(/\s+/g, ' ');
  if (!nombre) { error('Falta el nombre.'); return f('nombre').focus(); }
  const otro = clienteExacto(nombre);
  if (otro && otro.id !== c.id) { error('Ya hay otro cliente con ese nombre.'); return f('nombre').focus(); }
  if (f('aceptaAvisos').checked && !linkWhatsApp(f('contacto').value, '')) { error('Para avisarle falta su WhatsApp, con la característica.'); return f('contacto').focus(); }
  guardar([['clientes', {
    ...c, nombre,
    contacto: f('contacto').value.trim(),
    notas: f('notas').value.trim(),
    otrosNombres: f('otrosNombres').value.trim(),
    tarjeta: f('tarjeta').checked,
    aceptaAvisos: f('aceptaAvisos').checked,
    uso10: f('uso10') ? f('uso10').checked : c.uso10,
    usoRemera: f('usoRemera') ? f('usoRemera').checked : c.usoRemera,
    // Las compras se muestran sumadas (base + pedidos nuevos). Guardamos solo la base.
    puntosBase: aNumero(f('puntos').value) - puntosNuevos(c.id),
    // Si corregís el número a mano: las que sumás quedan "sin fecha" y, si
    // bajás, se quitan las últimas. Las fechas de las otras no se tocan.
    completas: f('completas') ? cuantasCompletas(c.completas.map((t, i) => ({
      ...t,
      uso10: f(`vieja10-${i}`) ? f(`vieja10-${i}`).checked : t.uso10,
      usoRemera: f(`viejaRemera-${i}`) ? f(`viejaRemera-${i}`).checked : t.usoRemera,
    })), aNumero(f('completas').value)) : c.completas,
  }]]);
  cerrarModal(true);
  dibujar();
  aviso(esNuevo ? `${nombre} ya está en Clientes` : 'Cambios guardados');
}

function guardarPromo() {
  const x = abierto.registro;
  const nombre = f('nombre').value.trim().replace(/\s+/g, ' ');
  if (!nombre) { error('Falta el nombre.'); return f('nombre').focus(); }
  if (promos().some(o => o.id !== x.id && simple(o.nombre) === simple(nombre))) { error('Ya hay otra promoción con ese nombre.'); return f('nombre').focus(); }
  if (!aNumero(f('cada').value)) { error('Poné cada cuántas prendas suma.'); return f('cada').focus(); }
  // Mismo id: los pedidos que la usaron siguen apuntando a ella. Las compras ya
  // sumadas están guardadas en cada pedido, así que no cambian.
  if (!guardar([['promos', { ...x, nombre, cada: aNumero(f('cada').value), suma: aNumero(f('suma').value) }]])) return;
  cerrarModal(true);
  dibujar();
  aviso(`Promoción ${nombre} guardada`, () => guardar([['promos', x]]));
}

function guardarProveedor() {
  const { registro: v, esNuevo } = abierto;
  const leer = n => f(n).value.trim().replace(/\s+/g, ' ');
  const nombre = leer('nombre');
  if (!nombre) { error('Falta el nombre.'); return f('nombre').focus(); }
  if (proveedores().some(x => x.id !== v.id && simple(x.nombre) === simple(nombre))) { error('Ya hay otro proveedor con ese nombre.'); return f('nombre').focus(); }
  // Avisamos ahora y no cuando falte el botón en la lista
  if (leer('whatsapp') && !linkWhatsApp(leer('whatsapp'), '')) { error('Al WhatsApp le faltan números: poné también la característica.'); return f('whatsapp').focus(); }
  if (leer('instagram') && !linkInstagram(leer('instagram'))) { error('Ese Instagram no parece válido. Poné solo el usuario, como @marca.'); return f('instagram').focus(); }
  if (leer('web') && !linkWeb(leer('web'))) { error('Esa página web no parece válida.'); return f('web').focus(); }
  // Si escribís "camperas" y ya existe "Camperas", usamos la que está
  const extra = leer('otroProducto');
  const marcados = [...modal.querySelectorAll('[name=productos]:checked')].map(x => x.value);
  if (extra) marcados.push(tiposDeProducto().find(t => simple(t) === simple(extra)) || extra[0].toUpperCase() + extra.slice(1));
  const ok = guardar([['proveedores', {
    ...v, nombre, localidad: leer('localidad'), whatsapp: leer('whatsapp'), instagram: leer('instagram'),
    web: leer('web'), otro: leer('otro'), productos: marcados, notas: f('notas').value.trim(),
  }]]);
  if (!ok) return;
  cerrarModal(true);
  dibujar();
  aviso(esNuevo ? `${nombre} ya está en Proveedores` : 'Cambios guardados');
}

// Explica qué va a pasar, antes de que pase
function refrescarBorrar() {
  const c = abierto.registro;
  const pasar = f('destino').value === 'pasar';
  const b = cliente(f('otro').value);
  $('#zona-pasar').hidden = !pasar;
  $('#info-borrar').textContent = !pasar
    ? 'Los pedidos y lo que debe siguen anotados con su nombre, pero sin ficha. Las compras de la tarjeta se pierden.'
    : b ? `${b.nombre} queda con ${plural(pedidosDe(b.id).length + pedidosDe(c.id).length, 'pedido', 'pedidos')} y ${plural(puntosDe(b) + puntosDe(c), 'compra', 'compras')}.`
    : 'Elegí la ficha que querés conservar.';
}
function borrarCliente() {
  const c = datos.clientes[abierto.registro.id];
  const pasar = f('destino').value === 'pasar';
  const b = cliente(f('otro').value);
  if (pasar && !b) { error('Elegí a quién pasarle los pedidos.'); return f('otro').focus(); }
  // Sin ficha, el nombre tiene que quedar escrito en el pedido o no sabrías de quién es
  const cambios = pasar ? unirClientes(c, b)
    : [...pedidosDe(c.id).map(p => ['pedidos', { ...p, clienteId: '', nombre: p.nombre || c.nombre }]), ['clientes', { ...c, borrado: true }]];
  const antes = cambios.map(([tipo, r]) => [tipo, datos[tipo][r.id]]);
  if (!guardar(cambios)) return;
  cerrarModal(true);
  dibujar();
  aviso(pasar ? `${c.nombre} se unió con ${b.nombre}` : `${c.nombre} se borró`, () => guardar(antes));
}

function quitarAviso(id, clave) {
  const c = datos.clientes[id];
  guardar([['clientes', { ...c, avisos: c.avisos.filter(a => a.clave !== clave) }]]);
}

// ---------- Acciones: un botón con data-accion="x" ejecuta ACCIONES.x ----------
const ACCIONES = {
  ir: b => ir(b.dataset.vista, b.dataset.filtro),
  'ver-todos': () => ir('pedidos', ui.filtro, ui.busqueda),
  nuevo: nuevoPedido,
  filtrar: b => { ui.filtro = b.dataset.filtro; dibujar(); },
  editar: b => {
    if (tocado && modal.open && !confirm('Hay cambios sin guardar. ¿Salir igual?')) return;
    editarPedido(b.dataset.id);
  },
  pagar: b => {
    const p = datos.pedidos[b.dataset.id];
    abrirModal(formPago(p), { tipo: 'pago', registro: p });
    f('monto').select();
    refrescarPago();
  },
  'ver-cliente': b => {
    const c = cliente(b.dataset.id);
    if (c) abrirModal(formCliente(c), { tipo: 'cliente', registro: c });
  },
  'nuevo-cliente': () => {
    const c = limpiarCliente({ id: nuevoId(), tarjeta: true });
    abrirModal(formCliente(c, true), { tipo: 'cliente', registro: c, esNuevo: true });
    f('nombre').focus();
  },
  'ver-proveedor': b => {
    const v = datos.proveedores[b.dataset.id];
    if (v) abrirModal(formProveedor(v), { tipo: 'proveedor', registro: v });
  },
  'nuevo-proveedor': () => {
    const v = limpiarProveedor({ id: nuevoId() });
    abrirModal(formProveedor(v, true), { tipo: 'proveedor', registro: v, esNuevo: true });
    f('nombre').focus();
  },
  'borrar-proveedor': () => {
    const antes = datos.proveedores[abierto.registro.id];
    guardar([['proveedores', { ...antes, borrado: true }]]);
    cerrarModal(true);
    dibujar();
    aviso(`${antes.nombre} se borró`, () => guardar([['proveedores', antes]]));
  },
  'registrar-nuevo': () => {
    tocado = true;
    f('tipoCliente').value = 'nuevo';
    cambiarTipoCliente();
    f('producto').focus();
  },
  'abrir-promo': b => {
    const caja = modal.querySelector('.promo-nueva');
    caja.hidden = !caja.hidden;
    b.setAttribute('aria-expanded', !caja.hidden);
    if (!caja.hidden) caja.querySelector('input').focus();
  },
  'agregar-promo': b => {
    const leer = n => b.closest('.promo-nueva').querySelector(`[data-promo=${n}]`);
    const nombre = leer('nombre').value.trim();
    const avisar = t => (modal.open ? error(t) : aviso(t));
    if (!nombre) { avisar('Poné el nombre de la promoción.'); return leer('nombre').focus(); }
    if (promos().some(x => simple(x.nombre) === simple(nombre))) { avisar('Ya hay una promoción con ese nombre.'); return leer('nombre').focus(); }
    if (!aNumero(leer('cada').value)) { avisar('Poné cada cuántas prendas suma.'); return leer('cada').focus(); }
    const x = { id: nuevoId(), nombre, cada: aNumero(leer('cada').value), suma: aNumero(leer('suma').value) };
    guardar([['promos', x]]);
    if (!modal.open) { dibujar(); aviso(`Promoción ${nombre} agregada`); return; }
    // Dentro de un pedido: la dejamos elegida, sin borrar lo que ya escribiste
    $('#zona-promo').innerHTML = zonaPromo([...promosElegidas(), x.id]);
    abierto.sumaAMano = false;
    error('');
    refrescarPedido();
    [...modal.querySelectorAll('[name=promo]')].find(i => i.value === x.id).focus();
  },
  'ver-qr': () => abrirModal(formQR(), { tipo: 'qr' }),
  'copiar-link': async () => {
    try { await navigator.clipboard.writeText(linkTarjetas()); $('#resumen').textContent = 'Link copiado.'; }
    catch { prompt('Copiá el link:', linkTarjetas()); }
  },
  // Una imagen grande, para que no se vea borrosa al imprimirla
  'bajar-qr': () => {
    const m = qr.matriz(linkTarjetas());
    const punto = 32;
    const lienzo = document.createElement('canvas');
    lienzo.width = lienzo.height = (m.length + 8) * punto;
    const pincel = lienzo.getContext('2d');
    pincel.fillStyle = '#fff';
    pincel.fillRect(0, 0, lienzo.width, lienzo.height);
    pincel.fillStyle = '#000';
    m.forEach((fila, y) => fila.forEach((negro, x) => { if (negro) pincel.fillRect((x + 4) * punto, (y + 4) * punto, punto, punto); }));
    lienzo.toBlob(archivo => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(archivo);
      a.download = 'dressed-qr-tarjeta.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }, 'image/png');
  },
  'editar-promo': b => {
    const x = datos.promos[b.dataset.id];
    if (x) abrirModal(formPromo(x), { tipo: 'promo', registro: x });
  },
  'quitar-promo': b => {
    const antes = datos.promos[b.dataset.id];
    guardar([['promos', { ...antes, borrado: true }]]);
    dibujar();
    aviso(`Promoción ${antes.nombre} quitada`, () => guardar([['promos', antes]]));
  },
  'elegir-cliente': li => { tocado = true; elegirCliente(li.dataset.id); f('producto').focus(); },
  cerrar: () => cerrarModal(),
  deshacer: () => { deshacer?.(); deshacer = null; $('#aviso').hidden = true; dibujar(); },
  paso: b => {
    const campoNum = f(b.dataset.campo);
    campoNum.value = Math.max(0, aNumero(campoNum.value) + Number(b.dataset.paso));
    campoNum.dispatchEvent(new Event('input', { bubbles: true }));
  },
  'pago-todo': () => {
    const falta = aNumero(f('total').value) - (abierto.registro ? pagado(abierto.registro) : 0);
    f('paga').value = falta > 0 ? falta.toLocaleString('es-AR') : '';
    tocado = true;
    refrescarPedido();
  },
  'quitar-pago': b => {
    abierto.registro.pagos = abierto.registro.pagos.filter(x => x.id !== b.dataset.id);
    modal.querySelector(`[data-pago="${CSS.escape(b.dataset.id)}"]`).remove();
    tocado = true;
    refrescarPedido();
  },
  'borrar-pedido': () => {
    const antes = datos.pedidos[abierto.registro.id];
    // No lo eliminamos de verdad: lo marcamos. Si no, el otro dispositivo
    // no se enteraría de que se borró y lo volvería a subir.
    guardar([['pedidos', { ...antes, borrado: true }]]);
    cerrarModal(true);
    dibujar();
    aviso(`Pedido #${antes.num} borrado`, () => guardar([['pedidos', antes]]));
  },
  'borrar-cliente': () => {
    if (tocado && !confirm('Hay cambios sin guardar. ¿Seguir igual?')) return;
    const antes = datos.clientes[abierto.registro.id];
    // Con pedidos o compras, primero preguntamos qué hacer con eso
    if (pedidosDe(antes.id).length || puntosDe(antes)) {
      abrirModal(formBorrarCliente(antes), { tipo: 'borrar', registro: antes });
      return refrescarBorrar();
    }
    guardar([['clientes', { ...antes, borrado: true }]]);
    cerrarModal(true);
    dibujar();
    aviso(`${antes.nombre} se borró`, () => guardar([['clientes', antes]]));
  },
  'tarjeta-nueva': () => {
    const c = datos.clientes[abierto.registro.id];
    guardar([['clientes', { ...c, puntosBase: c.puntosBase - META_REMERA, uso10: false, usoRemera: false, avisos: [], completas: [...c.completas, { fecha: hoy(), uso10: c.uso10, usoRemera: c.usoRemera }] }]]);
    cerrarModal(true);
    dibujar();
    // Si no usó el 10%, no se pierde: queda pendiente de la tarjeta anterior
    aviso(`Tarjeta nueva para ${c.nombre}${c.uso10 ? '' : '. Le quedó el 10% de la anterior'}`, () => guardar([['clientes', c]]));
  },
  // El link abre WhatsApp por su cuenta. No podemos saber si al final lo mandaste:
  // lo anotamos igual y, si no fue así, se corrige en el filtro "Enviados".
  avisar: b => {
    const antes = datos.clientes[b.dataset.id];
    const { clave } = b.dataset;
    // Un instante después, para no borrar el link mientras el navegador lo abre
    setTimeout(() => {
      guardar([['clientes', { ...antes, avisos: [...antes.avisos.filter(a => a.clave !== clave), { clave, fecha: hoy() }] }]]);
      dibujar();
      aviso(`Anotado: aviso a ${antes.nombre}`, () => quitarAviso(antes.id, clave));
    });
  },
  'quitar-aviso': b => { quitarAviso(b.dataset.id, b.dataset.clave); dibujar(); },
  // Modo en fila: los avisos que ves en la lista, uno atrás del otro
  fila: () => {
    if (!paraLaFila.length) return;
    fila = { lista: [...paraLaFila], i: 0, enviados: 0, salteados: 0 };
    abrirModal(ventanaFila(), { tipo: 'fila' });
  },
  'fila-saltear': () => { fila.i++; fila.salteados++; abrirModal(ventanaFila(), { tipo: 'fila' }); },
  // Igual que "Enviar por WhatsApp": lo anotamos un instante después, para no
  // cambiar la ventana mientras el navegador abre el link
  'fila-enviar': b => {
    const { id, clave } = b.dataset;
    setTimeout(() => {
      const antes = datos.clientes[id];
      guardar([['clientes', { ...antes, avisos: [...antes.avisos.filter(a => a.clave !== clave), { clave, fecha: hoy() }] }]]);
      fila.i++; fila.enviados++;
      if (modal.open && abierto?.tipo === 'fila') abrirModal(ventanaFila(), { tipo: 'fila' });
      dibujar();
    });
  },
  entrar: () => window.nube?.entrar(),
  salir: () => window.nube?.salir(),
  exportar: () => {
    const archivo = new Blob([JSON.stringify({ app: 'dressed-pedidos', pedidos: datos.pedidos, clientes: datos.clientes, promos: datos.promos, proveedores: datos.proveedores }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(archivo);
    a.download = `dressed-copia-${hoy()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
};

async function importar(input) {
  const archivo = input.files[0];
  input.value = '';
  if (!archivo) return;
  try {
    const d = JSON.parse(await archivo.text());
    if (d?.app !== 'dressed-pedidos') throw new Error('formato');
    // Decimos QUÉ trae el archivo: así te das cuenta si elegiste otro
    const trae = TIPOS.filter(t => Object.keys(d[t] || {}).length).map(t => `${Object.keys(d[t]).length} ${t}`).join(', ');
    const n = fusionar(d);
    dibujar();
    aviso(!trae ? 'Ese archivo está vacío' : n ? `Listo: se importaron ${n} (el archivo trae ${trae})` : `Ya tenías todo lo de ese archivo (${trae})`);
  } catch (e) {
    console.error(e);
    aviso('Ese archivo no es una copia de Dressed. Elegí el .json correcto.');
  }
}

// ---------- Escuchar a la persona ----------
// Un solo "oído" para toda la página en vez de uno por botón: como las
// listas se vuelven a dibujar, los botones nuevos funcionan sin hacer nada.
document.addEventListener('click', e => {
  const b = e.target.closest('[data-accion]');
  if (b) ACCIONES[b.dataset.accion]?.(b);
  else if (modal.open && !e.target.closest('.con-lista')) cerrarSugerencias();
});

document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.cambio === 'importar') importar(t);
  if (t.dataset.cambio === 'periodo') {
    ui.periodo = t.value;
    try { localStorage.setItem('dressed-periodo', t.value); } catch { /* sin lugar: vale hasta cerrar */ }
    dibujar();
  }
  if (t.dataset.cambio === 'regla-aviso') {
    reglaAviso[t.dataset.campo] = Number(t.value);
    try { localStorage.setItem(CLAVE_AVISOS, JSON.stringify(reglaAviso)); } catch { /* sin lugar: vale hasta cerrar */ }
    dibujar();
  }
  if (t.dataset.cambio === 'canje') {
    guardar([['clientes', { ...datos.clientes[t.dataset.id], [t.dataset.campo]: t.checked }]]);
    dibujar();
  }
  if (t.dataset.cambio === 'estado') {
    guardar([['pedidos', { ...datos.pedidos[t.dataset.id], estado: t.value }]]);
    dibujar();
  }
});

$('#buscar').addEventListener('input', e => { ui.busqueda = e.target.value; dibujar(); });

modal.addEventListener('input', e => {
  const t = e.target;
  tocado = true;
  error('');
  if ('plata' in t.dataset) { // puntos de miles mientras escribís
    const n = aNumero(t.value);
    t.value = n ? n.toLocaleString('es-AR') : '';
  }
  if (abierto.tipo === 'cliente' && t.name === 'contacto') { // el botón sigue al número que estás escribiendo
    const chat = modal.querySelector('[data-chat]');
    chat.href = linkWhatsApp(t.value);
    chat.hidden = !linkWhatsApp(t.value);
  }
  if (abierto.tipo === 'pago') refrescarPago();
  if (abierto.tipo === 'borrar') refrescarBorrar();
  if (abierto.tipo !== 'pedido') return;
  if (t.name === 'tipoCliente') { cambiarTipoCliente(); f('cliente').focus(); }
  if (t.name === 'suma') abierto.sumaAMano = true;
  if (t.name === 'promo') abierto.sumaAMano = false; // otra promo: volvemos a sugerir
  if (t.name === 'cliente') {
    sugerir();
    const c = clienteExacto(t.value);
    if (c && !abierto.tarjetaAMano) f('tarjeta').checked = c.tarjeta;
  }
  if (t.name === 'tarjeta') abierto.tarjetaAMano = true;
  if (t.name === 'prendas') abierto.prendasAMano = true;
  // Contamos las prendas por vos, salvo que ya hayas corregido el número
  if (t.name === 'producto' && !abierto.prendasAMano) f('prendas').value = contarPrendas(t.value);
  refrescarPedido();
});

modal.addEventListener('keydown', e => { if (e.target.name === 'cliente') teclasSugerencias(e); });
// La lista se abre al entrar al campo y se cierra al salir. El mousedown evita
// que el campo pierda el foco (y la lista se cierre) antes de que llegue tu clic.
modal.addEventListener('focusin', e => { if (e.target.name === 'cliente') sugerir(); });
modal.addEventListener('focusout', e => { if (e.target.name === 'cliente') cerrarSugerencias(); });
modal.addEventListener('mousedown', e => { if (e.target.closest('#sugerencias li')) e.preventDefault(); });

// Enter en "nueva promoción" agrega la promo en vez de guardar el pedido
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || !e.target.dataset?.promo) return;
  e.preventDefault();
  ACCIONES['agregar-promo'](e.target);
});

modal.addEventListener('submit', e => {
  e.preventDefault(); // que el navegador no recargue la página
  ({ pedido: guardarPedido, pago: guardarPago, cliente: guardarCliente, borrar: borrarCliente, proveedor: guardarProveedor, promo: guardarPromo })[abierto.tipo]?.();
});

// Atajo: la tecla N abre un pedido nuevo (si no estás escribiendo)
document.addEventListener('keydown', e => {
  if (e.key.toLowerCase() !== 'n' || e.ctrlKey || e.metaKey || e.altKey || modal.open) return;
  if (e.target.matches('input, select, textarea')) return;
  e.preventDefault();
  nuevoPedido();
});

// Otra pestaña cambió la libreta: la releemos para no pisarla
addEventListener('storage', e => { if (e.key === CLAVE) { datos = leerLibreta(); dibujar(); } });
addEventListener('hashchange', () => ir(location.hash.slice(1)));
addEventListener('online', () => { dibujarNube(); window.nube?.subir(); });
addEventListener('offline', dibujarNube);

// ---------- Lo que nube.js puede usar ----------
window.app = {
  aviso, dibujar,
  // Cambió algo en las tarjetas publicadas: si tenés el QR abierto, se actualiza
  tarjetasCambiaron() { if (abierto?.tipo === 'qr') modal.innerHTML = formQR(); },
  setNube(cambios) {
    Object.assign(ui.nube, cambios);
    if (ui.vista === 'ajustes') dibujar(); else dibujarNube();
  },
};

const periodoGuardado = localStorage.getItem('dressed-periodo');
if (periodoGuardado && Object.hasOwn(PERIODOS, periodoGuardado)) ui.periodo = periodoGuardado;
ir(location.hash.slice(1));

// Service worker: guarda la página en el dispositivo para abrirla sin internet
// y, cuando hay una versión nueva, la carga sola (sin Ctrl + F5).
if ('serviceWorker' in navigator) {
  const habia = !!navigator.serviceWorker.controller; // la primera visita no cuenta como actualización
  let lista = false;
  // Nunca con una ventana abierta: perderías lo que estás escribiendo
  const actualizar = () => { if (lista && !modal.open) location.reload(); };
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (habia) { lista = true; actualizar(); } });
  modal.addEventListener('close', () => setTimeout(actualizar, 5000)); // deja ver el aviso de "guardado"
  navigator.serviceWorker.register('sw.js').then(r => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); });
  }).catch(e => console.warn('Sin modo offline', e));
}
