# Historial de misiones con IA

Resumen de misiones terminadas. Lo vigente está en `ESTADO.md`; los cambios en producción, en `produccion.md`.
Hasta el 30/11/2026 la delegación pasaba por Orca (las referencias a Runs, tareas y dispatches son de esa época).

## 2026-12-28 · Rendimiento e infraestructura ([decisión 029](../decisiones/029-infraestructura.md))
- Pedido del dueño: un plan grande de lo que no se ve, ejecutado sin consultar. 19 tareas, incluidas F4.1 y el peso de las páginas. Base y
  funciones publicadas; la web espera el PR 241. Números y lo que quedó: [plan-infraestructura.md](../plan-infraestructura.md#5-resultado-28122026).

## 2026-12-25 · Once arreglos de antes de la fiesta ([decisión 027](../decisiones/027-deshacer-ingreso.md))
- Puerta, registro, compartir y arrepentimientos (PR #239, publicado el 25/12 con OK del dueño).

## 2026-12-25 · F9.5 Revisión de permisos ([informe](revision-permisos-2026-12.md))
- Qué puede ver y hacer cada rol, revisado sobre la base y corregido. A pedido del dueño se cerró además la lectura pública de la comisión y los
  ajustes internos, y el organizador dejó de ver los totales de la fecha ([decisión 025](../decisiones/025-organizador-sin-totales.md)).

## 2026-12-24 · No vender lo que no hay ([decisión 024](../decisiones/024-lugares-guardados.md))
- Pedido del dueño: seguir desde el informe de 11 puntos. Hechos los 11 (premios y regalos con lugar guardado, hora de cierre, topes
  de toda la compra, textos reales del VIP, aforo, contracargos). `cash_sale` se corrigió en la base, pero el panel no vende en efectivo.

## 2026-12-23 · Adicionales ([decisión 023](../decisiones/023-adicionales.md))
- Pedido del dueño: que el bus sea un tipo de adicional (mañana un vaso, un estacionamiento, una remera) y que una entrada pueda
  obligar a elegir entre varios. Hecho de punta a punta: base, web, pago, panel, puerta, mails y links.

## 2026-12-13 · Cierre del plan de escalado ([decisión 020](../decisiones/020-plan-cerrado.md))
- Pedido del dueño: terminar F2.6 y dar el plan por finalizado. Resultado y números:
  [metricas/2026-12-cierre.md](../metricas/2026-12-cierre.md). Sin hacer, pasan a "cómo seguir": F9.5 y F4.1.
- La lista de tareas que estaba en `ESTADO.md` al cerrar:
  - [x] F1.1 Repo = producción: sumadas `20261026175708_rrpp_arreglos` (PR #154) y `20261116213942`/`214145` de
    privacidad de públicas (PR #171), idénticas a lo aplicado (md5); registradas las dos del 24/11. Pruebas de base 232/232.
    PR #154 y #171: lo suyo ya está en `main`; quedan abiertos en GitHub (el dueño los deja así por ahora, 09/12).
  - [x] F1.2 Edge Functions: `mp-webhook` idéntica por contenido; las demás publicadas minutos antes de su último cambio
    en el repo (mismo PR). Sin señales de código distinto. Falta: publicar desde CI con el commit (F1.3).
  - [x] F1.7 Alarmas de negocio en producción (cada 10 min, aviso al celular de los dueños) y en Inicio del panel (`owner_health`).
  - [x] F1.6 Mediciones de partida: `npm run medir` → [docs/metricas/2026-12-base.md](../metricas/2026-12-base.md). Portada LCP 3,21 s
    (objetivo 2,5), CLS de Mi cuenta 0,129, Términos baja 98 KB de JS. Falta el panel con datos (sesión de dueño).
  - [x] F2.5 Inventario `docs/api.md` (01/12) y parte 2 (08/12): 17 funciones sin uso y sin llamadas en 7 días
    cerradas en producción (revisión Opus sin bloqueantes); `catalog_batches` sigue abierta (la usa el catálogo público).
  - [x] F2.4 Advisors de rendimiento: 0 WARN; F2.5 parcial (`search_path` en 4 funciones); F4.7 analítica cada 20 s; F2.3 medida.
  - [x] F2.1 Retención de registros técnicos en producción (cron 7 días, conciliación 30/90 días) y F2.1b (02/12):
    resumen diario de la analítica (`page_stats`) y borrado del detalle de más de 90 días ya resumido.
  - [x] F1.3/F1.9 Sin GitHub Actions (decisión 013): `npm run verificar` antes de unir; Cloudflare corre pruebas y guías
    antes de publicar.
  - [x] Pruebas de pantalla: reloj fijo en el 15/11/2026 (`TEST_NOW`) y 5 pruebas viejas al día: de 26 en rojo a **1**.
    `anuncio` resuelta (05/12, [decisión 015](../decisiones/015-boton-comprar-por-fecha.md)): el botón queda debajo del
    logo y el dueño elige "Arriba del logo" por fecha cuando hace anuncios; la prueba verifica esa opción.
    Intermitentes: `editor-web` "edición directa…", `dashboard-ui` "movimiento reducido", `rrpp-navegador` "cambiar modo…", `cuenta` "QR ampliado…" (1–2 de 6, desde antes de F9).
  - [x] F4.2 (01/12) Términos, Privacidad y 404 sin React: JS 98 → 16 KB. F4.3 (03/12) Estilos en capas: CSS público 30 → 20 KB comprimido (meta < 12: el resto es base y componentes
    compartidos; se puede seguir recortando). 93 capturas idénticas antes/después.
  - [x] F4.4 (04/12) La portada trae sus datos en la página (Worker; vale solo si es de la fecha pedida y reciente: en
    producción abre sin pedidos a la base). Mapa y pantalla de espera diferidos (JS 390 → 381 KB); sin redibujar cada
    segundo. La meta < 80 KB comprimido no se alcanza con React (solo React pesa ~65 KB): cambiarlo sería una biblioteca
    nueva → **decisión del dueño**. Purga del caché al publicar: necesita un permiso de Cloudflare (dueño); hoy vence en 30 s.
    Capturas de compu del recorrido (`portada-d`, `web-anton-d`) fallan esperando fuentes también en `main`.
  - [x] F4.5 (04/12) Mi cuenta sin salto sin sesión (CLS 0,129 por el esqueleto más alto que "Ingresá") y checkout
    adelantado al elegir entradas. Login y registro ya daban 0; checkout 0,009.
  - [x] (05/12) Borrar una fecha terminada con ventas ([decisión 017](../decisiones/017-borrar-fecha-con-ventas.md)), en
    producción; React se queda ([decisión 014](../decisiones/014-react-se-queda.md)). Sucht borrada el 09/12 (pedido del
    dueño: ignorar la plata); Vinicius queda como fecha pasada.
  - [x] F4.6 (05/12) Logo de portada en AVIF/WebP a 3 anchos; carga y portada piden el mismo archivo: 221 KB (dos
    tamaños) → uno solo de 39–72 KB. Las portadas que sube el dueño ya se pasan a WebP al subirlas (hoy no es la imagen
    principal: solo la vista previa del video); los 2 tamaños para esas se hacen cuando alguna fecha la muestre grande.
  - [x] F4.8 (05/12) Presupuesto de peso: `npm run peso` (sobre el build local) falla si una página pasa su techo de JS o
    CSS comprimido (`scripts/medir.mjs`, BUDGETS); paso agregado en CI (correrá cuando GitHub Actions arranque).
  - [x] F2.6 parte 1 (02/12): convención de códigos (`docs/errores.md`), compra `MC101` y puerta `42501`; la web decide por
    código. Parte 2 (03/12): barra (`MC301`, `42501`). Parte 3 (05/12): caja y editor web `42501`, último dueño `MC401`;
    ningún "sin permiso" sin código y la web ya no decide por texto. El resto, cuando una pantalla lo necesite.
  - [x] F3.1 (09/12) Webhook: el dueño volvió a cargar `MP_WEBHOOK_SECRET`; "Simular notificación" dio 200 con firma válida.
  - [x] F3.2 (05/12) Avisos de MP guardados primero (`private.webhook_events`): repetido no hace nada, error se reintenta,
    firma inválida queda anotada con el motivo (sin el cuerpo). Prueba de la función con Deno simulado (`mpWebhook.test.ts`).
  - [x] F3.3 (05/12) Devoluciones propias (`refunds`, se llena sola, con quién y el número de MP) y `order_money`
    (cobrado, devuelto, neto, pendiente) en producción. Falta mostrarlo en el detalle de una compra (panel, F5).
  - [x] F3.4 (05/12) Conciliación como red: 1 min la noche, 2 min si alguien espera o el webhook falla, 10 min si no,
    6 h sin movimiento; historial solo con novedades (latido en `recon_heartbeat`); alarma "webhook perdido" si recupera
    un pago. F3.5 (tablero de Sucht) se saltea por pedido del dueño.
  - [x] F5.1 (05/12) Cliente de datos único `src/lib/data/client.ts` (detalle en HISTORIAL).
  - [x] F5.2–F5.4 (05–06/12) Consultas por pantalla (`useQuery`), resúmenes del servidor y **todas las secciones del
    panel sin "toda la base"** (detalle en HISTORIAL). Funciones nuevas en producción: `sales_page`, `buyers_page`,
    `batch_collected`, `bar_stats` (verificadas contra cuentas a mano).
  - [x] F5.5 (08/12) El panel ya no baja "toda la base": la barra lateral usa los datos básicos (el invitado, solo la
    fecha), "quién cambió esto" pide la última fila del historial y el store solo carga si una pantalla lo usa (web
    pública, puerta, barra). Prueba `panel-sin-base-entera`. F5.6 (08/12): los estilos del editor web (38 KB) bajan solo
    al entrar al editor (antes, con cualquier página del panel); el código ya se cargaba aparte.
  - [x] F6.1 (08/12) Fecha por link: `/fecha/27-11` y `/e/<nombre>` los sirve el Worker sin redirigir, con la fecha ya
    resuelta en la página; una fecha terminada lleva a la portada. `public_home` acepta el nombre (en producción).
    Probar en la web publicada: `/fecha/<día>` y `/e/<nombre>` de la próxima fecha a la venta.
  - [x] F6.2 (09/12) Sin fecha fija en el código: `principal_event()` en la base (próxima a la venta en la web; si no,
    la última pública; nunca prueba, oculta ni borrada). La web la recuerda; Fechas ya no frena borrar Sucht por ser
    "principal"; mails y prueba sin id fijo; carrito por fecha. Queda (F6.3): `EVENT_CONTENT` (edad) y mapas `legacy_*`.
  - [x] F6.3 (09/12) Plano del lugar como dato de cada fecha (`settings.venue_plan`: imagen + mesas con número, lugar,
    tamaño, forma y entrada). Editor en Datos del evento (agregar, arrastrar o flechas, sumar las que faltan, avisos);
    la web dibuja el plano con mesas vivas (`PlanMap`). Se borraron el mapa de Sucht y el de Vinicius en código.
    Desvío del plan: la tabla `venues` (biblioteca) se hace en F6.4, que copia el plano al crear una fecha.
    En producción (2 migraciones), revisión en 3 rondas. Queda chico: `EVENT_CONTENT` (edad de Sucht en el registro).
  - [x] F7.1 (10/12) Cola sin señal en IndexedDB (revertir la web solo sin nada por subir). F7.2 (10/12) QR firmados `MC2` (Ed25519), interruptor por fecha. F7.3 (10/12) tablero **Celulares** (La noche). F7.4: lo hizo el dueño. F6.4 (10/12) lugares guardados; F6.5 no va. Ver HISTORIAL.
  - [x] F2.8 (02/12) Respaldo por fecha (antes se pisaban: solo había de Vinicius) y copia diaria fuera de la base
    (almacenamiento privado `respaldos`, 30 días, alarma si se atrasa). Falta: prueba de restauración mensual (necesita
    bajar un archivo con permiso de servicio: la hace el dueño o una sesión con esa clave).
  - [x] 09/12 Las 8 láminas de agentes al 100 % (decisión 016, solo Claude): `npm run listo` en verde con los 3 revisores en OK; trabas automáticas, `npm run listo`,
    revisión en paralelo, modelos según dificultad, `eval:guias` y resumen semanal. Desde el 09/12 `listo` corre solo las pantallas de las zonas tocadas; `--completo` antes de cada fiesta y cada semana.
  - [x] F9.1 (13/12) 2FA de dueños, en producción con "estricto" apagado (detalle en HISTORIAL). Falta del dueño: que
    los 2 dueños lo activen en el panel; después se prende "estricto" (`private.mfa_policy`).
  - [x] F9.2 (13/12) CSP sin `unsafe-inline` en scripts: huellas calculadas en el build (`scripts/csp.mjs`), prueba
    `e2e/csp.spec.ts` y sitio real sin bloqueos propios (detalle en HISTORIAL).
  - [x] F9.3 (13/12) Sesión: se renueva sola antes de vencer y de a una pestaña por vez; cookie vía Worker: no por ahora (detalle en HISTORIAL).
  - [x] F9.4 (13/12) Política de datos aprobada ([decisión 019](../decisiones/019-politica-datos.md)): mails recibidos 1 año
    (purga diaria, en producción) y `/privacidad` con plazos. Detalle en HISTORIAL.

## 2026-12-13 · F2.6 cierre: todos los errores con código (en producción)
- `20261213170000_codigos_de_error`: los 28 avisos sin código de 13 funciones llevan código (compra MC102–MC110, panel
  MC402–MC403, pagos MC501–MC503; el resto 22023). Texto y lógica iguales (generado de la definición publicada, md5).
- Prueba `supabase/tests/99zz_zcodigos_cierre.sql`: cada código en su función y ninguna función nueva sin código. El
  panel muestra el mensaje de cualquier `MC###` (`catalog.ts`). Guía: `docs/errores.md`.

## 2026-12-13 · F9.4 Política de datos (en producción)
- El dueño aprobó las 4 recomendaciones ([decisión 019](../decisiones/019-politica-datos.md),
  [politica-datos.md](../producto/politica-datos.md)): compras 10 años y después sin datos personales (A), cuentas sin
  uso 3 años con aviso (B), texto de mails recibidos 1 año (C), `/privacidad` con plazos (D).
- C en producción: la purga diaria (`private.purge_technical_logs`) vacía los mails de más de un año; prueba
  `supabase/tests/99zz_zretencion_mails.sql`. D publicado (Sentry sumado a proveedores). A y B se construyen antes de
  10/2036 y 10/2029 (recordatorio en ESTADO, Bloqueos).

## 2026-12-13 · F9.3 Sesión (en producción, solo web)
- [x] `auth.ts`: renovación sola 5 min antes de vencer (cada minuto, con la pantalla a la vista y señal; también al volver
  la señal o la pestaña). Con varias pestañas, una sola renueva (`navigator.locks` 'mc-auth-refresh'); la que espera usa
  la renovada. Si el servidor rechaza una clave ya usada por otra pestaña, se queda con la de esa pestaña en vez de
  cerrar la sesión de todas. Sin candado disponible, sigue sin él. Pruebas: 10 nuevas en `auth.test` (sacando el
  candado fallan 3). Revisión de 3 en OK (2 rondas: la 1ra pidió seguir sin candado y probar mejor las dos pestañas).
- [x] Cookie de sesión vía Worker: evaluada, no por ahora (`docs/arquitectura/README.md`: obligaría a pasar todos los
  pedidos por el Worker y le sacaría a puerta y barra la sesión sin señal; el riesgo lo cubre la CSP de F9.2).
- Prueba intermitente encontrada: `cuenta` "QR ampliado…" falla 1–2 de cada 6 también antes de F9 (anotada en ESTADO).

## 2026-12-13 · F9.2 CSP sin `unsafe-inline` en scripts (en producción)
- [x] `scripts/csp.mjs` corre al final de `npm run build`: calcula la huella sha256 de cada script dentro de las páginas
  (12: islas de Astro y los `is:inline` de los layouts y páginas), la pone en `dist/_headers` en lugar de
  `'unsafe-inline'` y frena si aparece un `onclick=`/`javascript:` o si la cabecera pasa 2000 caracteres (hoy 1252).
  `style-src` sigue con `'unsafe-inline'` (estilos de React; fuera del alcance de F9.2). El Worker de la portada solo
  agrega un `<script type="application/json">` (datos, no se ejecuta). Pruebas: `csp.test` (5) y `e2e/csp.spec.ts` (15,
  sirve cada página con la CSP del build; sacando 3 huellas a propósito fallan 4). Cloudflare no mete scripts propios en
  el HTML. En el sitio real, ningún bloqueo propio; solo el contador de visitas de Cloudflare, bloqueado desde antes.

## 2026-12-13 · F9.1 2FA de dueños (en producción, "estricto" apagado)
- [x] `20261213120000_dos_pasos_duenos`: `private.owner_mfa_ok()` (aal2; o cuenta sin 2FA mientras `private.mfa_policy.strict`
  esté apagado) dentro de `has_role(…, 'owner')`, `is_any_owner`, `my_owned_events`, `is_real_owner`, `owner_health`,
  `refunds_pending` y la regla "mi perfil" de `profiles`. `owner_mfa_ok_for` (solo servidor) para devolver-pago,
  conciliar-mp, conciliar-auto, borrar-cuenta y entorno-prueba (`_shared/mfa.ts`). Web: `DosPasos` (panel: activar con
  QR o clave, o escribir el código; puerta y barra: solo el código y solo con señal), `auth.mfa` en `auth.ts`,
  `mfaNeed` en `src/lib/domain/mfa.ts`. Pruebas: base `99zz_zdos_pasos` (DP1–DP5), `mfa.test`, `mfaShared.test`,
  `devolverPago.test` (403 sin segundo paso) y e2e `dos-pasos` (3). La prueba de pantalla encontró que pegar el código
  con espacios lo cortaba: arreglado. `mfaFunciones.test`: las otras 4 funciones dan 403 sin segundo paso y no hacen nada
  más. La base cuenta solo factores TOTP (igual que la web). Pendiente chico conocido: comprar como dueño
  (`create_order_for`, cortesías) no pide el segundo paso; no da plata ni datos, queda para cuando "estricto" se prenda.
  En `ESTADO.md` se sacó la línea vieja de `.gitattributes` (los finales de línea ya estaban resueltos desde F0).

## 2026-12-13 · F8.4 Auditoría de diseño (web y panel)
- [x] Revisado todo `src/` contra la guía de interfaz (`web-design-guidelines`): sin `transition: all`, sin pegar bloqueado,
  sin zoom bloqueado, botones y enlaces bien usados, foco visible global, saltar al contenido, `lang`, `color-scheme`,
  `theme-color`, tamaños táctiles. Arreglado: la hora de apertura de la venta en la portada se mostraba en la hora del
  celular (ahora siempre Buenos Aires, como el resto); la búsqueda de Developer sin nombre accesible; los 3 campos de mail
  de destinatario ya no ofrecen autocompletado ni corrector. Queda como mejora chica (no urgente): `<img>` de portada
  y de fotos del editor sin ancho y alto declarados (la pantalla ya reserva el lugar con CSS, CLS medido bajo).
  `impeccable detect` (13/12, a pedido del dueño): 5 fallas, todas de documentación (DESIGN.md no declaraba las 5 tipografías
  elegibles de "Editar la web"): declaradas, ahora 0 fallas. Quedan 680 avisos "fuera de la escala" (tamaños de 11 a 34 px,
  sobre todo 13/14/15 px, y unos radios y colores de la vista previa del editor y de la impresión): la escala real quedó
  escrita en DESIGN.md y no se tocó código. El rebote de "spring" en VisualPage es una opción que elige el dueño. También
  se aflojó la regla de delegar (CLAUDE.md): no es obligatoria si el ayudante repetiría las mismas búsquedas. 9 pruebas de pantallas tocadas y 21 capturas de referencia: iguales.

## 2026-12-13 · F8.3 Capturas de referencia
- [x] `e2e/capturas.spec.ts`: 21 pantallas (portada, checkout, cuenta, login, registro, términos y 404 en celular; panel
  Inicio, Ventas, Entradas, Evento, Operación, Celulares y Usuarios en celular y compu) se comparan contra imágenes base
  guardadas en `e2e/capturas.spec.ts-snapshots/` (4 MB). Falla si cambia más del 1 % de los puntos. `npm run capturas`
  compara, `npm run capturas:actualizar` renueva la base. Solo Linux (las letras cambian entre sistemas) y a pedido: no
  entra en `npm run listo`. Dos corridas seguidas dieron 21/21 iguales. Nota: Inicio del panel se ve con el aviso "No
  pudimos traer los números" porque el servidor simulado no trae el resumen (así estaba en el recorrido).

## 2026-12-10 · F8.2 Componentes de menos de 400 líneas
- [x] Se partieron en piezas, sin cambiar comportamiento, los archivos grandes: editor web (`editorweb/Partes`,
  `ScopeEditor`), Transacciones, Entradas (`NewEntrySheet`, `Partes`), Usuarios (`Miembro`), Invitado (`Paneles`),
  Públicas, barra (`BarBits`), panel (`MoreSheet`, `NoAccess`), resultado de compra y la portada pública
  (`landing/comun`, `Ventas`, `Portada`, `Escritorio`). El más grande queda en 392 (`BarApp`). La lógica pura movida (vendida, dirección, puertas, plazo de pago, "hace N min",
  tandas iniciales) tiene pruebas nuevas (`landing/comun.test.ts`, `sections/partes.test.ts`, 15). Tipos 0 errores, 531 pruebas,
  338 pruebas de pantalla en verde (fallan solo las 2 intermitentes conocidas: editor :376 y RRPP "cambiar modo").

## 2026-12-10 · shadcn/ui (decisión 018)
- [x] El dueño autorizó shadcn y similares. Se sumaron `radix-ui`, `clsx`, `tailwind-merge`, `components.json` y
  `src/lib/utils.ts` (`cn`). Primera pieza: `src/components/ui/shadcn/dropdown-menu.tsx`, adaptada (colores y radios de la
  casa, íconos propios, sin lucide), reemplaza por dentro el menú "⋯" de Precios y entradas y del editor (misma API):
  ahora suma letra inicial, posición automática arriba/abajo y portal. Una opción que no se puede sigue en el recorrido
  y se lee apagada. ~38 KB más al abrir esas dos pantallas. 40 pruebas de pantalla con el menú: pasan (falla solo la
  intermitente del editor :376).

## 2026-12-10 · F8.1 Un solo sistema de estilos
- [x] `entradas.css` se pide al entrar a Precios y entradas o al editor web (`useStylesheet`), ya no con cada página
  del panel: CSS del panel 30,4 → 28,0 KB comprimido (meta < 30). `panel.css` queda como piel del panel (tokens claro y
  oscuro, barra lateral, movimiento): no son utilidades. DESIGN.md suma la lista de cosas prohibidas que trajo el dueño
  (degradados de relleno, 3 tarjetas de funciones, etiquetas sobre títulos, íconos que laten, emojis, datos inventados…)
  y el ciclo de pulido; AGENTS.md lo enlaza en el paso 5. F7.4 (ensayo de carga) la hizo el dueño.

## 2026-12-10 · F7.3 Tablero de celulares
- [x] `20261211120000_estado_celulares`: cada celular de puerta y barra reporta cada minuto (y al cambiar lo pendiente)
  batería y carga (Android; iPhone no la da), tipo de señal y, en la puerta, cuándo bajó la lista
  (`src/lib/door/deviceStatus.ts`); la base guarda "todo subido" (último reporte sin pendientes). Reglas en
  `src/lib/domain/devices.ts`: rojo si tiene pendientes y no da noticias, o si con señal no suben en 5 min, o batería
  ≤ 10 %; ámbar con batería ≤ 20 %, lista de más de 6 h o callado sin pendientes. Panel → La noche → **Celulares**
  (cada 15 s, lo grave primero, los de otras noches aparte); Operación muestra el resumen. Pruebas: `99zz_zcelulares.sql`,
  `devices.test.ts`, `deviceStatus.test.ts`, `e2e/celulares.spec.ts`. Revisión 1.ª ronda: pruebas y guías bloqueó por
  registros sin anotar, recorrido de capturas y una prueba del reporte con estado; corregido.

## 2026-12-10 · F7.2 QR firmados
- [x] `20261211100000_qr_firmados`: QR nuevo `MC2.<entrada>.<generación>.<firma Ed25519>`; clave privada en
  `private.qr_signing` (solo `service_role`), firmas guardadas en `private.qr_signatures`; la generación cambia al
  transferir o repartir. Firma la Edge Function `qr-firmar` (la despierta la base al crear o transferir entradas y cada
  minuto si quedó algo) y `enviar-mails` antes de armar los mails (`_shared/qrsign.ts`). En línea, `qr_verify` compara
  con la firma guardada; sin señal, la puerta comprueba con la clave pública (`door_qr_config`) y la generación de
  `door_list_v3`. Modo por fecha (`owner_set_qr_mode`, auditado): como antes / nuevos y viejos (omisión) / solo nuevos
  (la lista no trae la clave del QR viejo, motivo `qr_viejo`). `qr_static` no cambia (los mails "recibida" lo usan para
  no repetirse); el mail usa `qr_display`. Pruebas: `99zz_qr_firmados.sql`, `qrFirmado.test.ts` (firma del servidor
  comprobada por la puerta), e2e puerta sin señal con QR firmado y tarjeta del panel. Revisión 1.ª ronda (seguridad bloqueó):
  la barra usaba `verify_qr` (solo MC1) → ahora pasa por `qr_verify`; `door_list_v2` sin clave en "solo nuevos"; celular
  sin Ed25519 compara la huella de la firma (`qr_check`) en vez de dejar pasar; aviso a la función sin hacer fila en las
  compras; mails de fechas "solo nuevos" esperan si no se pudo firmar; vuelta atrás en orden seguro. 2.ª ronda: los 3 OK.
  `20261211110000_qr_firmados_prueba`: la fecha de prueba abierta también firma. En producción: 332 QR firmados, firma
  validada por el código de la puerta; e2e completo 335 pasan (falla solo `editor-web` :376, que ya fallaba).

## 2026-12-10 · F7.1 Cola sin señal en IndexedDB
- [x] `src/lib/door/durable.ts`: lista de la puerta, ingresos y ventas sin señal en IndexedDB (lectura desde memoria,
  grabación estricta); lo de `localStorage` se pasa solo y lo que choca se fusiona sin duplicar; sin IndexedDB sigue en
  `localStorage`; si no abre en un celular que ya lo usaba, aviso y la caja no cierra. Ventas e ingresos sin señal se
  confirman cuando quedaron grabados; aviso en rojo sin espacio (se apaga solo); borrados que fallan se repiten; varias
  pestañas se avisan entre sí. Al volver la señal la puerta sube todo seguido. Pruebas: 16 en `durable.test.ts` y 3 e2e
  nuevas (500 ingresos sin señal con recarga, paso desde `localStorage`, sin espacio). Revisión: la 1.ª ronda pidió
  estos arreglos (seguridad y lógica en OK, pruebas bloqueó por la falta de anotación en producción); la 2.ª, todo OK, y
  se cerraron igual sus observaciones medias (deshacer y limpiar la cola esperan la grabación; ingresos sin señal de a uno).

## 2026-12-10 · F6.4 Lugares guardados
- [x] Tabla `venues` (solo por funciones de dueño) con entradas, tandas, precios, cupos, topes por sector y plano.
  "Guardar este lugar" en Datos del evento y "Lugar guardado" en Nueva fecha (la fecha nace con todo eso y el plano
  apunta a sus mesas nuevas). Pruebas de base y 4 e2e; revisión en OK en la 1.ª ronda; en producción.

## 2026-12-05 · F5.1 Cliente de datos único
- [x] F5.1 (05/12) Cliente de datos único `src/lib/data/client.ts` (`rpc`, `request`, `select` paginado; sesión, tiempo
  máximo, cancelación, reintento solo de lecturas, códigos `PGRST301`/`42501`/`SERVER`/`OFFLINE`/`ABORT`; 14 pruebas).
  Lo usan los 30 módulos de datos y el pago simulado; 2 revisiones Opus sin bloqueantes (arreglos aplicados).
  Excepciones a propósito: `store.ts` (se retira en F5.5), puerta y barra (cola sin señal, F7), `auth.ts`,
  `startCheckout` (lee el cuerpo entero del error) y las lecturas públicas tempranas de la portada (sin cargar la sesión: F4.4).

## 2026-10-23 · Misión 1: verificar la orquestación
Delegación Claude → Codex por Orca con tarea de solo lectura (mapa del repo). Funcionó al segundo intento:
el primero se trabó en el aviso de actualización de Codex.
Run `run_e713bc8c0437`, tarea `task_40c04525a228`, dispatches `ctx_69c5fd746737` (falló) y `ctx_65d69172df0f` (ok).

## 2026-10-23 · Misión 2: verificar la delegación anidada
Claude → Codex líder → Codex especialista (panel RRPP, solo lectura). Orca registró profundidad 2 y
creador = dispatch del líder.
Run padre `run_1f8cfd58f370` (`task_2497cfff8df9` / `ctx_79c69df18eed`); Run hijo `run_fbe4f33ef4d0`
(`task_1c44b7dedccf` / `ctx_2d77727d2c5a`).

## 2026-10-23 · Misión 3: instalar el sistema autónomo
Se crearon `AGENTS.md`, `docs/ai/` y el protocolo del director en `CLAUDE.md`.
Prueba en dos etapas: la Etapa 1 la hizo el director; la Etapa 2 la ejecutó Codex `gpt-6-luna` · `low`
leyéndola de `ESTADO.md` (Run `run_b94729df7613`, `task_d825b8838142` / `ctx_8ec2abb53a0c`).
Hallazgo: el recorrido de capturas no cubre `/premios`, `/qr` ni `/staff/escaner` (sí deberían estar);
`/r/[slug]` y `/prueba*` quedan afuera con motivo. El worker Claude por Orca (`ctx_e4fd65334a81`) se cerró
sin aceptar el modo Bypass.

## 2026-10-23 · Misión 4: configuración segura (S1–S3; S4 pasó a decisiones del dueño)
Quitados de `.claude/settings.json` los permisos automáticos de SQL, migraciones, deploy y secretos. Codex con sandbox
probado con workers reales (Run `run_1754a5af2a38`): el primer worker anuló el sandbox por una regla "permitir
siempre" de `powershell.exe -Command` en `~/.codex/rules/default.rules` (respaldo `.bak-20261023`); quitada esa regla
y la de `curl.exe -L --fail`, el segundo worker quedó bien encerrado. Regla `~/.codex/rules/orca-orquestacion.rules`
(la copia que estaba en `docs/ai/codex/` se borró el 08/12, decisión 016). Lección: los mensajes de Codex a Orca van entre comillas simples y en texto plano.
Commit local `4219f19`.

## 2026-11-18/19 · Misión 5: varias fechas (20/11 Sucht + 27/11 Vinicius)
Panel por fecha ("¿Qué fecha?", "Nueva fecha", "Cambiar de fecha", puesta en marcha en borrador), barra/puerta por fecha,
QR válido solo en su fiesta, transferencias y conciliación entre fechas, equipo y públicas compartidos, web con selector de
noche y link `/fecha/dd-mm`, vista previa por fecha (worker). PR #175–#182. Detalle original:

Plan: `docs/historico/plan-multifiesta.md`. Decisiones del dueño: todo separado por fiesta en el panel; públicas y equipo
compartidos entre fechas; un QR vale solo en su fiesta. Panel con "¿Qué fecha?" + "Nueva fecha"; Puesta en marcha
fuera del menú (aparece al crear una fecha). La web (próximas fechas) se planea y hace después.
- [x] Servidor: `supabase/pendientes/20261118120000_qr_y_pagos_por_fecha.sql` y `20261118120100_nueva_fecha_y_equipo_compartido.sql`,
  pruebas `99w`, `99x` (y `99k` manda el encabezado). `test-db` verde.
- [x] Panel y staff: `/panel/fechas`, `/panel/nueva-fecha`, fecha en el menú, aviso en puerta/barra si la de esta noche es otra.
  `npm test` 285 ok, e2e 202 + `e2e/varias-fechas.spec.ts` ok, `astro check` sin errores.
- [x] Migraciones aplicadas en producción (`20261118222703`, `20261118222800`; sin DROP: `create or replace trigger`).
- [x] Al entrar siempre pregunta la fecha (dueños) y "Cambiar de fecha" en el menú (pedido del dueño).
- [x] PR #175 y #176 mergeados. El dueño creó la fecha 27/11 desde el panel.
- [x] Puesta en marcha en Inicio y en el menú mientras la fecha está en borrador; abrir la venta con pasos de la fecha
  sin hacer pide "¿Estás seguro?" con la lista y "Abrir igual" (pedido del dueño, PR #176).
- [x] Web con varias fechas (pedido del dueño 19/11): selector de noche arriba de la portada (solo con 2+ fechas a la venta),
  link por fecha `/fecha/27-11` (→ `/?fecha=27-11`, se resuelve con la lista de fechas), la pestaña recuerda la fecha
  (compra y Mis entradas), carrito por fecha, textos de fecha/lugar/cuenta regresiva desde la base, mapa de Sucht solo en
  Sucht, "Para el Vie 27.11 · Vinicius" en la compra, selector en Mis entradas. La web pública ya no manda `x-mc-evento`.
  Pruebas `e2e/web-fechas.spec.ts`. Una fecha en borrador no aparece hasta abrir la venta.
- [x] Vista previa al compartir: el worker de la portada pone fecha, lugar y portada de la noche del link (o de la próxima);
  con la web cerrada no dice fecha. Pruebas `gatePreview.test.ts` y `portadaWorker.test.ts`.
- [ ] **Bloqueo (Cloudflare, dueño):** en producción "/" sale de la caché de Cloudflare (`cf-cache-status: HIT`, también con
  `?fecha=` distinto) y el worker no corre para "/": la vista previa por fecha (y la de la pantalla de espera, desde antes)
  no se aplica. El código está listo y probado. Revisar en dash.cloudflare.com → Workers → `malacostumbrefestweb`:
  Builds (fallan en los PR) y que la ruta del dominio use el worker; y en el dominio, Caching → Cache Rules (que "/" no se
  cachee antes del worker). Probado el 19/11: una Pages Function no aplica (el sitio es Workers); se quitó.

## 2026-10-26 → 11/2026 · Misión 6: auditar y arreglar el sistema de RRPP (cerrada sin integrar del todo)
Auditoría servidor (Codex, 15 hallazgos) y navegador (Sonnet, 13), filtro del director, arreglos y revisión Opus.
El servidor se aplicó en producción (`20261026175708_rrpp_arreglos`); el navegador quedó en el **PR #154, abierto**
(rama `0ariell/rrpp`, que también trae el archivo de la migración). Pendiente: traer la migración a `main` y decidir el PR
(plan de escalado, F1.1). Decisiones de negocio que quedaron para el dueño (sin tocar): B2 contracargo o ajuste manual
sigue comisionando; B5 premio canjeado y después ventas devueltas; B8 cambiar el % de comisión cambia lo histórico
(recomendado: guardar el % al vender); B9 devolución parcial no descuenta comisión; B10 reportes sin el saldo de la seña;
B12 seña vencida pierde comisión; B13 organizador con código vende pero no se liquida; F5 autocompra con el propio código;
B11 fallo al preparar el pago deja cupo retenido (en parte resuelto por los intentos de compra del 29/11).
Informes en `docs/ai/tareas/` (specs) y en la rama `0ariell/director-claude`.

## 2026-11-19 · Misión 7: revisión general antes del 20/11
Datos de producción sanos (sin sobreventa, reservas trabadas ni pagadas sin QR). Code review sobre 3428624..HEAD:
8 hallazgos arreglados (`20261119151446_revision_general` y front). Quedaron para el dueño: webhook de Mercado Pago con
`firma_no_coincide`, caché de "/" en Cloudflare y MC-57814 (confirmada sin transferencia). Siguen en `ESTADO.md`.
La fiesta del 20/11 en Sucht se canceló por fuerza mayor (ver `produccion.md`).

## 2026-11-30 · Misión 8: plan de escalado y reconstrucción
Relevamiento completo (código, base en solo lectura, producción) y plan en `docs/plan-escalado.md`. El dueño decidió
empezar por reescribir las guías (fase F0) y dejar de usar Orca. Sigue en `ESTADO.md`.

## 2026-12-02 · F2.2 y F2.7 (pasados desde `ESTADO.md`)
- F2.2: una sola tarea por minuto (`tick`): ~7.200 → 1.440 ejecuciones por día, fallas aisladas y contadas.
- F2.7: línea base de migraciones (`00000000000000_baseline.sql`, las 150 viejas en `supabase/archivo/`);
  `scripts/baseline.sh` la genera y comprueba que la base quede idéntica. Pruebas de base en ~9 s.

## 2026-12-05/06 · F5.2, F5.3 y F5.4 (pasados desde `ESTADO.md`)
- F5.2: hook propio `useQuery` (`src/lib/data/query.ts`): comparte pedidos, copia en IndexedDB por cuenta y fecha,
  refresco por tablas en vivo y al volver a la ventana (opcional), cancela si nadie mira. Revisión Opus.
- F5.3: resúmenes en la base: `owner_dashboard` (Inicio), `sales_page` (Ventas), `buyers_page` (Compradores).
- F5.4: datos básicos compartidos (`src/lib/data/refs.ts`, `RefsGate`/`useBaseDB` en `shared.tsx`) y cada sección con
  su propio pedido: Inicio, Ventas, Compradores (bloqueados aparte), Precios y entradas (`batch_collected`), Públicas,
  Barra (`bar_stats`), Bloqueados e Historial (`src/lib/data/lists.ts`), Evento, Accesos, Links, Beneficios, Equipo,
  Puesta en marcha, Nueva fecha y las que solo usaban la fecha. Al guardar, las acciones del catálogo, del equipo y
  de ventas refrescan los datos básicos. Revisiones independientes en cada tramo (bloqueantes arreglados).
