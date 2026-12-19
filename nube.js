// =========================================================
// NUBE.JS — Cuenta de Google + sincronización (Firebase)
//
// La libreta del dispositivo (datos.js) manda. La nube es la copia que
// comparten la PC y el celular:
//   users/<tu id>/pedidos/<id>   ← un documento por pedido
//   users/<tu id>/clientes/<id>  ← un documento por cliente
//   users/<tu id>/promos/<id>    ← un documento por promoción
//   users/<tu id>/proveedores/<id> ← un documento por proveedor
//
// En gym-tracker va todo en UN documento. Acá usamos uno por pedido porque
// vas a acumular cientos, y cada documento tiene un límite de 1 MB.
// =========================================================
import { firebaseConfig } from './firebase-config.js';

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
  let subiendo = false;
  let otraVez = false;

  async function subir() {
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

  function dejarDeEscuchar() { cortar.forEach(x => x()); cortar = []; listos = new Set(); fallados = new Set(); }

  function escuchar(tipo) {
    return F.onSnapshot(F.collection(base, 'users', uid, tipo), { includeMetadataChanges: true }, foto => {
      const nuevos = {};
      foto.docChanges().forEach(c => { if (!c.doc.metadata.hasPendingWrites) nuevos[c.doc.id] = c.doc.data(); });
      if (Object.keys(nuevos).length && fusionar({ [tipo]: nuevos }, true)) app.dibujar();
      if (!foto.metadata.fromCache && !listos.has(tipo)) {
        listos.add(tipo);
        subir();
      }
      app.setNube({ bajando: listos.size + fallados.size < TIPOS.length });
    }, e => {
      console.error(e);
      listos.delete(tipo);
      fallados.add(tipo);
      app.setNube({ bajando: listos.size + fallados.size < TIPOS.length, error: `No se pudieron leer tus datos de ${tipo} (${e.code}). ¿Publicaste las reglas de Firestore?` });
    });
  }

  window.nube = {
    subir,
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
    uid = persona?.uid || '';
    if (!persona) { app.setNube({ estado: 'fuera' }); return; }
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
    cortar = TIPOS.map(escuchar);
  });
}
