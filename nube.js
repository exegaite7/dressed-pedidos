// =========================================================
// NUBE.JS — Cuenta de Google + sincronización (Firebase)
//
// La libreta del dispositivo (datos.js) manda. La nube es la copia que
// comparten la PC y el celular:
//   users/<tu id>/pedidos/<id>   ← un documento por pedido
//   users/<tu id>/clientes/<id>  ← un documento por cliente
//   users/<tu id>/promos/<id>    ← un documento por promoción
//   users/<tu id>/proveedores/<id> ← un documento por proveedor
//   tarjetas/<nombre-apellido>   ← lo ÚNICO público: compras y premios usados
//
// En gym-tracker va todo en UN documento. Acá usamos uno por pedido porque
// vas a acumular cientos, y cada documento tiene un límite de 1 MB.
// =========================================================
import * as config from './firebase-config.js';

const { firebaseConfig } = config;
const app = window.app;
const CDN = 'https://www.gstatic.com/firebasejs/10.12.2';

if (!firebaseConfig.apiKey || firebaseConfig.apiKey === 'PEGAR_ACA') {
  app.setNube({ estado: 'apagada' });
} else {
  iniciar().catch(e => {
    console.error(e);
    app.setNube({ estado: 'apagada', error: 'No se pudo conectar. Podés seguir usando la página: los cambios quedan guardados acá.' });
  });
}

async function iniciar() {
  const [{ initializeApp }, A, F] = await Promise.all([
    import(`${CDN}/firebase-app.js`), import(`${CDN}/firebase-auth.js`), import(`${CDN}/firebase-firestore.js`),
  ]);
  const fb = initializeApp(firebaseConfig);
  const auth = A.getAuth(fb);
  const base = F.getFirestore(fb);

  let uid = '';
  let cortar = [];           // funciones para dejar de escuchar la nube
  let listos = new Set();    // qué colecciones ya nos confirmó el servidor
  let fallados = new Set();  // las que el servidor rechazó (faltan las reglas, por ejemplo)
  let tarjetas = null;       // las tarjetas públicas que hay en la nube (llave → contenido)
  const mandadas = new Map(); // lo último que mandó este dispositivo, para no repetir
  let subiendo = false;
  let otraVez = false;

  // Deja las tarjetas públicas igual que tus clientes. Compara y manda solo las
  // diferencias: sirve igual si cargaste un pedido, corregiste un punto, borraste
  // un cliente o le cambiaste el nombre, y se corrige sola si algo falló antes.
  const firma = t => JSON.stringify([t.puntos, t.uso10, t.usoRemera, t.meta10, t.metaRemera, t.numero || 1, t.previo10 || 0, t.previoRemera || 0]);
  async function publicarTarjetas() {
    // Sin todos los datos de la nube, las cuentas darían mal
    if (!uid || !tarjetas || !listos.has('clientes') || !listos.has('pedidos')) return;
    const quiero = new Map([...tarjetasPublicas().llaves].map(([k, c]) => [k, tarjetaPublica(c)]));
    const cambios = [];
    for (const [llave, t] of quiero) if (tarjetas.get(llave) !== firma(t) && mandadas.get(llave) !== firma(t)) cambios.push([llave, t]);
    for (const llave of tarjetas.keys()) if (!quiero.has(llave) && mandadas.get(llave) !== 'borrada') cambios.push([llave, null]);
    for (let i = 0; i < cambios.length; i += 50) {
      const parte = cambios.slice(i, i + 50);
      const tanda = F.writeBatch(base);
      for (const [llave, t] of parte) {
        const donde = F.doc(base, 'tarjetas', llave);
        if (t) tanda.set(donde, t); else tanda.delete(donde);
        mandadas.set(llave, t ? firma(t) : 'borrada');
      }
      try { await tanda.commit(); } catch (e) {
        console.error(e);
        for (const [llave] of parte) mandadas.delete(llave);
        app.setNube({ tarjetas: 'error' });
        return;
      }
    }
  }
  function escucharTarjetas() {
    return F.onSnapshot(F.collection(base, 'tarjetas'), { includeMetadataChanges: true }, foto => {
      if (foto.metadata.fromCache || foto.metadata.hasPendingWrites) return; // esperamos lo confirmado
      tarjetas = new Map(foto.docs.map(d => [d.id, firma(d.data())]));
      app.setNube({ tarjetas: '' });
      app.tarjetasCambiaron();
      publicarTarjetas();
    }, e => {
      console.error(e);
      tarjetas = null;
      app.setNube({ tarjetas: 'error' });
      app.tarjetasCambiaron();
    });
  }

  async function subir() {
    publicarTarjetas();
    // No subimos nada hasta haber visto lo que hay en la nube: si no,
    // podríamos pisar un cambio más nuevo hecho desde el otro dispositivo.
    // Se mira caja por caja: si una falla, las otras se siguen subiendo.
    if (!uid || !listos.size || !navigator.onLine) return;
    if (subiendo) { otraVez = true; return; }
    subiendo = true;
    try {
      const claves = Object.keys(datos.pendientes).filter(k => listos.has(k.split('/')[0]));
      for (let i = 0; i < claves.length; i += 400) { // Firebase acepta hasta 500 por tanda
        const tanda = F.writeBatch(base);
        const enviados = [];
        for (const clave of claves.slice(i, i + 400)) {
          const corte = clave.indexOf('/');
          const tipo = clave.slice(0, corte);
          const id = clave.slice(corte + 1);
          const r = datos[tipo]?.[id];
          if (!r) { delete datos.pendientes[clave]; continue; }
          tanda.set(F.doc(base, 'users', uid, tipo, id), r);
          enviados.push([clave, tipo, id, r.actualizado]);
        }
        await tanda.commit();
        // Si lo volviste a cambiar mientras subía, sigue pendiente
        for (const [clave, tipo, id, v] of enviados) if (datos[tipo][id]?.actualizado === v) delete datos.pendientes[clave];
        escribirLibreta();
      }
      app.setNube(fallados.size ? {} : { error: '' });
    } catch (e) {
      console.error(e);
      app.setNube({ error: `No se pudieron subir los cambios (${e.code || e.message}). Quedaron guardados acá.` });
    } finally {
      subiendo = false;
      if (otraVez) { otraVez = false; subir(); }
    }
  }

  function dejarDeEscuchar() { cortar.forEach(x => x()); cortar = []; listos = new Set(); fallados = new Set(); tarjetas = null; mandadas.clear(); }

  function escuchar(tipo) {
    return F.onSnapshot(F.collection(base, 'users', uid, tipo), { includeMetadataChanges: true }, foto => {
      const nuevos = {};
      foto.docChanges().forEach(c => { if (!c.doc.metadata.hasPendingWrites) nuevos[c.doc.id] = c.doc.data(); });
      if (Object.keys(nuevos).length && fusionar({ [tipo]: nuevos }, true)) app.dibujar();
      if (!foto.metadata.fromCache && !listos.has(tipo)) {
        listos.add(tipo);
        subir();
        traerVentas();
      } else if (Object.keys(nuevos).length) publicarTarjetas();
      app.setNube({ bajando: listos.size + fallados.size < TIPOS.length });
    }, e => {
      console.error(e);
      listos.delete(tipo);
      fallados.add(tipo);
      app.setNube({ bajando: listos.size + fallados.size < TIPOS.length, error: `No se pudieron leer tus datos de ${tipo} (${e.code}). ¿Publicaste las reglas de Firestore?` });
    });
  }

  // ---------- Ventas de la tienda web ----------
  // Esperamos a tener TODOS los pedidos y clientes de la nube: si no, podríamos anotar
  // de nuevo una venta que ya cargó (y quizás editaste) en el otro dispositivo.
  let buscando = false;
  // Solo si cambió: redibujar Ajustes cada 2 minutos te borraría lo que estés escribiendo
  let mostrado = '';
  const mostrarWeb = web => { if (mostrado !== JSON.stringify(web)) { mostrado = JSON.stringify(web); app.setNube({ web }); } };
  async function traerVentas() {
    if (buscando || !uid || !listos.has('pedidos') || !listos.has('clientes') || document.hidden || !navigator.onLine || modal.open) return;
    buscando = true;
    try {
      const ficha = await auth.currentUser.getIdToken(); // la firma Google y dura una hora
      const r = await fetch(`${TIENDA_WEB}/api/ventas`, { headers: { Authorization: `Bearer ${ficha}` }, cache: 'no-store', signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error(`la tienda respondió ${r.status}`);
      const { ventas, prueba, devoluciones = [] } = await r.json();
      if (!uid || modal.open) return; // cerraste sesión o abriste un pedido mientras tanto: va en la próxima
      const n = anotarVentas(ventas);
      const dev = anotarDevoluciones(devoluciones); // después, por si la venta recién entra
      mostrarWeb({ ventas: ventas.length, prueba });
      if (n || dev) {
        app.dibujar();
        app.aviso([n && (n === 1 ? 'Entró 1 venta de la web' : `Entraron ${n} ventas de la web`),
          dev && (dev === 1 ? 'Se descontó 1 devolución de la web' : `Se descontaron ${dev} devoluciones de la web`)].filter(Boolean).join('. '));
      }
    } catch (e) {
      console.warn('Ventas de la web:', e.message); // se reintenta sola; lo demás sigue andando
      mostrarWeb({ error: true });
    } finally { buscando = false; }
  }
  setInterval(traerVentas, 2 * 60000);
  document.addEventListener('visibilitychange', traerVentas);

  window.nube = {
    subir, traerVentas,
    async entrar() {
      const google = new A.GoogleAuthProvider();
      google.setCustomParameters({ prompt: 'select_account' });
      try { await A.signInWithPopup(auth, google); }
      catch (e) {
        if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') return;
        app.aviso(e.code === 'auth/popup-blocked' ? 'El navegador bloqueó la ventana de Google. Permití ventanas emergentes y probá de nuevo.' : `No se pudo entrar (${e.code})`);
      }
    },
    async salir() {
      const n = Object.keys(datos.pendientes).length;
      if (!confirm(n ? `Hay ${n} cambios que no se subieron y se van a perder. ¿Cerrar sesión igual?`
        : 'Los datos se borran de este dispositivo y quedan en tu cuenta. ¿Cerrar sesión?')) return;
      dejarDeEscuchar();
      uid = '';
      await A.signOut(auth);
      datos = vacio(); // por si es una compu compartida
      escribirLibreta();
      location.reload();
    },
  };

  A.onAuthStateChanged(auth, persona => {
    dejarDeEscuchar();
    uid = '';
    if (!persona) { app.setNube({ estado: 'fuera' }); return; }
    if (config.DUENO && persona.uid !== config.DUENO) { // otra cuenta de Google: afuera, sin guardar nada
      A.signOut(auth);
      app.aviso('Esa cuenta no tiene acceso a este tablero.');
      return;
    }
    uid = persona.uid;
    if (datos.dueno && datos.dueno !== uid) datos = vacio(); // libreta de otra cuenta
    if (!datos.dueno) { // primera vez: todo lo cargado sin cuenta se sube
      for (const tipo of TIPOS) for (const id of Object.keys(datos[tipo])) datos.pendientes[`${tipo}/${id}`] = true;
    }
    datos.dueno = uid;
    escribirLibreta();
    // Hasta que el servidor conteste por todas las cajas no decimos "Sincronizado":
    // en un celular nuevo la lista está vacía y parecería que se perdió todo.
    app.setNube({ estado: 'dentro', bajando: true, usuario: persona.email || persona.displayName || 'tu cuenta', error: '' });
    app.dibujar();
    cortar = [...TIPOS.map(escuchar), escucharTarjetas()];
  });
}
