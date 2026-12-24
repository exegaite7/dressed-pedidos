// =========================================================
// PANTALLAS.JS — Convierte los datos en HTML
//
// Cada función recibe datos y DEVUELVE texto HTML. No guardan ni
// cambian nada: eso lo hace app.js. Así, si algo se ve mal el
// problema está acá, y si se guarda mal está en app.js o datos.js.
// =========================================================
'use strict';

// Todo texto escrito por una persona pasa por esc(). Si no, un nombre con
// "<" podría romper la página o ejecutar código (ataque llamado XSS).
const esc = t => String(t ?? '').replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[x]));
const icono = nombre => `<svg class="icono" aria-hidden="true"><use href="#i-${nombre}"/></svg>`;
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const rayo = (clase = '') => `<svg class="rayo ${clase}" viewBox="-3 -3 52 172" aria-hidden="true"><path d="M2 14 30 0 26 58 46 49 28 166 26 85 0 97Z"/></svg>`;

function rayos(c, grande = false) {
  const pts = puntosDe(c);
  const sellos = Array.from({ length: META_REMERA }, (_, i) => {
    const premio = i + 1 === META_DIEZ ? '10%' : i + 1 === META_REMERA ? 'Remera' : '';
    return `<span class="sello">${rayo(i < pts ? 'lleno' : '')}${grande ? `<small>${premio}</small>` : ''}</span>`;
  }).join('');
  return `<span class="rayos ${grande ? 'grandes' : ''}" role="img" aria-label="${pts} de ${META_REMERA} compras">${sellos}</span>`;
}

const vacioHTML = (titulo, detalle, boton = '') => `<div class="vacio"><h2>${titulo}</h2><p>${detalle}</p>${boton}</div>`;
const sinDatos = () => vacioHTML('Todavía no hay pedidos', 'Traé los de Notion con el archivo de importación, o cargá el primero con “Nuevo pedido”.',
  '<button class="boton" data-accion="ir" data-vista="ajustes">Importar archivo</button>');

// ---------- Me deben ----------
function vistaDeudas(ui) {
  const todos = deudores();
  const total = todos.reduce((a, g) => a + g.deuda, 0);
  const cantidad = todos.reduce((a, g) => a + g.pedidos.length, 0);
  const q = simple(ui.busqueda);
  const lista = todos.filter(g => !q || simple([g.nombre, ...g.pedidos.map(p => `${nombreDe(p)} ${p.producto} #${p.num}`)].join(' ')).includes(q));
  const masViejo = g => Math.min(...g.pedidos.map(p => p.num));
  lista.sort(ui.filtro === 'viejas' ? (a, b) => masViejo(a) - masViejo(b) : (a, b) => b.deuda - a.deuda);

  return {
    cabecera: `<h1>Cuentas</h1><p class="bajada">Quién te debe y cuánto</p>
      <div class="ficha roja total"><p class="ficha-nombre">${icono('cobrar')}Por cobrar</p><p class="ficha-valor">${plata(total)}</p>
      <p class="sublinea">${todos.length ? `${plural(todos.length, 'persona', 'personas')}, ${plural(cantidad, 'pedido', 'pedidos')} sin terminar de pagar` : 'No hay pagos pendientes'}</p></div>`,
    filtros: [['monto', 'Mayor deuda'], ['viejas', 'Más vieja']],
    lista: !pedidos().length ? sinDatos()
      : !todos.length ? vacioHTML('Nadie te debe nada', 'Cuando cargues un pedido sin pagar completo, aparece acá.')
      : !lista.length ? vacioHTML('Sin resultados', 'Nadie que te deba coincide con esa búsqueda.')
      : lista.map(deudorHTML).join(''),
  };
}

function deudorHTML(g) {
  const detalle = g.pedidos.map(p => enLinea(p.producto)).filter(Boolean).join(' y ');
  const contacto = g.cliente?.contacto || g.pedidos.find(p => p.contacto)?.contacto;
  const wa = linkWhatsApp(contacto, `Hola ${g.nombre}! Te escribo de Dressed. Te quedó un saldo de ${plata(g.deuda)}${detalle ? ` por ${detalle}` : ''}. Gracias!`);
  return `<article class="deudor">
    <div class="deudor-quien">${avatar(g.nombre)}<div>
      <h2>${g.cliente ? `<button class="enlace" data-accion="ver-cliente" data-id="${esc(g.cliente.id)}">${esc(g.nombre)}</button>` : esc(g.nombre)}</h2>
      ${wa ? `<a class="sublinea" href="${esc(wa)}" target="_blank" rel="noopener">Recordarle por WhatsApp</a>` : ''}
    </div></div>
    <p class="deudor-monto">${plata(g.deuda)}</p>
    <ul class="deudor-pedidos">${g.pedidos.map(p => {
      const pago = pagado(p);
      const ultimo = ultimoPago(p);
      return `<li>
        <div>
          <button class="enlace renglones" data-accion="editar" data-id="${esc(p.id)}">#${p.num} ${esc(p.producto || 'Sin detalle')}</button>
          <p class="sublinea">${pago ? `Pagó ${plata(pago)} de ${plata(p.total)}${ultimo ? `, último pago ${fechaCorta(ultimo)}` : ''}` : `No pagó nada de ${plata(p.total)}`}</p>
          ${p.recordatorio ? `<p class="nota">${esc(p.recordatorio)}</p>` : ''}
        </div>
        <button class="boton" data-accion="pagar" data-id="${esc(p.id)}" aria-label="Registrar pago del pedido ${p.num}">Registrar pago</button>
      </li>`;
    }).join('')}</ul>
  </article>`;
}

// ---------- Pedidos ----------
const FILTROS_PEDIDOS = {
  todos: ['Todos', () => true],
  deuda: ['Con deuda', p => resta(p) > 0],
  Pendiente: ['Pendientes', p => p.estado === 'Pendiente'],
  'En proceso': ['En proceso', p => p.estado === 'En proceso'],
  Entregado: ['Entregados', p => p.estado === 'Entregado'],
};

// Aplica el filtro elegido y la búsqueda. Lo usan Pedidos y el Dashboard.
function filtrarPedidos(ui) {
  const todos = pedidos();
  const [, pasa] = FILTROS_PEDIDOS[ui.filtro] || FILTROS_PEDIDOS.todos;
  const q = simple(ui.busqueda);
  return {
    todos,
    lista: todos.filter(pasa).filter(p => !q ||
      simple(`#${p.num} ${p.nombre} ${cliente(p.clienteId)?.nombre || ''} ${p.producto} ${p.talle} ${p.contacto} ${p.recordatorio}`).includes(q)),
    filtros: Object.entries(FILTROS_PEDIDOS).map(([k, [nombre, f]]) => [k, nombre, todos.filter(f).length]),
  };
}
const tablaPedidos = (todos, lista) => (!todos.length ? sinDatos()
  : !lista.length ? vacioHTML('Sin resultados', 'Probá con otro nombre, producto o número.')
  : `<div class="tabla"><div class="fila titulos" aria-hidden="true"><span>N°</span><span>Cliente</span><span>Pedido</span><span>Estado</span><span class="der">Total</span><span class="der">Pago</span></div>${lista.map(filaPedido).join('')}</div>`);

function vistaPedidos(ui) {
  const { todos, lista, filtros } = filtrarPedidos(ui);
  return {
    cabecera: '<h1>Pedidos</h1><p class="bajada">El más nuevo arriba de todo</p>',
    buscar: 'Buscar cliente, pedido o producto',
    filtros,
    lista: tablaPedidos(todos, lista),
  };
}

const avatar = nombre => `<span class="avatar" aria-hidden="true">${esc(([...nombre.trim()][0] || '?').toUpperCase())}</span>`;

function filaPedido(p) {
  const c = cliente(p.clienteId);
  const debe = resta(p);
  // Si en Notion lo anotaste con otro nombre, mostramos a qué tarjeta le suma
  const otro = c && p.nombre && !simple(c.nombre).includes(simple(p.nombre).split(' ')[0]);
  return `<div class="fila">
    <span class="num">#${p.num}</span>
    <div class="celda-cliente">${avatar(nombreDe(p))}<div><button class="enlace cubre" data-accion="editar" data-id="${esc(p.id)}" data-foco="ped-${esc(p.id)}">${esc(nombreDe(p))}</button>
      ${otro ? `<p class="sublinea">Tarjeta de ${esc(c.nombre)}</p>` : ''}</div></div>
    <div class="celda-producto"><span class="renglones">${esc(p.producto || 'Sin detalle')}</span>${p.talle ? `<p class="sublinea renglones">${esc(p.talle)}</p>` : ''}
      ${p.recordatorio ? `<p class="nota">${esc(p.recordatorio)}</p>` : ''}</div>
    <select class="estado" data-cambio="estado" data-id="${esc(p.id)}" data-foco="est-${esc(p.id)}" data-estado="${p.estado}" aria-label="Estado del pedido ${p.num}">
      ${ESTADOS.map(e => `<option ${e === p.estado ? 'selected' : ''}>${e}</option>`).join('')}</select>
    <span class="der celda-total">${plata(p.total)}</span>
    <span class="der celda-pago">${debe
      ? `<button class="debe" data-accion="pagar" data-id="${esc(p.id)}" aria-label="Debe ${plata(debe)}. Registrar pago">Debe ${plata(debe)}</button>`
      : '<span class="chip verde">Pagado</span>'}</span>
  </div>`;
}

// ---------- Clientes: la agenda ----------
const FILTROS_CLIENTES = {
  todos: ['Todos', () => true],
  deuda: ['Con deuda', c => deudaDe(c.id) > 0],
  sin: ['Sin tarjeta', c => !c.tarjeta],
};

// Lo usan Clientes y Tarjeta: aplica el filtro elegido y lo que escribiste en Buscar
function filtrarClientes(ui, filtros) {
  const todos = clientes();
  const [, pasa] = filtros[ui.filtro] || filtros.todos;
  const ids = ui.busqueda.trim() ? new Set(buscarClientes(ui.busqueda).map(c => c.id)) : null;
  return {
    todos,
    lista: todos.filter(pasa).filter(c => !ids || ids.has(c.id)),
    filtros: Object.entries(filtros).map(([k, [nombre, f]]) => [k, nombre, todos.filter(f).length]),
  };
}
const sinClientes = () => vacioHTML('Todavía no hay clientes', 'Agregá uno acá, o registralo mientras cargás un pedido.');
const sinCoincidencias = () => vacioHTML('Sin resultados', 'Ningún cliente coincide.');

// Abre el chat con el cliente. En la ficha está siempre, aunque escondido: aparece
// apenas escribís un número válido. En la lista, solo si lo tiene.
function botonChat(c, siempre = false) {
  const url = linkWhatsApp(c.contacto);
  return url || siempre ? `<a class="boton chat" data-chat ${url ? `href="${esc(url)}"` : 'hidden'} target="_blank" rel="noopener noreferrer" title="Abrir WhatsApp" aria-label="Abrir WhatsApp con ${esc(c.nombre)}">${icono('whatsapp')}</a>` : '';
}

function vistaClientes(ui) {
  const { todos, lista, filtros } = filtrarClientes(ui, FILTROS_CLIENTES);
  return {
    cabecera: `<div class="cabecera-accion"><div><h1>Clientes</h1><p class="bajada">${plural(todos.length, 'registrado', 'registrados')}</p></div>
      <button class="boton" data-accion="nuevo-cliente">Agregar cliente</button></div>`,
    filtros,
    lista: !todos.length ? sinClientes() : !lista.length ? sinCoincidencias()
      : `<div class="tabla">${lista.map(c => {
        const deuda = deudaDe(c.id);
        const ultima = ultimaCompra(c.id);
        return `<div class="fila fila-cliente">
          <div class="celda-cliente">${avatar(c.nombre)}<div><button class="enlace cubre" data-accion="ver-cliente" data-id="${esc(c.id)}" data-foco="cli-${esc(c.id)}">${esc(c.nombre)}</button>
            ${c.contacto || c.notas ? `<p class="sublinea">${esc([c.contacto, c.notas].filter(Boolean).join(' · '))}</p>` : ''}</div></div>
          <span class="sublinea">${plural(pedidosDe(c.id).length, 'pedido', 'pedidos')}${ultima ? `, último ${fechaCorta(ultima)}` : ''}</span>
          <div class="links">${deuda ? `<span class="chip rojo">Debe ${plata(deuda)}</span>` : ''}${botonChat(c)}</div>
        </div>`;
      }).join('')}</div>`,
  };
}

// ---------- Tarjeta de fidelidad: la misma grilla que tenías en Notion ----------
const FILTROS_TARJETA = {
  todos: ['Todos', () => true],
  premio: ['Con premio', c => premiosDe(c).length > 0],
  cerca: ['Les falta 1', c => c.tarjeta && [META_DIEZ - 1, META_REMERA - 1].includes(puntosDe(c))],
  sin: ['Sin tarjeta', c => !c.tarjeta],
  no: ['No puede consultar', c => tarjetasPublicas().problemas.has(c.id)],
};

function vistaTarjeta(ui) {
  const { todos, lista, filtros } = filtrarClientes(ui, FILTROS_TARJETA);
  lista.sort((a, b) => b.tarjeta - a.tarjeta || puntosDe(b) - puntosDe(a));
  return {
    cabecera: `<div class="cabecera-accion"><div><h1>Tarjeta de fidelidad</h1><p class="bajada">${META_DIEZ} compras: 10% de descuento. ${META_REMERA} compras: remera gratis.</p></div>
      <button class="boton" data-accion="ver-qr">QR para clientes</button></div>`,
    filtros,
    lista: !todos.length ? sinClientes() : !lista.length ? sinCoincidencias()
      : `<div class="tabla"><div class="fila fila-tarjeta titulos" aria-hidden="true"><span>Cliente</span><span>Compras</span><span></span><span>Premio</span><span>Usó 10%</span><span>Usó remera</span></div>${lista.map(filaTarjeta).join('')}</div>`,
  };
}

function filaTarjeta(c) {
  const pts = puntosDe(c);
  const premio = premiosDe(c)[0];
  const ultima = ultimaCompra(c.id);
  // Solo se puede tildar un premio que ya ganó
  const canje = (nombre, etiqueta, meta) => `<label class="canje"><input type="checkbox" data-cambio="canje" data-campo="${nombre}" data-id="${esc(c.id)}" data-foco="${nombre}-${esc(c.id)}"
    aria-label="${esc(c.nombre)}: ya usó ${etiqueta}" ${c[nombre] ? 'checked' : ''} ${pts < meta && !c[nombre] ? 'disabled' : ''}><span class="solo-cel">Usó ${etiqueta}</span></label>`;
  return `<div class="fila fila-tarjeta">
    <div class="celda-cliente">${avatar(c.nombre)}<div><button class="enlace cubre" data-accion="ver-cliente" data-id="${esc(c.id)}" data-foco="tar-${esc(c.id)}">${esc(c.nombre)}</button>
      ${ultima ? `<p class="sublinea">Última compra ${fechaCorta(ultima)}</p>` : ''}</div></div>
    ${c.tarjeta ? `${rayos(c)}<span class="puntos">${pts}</span>
      <span class="premio">${premio ? esc(premio) : ''}</span>
      ${canje('uso10', '10%', META_DIEZ)}${canje('usoRemera', 'remera', META_REMERA)}` : '<span class="sublinea sin-tarjeta">Sin tarjeta</span>'}
  </div>`;
}

// ---------- Proveedores ----------
function vistaProveedores(ui) {
  const todos = proveedores();
  const q = simple(ui.busqueda);
  const usados = tiposDeProducto().filter(t => todos.some(v => v.productos.includes(t)));
  const tipo = usados.includes(ui.filtro) ? ui.filtro : '';
  const lista = todos.filter(v => !tipo || v.productos.includes(tipo))
    .filter(v => !q || simple([v.nombre, v.localidad, v.otro, v.instagram, v.notas, ...v.productos].join(' ')).includes(q));
  return {
    cabecera: `<div class="cabecera-accion"><div><h1>Proveedores</h1><p class="bajada">${plural(todos.length, 'registrado', 'registrados')}</p></div>
      <button class="boton" data-accion="nuevo-proveedor">Agregar proveedor</button></div>`,
    buscar: 'Buscar proveedor, producto o lugar',
    filtros: [['todos', 'Todos', todos.length], ...usados.map(t => [t, t, todos.filter(v => v.productos.includes(t)).length])],
    lista: !todos.length ? vacioHTML('Todavía no hay proveedores', 'Agregá uno acá, o traé los de Notion con el archivo importar-proveedores.json.',
        '<label class="boton archivo">Importar archivo<input type="file" accept=".json,application/json" data-cambio="importar"></label>')
      : !lista.length ? vacioHTML('Sin resultados', 'Ningún proveedor coincide.')
      : `<div class="tabla">${lista.map(filaProveedor).join('')}</div>`,
  };
}

const linksProveedor = v => [['WhatsApp', linkWhatsApp(v.whatsapp, 'Hola! Te escribo de Dressed.')], ['Instagram', linkInstagram(v.instagram)], ['Web', linkWeb(v.web)]]
  .filter(([, url]) => url)
  .map(([cartel, url]) => `<a class="boton chico" href="${esc(url)}" target="_blank" rel="noopener noreferrer" aria-label="${cartel} de ${esc(v.nombre)}">${cartel}</a>`).join('');

function filaProveedor(v) {
  return `<div class="fila fila-proveedor">
    <div class="celda-cliente">${avatar(v.nombre)}<div><button class="enlace cubre" data-accion="ver-proveedor" data-id="${esc(v.id)}" data-foco="prov-${esc(v.id)}">${esc(v.nombre)}</button>
      ${v.localidad ? `<p class="sublinea">${esc(v.localidad)}</p>` : ''}</div></div>
    <div class="celda-detalle">${v.productos.length ? `<p>${esc(v.productos.join(', '))}</p>` : ''}${v.notas ? `<p class="sublinea recorte">${esc(v.notas)}</p>` : ''}</div>
    <div class="links">${linksProveedor(v)}</div>
  </div>`;
}

// ---------- Ajustes ----------
function vistaAjustes(ui) {
  const n = Object.keys(datos.pendientes).length;
  const cuenta = {
    apagada: '<p>Todavía no está conectada. Los datos quedan solo en este dispositivo hasta que sigas los pasos del archivo README.</p>',
    cargando: '<p>Conectando…</p>',
    fuera: '<p>Entrá con tu cuenta de Google en la PC y en el celular para ver lo mismo en los dos.</p><button class="boton" data-accion="entrar">Entrar con Google</button>',
    dentro: `<p>Conectado como ${esc(ui.nube.usuario)}. ${n ? plural(n, 'cambio por subir', 'cambios por subir') + '.' : ui.nube.bajando ? 'Bajando tus datos…' : 'Todo al día.'}</p><button class="boton" data-accion="salir">Cerrar sesión</button>`,
  }[ui.nube.estado];
  const w = ui.nube.web;
  const web = ui.nube.estado !== 'dentro' ? 'Entrá con tu cuenta de Google para traer las ventas.' : !w ? 'Conectando con la tienda…'
    : w.error ? 'No se pudo conectar con la tienda. Se vuelve a probar sola cada 2 minutos.'
    : `Conectada: ${plural(w.ventas, 'venta cobrada', 'ventas cobradas')}.${w.prueba ? ` Además hay ${w.prueba} de prueba, que no se anotan.` : ''}`;
  return {
    cabecera: '<h1>Ajustes</h1>',
    filtros: null,
    lista: `<div class="ajustes">
      <section><h2>Promociones</h2><p>Son las que podés elegir al cargar un pedido.</p>
        <ul class="pagos promos">${promos().map(x => `<li><div><p>${esc(x.nombre)}</p><p class="sublinea">${reglaPromo(x)}</p></div><div class="promo-botones"><button class="enlace" data-accion="editar-promo" data-id="${esc(x.id)}" data-foco="promo-${esc(x.id)}" aria-label="Editar ${esc(x.nombre)}">Editar</button><button class="enlace rojo" data-accion="quitar-promo" data-id="${esc(x.id)}" aria-label="Quitar ${esc(x.nombre)}">Quitar</button></div></li>`).join('') || '<li class="sublinea">No hay promociones</li>'}</ul>
        ${promoNueva()}</section>
      <section><h2>PC y celular</h2>${cuenta}${ui.nube.error ? `<p class="error">${esc(ui.nube.error)}</p>` : ''}</section>
      <section><h2>Tienda web</h2><p>Las ventas de la página se anotan solas en Pedidos mientras tenés esto abierto.</p><p>${web}</p></section>
      <section><h2>Importar</h2><p>Sirve para el archivo de Notion y para recuperar una copia. No duplica: si algo ya está, queda la versión más nueva.</p>
        <label class="boton archivo">Elegir archivo<input type="file" accept=".json,application/json" data-cambio="importar"></label></section>
      <section><h2>Copia de seguridad</h2><p>Descarga todos tus pedidos y clientes en un archivo. Tiene datos de tus clientes: guardalo en un lugar privado.</p>
        <button class="boton" data-accion="exportar">Descargar copia</button></section>
    </div>`,
  };
}

// ---------- Gráficos ----------
// Son SVG: dibujos hechos con coordenadas, donde y = 0 es ARRIBA. Por eso
// a más ventas, menor es el número de y.

// Une los puntos con una curva que nunca se pasa de ellos. Una curva común
// "rebota" y mostraría ventas negativas al lado de un día en cero.
function curva(pts) {
  const n = pts.length;
  if (n < 2) return n ? `M${pts[0][0]} ${pts[0][1]}` : '';
  const pend = pts.slice(1).map((p, i) => (p[1] - pts[i][1]) / (p[0] - pts[i][0]));
  const m = pts.map((_, i) => {
    if (i === 0) return pend[0];
    if (i === n - 1) return pend[n - 2];
    const [a, b] = [pend[i - 1], pend[i]];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b); // en los picos, plana
  });
  return `M${pts[0][0]} ${pts[0][1]}` + pts.slice(1).map(([x, y], i) => {
    const [x0, y0] = pts[i];
    const d = (x - x0) / 3;
    return `C${[x0 + d, y0 + m[i] * d, x - d, y - m[i + 1] * d, x, y].map(v => v.toFixed(1)).join(' ')}`;
  }).join('');
}

// Busca un escalón "redondo" para el eje: 1, 2, 2,5 o 5 seguido de ceros
function escalon(max) {
  const bruto = (max || 1000) / 4;
  const potencia = 10 ** Math.floor(Math.log10(bruto));
  return [1, 2, 2.5, 5, 10].find(x => x * potencia >= bruto) * potencia;
}

const plataEje = (n, angosto) => (!angosto ? plata(n) : n >= 1e6 ? `$${(n / 1e6).toLocaleString('es-AR')} M` : n ? `$${(n / 1e3).toLocaleString('es-AR')} mil` : '$0');

// tipo: 'linea' o 'barras'. El ancho lo mide app.js en la pantalla real.
function grafico(serie, ancho, tipo) {
  const angosto = ancho < 480;
  const alto = angosto ? 230 : 270;
  const [izq, der, arr, aba] = [angosto ? 58 : 82, 14, 52, 28];
  const paso = escalon(Math.max(...serie.map(s => s.ventas)));
  const tope = Math.max(paso, Math.ceil(Math.max(...serie.map(s => s.ventas)) / paso) * paso);
  const banda = (ancho - izq - der) / serie.length;
  const x = i => izq + banda * (i + .5);
  const y = v => alto - aba - (v / tope) * (alto - arr - aba);
  const base = y(0);
  const pico = serie.reduce((a, s, i) => (s.ventas > serie[a].ventas ? i : a), 0);
  const cada = Math.ceil(serie.length / Math.max(2, Math.floor((ancho - izq) / 68))); // que los carteles no se pisen
  const pts = serie.map((s, i) => [x(i), y(s.ventas)]);
  const grosor = Math.min(24, banda * .6);

  let ejes = '';
  for (let v = 0; v <= tope + 1; v += paso) ejes += `<line class="guia" x1="${izq}" x2="${ancho - der}" y1="${y(v)}" y2="${y(v)}"/><text x="${izq - 10}" y="${y(v) + 4}" text-anchor="end">${plataEje(v, angosto)}</text>`;
  serie.forEach((s, i) => { if ((serie.length - 1 - i) % cada === 0) ejes += `<text x="${x(i)}" y="${alto - 8}" text-anchor="middle">${esc(s.corto)}</text>`; });

  const trazo = tipo === 'linea'
    ? `<path class="area" d="${curva(pts)}L${pts.at(-1)[0]} ${base}L${pts[0][0]} ${base}Z"/><path class="linea" d="${curva(pts)}"/>`
    : serie.map((s, i) => { // barra con las puntas de arriba redondeadas
      const h = base - y(s.ventas); const q = Math.min(4, h); const a = x(i) - grosor / 2;
      return h ? `<path class="barra-g" d="M${a} ${base}v${-(h - q)}q0 ${-q} ${q} ${-q}h${grosor - 2 * q}q${q} 0 ${q} ${q}v${h - q}z"/>` : '';
    }).join('');

  // Cada punto tiene una franja invisible de arriba a abajo: alcanza con
  // acercar el mouse (o el dedo) para ver el cartel. Lo muestra el CSS.
  const carteles = serie.map((s, i) => {
    const w = Math.max(112, s.nombre.length * 7 + 20);
    const gx = Math.min(Math.max(x(i) - w / 2, 2), ancho - w - 2);
    const gy = y(s.ventas) - 52;
    return `<g class="punto ${i === pico && s.ventas ? 'pico' : ''}"><rect class="zona" x="${x(i) - banda / 2}" y="0" width="${banda}" height="${alto}"/>
      <g class="globo">${tipo === 'linea' ? `<line class="marca-v" x1="${x(i)}" x2="${x(i)}" y1="${y(s.ventas)}" y2="${base}"/><circle cx="${x(i)}" cy="${y(s.ventas)}" r="5"/>` : ''}
      <rect x="${gx}" y="${gy}" width="${w}" height="42" rx="8"/><text x="${gx + 10}" y="${gy + 17}">${esc(s.nombre)}</text><text class="globo-valor" x="${gx + 10}" y="${gy + 34}">${plata(s.ventas)}</text></g></g>`;
  }).join('');

  return `<svg width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}" role="img" aria-label="Ventas. El pico fue ${esc(serie[pico].nombre)} con ${plata(serie[pico].ventas)}">
    <defs><linearGradient id="degrade" x1="0" y1="0" x2="0" y2="1"><stop class="d1" offset="0"/><stop class="d2" offset="1"/></linearGradient></defs>${ejes}${trazo}${carteles}</svg>`;
}

// La lineita de cada ficha: solo la forma, sin números
function chispa(valores) {
  if (valores.length < 2) return '';
  const tope = Math.max(...valores, 1);
  const pts = valores.map((v, i) => [(i / (valores.length - 1)) * 100, 34 - (v / tope) * 30]);
  return `<svg class="chispa" viewBox="0 0 100 36" preserveAspectRatio="none" aria-hidden="true"><path class="area" d="${curva(pts)}L100 36L0 36Z"/><path class="linea" d="${curva(pts)}"/></svg>`;
}

// ---------- Dashboard ----------
function variacion(ahora, antes) {
  if (!antes) return '<p class="sublinea">&nbsp;</p>';
  const pct = ((ahora - antes) / antes) * 100;
  const signo = pct > 0 ? '+' : pct < 0 ? '−' : '';
  return `<p class="sublinea"><strong class="${pct < 0 ? 'rojo' : 'pago-ok'}">${pct < 0 ? '↘' : '↗'} ${signo}${Math.abs(pct).toLocaleString('es-AR', { maximumFractionDigits: 0 })}%</strong> vs. los días anteriores</p>`;
}

const ficha = (color, ico, nombre, valor, pie, dibujo = '') => `<div class="ficha ${color}"><p class="ficha-nombre">${icono(ico)}${nombre}</p><p class="ficha-valor">${valor}</p>${pie}${dibujo}</div>`;

function dona(lista) {
  const partes = [['Entregado', 'Entregados', 'verde'], ['En proceso', 'En proceso', 'azul'], ['Pendiente', 'Pendientes', 'amarillo']]
    .map(([estado, nombre, color]) => ({ estado, nombre, color, n: lista.filter(p => p.estado === estado).length }));
  const conDeuda = lista.filter(p => resta(p)).length;
  const pct = n => (lista.length ? `${((n / lista.length) * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 })}%` : '');
  const presentes = partes.filter(x => x.n).length;
  let desde = 0;
  const arcos = partes.map(x => {
    if (!x.n) return '';
    const largo = (x.n / lista.length) * 100;
    const aire = presentes > 1 ? .8 : 0; // separación para distinguir las partes
    const arco = `<circle class="${x.color}" cx="50" cy="50" r="41" pathLength="100" ${aire ? `stroke-dasharray="${Math.max(.5, largo - aire)} 100" stroke-dashoffset="${-desde}"` : ''}/>`;
    desde += largo;
    return arco;
  }).join('');
  const renglon = (filtro, nombre, color, n) => `<li><button data-accion="ir" data-vista="pedidos" data-filtro="${filtro}"><i class="${color}"></i><span>${nombre}</span><strong>${n}</strong><span class="sublinea">${pct(n)}</span></button></li>`;
  return `<div class="dona"><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="pista" cx="50" cy="50" r="41"/>${arcos}<text class="dona-n" x="50" y="51">${lista.length}</text><text class="dona-t" x="50" y="63">${lista.length === 1 ? 'Pedido' : 'Pedidos'}</text></svg>
    <ul class="leyenda">${partes.map(x => renglon(x.estado, x.nombre, x.color, x.n)).join('')}${renglon('deuda', 'Con deuda', 'rojo', conDeuda)}</ul></div>`;
}

const FILAS_DASHBOARD = 8;
const avisoSinFecha = n => (n ? `<p class="sublinea pie-grafico">${plural(n, 'pedido viejo no tiene', 'pedidos viejos no tienen')} fecha y no ${n === 1 ? 'entra' : 'entran'} en el gráfico.</p>` : '');

function vistaDashboard(ui) {
  const { todos, lista, filtros } = filtrarPedidos(ui);
  const d = resumen(ui.periodo);
  const deben = deudores();
  const val = k => d.serie.map(s => s[k]);
  return {
    cabecera: `<div class="cabecera-accion"><div><h1>Dashboard</h1><p class="bajada">Resumen general de pedidos y cuentas</p></div>
        <label class="periodo">${icono('calendario')}<select data-cambio="periodo" data-foco="periodo" aria-label="Período">${Object.entries(PERIODOS).map(([k, t]) => `<option value="${k}" ${k === ui.periodo ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
      <div class="fichas">
        ${ficha('dorada', 'ventas', 'Total de ventas', plata(d.ahora.ventas), variacion(d.ahora.ventas, d.antes?.ventas), chispa(val('ventas')))}
        ${ficha('azul', 'pedidos', 'Pedidos', d.ahora.pedidos, variacion(d.ahora.pedidos, d.antes?.pedidos), chispa(val('pedidos')))}
        ${ficha('violeta', 'clientes', 'Clientes que compraron', d.ahora.clientes, variacion(d.ahora.clientes, d.antes?.clientes), chispa(val('clientes')))}
        <button class="ficha roja" data-accion="ir" data-vista="deudas"><span class="ficha-nombre">${icono('cobrar')}Por cobrar hoy</span><span class="ficha-valor">${plata(deben.reduce((a, g) => a + g.deuda, 0))}</span><span class="sublinea">${deben.length ? `${plural(deben.length, 'persona', 'personas')}. <strong>Ver quién debe</strong>` : 'Nadie te debe nada'}</span></button>
      </div>
      <div class="cuadros">
        <section class="cuadro"><h2>Ventas <span>${fechaCorta(d.desde)} al ${fechaCorta(d.hasta)}, ${agrupado(d.desde, d.hasta)}</span></h2><div class="grafico" data-grafico="linea"></div>${avisoSinFecha(d.sinFecha)}</section>
        <section class="cuadro"><h2>Estado de pedidos</h2>${dona(d.lista)}</section>
      </div>`,
    serie: d.serie,
    titulo: 'Últimos pedidos',
    buscar: 'Buscar cliente, pedido o producto',
    filtros,
    lista: tablaPedidos(todos, lista.slice(0, FILAS_DASHBOARD))
      + (lista.length > FILAS_DASHBOARD ? `<button class="boton ver-todos" data-accion="ver-todos">Ver los ${lista.length} pedidos</button>` : ''),
  };
}

// ---------- Reportes ----------
function vistaReportes() {
  const meses = ventasPorMes();
  const mejores = clientes().map(c => ({ c, total: pedidosDe(c.id).reduce((a, p) => a + p.total, 0), n: pedidosDe(c.id).length }))
    .filter(x => x.total).sort((a, b) => b.total - a.total).slice(0, 6);
  return {
    cabecera: `<h1>Reportes</h1><p class="bajada">Cómo viene la marca mes a mes</p>
      <div class="cuadros">
        <section class="cuadro"><h2>Ventas por mes <span>Últimos 12 meses</span></h2><div class="grafico" data-grafico="barras"></div>${avisoSinFecha(pedidos().filter(p => !fechaVenta(p)).length)}</section>
        <section class="cuadro"><h2>Mejores clientes</h2><ol class="mejores">${mejores.map(x => `<li>${avatar(x.c.nombre)}<button class="enlace" data-accion="ver-cliente" data-id="${esc(x.c.id)}">${esc(x.c.nombre)}</button><span><strong>${plata(x.total)}</strong><span class="sublinea">${plural(x.n, 'pedido', 'pedidos')}</span></span></li>`).join('')}</ol></section>
      </div>`,
    serie: meses,
    titulo: 'Detalle por mes',
    filtros: null,
    lista: `<div class="tabla"><div class="fila fila-mes titulos" aria-hidden="true"><span>Mes</span><span class="der">Pedidos</span><span class="der">Ventas</span><span class="der">Promedio por pedido</span></div>${[...meses].reverse().map(m => `<div class="fila fila-mes"><span class="mes">${esc(m.nombre)}</span><span class="der">${m.pedidos}<span class="solo-cel"> ped.</span></span><span class="der">${plata(m.ventas)}</span><span class="der solo-pc">${m.pedidos ? plata(m.ventas / m.pedidos) : '—'}</span></div>`).join('')}</div>`,
  };
}

const VISTAS = { dashboard: vistaDashboard, pedidos: vistaPedidos, clientes: vistaClientes, deudas: vistaDeudas, tarjeta: vistaTarjeta, proveedores: vistaProveedores, reportes: vistaReportes, ajustes: vistaAjustes };

// ---------- Piezas de formulario ----------
const cabezaModal = titulo => `<header class="modal-cabeza"><h2 id="modal-titulo">${titulo}</h2><button type="button" class="cerrar" data-accion="cerrar" aria-label="Cerrar">${icono('cerrar')}</button></header>`;

const pieModal = boton => `<footer class="modal-pie"><p id="resumen" aria-live="polite"></p><p class="error" id="error" role="alert"></p><button class="boton principal">${boton}</button></footer>`;

const opciones = (titulo, nombre, lista, elegido, extra = '') => `<fieldset class="campo"><legend>${titulo}</legend><div class="opciones">${lista.map(x => {
  const [valor, cartel] = Array.isArray(x) ? x : [x, x];
  return `<label><input type="radio" name="${nombre}" value="${esc(valor)}" ${valor === elegido ? 'checked' : ''}><span>${esc(cartel)}</span></label>`;
}).join('')}${extra}</div></fieldset>`;

const campo = (nombre, etiqueta, valor = '', extra = '') => `<div class="campo"><label for="f-${nombre}">${etiqueta}</label><input id="f-${nombre}" name="${nombre}" value="${esc(valor)}" autocomplete="off" ${extra}></div>`;

// Un cuadro con renglones: Enter baja al siguiente en vez de guardar el formulario
const campoLargo = (nombre, etiqueta, valor, ejemplo) => `<div class="campo"><label for="f-${nombre}">${etiqueta}</label><textarea id="f-${nombre}" name="${nombre}" rows="3" maxlength="1000" placeholder="${ejemplo}">${esc(valor)}</textarea></div>`;

const campoPlata = (nombre, etiqueta, valor) => campo(nombre, etiqueta, valor ? valor.toLocaleString('es-AR') : '', 'inputmode="numeric" data-plata placeholder="0"');

const tilde = (nombre, etiqueta, marcado) => `<label class="tilde"><input type="checkbox" name="${nombre}" ${marcado ? 'checked' : ''}> ${etiqueta}</label>`;

const contador = (nombre, etiqueta, valor) => `<div class="campo"><label for="f-${nombre}">${etiqueta}</label><div class="contador">
  <button type="button" data-accion="paso" data-campo="${nombre}" data-paso="-1" aria-label="Restar en ${etiqueta}">−</button>
  <input id="f-${nombre}" name="${nombre}" inputmode="numeric" value="${valor}" autocomplete="off">
  <button type="button" data-accion="paso" data-campo="${nombre}" data-paso="1" aria-label="Sumar en ${etiqueta}">+</button></div></div>`;

// ---------- Promociones ----------
const reglaPromo = x => `Cada ${plural(x.cada, 'prenda', 'prendas')} suma ${plural(x.suma, 'compra', 'compras')}`;

const promoNueva = (oculta = false) => `<div class="promo-nueva" ${oculta ? 'hidden' : ''}>
  <div class="campo"><label for="promo-nombre">Nombre de la promoción</label><input id="promo-nombre" data-promo="nombre" placeholder="3x2" autocomplete="off" maxlength="60"></div>
  <div class="campo"><label for="promo-cada">Cada cuántas prendas</label><input id="promo-cada" data-promo="cada" inputmode="numeric" value="2" autocomplete="off"></div>
  <div class="campo"><label for="promo-suma">Cuántas compras suma</label><input id="promo-suma" data-promo="suma" inputmode="numeric" value="1" autocomplete="off"></div>
  <button type="button" class="boton" data-accion="agregar-promo">Agregar promoción</button></div>`;

// ---------- Ventana: el QR para los clientes ----------
function formQR() {
  const link = linkTarjetas();
  const { listas, problemas } = tarjetasPublicas();
  const n = listas.size;
  const aviso = ui.nube.estado !== 'dentro' ? 'Entrá con tu cuenta de Google en Ajustes para activar las consultas.'
    : ui.nube.tarjetas ? 'Firebase no dejó publicar las tarjetas. Revisá que las reglas estén publicadas.'
    : `${plural(n, 'cliente ya puede', 'clientes ya pueden')} consultar su tarjeta.${problemas.size ? ` ${plural(problemas.size, 'todavía no: mirá', 'todavía no: mirá')} el filtro “No puede consultar”.` : ''}`;
  const mensaje = `Hola! Ya podés ver tu tarjeta de fidelidad de Dressed: escribí tu nombre y apellido y te muestra cuántas compras llevás y tus premios. ${link}`;
  return `<form id="form-qr" novalidate>${cabezaModal('QR para tus clientes')}
    <div class="modal-cuerpo compartir">
      ${qr.svg(link, 'Código QR para consultar la tarjeta')}
      <p>Es el mismo para todos. Lo escanean, escriben su nombre y apellido y ven su tarjeta.</p>
      <p class="ayuda">Muestra las compras y si ya usó el 10% o la remera. No muestra pedidos, deudas ni teléfonos, y no da acceso a tu tablero. Quien sepa el nombre y apellido de otra persona puede ver esa tarjeta.</p>
      <div class="links"><button type="button" class="boton chico" data-accion="copiar-link">Copiar link</button>
        <a class="boton chico" href="https://wa.me/?text=${encodeURIComponent(mensaje)}" target="_blank" rel="noopener">Enviar por WhatsApp</a>
        <a class="boton chico" href="${esc(link)}" target="_blank" rel="noopener">Ver como cliente</a></div>
    </div>
    <footer class="modal-pie"><p id="resumen" aria-live="polite">${aviso}</p><p class="error" id="error" role="alert"></p>
      <button type="button" class="boton principal" data-accion="bajar-qr">Descargar QR</button></footer></form>`;
}

// ---------- Ventana: editar una promoción ----------
function formPromo(x) {
  return `<form id="form-promo" novalidate>${cabezaModal(`Editar ${esc(x.nombre)}`)}
    <div class="modal-cuerpo">
      ${campo('nombre', 'Nombre de la promoción', x.nombre, 'maxlength="60"')}
      <div class="dos">${contador('cada', 'Cada cuántas prendas', x.cada)}${contador('suma', 'Cuántas compras suma', x.suma)}</div>
      <p class="ayuda">El nombre cambia en todos los pedidos. Las compras que ya sumaron tus clientes no se modifican.</p>
    </div>
    ${pieModal('Guardar cambios')}</form>`;
}

// Si el pedido usó una promo que después quitaste, igual la mostramos en ese pedido
function zonaPromo(elegidas) {
  const lista = [...promos(), ...elegidas.map(id => datos.promos[id]).filter(x => x?.borrado)];
  return `<fieldset class="campo"><legend>Promociones que usó (podés marcar varias)</legend><div class="opciones">${lista.map(x =>
    `<label><input type="checkbox" name="promo" value="${esc(x.id)}" ${elegidas.includes(x.id) ? 'checked' : ''}><span>${esc(x.nombre)}</span></label>`).join('')}
    <button type="button" class="enlace" data-accion="abrir-promo" aria-expanded="false">+ Nueva promoción</button></div></fieldset>${promoNueva(true)}`;
}

// ---------- Ventana: pedido ----------
function formPedido(p, esNuevo) {
  const c = cliente(p.clienteId);
  return `<form id="form-pedido" novalidate>
    ${cabezaModal(esNuevo ? 'Nuevo pedido' : `Pedido #${p.num}`)}
    <div class="modal-cuerpo">
      <div class="campo con-lista">
        ${opciones('Cliente', 'tipoCliente', [['registrado', 'Ya registrado'], ['nuevo', 'Cliente nuevo']], !c && p.nombre ? 'nuevo' : 'registrado')}
        <div class="ancla"><input id="f-cliente" name="cliente" value="${esc(c?.nombre || p.nombre)}" autocomplete="off" aria-label="Cliente"
          role="combobox" aria-expanded="false" aria-controls="sugerencias" aria-autocomplete="list">
          <ul id="sugerencias" role="listbox" aria-label="Clientes registrados" hidden></ul></div>
        <p class="ayuda" id="info-cliente" aria-live="polite"></p>
      </div>
      <div class="dos">${campoLargo('producto', 'Qué compró', p.producto, '2 buzos&#10;1 jean')}${campoLargo('talle', 'Talle', p.talle, 'Buzo L&#10;Jean 42')}</div>
      <div id="zona-promo">${zonaPromo(p.promoIds)}</div>
      ${tilde('tarjeta', 'Tiene tarjeta de fidelidad', p.tarjeta)}
      <div class="dos">${contador('prendas', 'Prendas', p.prendas)}${p.puntosEnBase
        ? '<div class="campo"><span class="etiqueta">Compras que suma</span><p class="ayuda">Este pedido vino de Notion y ya está contado. Para corregirlo, cambiá el número en la ficha del cliente.</p></div>'
        : `<div id="zona-suma">${contador('suma', 'Compras que le suma', p.suma)}</div>`}</div>
      <div class="dos">${campoPlata('total', 'Total', p.total)}
        <div class="campo"><label for="f-paga">${esNuevo ? 'Cuánto pagó' : 'Agregar un pago'}</label><div class="con-boton">
          <input id="f-paga" name="paga" inputmode="numeric" data-plata placeholder="0" autocomplete="off">
          <button type="button" class="boton" data-accion="pago-todo">Todo</button></div></div></div>
      ${!esNuevo && p.pagos.length ? `<div class="campo"><span class="etiqueta">Pagos anotados</span><ul class="pagos">${p.pagos.map(x => `<li data-pago="${esc(x.id)}">
        <span>${plata(x.monto)}</span><span class="sublinea">${[x.fecha && fechaCorta(x.fecha), x.metodo].filter(Boolean).map(esc).join(', ') || 'Sin fecha'}</span>
        <button type="button" class="enlace rojo" data-accion="quitar-pago" data-id="${esc(x.id)}">Quitar</button></li>`).join('')}</ul></div>` : ''}
      ${opciones('Método de pago', 'metodo', METODOS, p.metodo)}
      ${opciones('Estado', 'estado', ESTADOS, p.estado)}
      <div class="dos">${campo('contacto', 'WhatsApp o Instagram', p.contacto || c?.contacto || '')}${campo('recordatorio', 'Recordatorio', p.recordatorio)}</div>
      <div class="dos">${campo('num', 'N° de pedido', p.num, 'inputmode="numeric"')}${campo('fecha', esNuevo ? 'Fecha' : 'Fecha del pago que agregás', hoy(), 'type="date"')}</div>
      ${esNuevo ? '' : '<button type="button" class="enlace rojo borrar" data-accion="borrar-pedido">Borrar pedido</button>'}
    </div>
    ${pieModal(esNuevo ? 'Guardar pedido' : 'Guardar cambios')}
  </form>`;
}

// ---------- Ventana: pago ----------
function formPago(p) {
  return `<form id="form-pago" novalidate>${cabezaModal('Registrar pago')}
    <div class="modal-cuerpo">
      <p class="pago-de"><strong>${esc(nombreDe(p))}</strong> debe <strong class="rojo">${plata(resta(p))}</strong></p>
      <p class="sublinea">#${p.num} ${esc(enLinea(p.producto))}</p>
      <div class="dos">${campoPlata('monto', 'Cuánto pagó', resta(p))}${campo('fecha', 'Fecha', hoy(), 'type="date"')}</div>
      ${opciones('Método de pago', 'metodo', METODOS, METODOS.includes(p.metodo) ? p.metodo : METODOS[0])}
    </div>
    ${pieModal('Registrar pago')}</form>`;
}

// ---------- Ventana: proveedor ----------
function formProveedor(v, esNuevo = false) {
  const links = linksProveedor(v);
  return `<form id="form-proveedor" novalidate>${cabezaModal(esNuevo ? 'Agregar proveedor' : esc(v.nombre))}
    <div class="modal-cuerpo">
      ${links ? `<div class="links">${links}</div>` : ''}
      <div class="dos">${campo('nombre', 'Nombre', esNuevo ? '' : v.nombre)}${campo('localidad', 'Localidad', v.localidad)}</div>
      <fieldset class="campo"><legend>Qué vende</legend><div class="opciones">${tiposDeProducto().map(t => `<label><input type="checkbox" name="productos" value="${esc(t)}" ${v.productos.includes(t) ? 'checked' : ''}><span>${esc(t)}</span></label>`).join('')}</div></fieldset>
      ${campo('otroProducto', 'Otro producto que no está en la lista', '', 'placeholder="Camperas"')}
      <div class="dos">${campo('whatsapp', 'WhatsApp', v.whatsapp, 'type="tel" placeholder="11 2345 6789"')}${campo('instagram', 'Instagram', v.instagram, 'autocapitalize="none" placeholder="@marca"')}</div>
      <div class="dos">${campo('web', 'Página web', v.web, 'inputmode="url" autocapitalize="none" placeholder="marca.com.ar"')}${campo('otro', 'Dirección u otro contacto', v.otro)}</div>
      <div class="campo"><label for="f-notas">Notas</label><textarea id="f-notas" name="notas" rows="4" placeholder="Compra mínima, descuentos, envíos">${esc(v.notas)}</textarea></div>
      ${esNuevo ? '' : '<button type="button" class="enlace rojo borrar" data-accion="borrar-proveedor">Borrar proveedor</button>'}
    </div>
    ${pieModal(esNuevo ? 'Guardar proveedor' : 'Guardar cambios')}</form>`;
}

// ---------- Ventana: borrar un cliente que tiene pedidos o compras ----------
function formBorrarCliente(c) {
  const n = pedidosDe(c.id).length;
  const pts = puntosDe(c);
  const deuda = deudaDe(c.id);
  const tiene = [n && plural(n, 'pedido', 'pedidos'), pts && plural(pts, 'compra acumulada', 'compras acumuladas')].filter(Boolean).join(' y ');
  // Arriba los que comparten el nombre de pila: casi siempre el repetido es uno de esos
  const pila = x => simple(x.nombre).split(' ')[0];
  const otros = clientes().filter(x => x.id !== c.id);
  const fila = x => `<option value="${esc(x.id)}">${esc(x.nombre)} (${plural(pedidosDe(x.id).length, 'pedido', 'pedidos')})</option>`;
  const parecidos = otros.filter(x => pila(x) === pila(c));
  return `<form id="form-borrar" novalidate>${cabezaModal('Borrar a ' + esc(c.nombre))}
    <div class="modal-cuerpo">
      <p>Tiene ${tiene}${deuda ? ` y debe <strong class="rojo">${plata(deuda)}</strong>` : ''}.</p>
      ${opciones('¿Qué hacemos con eso?', 'destino', [['pasar', 'Pasarlo a otro cliente'], ['dejar', 'Borrar solo la ficha']], 'pasar')}
      <div class="campo" id="zona-pasar"><label for="f-otro">¿A quién?</label><select id="f-otro" name="otro">
        <option value="">Elegí un cliente</option>
        ${parecidos.length ? `<optgroup label="Nombre parecido">${parecidos.map(fila).join('')}</optgroup>` : ''}
        <optgroup label="Todos">${otros.filter(x => !parecidos.includes(x)).map(fila).join('')}</optgroup></select></div>
      <p class="ayuda" id="info-borrar" aria-live="polite"></p>
    </div>
    ${pieModal('Borrar cliente')}</form>`;
}

// Las tarjetas que ya llenó, con sus premios. Se puede tildar un premio viejo cuando lo usa.
function tarjetasAnteriores(c) {
  if (!c.completas.length) return '';
  const fila = (t, i) => `<li><span><strong>${i + 1}.ª</strong> ${t.fecha ? fechaCorta(t.fecha) : 'sin fecha'}</span>
    ${tilde(`vieja10-${i}`, 'Usó el 10%', t.uso10)}${tilde(`viejaRemera-${i}`, 'Retiró la remera', t.usoRemera)}</li>`;
  const v = viejosSinUsar(c);
  return `<div class="campo"><span class="etiqueta">Tarjetas anteriores · ahora va por la N.º ${c.completas.length + 1}</span>
    <ul class="anteriores">${c.completas.map(fila).join('')}</ul>
    ${v.diez || v.remera ? `<p class="nota">Le quedó sin usar: ${[v.diez && 'el 10%', v.remera && 'la remera'].filter(Boolean).join(' y ')}. Lo ve en su tarjeta y te aparece en Avisos.</p>` : ''}</div>`;
}

// ---------- Ventana: cliente ----------
function formCliente(c, esNuevo = false) {
  const lista = pedidosDe(c.id);
  const pts = puntosDe(c);
  return `<form id="form-cliente" novalidate>${cabezaModal(esNuevo ? 'Agregar cliente' : esc(c.nombre))}
    <div class="modal-cuerpo">
      ${c.tarjeta && !esNuevo ? `<div class="tarjeta"><img class="logo" src="logo.png" width="373" height="148" alt="Dressed">${rayos(c, true)}
        <p class="tarjeta-pie"><span>${esc(c.nombre)}</span><strong>${plural(pts, 'compra', 'compras')}</strong></p></div>
      <div class="canjes">${tilde('uso10', 'Ya usó el 10%', c.uso10)}${tilde('usoRemera', 'Ya retiró la remera', c.usoRemera)}
        ${pts >= META_REMERA && c.usoRemera ? `<button type="button" class="boton" data-accion="tarjeta-nueva">Empezar tarjeta nueva (descuenta ${META_REMERA} compras)</button>` : ''}</div>
      ${contador('completas', 'Tarjetas que ya completó', c.completas.length)}
      ${tarjetasAnteriores(c)}
      ${tarjetasPublicas().problemas.has(c.id) ? `<p class="nota">${tarjetasPublicas().problemas.get(c.id)}</p>` : ''}` : ''}
      <div class="dos">${campo('nombre', 'Nombre y apellido', esNuevo ? '' : c.nombre)}${campo('contacto', 'WhatsApp o Instagram', c.contacto)}</div>
      <div class="links">${botonChat(c, true)}</div>
      ${campo('notas', 'Notas', c.notas)}
      ${campo('otrosNombres', 'Otros nombres con los que puede buscar su tarjeta', c.otrosNombres, 'placeholder="Felipe, Pipi"')}
      ${tilde('tarjeta', 'Tiene tarjeta de fidelidad', c.tarjeta)}
      ${tilde('aceptaAvisos', 'Acepta que le avise por WhatsApp', c.aceptaAvisos)}
      ${contador('puntos', esNuevo ? 'Compras que ya tiene' : 'Compras acumuladas (para corregir a mano)', pts)}
      ${esNuevo ? '' : `<div class="campo"><span class="etiqueta">Pedidos</span>${lista.length ? `<ul class="pagos">${lista.map(p => `<li>
        <button type="button" class="enlace" data-accion="editar" data-id="${esc(p.id)}">#${p.num} ${esc(enLinea(p.producto))}</button><span class="sublinea">${plata(p.total)}</span>
        <span class="${resta(p) ? 'rojo' : 'sublinea'}">${resta(p) ? 'Debe ' + plata(resta(p)) : 'Pagado'}</span></li>`).join('')}</ul>` : '<p class="sublinea">Sin pedidos todavía</p>'}</div>`}
      ${esNuevo ? '' : '<button type="button" class="enlace rojo borrar" data-accion="borrar-cliente">Borrar cliente</button>'}
    </div>
    ${pieModal(esNuevo ? 'Guardar cliente' : 'Guardar cambios')}</form>`;
}
