# Dressed · Pedidos

Página para anotar pedidos, ver quién te debe y llevar la tarjeta de fidelidad.
Funciona sin internet y se sincroniza entre la PC y el celular.

## Cómo se usa

- **Nuevo pedido**: botón dorado, o la tecla `N` en la PC. Elegís un cliente registrado o cargás uno nuevo.
- **Dashboard**: ventas, pedidos y clientes del período que elijas, y los últimos pedidos.
- **Cuentas**: quién te debe. Una fila por persona con todo lo que debe. "Registrar pago" descuenta la deuda.
- **Clientes**: la agenda, con los pedidos y la deuda de cada uno.
- **Tarjeta de fidelidad**: compras acumuladas, premios y cuáles ya se usaron.
- **Avisos**: a quién escribirle por WhatsApp (tiene un premio, le falta poco o hace mucho que no compra), con el mensaje listo. Se envía desde WhatsApp con un toque. Solo aparecen los que tienen número y aceptaron recibir avisos.
- **Proveedores**: a quién comprarle, filtrado por producto, con botones de WhatsApp, Instagram y web.
- **QR para clientes**: en Tarjeta de fidelidad. Es uno solo para todos: escriben su nombre y apellido y ven sus compras y premios, nada más. Quien tiene una sola palabra de nombre no puede consultar hasta que le agregues el apellido (filtro "No puede consultar"). Reconoce apodos comunes (Santi = Santiago, lista en `apodos.js`); los demás se anotan en la ficha, en "Otros nombres".
- **Reportes**: ventas mes a mes y mejores clientes.
- **Borrar un cliente**: tocá su nombre y, al final de la ficha, "Borrar cliente". Si está repetido, podés pasarle sus pedidos y compras al otro.
- **Ventas de la web**: se anotan solas en Pedidos, ya pagadas, mientras la página está abierta. Si el comprador ya es cliente (mismo celular o nombre) se suma a su ficha. Si devolvés plata desde el panel de la tienda, se descuenta sola del pedido. En Ajustes → Tienda web ves si está conectada.
- **Ajustes**: promociones (agregar, editar y quitar), importar, copia de seguridad y cuenta.

Cada prenda suma 1 compra. Con promoción suma lo que diga esa promoción (2x1: cada 2 prendas, 1 compra),
y en cada pedido podés marcar varias promociones y cambiar el número. Con 4 compras hay 10% de descuento y con 8, una remera gratis.

## Dónde está publicada

- **Página**: <https://dressed-pedidos.web.app> (Firebase Hosting, proyecto `dressed-pedidos`).
- **Publicar un cambio**: en esta carpeta, `npx firebase-tools deploy --only hosting --project dressed-pedidos`.
  Solo sube la página.
- **Publicar las reglas de la base** (si cambiaste `firestore.rules`): `npx firebase-tools deploy --only firestore:rules --project dressed-pedidos`.
  Siempre antes que la página, si la página guarda un dato nuevo.
- La dirección vieja (`exegaite7.github.io/dressed-pedidos`) sale de la rama `gh-pages` de GitHub
  y solo redirige a la nueva, así siguen andando los QR y links que ya repartiste.

## Publicarla y conectar PC + celular (una sola vez)

Es lo mismo que hiciste con `gym-tracker`, con un proyecto nuevo de Firebase.

1. **GitHub**: creá un repositorio `dressed-pedidos`, subí esta carpeta y activá
   Settings → Pages → Branch `main`.
2. **Firebase** (<https://console.firebase.google.com>): Agregar proyecto.
3. **Authentication** → Comenzar → Google → Habilitar.
4. **Authentication → Configuración → Dominios autorizados**: agregar `TU-USUARIO.github.io`.
5. **Firestore Database** → Crear base de datos → modo producción.
6. **Firestore → Reglas**: pegar `firestore.rules` → Publicar.
7. **Configuración del proyecto → Tus apps → `</>`**: copiar `firebaseConfig` en
   `firebase-config.js` y volver a subirlo a GitHub.
8. En la PC: abrir la página, Ajustes → Importar el archivo de Notion → Entrar con Google.
9. En el celular: abrir la misma dirección y entrar con la misma cuenta. No hace falta importar.
   Después, menú del navegador → "Agregar a la pantalla de inicio".

**Nunca subas a GitHub** el archivo `importar-notion.json` ni las copias de seguridad:
tienen datos de tus clientes. `.gitignore` ya los bloquea si los ponés acá por error.

## Archivos

| Archivo | Qué hace |
|---|---|
| `index.html` | El esqueleto de la página |
| `estilos.css` | Colores, letras y tamaños |
| `datos.js` | Qué se guarda y las cuentas (deuda, puntos) |
| `pantallas.js` | Convierte los datos en lo que se ve |
| `app.js` | Qué pasa al tocar cada botón |
| `avisos.js` | A quién avisarle por WhatsApp y qué decirle |
| `clave.js` | Convierte "Lucas Pérez" en la llave de su tarjeta |
| `apodos.js` | Qué apodo corresponde a qué nombre |
| `qr.js` | Dibuja el código QR |
| `tarjeta.html`, `tarjeta.js` | La página que ve el cliente, separada del tablero |
| `web.js` | Convierte cada venta de la tienda web en un pedido |
| `nube.js` | Cuenta de Google y sincronización |
| `sw.js` | Hace que abra sin internet |
| `firestore.rules` | Reglas de seguridad: cada cuenta ve solo lo suyo, y de las tarjetas públicas solo se puede pedir una, por nombre |

## Probarla en la PC

```powershell
python -m http.server 5520 --directory dressed-pedidos
```

Y abrir <http://localhost:5520>. Con doble clic en `index.html` no funciona todo.

## Si algo falla

- Tecla F12 → **Console**: los errores aparecen en rojo con el archivo y la línea.
- Si modificaste el mismo pedido en la PC y en el celular sin internet, queda el cambio más nuevo.
