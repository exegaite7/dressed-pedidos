// =========================================================
// AVISOS.JS — A quién conviene escribirle por WhatsApp y qué decirle
//
// La página NO manda nada sola: arma el mensaje y vos tocás Enviar en
// WhatsApp. Un robot que mande solo por afuera del servicio oficial va
// contra las reglas de WhatsApp y te pueden bloquear el número.
// =========================================================
'use strict';

// Cuándo avisar. Es una preferencia de este dispositivo, no un dato de la marca.
const CLAVE_AVISOS = 'dressed-avisos';
const reglaAviso = { cerca: 2, dias: 60 };
try {
  const g = JSON.parse(localStorage.getItem(CLAVE_AVISOS)) || {};
  if ([1, 2, 3].includes(g.cerca)) reglaAviso.cerca = g.cerca;
  if ([30, 45, 60, 90].includes(g.dias)) reglaAviso.dias = g.dias;
} catch { /* sin preferencia guardada: quedan los valores de arriba */ }

const GRUPOS_AVISO = { premio: 'Con premio', falta: 'Les falta poco', inactivo: 'Inactivos' };

const diasDesde = iso => {
  const dia = t => { const [a, m, d] = t.split('-').map(Number); return Date.UTC(a, m - 1, d); };
  return Math.round((dia(hoy()) - dia(iso)) / 864e5);
};

// En este orden se nombran: primero los de la tarjeta actual
const PREMIO_TEXTO = {
  '10% de descuento': 'tu 10% de descuento',
  'Remera gratis': 'tu remera gratis',
  '10% de la tarjeta anterior': 'el 10% que te quedó de tu tarjeta anterior',
  'Remera de la tarjeta anterior': 'la remera que te quedó de tu tarjeta anterior',
};
const premiosEnTexto = c => Object.keys(PREMIO_TEXTO).filter(p => premiosDe(c).includes(p)).map(p => PREMIO_TEXTO[p]).join(' y ');

// Con el motivo, para que se entienda de dónde salió el premio
function premioConMotivo(c, conTarjeta = true) {
  const p = premiosDe(c);
  // Los dos 10% (el de ahora y el que le quedó) en una frase, sin repetir "usar"
  if (p.length === 2 && p.includes('10% de descuento') && p.includes('10% de la tarjeta anterior')) {
    return `usar dos descuentos del 10%: uno por alcanzar las ${META_DIEZ} compras${conTarjeta ? ' en tu tarjeta de fidelidad' : ''} y otro que te quedó de tu tarjeta anterior`;
  }
  const diez = p.includes('10% de descuento') && `usar tu 10% de descuento por alcanzar las ${META_DIEZ} compras`;
  const remera = p.includes('Remera gratis') && `reclamar tu remera gratis por alcanzar las ${META_REMERA}${diez ? '' : ' compras'}`;
  // En el de inactivos la frase ya empieza con "tu tarjeta de fidelidad"
  const actual = (diez || remera) && `${[diez, remera].filter(Boolean).join(' y ')}${conTarjeta ? ' en tu tarjeta de fidelidad' : ''}`;
  // Lo de la tarjeta anterior va en una sola frase, para no repetir "de tu tarjeta anterior"
  const viejos = [p.includes('10% de la tarjeta anterior') && 'usar el 10% de descuento', p.includes('Remera de la tarjeta anterior') && 'reclamar la remera gratis'].filter(Boolean);
  const anterior = viejos.length && `${viejos.join(' y ')} que te ${viejos.length > 1 ? 'quedaron' : 'quedó'} de tu tarjeta anterior`;
  return [actual, anterior].filter(Boolean).join(' y ');
}

// El premio que sigue y cuánto falta, o null si ya no queda ninguno
function proximoPremio(c) {
  const pts = puntosDe(c);
  if (pts < META_DIEZ && !c.uso10) return { id: 'diez', faltan: META_DIEZ - pts, texto: 'tu 10% de descuento' };
  if (pts < META_REMERA && !c.usoRemera) return { id: 'remera', faltan: META_REMERA - pts, texto: 'tu remera gratis' };
  return null;
}

// Por qué todavía no se le puede escribir ('' = se puede)
function faltaParaAvisar(c) {
  if (!linkWhatsApp(c.contacto, '')) return c.contacto ? 'El WhatsApp no tiene un número completo' : 'Falta su WhatsApp';
  return c.aceptaAvisos ? '' : 'Falta anotar que acepta avisos';
}

// Un solo aviso por persona: el más importante que todavía no le mandaste.
// La "clave" identifica cada motivo. Así no le repetís el mismo premio, pero
// si después gana otro, vuelve a aparecer.
function avisoPara(c) {
  if (!c.tarjeta) return null;
  const mandado = clave => c.avisos.some(a => a.clave === clave);
  const premios = premiosDe(c);
  if (premios.length) {
    const clave = 'premio:' + premios.join('+');
    if (!mandado(clave)) return { grupo: 'premio', clave, motivo: `Puede usar ${premiosEnTexto(c).replaceAll('tu ', 'su ').replaceAll('te quedó', 'le quedó')}` };
  }
  const sigue = proximoPremio(c);
  // Sin ninguna compra no está "cerca" de nada
  if (sigue && puntosDe(c) && sigue.faltan <= reglaAviso.cerca) {
    const clave = 'falta:' + sigue.id;
    if (!mandado(clave)) return { grupo: 'falta', clave, motivo: `${sigue.faltan === 1 ? 'Le falta 1 compra' : `Le faltan ${sigue.faltan} compras`} para ${sigue.texto.replace('tu ', 'su ')}` };
  }
  const ultima = ultimaCompra(c.id);
  if (ultima && diasDesde(ultima) >= reglaAviso.dias && !c.avisos.some(a => a.fecha && diasDesde(a.fecha) < reglaAviso.dias)) {
    return { grupo: 'inactivo', clave: 'inactivo', motivo: `Hace ${diasDesde(ultima)} días que no compra` };
  }
  return null;
}

function mensajeAviso(c, grupo, puedeConsultar) {
  const nombre = c.nombre.replace(/\(.*?\)/g, '').trim().split(' ')[0];
  const pts = puntosDe(c);
  const sigue = proximoPremio(c);
  // El mismo texto en "Les falta poco" y en inactivos: qué gana y cuándo lo usa
  const falta = sigue && `${sigue.faltan === 1 ? 'te falta 1 compra' : `te faltan ${sigue.faltan} compras`} para obtener `
    + (sigue.id === 'diez' ? 'el beneficio del 10% de descuento en tu próxima compra' : 'tu remera gratis');
  let t;
  if (grupo === 'premio') t = `¡Hola ${nombre}! Te escribo de Dressed ⚡ Ya podés ${premioConMotivo(c)}. Avisame cuando quieras aprovecharlo.`;
  else if (grupo === 'falta') t = `¡Hola ${nombre}! Te escribo de Dressed ⚡ Ya casi: en tu tarjeta de fidelidad de Dressed, ${falta}.`;
  else {
    const tiene = premiosEnTexto(c);
    const inicio = `¡Hola ${nombre}! Te escribo de Dressed ⚡ Hace un tiempo que no te vemos.`;
    // Ya usó los dos premios: le agradecemos y lo invitamos a empezar otra
    if (!tiene && !sigue) t = `${inicio} Ya completaste tu tarjeta de fidelidad, ¡gracias por bancarnos! En tu próxima compra arrancás una nueva.`;
    // Con premio, el motivo ya dice cuántas compras tiene: no lo repetimos
    else t = `${inicio} Acordate de tu tarjeta de fidelidad: `
      + (tiene ? `ya podés ${premioConMotivo(c, false)}` : [pts && `llevás ${plural(pts, 'compra', 'compras')}`, falta].filter(Boolean).join(' y '))
      + '. ¿Querés que te muestre lo nuevo?'; // una pregunta es más fácil de responder
  }
  // El link solo si va a encontrar su tarjeta: si no, le mostraría un error
  return `${t}${puedeConsultar ? `\n\nMirá cómo va tu tarjeta acá: ${linkTarjetas()}` : ''}\n\nSi preferís no recibir estos avisos, decime y listo.`;
}

const NOMBRE_CLAVE = clave => (clave.startsWith('premio:') ? `Premio: ${clave.slice(7).split('+').join(' y ')}`
  : clave === 'falta:diez' ? 'Le faltaba poco para el 10%' : clave === 'falta:remera' ? 'Le faltaba poco para la remera' : 'Hacía mucho que no compraba');

// A quién se le puede escribir hoy (tiene número, permiso y algo para decirle).
// Lo usan la pantalla, la fila y el numerito del menú.
function avisosListos() {
  const orden = Object.keys(GRUPOS_AVISO);
  return clientes().filter(c => c.tarjeta && !faltaParaAvisar(c))
    .map(c => ({ c, a: avisoPara(c) })).filter(x => x.a)
    .sort((x, y) => orden.indexOf(x.a.grupo) - orden.indexOf(y.a.grupo));
}

// ---------- Modo en fila: uno atrás del otro ----------
// Se guarda a quiénes había al empezar. Si mientras tanto alguno ya no corresponde
// (por ejemplo, lo mandaste desde la lista), se saltea solo.
let fila = null;
let paraLaFila = []; // lo que muestra la lista ahora, con el filtro elegido

function ventanaFila() {
  const vigente = ([id, clave]) => { const c = datos.clientes[id]; return c && !c.borrado && !faltaParaAvisar(c) && avisoPara(c)?.clave === clave; };
  while (fila.i < fila.lista.length && !vigente(fila.lista[fila.i])) fila.i++;
  if (fila.i >= fila.lista.length) {
    return `<div>${cabezaModal('Mandar avisos')}<div class="modal-cuerpo fila-fin">
      <p class="titulo-fila">¡Listo!</p>
      <p class="bajada">${fila.enviados ? `Anotaste ${plural(fila.enviados, 'aviso', 'avisos')}.` : 'No mandaste ningún aviso.'}${fila.salteados ? ` Salteaste ${plural(fila.salteados, 'cliente', 'clientes')}: siguen en la lista.` : ''}</p></div>
      <footer class="modal-pie"><button type="button" class="boton principal" data-accion="cerrar">Cerrar</button></footer></div>`;
  }
  const c = datos.clientes[fila.lista[fila.i][0]];
  const a = avisoPara(c);
  const { listas } = tarjetasPublicas();
  const m = mensajeAviso(c, a.grupo, [...listas.values()].some(x => x.id === c.id));
  const total = fila.lista.length;
  return `<div>${cabezaModal('Mandar avisos')}<div class="modal-cuerpo">
    <div class="progreso-fila"><span>${fila.i + 1} de ${total}</span><progress class="barra-fila" max="${total}" value="${fila.i}" aria-label="Avisos mandados o salteados"></progress></div>
    <div class="celda-cliente">${avatar(c.nombre)}<div><p class="titulo-fila">${esc(c.nombre)}</p><p class="sublinea">${esc(a.motivo)}</p></div></div>
    <p class="mensaje-fila renglones">${esc(m)}</p>
    <p class="ayuda">Tocá Enviar: se abre WhatsApp con el mensaje listo. Cuando vuelvas, ya está el siguiente.</p></div>
    <footer class="modal-pie fila-pie"><button type="button" class="boton" data-accion="fila-saltear">Saltear</button>
      <a class="boton principal" href="${esc(linkWhatsApp(c.contacto, m))}" target="_blank" rel="noopener noreferrer" data-accion="fila-enviar" data-id="${esc(c.id)}" data-clave="${esc(a.clave)}">${icono('whatsapp')} Enviar a ${esc(c.nombre.split(' ')[0])}</a></footer></div>`;
}

// ---------- La pantalla ----------
function vistaAvisos(ui) {
  const conTarjeta = clientes().filter(c => c.tarjeta);
  const ids = ui.busqueda.trim() ? new Set(buscarClientes(ui.busqueda).map(c => c.id)) : null;
  const busca = c => !ids || ids.has(c.id);
  const { listas } = tarjetasPublicas();
  const consultables = new Set([...listas.values()].map(c => c.id));

  const listos = avisosListos();
  const sinDatos = [];
  for (const c of conTarjeta) {
    const falta = faltaParaAvisar(c);
    if (falta) sinDatos.push({ c, falta, a: avisoPara(c) });
  }
  sinDatos.sort((x, y) => !!y.a - !!x.a); // primero a quienes hoy les avisarías algo
  const enviados = clientes().flatMap(c => c.avisos.map(a => ({ c, a }))).sort((x, y) => y.a.fecha.localeCompare(x.a.fecha));
  const deHoy = enviados.filter(x => x.a.fecha === hoy()).length;

  const quien = (c, detalle) => `<div class="celda-cliente">${avatar(c.nombre)}<div><button class="enlace cubre" data-accion="ver-cliente" data-id="${esc(c.id)}" data-foco="avi-${esc(c.id)}">${esc(c.nombre)}</button><p class="sublinea">${esc(detalle)}</p></div></div>`;
  const filaListo = ({ c, a }) => {
    const m = mensajeAviso(c, a.grupo, consultables.has(c.id));
    return `<div class="fila fila-proveedor">${quien(c, a.motivo)}
      <div class="celda-detalle"><p class="sublinea renglones">${esc(m)}</p></div>
      <div class="links"><a class="boton chico" href="${esc(linkWhatsApp(c.contacto, m))}" target="_blank" rel="noopener noreferrer" data-accion="avisar" data-id="${esc(c.id)}" data-clave="${esc(a.clave)}" aria-label="Enviar WhatsApp a ${esc(c.nombre)}">Enviar por WhatsApp</a></div></div>`;
  };
  const filaSinDatos = ({ c, falta, a }) => `<div class="fila fila-proveedor">${quien(c, falta)}
      <div class="celda-detalle">${a ? `<p class="sublinea">${esc(a.motivo)}</p>` : ''}</div>
      <div class="links"><button class="boton chico" data-accion="ver-cliente" data-id="${esc(c.id)}">Completar ficha</button></div></div>`;
  const filaEnviado = ({ c, a }) => `<div class="fila fila-proveedor">${quien(c, a.fecha ? fechaCorta(a.fecha) : 'Sin fecha')}
      <div class="celda-detalle"><p class="sublinea">${esc(NOMBRE_CLAVE(a.clave))}</p></div>
      <div class="links"><button class="boton chico" data-accion="quitar-aviso" data-id="${esc(c.id)}" data-clave="${esc(a.clave)}" aria-label="No le mandé el aviso a ${esc(c.nombre)}">No lo mandé</button></div></div>`;

  let filas, vacia;
  if (ui.filtro === 'enviados') {
    filas = enviados.filter(x => busca(x.c)).map(filaEnviado);
    vacia = ['Todavía no enviaste avisos', 'Cuando toques “Enviar por WhatsApp”, queda anotado acá.'];
  } else if (ui.filtro === 'datos') {
    filas = sinDatos.filter(x => busca(x.c)).map(filaSinDatos);
    vacia = ['No falta nada', 'Todos los que tienen tarjeta pueden recibir avisos.'];
  } else {
    const visibles = listos.filter(x => (!GRUPOS_AVISO[ui.filtro] || x.a.grupo === ui.filtro) && busca(x.c));
    paraLaFila = visibles.map(x => [x.c.id, x.a.clave]);
    filas = visibles.map(filaListo);
    vacia = ['No hay avisos para mandar', sinDatos.length
      ? `A ${plural(sinDatos.length, 'cliente le falta', 'clientes les falta')} el WhatsApp o el permiso. Completalos en “Faltan datos”.`
      : 'Cuando alguien gane un premio, esté cerca o deje de comprar, aparece acá.'];
  }
  const elegir = (id, cartel, lista, valor) => `<div class="campo"><label for="${id}">${cartel}</label><select id="${id}" data-cambio="regla-aviso" data-campo="${id.slice(6)}" data-foco="${id}">${lista.map(([v, t]) => `<option value="${v}" ${v === valor ? 'selected' : ''}>${t}</option>`).join('')}</select></div>`;

  const enLista = !['enviados', 'datos'].includes(ui.filtro);
  if (!enLista) paraLaFila = [];
  return {
    cabecera: `${enLista && paraLaFila.length ? `<div class="cabecera-accion"><div>` : ''}<h1>Avisos</h1><p class="bajada">El mensaje ya viene escrito: lo revisás en WhatsApp y lo enviás.${deHoy ? ` Hoy anotaste ${plural(deHoy, 'envío', 'envíos')}.` : ''}</p>
      <div class="reglas-aviso">${elegir('aviso-cerca', 'Avisar cuando les falten', [[1, '1 compra'], [2, '1 o 2 compras'], [3, 'Hasta 3 compras']], reglaAviso.cerca)}${elegir('aviso-dias', 'Avisar si no compran hace', [30, 45, 60, 90].map(d => [d, `${d} días`]), reglaAviso.dias)}</div>${enLista && paraLaFila.length ? `</div>
      <button class="boton principal" data-accion="fila">Mandar en fila (${paraLaFila.length})</button></div>` : ''}`,
    filtros: [['todos', 'Para enviar', listos.length], ...Object.entries(GRUPOS_AVISO).map(([k, t]) => [k, t, listos.filter(x => x.a.grupo === k).length]),
      ['enviados', 'Enviados', enviados.length], ['datos', 'Faltan datos', sinDatos.length]],
    lista: !clientes().length ? sinClientes() : filas.length ? `<div class="tabla">${filas.join('')}</div>`
      : ids ? sinCoincidencias() : vacioHTML(...vacia),
  };
}
VISTAS.avisos = vistaAvisos;
