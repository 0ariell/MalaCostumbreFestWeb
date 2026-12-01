> **Histórico.** Este documento es de una etapa anterior y no describe el sistema actual. Lo vigente está en [docs/README.md](../README.md).

# Plan: varias fechas en Mala Costumbre

Pedido del dueño (18/11/2026): el panel y la web dejan de estar armados para "Sucht 20/11" y pasan a ser
"Mala Costumbre" con varias fechas. Primera fecha nueva: viernes 27/11.

## Lo que ya hay a favor
- La base guarda casi todo por fiesta: entradas, ventas, QR, barra, públicas, accesos, beneficios, caja.
  Crear la fecha del 27 no rompe la del 20: son dos fiestas separadas en la misma base.
- El "Entorno de pruebas" ya cambia de fiesta en el navegador. El selector de fecha usa el mismo mecanismo.
- Las cuentas de la gente (compradores y equipo) son únicas: el mismo usuario sirve para todas las fechas.

## Problemas que aparecen con dos fechas a la vez (hay que arreglarlos sí o sí)
1. **QR de otra fecha en la puerta o la barra.** Hoy, si alguien de puerta tiene acceso a las dos fechas,
   un QR del 27 pasaría el 20. Arreglo: la app de puerta y barra dice en qué fecha está y el servidor
   rechaza el resto con "Es de otra fecha: vie 27/11".
2. **Transferencias.** Hay una sola cuenta de Mercado Pago. Hoy cada transferencia queda anotada a una sola
   fiesta, así que una del 27 podría quedar en el 20 y no confirmarse sola. Arreglo: la conciliación busca
   la compra pendiente en todas las fechas en venta y la anota en la que corresponde.
3. **Textos fijos con "20 de noviembre" y "Sucht"** en la web, los mails, el título de la página y las
   preguntas frecuentes (por ejemplo "QR gratis hasta las 02:30"). Pasan a salir de los datos de cada fecha.
4. **Mis entradas** muestra solo la fiesta actual. Pasa a mostrar todas, agrupadas por fecha.

## Panel

### Al entrar: "¿Qué fecha?"
- Pantalla con una tarjeta grande por fecha:
  - imagen de portada arriba;
  - nombre, día y hora, y lugar;
  - entradas vendidas y disponibles, con una barra de progreso;
  - estado: Borrador, En venta, Pausada o Terminada.
- Última tarjeta: **"+ Nueva fecha"** (solo dueños).
- Orden: primero la más próxima. Las terminadas quedan abajo, plegadas en "Fechas pasadas".
- Cada persona ve solo las fechas donde tiene acceso. Si tiene acceso a una sola, entra directo, sin elegir.
- El celular recuerda la última fecha elegida.
- Arriba del panel hay una píldora con la fecha actual ("Sucht · vie 20/11 ▾") para cambiar de fecha
  sin volver a la pantalla de inicio.
- Lo mismo para las apps de puerta y barra: al abrirlas eligen fecha. El día de la fiesta se abre sola
  en la de esa noche.

### "+ Nueva fecha" (reemplaza "Puesta en marcha")
"Puesta en marcha" sale del menú y vive solo dentro de este asistente.

1. **Datos:**
   - nombre (por defecto "Mala Costumbre");
   - día y hora de inicio, lugar, dirección, aforo, edad mínima;
   - hasta qué hora vale el QR gratis;
   - imagen de portada (subir una foto o el flyer).
2. **Copiar de otra fecha** (casillas, todas marcadas al principio):
   - entradas y precios: mismos tipos, tandas y precios, con cupos en cero para revisar;
   - carta de la barra;
   - equipo y públicas: mismos accesos, mismos códigos y links personales;
   - beneficios y premios.
3. **Revisar:** la lista de "Puesta en marcha" de hoy (qué falta para vender), con accesos directos.
4. **Crear:** la fecha queda en *Borrador*, invisible en la web, hasta tocar "Abrir la venta".

Mientras una fecha está en Borrador, en Inicio aparece un aviso: "Te faltan 2 cosas para abrir la venta".
"Datos del evento" suma el cambio de imagen de portada.

### Qué queda por fecha y qué es de toda la marca
- **Por fecha:**
  - Inicio, Ventas, Transacciones, Escaneos y Links;
  - Públicas y ranking, Beneficios;
  - Entradas, Barra, Datos del evento;
  - Accesos del equipo, Control de barra, Operación, Bloqueados, Historial.
- **De toda la marca** (iguales en todas las fechas):
  - Usuarios registrados, Analíticas de la web, Bandeja de entrada y Soporte técnico;
  - Personas bloqueadas: un bloqueo vale para todas las fechas.
- **Entorno de pruebas:** sigue igual y copia la fecha elegida.

## Web (plan detallado, 18/11/2026)
Hoy la web entera está atada a una sola fiesta: portada, compra, Mis entradas, título para compartir, pantalla de
espera y preguntas frecuentes. Los mails ya toman fecha y lugar de cada fiesta (no se tocan).

### Qué ve la gente
- **Portada = la próxima fecha** (la que empieza antes y no terminó), igual que hoy: portada, cuenta regresiva, entradas, mesas.
- **Selector de noche arriba de todo** cuando hay más de una fecha a la venta: píldoras "VIE 20/11 · VIE 27/11".
  La elegida queda marcada. Tocar otra cambia toda la portada a esa fecha (entradas, precios, mesas, cuenta regresiva).
  Con una sola fecha no aparece nada nuevo.
- **Link propio por fecha:** `malacostumbrefest.com.ar/fecha/27-11` abre la web ya en esa noche (para la bio, historias y anuncios).
  `/r/nombre` de las públicas sigue igual y vale para cualquier fecha. `/r/nombre?fecha=27-11` también funciona.
- **Compra:** la fecha va grande en el resumen y en el botón ("Pagar $X · Vie 27/11"). Un carrito es de una sola fecha.
  Si alguien cambia de noche con entradas en el carrito, se le pregunta si las saca.
- **Mis entradas:** todas, agrupadas por fecha (la próxima arriba). Las pasadas quedan abajo, plegadas.
  "Mis beneficios" y el saldo de barra muestran a qué fecha corresponden.
- **Cuando termina una fiesta** sale sola de la web, y la siguiente pasa a ser la portada (sin que nadie toque nada).
- **Fecha en borrador:** no aparece. **Agotada:** aparece con "Agotado".
- **Título y vista previa al compartir** (WhatsApp, Instagram): con la próxima fecha y su lugar.
  Con el link de una fecha, con los datos de esa fecha.
- **Preguntas frecuentes:** sin fechas ni horas escritas a mano (la hora del QR gratis sale de la tanda).
- **Mapa de mesas:** el de Sucht, solo en fechas en Sucht.

### Panel (lo que suma para la web)
- **Pantalla de espera:** pasa a ser de la web entera, no de una fecha.
- **Abrir la venta de la fecha nueva:** la hace aparecer en el selector.

### Detalle técnico
- `public_events()` (anon): fechas reales en venta, agotadas o pausadas que no terminaron, con id, nombre, fecha, lugar,
  dirección, apertura, portada y slug (`dd-mm`). Sin cifras de venta.
- **Resolver la fecha antes de cargar datos.** Hoy `activeEventId` es una constante de módulo.
  - Un script en línea en `BaseLayout` lee `?fecha=` y la lista guardada en el celular (`mc-fechas-publicas`) y fija
    `mc-fecha-web`; los módulos la leen como hoy leen `mc-fecha`.
  - Sin lista guardada (primera visita), usa la principal y, al llegar la lista, recarga una sola vez si la fecha del link es otra.
  - El panel y el staff siguen con `mc-fecha` (no se pisan).
- **`_redirects`:** `/fecha/*  /?fecha=:splat  302`.
- **Worker de portada:** toma la próxima fecha (o la del link) para título, descripción y vista previa. Deja de usar `EVENT_ID` fijo.
- **Mis entradas:** `store.ts` hoy filtra `event_id` también para clientes; para clientes, traer órdenes y entradas de
  todas las fechas (RLS ya limita a las propias) y agrupar en `MyAccount`.
- **Carrito:** `mc-cart` guarda el id de la fecha; si no coincide, se vacía con aviso.
- **Textos fijos:** sacar fecha y lugar de `EVENT_CONTENT` (`src/config/event.ts`) y de `BaseLayout`; la FAQ del QR gratis toma `entry_until`.
- **Pantalla de espera global:** el portón lee la configuración de la fecha principal o de un ajuste global.
- **Pruebas:** e2e con dos fechas (selector, link `/fecha/27-11`, carrito de una fecha, Mis entradas agrupadas) y el recorrido de capturas.

## Orden de trabajo propuesto
**Tanda 1 (lo antes posible, para vender el 27 sin tocar lo que funciona el 20):**
- arreglos 1 y 2 (puerta/barra y transferencias), con pruebas;
- el selector de fecha y "+ Nueva fecha";
- crear la fecha del 27;
- página de la web para comprar el 27.

**Tanda 2 (después del viernes 20):** textos fijos, Mis entradas por fecha, tira de próximas fechas y pulido.

Cuidado: la puerta y la barra se tocan dos días antes de la fiesta. Se prueba todo en el Entorno de pruebas
antes de publicar. Si algo falla, se vuelve a la versión anterior en minutos: el 20 no cambia de datos.

## Detalle técnico (para implementar)
- **Fecha elegida:** `localStorage mc-evento` con el mismo patrón que `mc-prueba`.
  - `activeEventId = sandbox ?? elegida ?? próxima real`.
  - Mandar `x-mc-evento` siempre, no solo en prueba.
  - Hoy `activeEventId` es una constante de módulo, así que cambiar de fecha recarga la página
    (como el modo prueba).
- **`private.other_party`:** con encabezado, comparar contra la fiesta del ticket (ya lo hace).
  - Sin encabezado, hoy solo rechaza prueba.
  - Puerta y barra (`pass_check`, `door_admit`, `bar_charge`…) pasan a exigir que la fiesta del QR sea la
    del encabezado. Sin encabezado (versiones viejas cacheadas), aceptar solo la fiesta "de esta noche".
  - Mensaje de rechazo: `otra_fecha` con la fecha del QR.
- **Lista offline de puerta** (`src/lib/door`): ya es por `activeEventId`. Revisar la caché de IndexedDB
  por fiesta.
- **Conciliación:**
  - `mp_payments.event_id` hoy lo fija la primera fiesta que lo ingiere.
  - `auto_confirm_transfers` filtra `m.event_id = p_event`; cambiar a transferencias sin usar de cualquier
    fiesta real.
  - Al usarla, setear `event_id` de la compra.
  - Nunca reutilizar un pago ya ligado a otra compra.
  - Ojo con dos compras del mismo DNI y monto en fechas distintas: confirmar la más vieja y dejar la otra
    como sugerencia.
  - Revisar `recover`, `transfer_suggestions` y Conciliación del panel.
- **Nueva RPC `owner_create_event(p_from uuid, p_data jsonb, p_copy jsonb)`:** solo dueños de `p_from`.
  - Inserta `events` con `status = borrador`.
  - Copia `ticket_types` y `batches` (sold y reserved en 0, cupos en 0), `bar_products`, `event_roles`
    (activos), `promoters` (mismo code y slug: verificar la unicidad actual), beneficios y metas.
  - Registra `audit_log evento.creado`.
  - Base: `sandbox_reset`. Prueba en `supabase/tests`.
- **Portada:**
  - bucket público `portadas` en Storage (hoy no hay buckets);
  - escritura solo dueños (política por `event_roles`);
  - la URL va en `events.settings.cover`.
- **Lista de fechas:** RPC `my_events()` con nombre, fecha, lugar, estado, portada, vendidas y cupo, para el
  usuario. RPC pública `public_events()` para la web (en venta o agotadas, no prueba, no terminadas).
- **Recon cron:** `recon_worker_events` ya recorre todas las fiestas en venta.
- **Textos fijos:**
  - `src/config/event.ts` (`EVENT_CONTENT`: fecha, lugar, FAQ 02:30) y `BaseLayout.astro`
    (descripción y título);
  - mails (`enviar-mails`, verificar);
  - `VenueMap.tsx` (mapa de Sucht: mostrarlo solo si el lugar es Sucht o la fecha tiene mapa);
  - `insights.ts`.
- **Global vs. por fiesta:**
  - `registered_users`, `site_analytics`, inbox y blacklist (hoy por fiesta: decidir si se unifica).
  - El portón de la web (`settings` del evento) pasa a la fiesta principal o a una configuración global.
- **`readiness.ts`** se reutiliza tal cual en el paso 3 del asistente; `Estado.tsx` sale del menú (`nav.ts`).

## Decisiones del dueño
- [ ] ¿El 27/11 es en Sucht (mismo mapa de mesas) u otro lugar?
- [ ] ¿Copiamos todo el equipo y las públicas con los mismos links al 27? (recomendado: sí)
- [ ] La plata de barra que sobra de una fecha no pasa a la otra (recomendado: no pasa, como hoy).
- [ ] ¿Las personas bloqueadas valen para todas las fechas? (recomendado: sí)
