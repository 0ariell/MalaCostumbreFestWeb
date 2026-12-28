# Registro de cambios en producción

Todo lo que cambia en producción (Supabase, Edge Functions, Cloudflare, Mercado Pago, datos) se anota acá, lo más nuevo
arriba: qué cambió, por qué, el riesgo y **cómo se vuelve atrás**. Regla en [AGENTS.md](../../AGENTS.md) (regla 7).
Cómo publicar y cómo volver atrás en general: [publicar.md](../operacion/publicar.md) y [volver-atras.md](../operacion/volver-atras.md).

## Cambios
- 2026-12-28 (mejoras para vender más, [decisión 028](../decisiones/028-vender-mas.md), **con OK del dueño**): Edge Functions
  `send-auth-email` (v23, manda el código para comprar o ingresar sin contraseña) y `enviar-mails` (v27, mail del día anterior). Se publicaron
  antes que la migración `20261228120000_mejoras_de_venta` y la web porque andan igual con la base y la web de antes. Riesgo: medio
  (mails de cuenta y de entradas). Volver atrás: publicar las dos funciones desde el commit `940ac86` de `main`.
- 2026-12-28 (rendimiento e infraestructura, [plan](../plan-infraestructura.md), [decisión 029](../decisiones/029-infraestructura.md)): migración
  `20261228200000_rendimiento` y Edge Functions `crear-pago`, `devolver-pago`, `conciliar-mp`, `conciliar-auto`, `borrar-cuenta` y
  `entorno-prueba`. La conciliación escribe solo lo que cambió, índices para las reservas por vencer, alarmas nuevas (funciones que fallan,
  tarea de cada minuto parada, base llenándose), tope de visitas anotadas, y tiempo máximo con mensaje claro en cada función. **Pedido del
  dueño: ejecutarlo sin consultar.** Se aplicó en una transacción comprobando que cada función quede igual a la del archivo. La web de este
  plan todavía no está publicada: va con el PR 241. Riesgo: medio (`crear-pago` y `devolver-pago` tocan la compra; no se probó una compra
  real). Volver atrás: encabezado de la migración; las funciones, publicando la versión de `main` anterior al PR 241 (commit `940ac86`).
- 2026-12-25 (once arreglos de antes de la fiesta, **con OK del dueño**): migración `20261225230000_antes_de_la_fiesta` y web. Puerta: el QR
  quieto no pasa de verde a rojo y la cantidad de un grupo no vuelve al total; un dueño puede deshacer un ingreso
  ([decisión 027](../decisiones/027-deshacer-ingreso.md)). Registro y compartir usan la fecha de verdad; sin barra propia no se habla de la barra;
  un regalo vencido no deja un error en Premios; el arrepentimiento busca la compra por su número y "Resuelto" avisa que no devuelve plata;
  el mail de devolución dice el monto devuelto; no se mandan visitas sin fiesta. Primero la migración y después la web. Riesgo: medio (la
  pantalla de la puerta; probar con un celular real antes del 16/01). Volver atrás: encabezado de la migración y revertir el PR.
- 2026-12-25 (auditoría, cuatro arreglos): migración `20261225220000_cerrar_viejas` y web.
  **Con OK del dueño** ([decisión 026](../decisiones/026-cerrar-funciones-viejas.md)). Se cierran para las cuentas
  `door_list_v2`, `v3`, `v4` y `order_money` (sin uso en la web) y se renueva la clave entre la base y `respaldo-archivo`. En la web: con los
  datos del sitio bloqueados, un aviso con qué hacer en vez de "Cargando…"; si el precio cambia con la compra abierta, al rechazarse el pago se
  actualiza el total en el momento. Riesgo: bajo; una pestaña de la puerta abierta desde antes del 23/12 tiene que recargar. Volver atrás:
  encabezado de la migración y revertir el PR.
- 2026-12-25 (permisos, F9.5, [informe](revision-permisos-2026-12.md)): migraciones `20261225200000_revision_permisos` y
  `20261225210000_datos_internos`, y web (PR #236). La comisión por entrada, el % de Mercado Pago y cómo se pagan los objetivos ya no se leen
  desde afuera (tablas `ticket_type_private` y `event_private`, solo dueños); la lista de públicas tampoco; el organizador no ve los totales de la fecha
  ([decisión 025](../decisiones/025-organizador-sin-totales.md)). **Con OK del dueño.** Cada una en su transacción; en la segunda, las 8 funciones
  redefinidas se cambiaron como diferencias sobre las de producción, comprobando que queden iguales a las del archivo. Pasaron 29 comisiones y los
  ajustes de 4 fechas. Riesgo: medio (tablero de públicas y resumen); un panel abierto de antes muestra la comisión vacía hasta recargar.
  Volver atrás: encabezado de cada migración, primero la segunda.
- 2026-12-24 (lugares guardados, [decisión 024](../decisiones/024-lugares-guardados.md)): migración `20261224030000_lugares_guardados` y web
  (PR #235). Cada link de regalo y cada premio de pública guarda su lugar con lo que lleva; hora de cierre y hora límite se respetan;
  aforo, efectivo y contracargos corregidos. Más datos: el "Bus ida y vuelta" del 16/01 deja de venderse a las 21:00
  (`batches.closes_at`). **Con OK del dueño.** Se aplicó en una transacción, como diferencias sobre las funciones de producción, y
  comprobando que cada función redefinida quede igual a la del archivo (la del respaldo por fecha se cambió con el mismo parche del archivo). Las
  Edge Functions no cambian. Riesgo: medio (compra, pago, devolución y canje); la fiesta no tenía compras. Volver atrás: encabezado de la
  migración y revertir el PR; el bus, borrando su "Se vende hasta" en Precios y entradas.
- 2026-12-24 (datos, a pedido del dueño): adicional "Vaso + abanico" (para retirar) en la fiesta del 16/01: $5.000, 10 unidades, suelto. Riesgo:
  bajo. Volver atrás: ocultarlo o archivarlo desde el panel.
- 2026-12-24 (datos, a pedido del dueño: "debería funcionar con descuento de stock"): la entrada "VIP + vaso + abanico" ahora lleva
  incluido ese adicional, así que las dos descuentan del mismo stock (10). No había ventas. Efecto: esa entrada ya no se vende en
  efectivo desde el panel (decisión 023) y su comprador recibe un QR aparte para retirar. Volver atrás: Precios y entradas →
  la entrada → sacar lo que lleva.
- 2026-12-23 (adicionales, [decisión 023](../decisiones/023-adicionales.md)): migración `20261223030000_adicionales`, web y Edge
  Functions `crear-pago` y `enviar-mails`. El bus cargado pasa a ser un adicional de clase Bus (mismo precio, cupo y QR); las
  entradas pueden pedir que se elija entre adicionales. De paso: un pago tardío sin cupo se revisa sumado por tanda. Riesgo:
  medio (toca la compra y la puerta); con la web nueva y la base publicadas seguido, en los minutos del medio el bus se ve como
  una entrada más. Volver atrás: pasos en orden en el encabezado de la migración; para algo puntual alcanza con sacar los
  adicionales de la entrada o apagar "Se vende".
  **Publicado el 23/12 con OK del dueño** (la 4.ª ronda de revisión había trabado; se corrigió y se probó, sin otra ronda). La migración se aplicó en una transacción, como diferencias sobre las funciones de producción; se comprobó que deja el mismo esquema y las mismas funciones que el archivo. `crear-pago` v23 y `enviar-mails` v26 (las anteriores: v22 y v25). Verificado en vivo: fecha y checkout con entrada + bus, sin errores.
- 2026-12-22 (arreglo urgente: la pantalla de pago no abría): `/checkout` mostraba "No pudimos comprobar el acceso" a
  todos, porque el control de la pantalla de espera pedía la fiesta con un id vacío. Venía del cambio de F6.2 (sin ids
  fijos), no del bus; en los registros del 22/12 hay una persona que lo intentó 3 veces a las 02:36. Ahora usa la fecha del
  link, la que venía mirando o la principal (`BaseLayout.astro`), con prueba en un celular sin nada guardado
  (`e2e/control-acceso.spec.ts`). Riesgo: bajo. Volver atrás: revertir el commit (vuelve a trabar el pago).
- 2026-12-22 (bus cargado, Freak Party): "Bus ida y vuelta" a $8.000, 40 asientos, máximo 10 por compra, sale 22:00 de la
  plaza de la estación de Moreno y vuelve 6:00. Datos dados por el dueño; con acceso de administrador, figura en el
  historial de la fecha. Riesgo: bajo. Volver atrás: ocultarlo y apagar "Se vende" en Precios y entradas (los pasajes vendidos quedan).
- 2026-12-22 (decisión 022, el bus): `20261222040000_bus` agrega el sector `bus` a `ticket_types` y redefine las funciones de
  aforo, venta, puerta, listas, resúmenes, premios, señas vencidas, saldo regalado y mails para que un pasaje no cuente ni
  pase como entrada; nuevas `door_list_v4` y `create_bus_with_batch`. Web nueva y función `enviar-mails` republicada.
  Riesgo: medio (puerta y venta); sin un tipo `bus` todo se comporta como antes. Un celular con la web vieja sigue con la
  lista v3, sin pasajes. Volver atrás: encabezado de la migración; con pasajes vendidos no se vuelve, se oculta el bus.
- 2026-12-22 (Freak Party sin los premios copiados de Vinicius, a pedido del dueño): pausados los objetivos de $25.000 (25, 50
  y 70) y comisión VIP de 10 % a 0 % en los dos VIP (0 y no vacío: vacío vuelve a 10 % y las VIP sumarían para las gratis).
  Quedan solo las Generales gratis. Con acceso de administrador, sin ventas previas; Vinicius no cambia. Riesgo: bajo.
  Volver atrás: reactivar los objetivos en Públicas y poner 10 en la comisión de cada VIP.
- 2026-12-22 (decisión 021): `20261222010000_premio_por_promo` redefine `promoter_board` (suma `reward_points`; los
  objetivos en plata ignoran los premios de entrada) y `claim_goal_reward` (compara con esos puntos). Freak Party pasa de
  1 a 10 escalones (2, 4… 20 → 1 General cada uno). Más "Mis premios" en el panel de la pública. Ninguna fecha tiene
  objetivos que mezclen plata y entrada, y todas suman los alcanzados: lo adeudado no cambia. Riesgo: medio (premios); un
  premio canjeado sigue válido si después se devuelve la compra (ya era así). Volver atrás: pausar los escalones de más
  de 2 y seguir el encabezado de la migración.
- 2026-12-21 (premio de públicas, Freak Party): objetivo nuevo "2 entradas pagadas → 1 General gratis", una vez por
  pública (lo alcanzan 2 generales, una Promo 2 o una Promo 5). Siguen los objetivos copiados de Vinicius. Con acceso de
  administrador. Riesgo: bajo. Volver atrás: pausarlo en Públicas.
- 2026-12-21 (horario Freak Party): inicio y puertas pasan de 00:00 a 22:00 del sábado 16/01, a pedido del dueño, con
  acceso de administrador. Riesgo: bajo. Volver atrás: cambiar la hora en Datos del evento.
- 2026-12-21 (precios Freak Party, según el anuncio del dueño): General $7.000, Promo 2 $12.000, Promo 5 $27.000, VIP
  $10.000, VIP + vaso + abanico $13.000; aforo 300 (280 comunes, 20 VIP entre los dos VIP) y lugar "Quinta en General
  Rodríguez". Con acceso de administrador y sin compras previas. Riesgo: bajo. Volver atrás: editar en Precios y entradas
  (antes: común $6.000 × 300, VIP $13.000 × 100, aforo 400).
- 2026-12-21 (venta abierta): "Mala Costumbre X, Freak Party" pasa de borrador a en venta y la Entrada VIP dice qué
  incluye. Hecho con acceso de administrador a pedido del dueño; figura en el historial de la fecha. Riesgo: se vende con
  la dirección incompleta. Volver atrás: cerrar la venta desde el panel (las compras hechas quedan).
- 2026-12-21 (fecha nueva): cargada "Mala Costumbre X, Freak Party" (`05ed69f2-aad8-474c-8b10-714ac61317a9`) en borrador,
  con Entrada común ($6.000, 300) y Entrada VIP ($13.000, 100), equipo, públicas, comisión y objetivos de Vinicius. Se
  cargó con acceso de administrador, con OK explícito del dueño (su cuenta exige el código de dos pasos y no se simuló);
  figura así en el historial de la fecha. Riesgo: bajo (no se ve ni se vende hasta abrir la venta). Volver atrás: el dueño
  la borra desde Fechas mientras no tenga ventas.
- 2026-12-13 (F2.6 cierre): `20261213170000_codigos_de_error` redefine 13 funciones (venta por link, premios de
  objetivos, confirmación de pago, saldo de seña, caja, editor web, barra vieja y 2 internas) solo para sumar el código
  de error a 28 avisos (antes salían como P0001). Verificado: misma definición que el repo (md5), ningún aviso sin
  código, permisos iguales (`confirm_payment` sigue solo para el servidor) y `sales_link_preview` con un link
  inexistente da MC104. Riesgo: bajo (nadie decidía por P0001 ni por esos textos). Volver atrás: recrear cada función
  como en su migración anterior (encabezado de la migración).
- 2026-12-13 (F9.4, decisión 019): `20261213150000_retencion_mails_recibidos` redefine `private.purge_technical_logs`
  (la purga diaria) para que, en los mails recibidos (`inbound_emails`) de más de un año, borre asunto, cuerpo, copias,
  lista de adjuntos y remitente (queda la fila con la fecha y la casilla). Los archivos adjuntos no se guardan en la
  base (quedan en Resend con su propio plazo). Al aplicarla no había ningún mail de más de un año (0 afectados); la
  purga corrió bien y sigue cerrada para anónimos y usuarios. Más `/privacidad` con los plazos (web). Riesgo: bajo hoy;
  lo borrado no vuelve. Volver atrás: fila F9.4 de volver-atras.md (recrear la función como en `20261205140000`).
- 2026-12-13 (F9.3, solo web): la sesión se renueva sola 5 min antes de vencer (pantalla a la vista y con señal; también
  al volver la señal o la pestaña) y, con varias pestañas, renueva una sola por vez con el candado del navegador
  (`navigator.locks`); si otra pestaña ya la renovó, se usa esa en vez de cerrar la sesión por una clave ya usada.
  Si el navegador no da el candado, sigue sin él. Sin cambios en la base. Riesgo: bajo (la renovación de antes, al
  pedir algo, sigue igual). Volver atrás: fila F9.3 de volver-atras.md (`git revert` del commit entero).
- 2026-12-13 (F9.2, solo web): la CSP publicada ya no permite scripts sueltos (`'unsafe-inline'` en script-src): el build
  (`scripts/csp.mjs`) pone la huella de los 12 scripts que hay dentro de las páginas. Verificado en el sitio real con
  Chromium (portada, link de fecha, login, registro, Mi cuenta, Términos, Privacidad, Premios, prueba, panel, puerta,
  barra y 404): ningún bloqueo propio. Lo único bloqueado es el contador de visitas de Cloudflare
  (`static.cloudflareinsights.com`), que ya estaba bloqueado antes (no figuraba en la CSP). Riesgo: bajo. Volver
  atrás: fila F9.2 de volver-atras.md (sacar `node scripts/csp.mjs` del build y publicar).
- 2026-12-13 (F9.1): `20261213120000_dos_pasos_duenos` (tabla `private.mfa_policy` con "estricto" apagado,
  `private.owner_mfa_ok`, `public.owner_mfa_ok_for` solo servidor; redefinidas `has_role`, `is_any_owner`,
  `my_owned_events`, `is_real_owner`, `owner_health`, `refunds_pending` y la regla "mi perfil" de `profiles`) y las 5
  funciones del servidor con `_shared/mfa.ts`: devolver-pago v21, conciliar-mp v19, conciliar-auto v8, borrar-cuenta v4,
  entorno-prueba v4 (todas `verify_jwt` apagado, como antes). Verificado: anónimo y usuarios no pueden llamar a
  `owner_mfa_ok_for`; los 4 dueños activos siguen entrando (nadie activó todavía el código); las 5 funciones arrancan y
  sin sesión responden 401. Riesgo: medio (permisos de dueño; mientras "estricto" esté apagado, un dueño sin el código
  no nota nada). Volver atrás: si alguien quedó afuera, `update private.mfa_policy set strict = false`; todo, en este
  orden: `git revert`, volver a publicar las 5 funciones y recién después el encabezado de la migración (fila F9.1 de
  volver-atras.md).
- 2026-12-10 (F7.3): `20261211120000_estado_celulares` (columnas `battery`, `charging`, `net`, `synced_at`, `list_at` en
  `private.event_devices`; `report_event_device` acepta `p_status` opcional; `owner_event_devices` devuelve esas
  columnas) + web: pantalla Panel → La noche → Celulares y resumen en Operación. Permisos verificados: anónimo sin acceso.
  Riesgo: bajo (si falla el reporte, puerta y barra siguen igual; la web vieja llama sin `p_status`). Volver atrás: fila
  F7.3 de volver-atras.md (encabezado de la migración y `git revert`).
- 2026-12-10 (F7.2): `20261211100000_qr_firmados` + Edge Function nueva `qr-firmar` + `enviar-mails` (firma antes de
  mandar). QR firmados `MC2` (Ed25519): tablas privadas `qr_signing`, `qr_signatures`, `qr_state`; funciones nuevas
  `door_list_v3`, `door_qr_config`, `owner_set_qr_mode` (con sesión) y `qr_worker_*` (solo servidor); redefinidas
  `qr_verify`, `verify_qr` (barra), `door_list_v2` (sin clave en "solo nuevos"), `mail_pass`, `my_ticket_secrets`,
  `sandbox_qr_list` y `tick`; disparador en `ticket_secrets`. Todas las
  fechas quedan en "Nuevos y viejos": los QR de antes siguen pasando. Riesgo: medio (puerta, mails y Mis entradas; si la
  firma falla, todo sigue con el QR de siempre). Volver atrás: por fecha, "Como antes" en Datos del evento; todo,
  todas en "Como antes" primero y después el encabezado de la migración, `git revert` y volver a publicar
  `enviar-mails` (fila F7.2 de volver-atras.md). Más `20261211110000_qr_firmados_prueba` (la fecha de prueba abierta
  también firma). Verificado: clave creada, 332 QR de prueba firmados, 0 pendientes; una firma real la valida el código
  de la puerta y una alterada no; `qr_verify` y la barra aceptan el `MC2`; `enviar-mails` v24 igual al repo.
- 2026-12-10 (F7.1, solo web): la puerta y la barra guardan la lista, los ingresos y las ventas sin señal en IndexedDB
  (`src/lib/door/durable.ts`) en vez de `localStorage`; lo que cada celular tenía se pasa solo al abrir. Una venta o un
  ingreso sin señal se confirma recién cuando quedó grabado; sin espacio, aviso en rojo; si IndexedDB no abre en un
  celular que ya lo usaba, aviso y la caja no cierra. Al volver la señal la puerta sube todo seguido (de a 200).
  Riesgo: medio (puerta y barra de noche; probado con 500 ingresos sin señal, recarga y subida sin repetir). Volver
  atrás: seguir [volver-atras.md](../operacion/volver-atras.md) (fila F7.1): `git revert` solo con los celulares sin nada
  por subir; si no, hay que escribir antes una versión puente. No hay cambios en la base.
- 2026-12-10 (F6.4): `20261210120000_lugares`: tabla nueva `venues` (RLS sin políticas, sin acceso directo) y 4
  funciones solo para dueños: `owner_venues`, `owner_save_venue`, `owner_apply_venue` (solo en una fecha sin entradas:
  crea entradas y tandas sin ventas, topes por sector y el plano apuntando a las mesas nuevas) y `owner_delete_venue`
  (borra solo la plantilla). Todo auditado. Probado en producción dentro de una transacción deshecha (Vinicius: 8
  entradas, 7 mesas, plano). Riesgo: bajo (no toca ventas, pagos ni personas). Volver atrás: en el encabezado de la
  migración (drop de las 4 funciones y la tabla) y `git revert` del commit.
- 2026-12-09 (F6.3): `20261209200000_plano_mesas` redefine `patch_event_settings`: el plano de cada fecha acepta mesas
  con número, tamaño, forma y entrada opcional (solo dibujo), imagen HTTPS o de `/brand/`, hasta 120 mesas y 64 KB.
  El resto de la función queda igual. `20261209200100_plano_vinicius` carga el plano de Vinicius como dato (7 mesas sobre
  su imagen; antes estaba en el código). La web dibuja el plano de cada fecha (`PlanMap`) y el panel lo edita.
  Riesgo: bajo (solo ajustes de fechas; nada de ventas). Volver atrás: en el encabezado de cada migración (función de la
  línea base; `venue_plan` de Vinicius a `{"layout":"legacy_vinicius"}`) y `git revert` del commit.
- 2026-12-09 (pedido del dueño: "Sucht borralo, la plata ignorala"): Sucht (20/11) borrada con ventas con
  `owner_retire_event` a nombre del dueño (auditado). Antes, su única compra marcada "para revisar" en Transacciones
  (sin pago de MP de ese monto) se dio por buena con `recon_accept` y una nota. Se oculta para todos; 111 compras y
  159 entradas quedan guardadas. Volver atrás: Panel → ¿Qué fecha? → Fechas borradas → restaurar (`owner_restore_event`).
- 2026-12-09 (F3.1, lo hizo el dueño): `MP_WEBHOOK_SECRET` vuelto a cargar en Supabase. "Simular notificación" de MP:
  200, firma válida (`private.webhook_events`, 21:54 UTC). Los pagos vuelven a confirmarse al instante por el webhook;
  la conciliación queda como red. Volver atrás: no aplica (si vuelve a fallar, recopiar la clave de MP → Webhooks).
- 2026-12-09 (F6.2): función nueva `principal_event()` (migración `20261209120000_fecha_principal`, solo lee y
  devuelve un id de fecha pública). La web deja de tener fijo el id de Sucht: arranca en la fecha que dice la base (hoy
  Vinicius) y la recuerda; el carrito va siempre con el id de la fecha (un carrito sin id de antes se pierde: hoy no hay
  nada a la venta). `recibir-mail` publicada: anota los mails en esa fecha. Riesgo: bajo (un navegador nuevo puede
  recargar una vez al abrir el panel o una página que no es la portada). Volver atrás: `git revert` del commit y volver
  a publicar `recibir-mail`; `drop function public.principal_event();` solo después de que la web vieja esté publicada.
- 2026-12-08 (decisión 008): techo de JS de la portada en las pruebas de 386 → 387 KB, por los 107 bytes de la dirección de
  Sentry (portada: 386,1 KB). Es la prueba `e2e/web.spec.ts`; el objetivo del plan sigue siendo bajar la portada (F4.4).
- 2026-12-08 (decisión 016, lámina 8; aplicada desde la rama `0ariell/solo-claude`, que se une a `main` en el mismo PR):
  `20261208192314_resumen_semanal`. Tarea `resumen-semanal` (lunes 12:00 UTC):
  `private.send_weekly_summary()` manda al celular de los dueños la semana en números de cada fecha real de las últimas
  2 semanas o próxima (ventas, plata, alarmas, mails con error, pagos para revisar). Solo lee y encola un aviso.
  Volver atrás: `select cron.unschedule('resumen-semanal')`.
- 2026-12-08 (dato del dueño, sin cambios en la base): las compras de Sucht (fiesta cancelada del 20/11) se devolvieron por
  fuera del sistema y el tema queda cerrado, incluida MC-57814. En la base siguen 11 compras de Sucht como "pagada"
  ($170.000); no se tocaron (regla 1: los datos del negocio no los cambia un agente).
- 2026-12-08 (decisión 008): avisos de error con Sentry (organización `malacostumbre`, proyecto `web`). La web manda cada
  error (con datos personales tachados, como mucho 20 por página) solo desde el dominio real; sin librería (0 KB extra).
  Evento de prueba aceptado por Sentry. Volver atrás: variable de build `PUBLIC_SENTRY_DSN=off` o revertir el PR.
- 2026-12-08 (F6.1): links de fecha `/fecha/27-11` y `/e/<nombre>` servidos por el Worker (antes, 302 a `/?fecha=`);
  `20261208030554_public_home_link_nombre`: `public_home` acepta el nombre como link y devuelve `name_slug`, más
  `private.link_slug`. Revisión Opus sin bloqueantes. Riesgo: un link de fecha que no abra la portada (los `?fecha=`
  siguen andando). Volver atrás: revertir el commit (vuelve el 302 de `public/_redirects`) y recrear `public_home` como
  en la línea base.
- 2026-12-08 (F5.6): los estilos del editor web se piden al entrar al editor, no con todo el panel (−38 KB por
  página). Riesgo: el editor sin estilos si falla ese pedido. Volver atrás: revertir el commit.
- 2026-12-08 (F5.5): el panel deja de bajar "toda la base" (compras, entradas, billeteras, ventas de barra) al abrir y
  después de cada guardado; cada sección pide lo suyo. Web pública, puerta y barra siguen igual. Solo web.
  Riesgo: algún dato del panel que no se refresque solo después de guardar (se arregla recargando).
  Volver atrás: revertir el commit.
- 2026-12-05 (decisión 015): con "Botón de compra en celular: Arriba del logo" (Editar la web, por fecha) la portada
  del celular saca el aire de arriba de la fecha, para que fecha, precio y "Comprar" entren en la vista previa de los
  anuncios de Instagram (360 px). Con "Debajo del logo" (lo de siempre) no cambia nada. Solo web.
  Volver atrás: revertir el commit.
- 2026-12-08 (F2.5 parte 2): `20261208015107_cerrar_funciones_sin_uso`: 17 funciones viejas (versiones reemplazadas
  por `_v2` y la caja vieja) dejan de poder llamarse desde afuera; ninguna recibió llamadas entre el 01/12 y el 08/12.
  Siguen en la base; `catalog_batches` queda abierta (la usa el catálogo público). Verificado: 0 abiertas, catálogo
  sin sesión anda. Riesgo: bajo (un celular con la app muy vieja vería un error en vez de cobrar). Volver atrás:
  `grant execute on function public.<firma> to authenticated;` (lista en `docs/api.md`).
- 2026-12-06 (F5.4 resto): Evento, Accesos, Links, Beneficios, Equipo, Puesta en marcha, Nueva fecha, Bloqueados e
  Historial (últimos 1000 cambios) dejan de leer "toda la base"; los datos básicos se refrescan al guardar y al
  volver a la ventana. Solo web. Riesgo: bajo. Volver atrás: revertir el commit.
- 2026-12-06 (F5.4 Barra): función nueva `bar_stats` (solo lee, con los permisos de quien llama): crédito de barra
  vendido y consumido y unidades por producto; la carta sale de los datos básicos compartidos. Riesgo: bajo. Volver
  atrás: revertir el commit y `drop function if exists public.bar_stats(uuid);`.
- 2026-12-06 (F5.4 Públicas): nombres, entradas de premio y permisos de venta salen de los datos básicos compartidos
  (la liquidación ya venía de `promoter_board`). Solo web. Riesgo: bajo. Volver atrás: revertir el commit.
- 2026-12-06 (F5.4 Precios y entradas): función nueva `batch_collected` (solo lee, con los permisos de quien llama)
  y la sección la usa para lo cobrado por tanda; el resto sale de los datos básicos compartidos. Al guardar algo del
  catálogo también se refrescan esos datos. Riesgo: bajo. Volver atrás: revertir el commit y
  `drop function if exists public.batch_collected(uuid);`.
- 2026-12-06 (F5.4 Compradores): Compradores deja de leer "toda la base": búsqueda solo por `buyers_page` (si falla,
  Reintentar), bloqueados por una consulta chica de `blacklist`, monto y estado de los arrepentimientos solo de esas
  compras. "Bloquear" aparece cuando ya se sabe quién está bloqueado. Solo web. Riesgo: bajo. Volver atrás: revertir el commit.
- 2026-12-06 (F5.4 Ventas): Ventas, Mis ventas y Ventas del equipo dejan de leer "toda la base": alcance por los datos
  básicos compartidos, lista y totales solo de `sales_page` (si falla, Reintentar); el detalle pregunta a la base si ya
  entraron con esa compra y no ofrece anular hasta saberlo. Los datos básicos valen 1 minuto al cambiar de sección.
  Solo web. Revisión independiente sin bloqueantes. Riesgo: bajo. Volver atrás: revertir el commit.
- 2026-12-06 (F5.4 Inicio): Inicio deja de leer "toda la base": usa los datos básicos compartidos (`src/lib/data/refs.ts`,
  fecha, ajustes, tipos, tandas, públicas, roles, carta y equipo) y los números de `owner_dashboard`; si la base no
  contesta, avisa con Reintentar (ya no calcula por su cuenta). Las transferencias por confirmar salen de `sales_page`.
  "Compras pagadas sin entrada" queda solo como la alarma de la base (`owner_health`). Solo web, sin cambios en la base.
  Revisión independiente: 1 bloqueante (carta de la barra) arreglado y confirmado. Riesgo: medio-bajo (si la base no
  contesta, Inicio muestra el aviso en vez de números). Volver atrás: revertir el commit.
- 2026-12-06 (F5.3 parte 2b): función nueva `buyers_page` (migración `20261206130000_buyers_page`, solo lectura, con los
  permisos de quien llama). Compradores busca en la base (más nuevas primero por la fecha de la compra, con el saldo de
  barra); si falla, filtra como antes. Revisión Opus sin bloqueantes. Verificada en Vinicius (dueño: 269 entradas, igual
  al conteo directo; una pública ve solo la suya). Riesgo: bajo (solo lee). Volver atrás: revertir el commit y
  `drop function if exists public.buyers_page(uuid, text, integer);`.
- 2026-12-06 (F5.3 parte 2a): función nueva `sales_page` (migración `20261206120000_sales_page`, solo lectura, corre con
  los permisos de quien llama: la regla de visibilidad de compras decide qué ve). Ventas, Mis ventas y Ventas del
  equipo piden a la base la lista, los conteos y los totales; "Ver más" agranda la misma consulta hasta 500 (más, en el
  CSV, que baja todo por páginas). Si falla, calcula como antes. Revisión Opus: 2 bloqueantes de la pantalla arreglados y
  confirmados. Verificada en Vinicius (dueño: 114 pagadas, $50.000, igual a la cuenta a mano; una pública ve solo sus 5).
  Riesgo: bajo (solo lee). Volver atrás: revertir el commit y
  `drop function if exists public.sales_page(uuid, uuid[], text, boolean, uuid, text, text, timestamptz, uuid, integer);`.
- 2026-12-06 (F5.3 parte 1): función nueva `owner_dashboard` (migración `20261205200000_owner_dashboard`, solo lectura,
  solo dueños) e Inicio la usa con `useQuery`; si falla, calcula como antes. Verificada en producción contra una cuenta
  a mano (Vinicius: 266 vendidas, 56 adentro, $50.000) y una pública recibe 42501. Base 100 % de pruebas; e2e 313/316
  (intermitentes `editor-web` y `cuenta`, que pasa 6/6 al repetir). Riesgo: bajo (solo lee).
  Volver atrás: revertir el commit y `drop function if exists public.owner_dashboard(uuid);`.
- 2026-12-05 (F5.2): hook de consultas por pantalla (`src/lib/data/query.ts`) y Escaneos lo usa (vuelve a pedir
  cuando cambian sus tablas, cancela al salir). `useLiveRefresh` sin tablas ya no abre el canal. Solo web. e2e 311/316
  (intermitentes `editor-web` y `motion`, que pasa 6/6 al repetir); Escaneos 7/7 tras los últimos arreglos.
  Riesgo: bajo. Volver atrás: revertir el commit.
- 2026-12-05 (F5.1 cierre): el pago simulado de la fiesta de prueba lee la compra por el cliente único. Solo web.
  Compilación, 404 pruebas y e2e de cuenta/avisos/barra/borrar 27/27. Riesgo: bajo. Volver atrás: revertir el commit.
- 2026-12-05 (F5.1 paso 6): metas de públicas (`rest` de ventas), "Conciliar ahora", lo publicado de la web y la subida
  de fotos y videos del editor por el cliente único. Solo web. e2e 312/316 (intermitente `editor-web`). Riesgo: bajo.
  Volver atrás: revertir el commit.
- 2026-12-05 (F5.1 paso 5): pagos por el cliente único: estado de la compra, claves de QR, devoluciones (sin reintento;
  si corta la plataforma, pide revisar si quedó devuelto), pagos a devolver y conciliación (mensaje propio a los 90 s).
  `startCheckout` sigue con su pedido propio. Revisión Opus sin bloqueantes. e2e 312/316 (intermitente
  `rrpp-navegador`) y compra 9/9 tras los arreglos. Riesgo: bajo. Volver atrás: revertir el commit.
- 2026-12-05 (F5.1 arreglos de revisión): lo anónimo vuelve a ir sin `Authorization` (como antes); 401 y `PGRST30x`
  = sesión vencida; respuesta cortada = sin conexión; paginación sigue si la base corta antes. Solo web. e2e 312/316
  (intermitente `editor-web`). Riesgo: bajo. Volver atrás: revertir el commit.
- 2026-12-05 (F5.1 paso 4): catálogo (con sus mensajes de `humanDbError`, ahora con código), bandeja de mails, fechas
  (incluida la subida de portada) y fiesta de prueba por el cliente único. Solo web. e2e 311/316 (intermitentes
  `editor-web` y `dashboard-ui`). Riesgo: bajo. Volver atrás: revertir el commit.
- 2026-12-05 (F5.1 paso 3): `request` en el cliente (tablas y Edge Functions; toma el error de `message` o `error`).
  Pasados: escaneos, mails, arrepentimiento, beneficios, margen de barra, cuentas, historial de fiestas y dispositivos.
  Solo web. e2e 311/316 (intermitentes `editor-web` y `rrpp-navegador`). Riesgo: bajo. Volver atrás: revertir el commit.
- 2026-12-05 (F5.1 paso 2): invitados, links de venta, operaciones del cliente y ventas usan el cliente único (código
  `SERVER` si el servidor falla sin explicar; 403 sin código = `42501`). Solo web. e2e 311/316 (intermitentes
  `dashboard-ui` y `barra-en-vivo`, que pasa al repetir). Riesgo: bajo. Volver atrás: revertir el commit.
- 2026-12-05 (F5.1 paso 1): cliente de datos único (`src/lib/data/client.ts`); transacciones, editor web, audiencia,
  avisos y operaciones del dueño lo usan en vez de su propio `fetch`. Mismos mensajes y tiempos; ahora los errores
  traen su código. Solo web. e2e 312/316 (falla la intermitente conocida de `editor-web`). Riesgo: bajo.
  Volver atrás: revertir el commit.
 `20261205180000_conciliacion_red` + `conciliar-auto` versión 6): la conciliación corre cada minuto
  la noche de la fiesta (3 h antes a 2 h después del cierre), cada 2 min si alguien espera su compra o el webhook falla
  (firmas inválidas o pagos recuperados en 24 h: hoy es el caso), cada 10 min si no y cada 6 h sin movimiento. Cada
  corrida actualiza `private.recon_heartbeat`; `recon_runs` guarda solo las que encontraron algo (columna nueva
  `recovered`). `recon_status` y la alarma "La conciliación no corre" leen el latido (umbrales 5/20/30 min y 7 h, con 15
  min de gracia al cambiar de ritmo). Alarma nueva "El aviso de Mercado Pago no llegó" si en la última hora se recuperó un
  pago aprobado hace más de 3 min. Orden: migración y después la función. Verificado: `tick` sin errores, 0 alarmas.
  Revisión independiente (Opus): sin bloqueantes; arreglados transferencias (2 min si alguien espera), avisos falsos al
  empezar la noche y al ganarle al webhook. Riesgo: bajo. Volver atrás: el encabezado de la migración; `conciliar-auto`,
  publicar la versión del commit anterior (5).
- 2026-12-05 (F3.3, `20261205160000_devoluciones` + `devolver-pago` versión 19): tabla propia `public.refunds` (una
  fila por pago devuelto: monto, devolución o contracargo, Mercado Pago o a mano, motivo, quién, número y estado de MP).
  Se llena sola con disparadores en `orders` (pasa a reembolsada) y `payment_attempts` (cobro devuelto o contracargo,
  también duplicados); `mark_order_refunded`, `confirm_mp_payment` y `void_order` solo agregan su contexto (quién y
  cómo). Anotar nunca frena una devolución (si falla queda `devolucion.sin_fila` en audit_log). Nueva `order_money`
  (estado de plata de una compra, solo dueños) y `refund_mp_detail` (solo servicio). Respaldo por fecha y borrar cuenta
  incluyen `refunds`. Cargadas las 4 devoluciones anteriores ($300.000, todas desde el panel, con quién). Ninguna venta
  cambió. Dos revisiones independientes (Opus): sin bloqueantes; arreglados duplicados, neto, carga histórica y fallas.
  Riesgo: bajo-medio (toca funciones de plata, pero solo agrega una línea antes de cambiar el estado). Volver atrás: el
  encabezado de la migración; `devolver-pago`, publicar la versión del commit anterior (18).
- 2026-12-05 (F3.2, `20261205140000_webhook_events` + `mp-webhook` versión 17): cada aviso de Mercado Pago se guarda
  primero en `private.webhook_events`; uno ya procesado no se vuelve a procesar; uno con error se reintenta; los de firma
  inválida quedan con el motivo y sin cuerpo. Si el registro falla, el pago se confirma igual. Limpieza: 90/30 días.
  Orden: primero la migración, después la función. Verificado: un aviso sin firma → 401 y anotado `sin_firma`.
  Revisión independiente (Opus): sin bloqueantes; 3 menores aplicados. Riesgo: bajo (confirmar sigue igual de
  idempotente). Volver atrás: publicar `mp-webhook` del commit anterior (versión 16); el encabezado de la migración.
- 2026-12-05 (F2.6 parte 3, `20261205120000_codigos_panel`): solo cambia el **código** de algunos errores, no cuándo
  saltan ni su texto. Caja (`receive_cash`, `reconcile_cash`) y editor web (`web_guard`): "sin permiso" con 42501
  (HTTP 403 en vez de 400). "Tiene que quedar al menos un dueño": 23514 → `MC401`. La web decide por código; `borrar-cuenta`
  (versión 2) también muestra los mensajes `MC###`. Revisión independiente (Sonnet): sin bloqueantes. Riesgo: bajo.
  Volver atrás: el encabezado de la migración; `borrar-cuenta`, publicar la versión anterior del commit previo.
- 2026-12-05 (F4.6): logo de la portada en AVIF y WebP a 480/640/960 px (archivos nuevos en `/brand`; los viejos
  quedan por si algo publicado los usa). La pantalla de carga, la portada de celular y la de compu declaran el mismo
  ancho, así se baja un solo archivo (antes 620 + 840 = 221 KB). Solo web. Prueba nueva `e2e/logo-unico`.
  Volver atrás: revertir el commit.
- 2026-12-05 (decisión 017): borrar una fecha **terminada con ventas** (`20261205100000_borrar_fecha_con_ventas`).
  Nuevas `owner_retire_event`, `owner_retired_events`, `owner_restore_event` y la tabla `private.retired_events`; la fecha
  borrada se oculta del panel y la web (roles e invitaciones apagados, pasa a terminada), sus registros quedan y se puede
  restaurar. Retocadas `my_events`, `open_events`, `event_delete_block`, `owner_delete_event` (candado) y
  `trg_keep_one_owner`. Se niega con algo pendiente: hoy Sucht tiene 1 pago de MP para revisar y Vinicius 1 caja abierta.
  Revisión independiente (Opus): 2 bloqueantes y 8 menores, corregidos y vueltos a revisar. Riesgo: bajo (funciones
  nuevas; las retocadas solo excluyen fechas borradas, que hoy no hay). Volver atrás: el encabezado de la migración.
- 2026-12-04 (F4.5): Mi cuenta sin sesión guardada muestra "Ingresá" desde el primer dibujo (antes un esqueleto alto que
  hacía saltar la página: CLS 0,129 → 0 en la prueba). Con algo en el carrito, la portada baja de antemano el checkout
  (HTML y su código, sin ejecutarlo; no con ahorro de datos). Solo web. Revisión independiente (Sonnet): sin hallazgos
  graves; 2 ajustes menores aplicados. Volver atrás: revertir el commit.
- 2026-12-04 (F4.4, parte 2): la portada baja el mapa de mesas y la pantalla de espera solo cuando se usan (JS 390 → 381 KB
  sin comprimir) y, con espera programada, ya no se redibuja entera cada segundo (solo al terminar la espera). Solo web.
  Verificado: pruebas de pantalla y capturas del celular iguales. Volver atrás: revertir el commit.
- 2026-12-04 (F4.4, parte 1): el Worker de "/" mete en la página (JSON `mc-boot`) la portada, el catálogo y lo publicado
  de la fecha; la web arranca sin esos 3 pedidos. Los usa solo si son de la fecha pedida y tienen menos de 1 min (el caché
  de Cloudflare no mira el "?"); si no, los pide como antes. Con pantalla de espera no se mete nada. Caché de "/" 60 → 30 s.
  Riesgo: datos de hasta 30 s (la compra se valida igual en la base). Revisión independiente (Opus): 5 menores, corregidos.
  Volver atrás: `?ssr=0` en el link para probar sin esto; revertir los commits de F4.4.
- 2026-12-03 (F4.3): estilos en capas. `global.css` (todas las páginas) queda con base, fuentes y componentes; las clases de
  Tailwind van en `web.css` (páginas públicas) o `tw-app.css` (panel y staff), una sola por página. CSS de la web pública:
  30 → 20 KB comprimido. Verificado: 93 capturas del recorrido idénticas antes/después (solo cambian horas y números
  animados). Solo estilos. Volver atrás: revertir el commit.
- 2026-12-03 (F2.6, parte 2): `20261203100000_codigos_barra`. Barra: "producto que no está en la carta" = `MC301` (la app
  de barra lo decide por código; entiende el texto viejo) y 'Sin permiso' con `42501` en todas las `bar_*`. La app trata
  igual cualquier error, así que no cambia su comportamiento. Volver atrás: reemplazo inverso (encabezado).
- 2026-12-02 (falsa alarma): `20261202230000_alarma_conciliacion`. "La conciliación no corre" llegó al celular a las 22:20
  sin ser un problema: sin compras en 3 días la conciliación corre cada 6 h a propósito. Ahora la alarma sigue esa regla
  (con movimiento: 20 min; sin movimiento: 7 h). Volver atrás: health_problems como en `20261202220000`.
- 2026-12-02 (F2.8): respaldo. **Arreglo:** cada fecha pisaba el respaldo de la otra (clave solo por día); desde el 19/11
  solo había de Vinicius. Ahora la clave es (día, fecha) y solo se respaldan fechas reales (`20261202210000_respaldo_fuera`).
  **Copia fuera de la base:** función `respaldo-archivo` v2 (la llama la base con clave propia) guarda cada respaldo del
  día en el almacenamiento privado `respaldos` (`<fecha>/<AAAA-MM-DD>.json`, 30 días). Verificado: 2 archivos de ~600 KB.
  `20261202220000_respaldo_alarma`: alarma si la copia se atrasa más de 26 h; una fecha que falla no frena a las demás.
  Revisión independiente (Opus): sin accesos indebidos; ajustes aplicados. Nota: tras crear funciones nuevas que llama
  una Edge Function, hace falta `notify pgrst, 'reload schema'`. Volver atrás: ver encabezados de las migraciones.
- 2026-12-02 (F2.7): línea base de migraciones. Las 150 migraciones pasaron a `supabase/archivo/`; las reemplaza
  `supabase/migrations/00000000000000_baseline.sql` (generada y comparada por `scripts/baseline.sh`: esquema, permisos y
  datos idénticos a aplicar las 150). En producción **no se aplicó nada**: solo se registró `00000000000000 baseline` en
  `schema_migrations` para que ninguna herramienta intente correrla. Pruebas de base: de minutos a ~9 s.
  Volver atrás: devolver las migraciones a `supabase/migrations/` y borrar el registro `00000000000000`.
- 2026-12-02 (F2.6, parte 1): códigos de error estables ([docs/errores.md](../errores.md)). Orden: web (decide por código
  y entiende el texto viejo) → `crear-pago` v21 (reenvía `code` si es `MC###`) → base `20261202190000_codigos_de_error`
  (`create_order_for`: código de pública no disponible o sin ventas = `MC101`; `check_in`: 'Sin permiso' con `42501`).
  Solo cambia el código del error; mensajes iguales. Volver atrás: `crear-pago` v20 y el reemplazo inverso (encabezado).
- 2026-12-02 (F2.2): `20261202170000_tarea_unica`. Las 5 tareas por minuto (liberar-reservas, enviar-mails,
  enviar-avisos, recordatorios-evento, conciliar-mp) pasan a ser una sola, `tick` (`private.tick()`): mails, avisos,
  conciliación cada ~2 min según su última corrida (sigue siendo lo que confirma tarjetas) y reservas al final. Si una
  parte falla, las demás siguen; el error queda en `private.tick_errors` y la alarma "tareas fallando" lo cuenta.
  ~7.200 → 1.440 ejecuciones por día. Verificado: 4 corridas, 0 fallas, 73 ms, conciliación corriendo.
  Revisión independiente (Opus): sin bloqueos; ajustes aplicados. Volver atrás: ver el encabezado de la migración.
- 2026-12-02 (F2.1b, decisión 007): `20261202150000_resumen_analitica`. Tabla `page_stats` (un resumen por fecha y día:
  visitantes, sesiones, vistas, clics, páginas, fuentes, dispositivos, clics por botón y hasta dónde bajan; solo dueños) y
  tarea diaria `resumir-analitica` (07:27 UTC): resume los días completos y borra el detalle de `page_events` de más de
  90 días ya resumido. Primera corrida: 47 días resumidos (27/10–30/11), 0 borrado. El panel sigue leyendo el detalle
  (últimos 90 días). Revisión independiente: sin riesgo de borrar sin resumir; ajustes aplicados.
  Volver atrás: `select cron.unschedule('resumir-analitica')`; lo borrado no vuelve (queda su resumen).
- 2026-12-02 (F1.1, resto del PR #171): `20261202120000_tandas_privadas`. La tabla `batches` (con vendidas, reservadas y
  cupo) la lee solo el equipo de la fecha (`private.my_team_events`: dueño, organizador, pública, puerta, barra); la web
  sin sesión usa `ticket_catalog` (sin contadores). Antes cualquiera sin cuenta podía leer cuánto se vendió de cada
  tanda. Orden: primero la web (verificado que el sitio servía el código nuevo), después la base. Verificado: sin cuenta
  `batches` devuelve `[]` y `ticket_catalog` anda. Revisión independiente (Opus): sin bloqueos, 2 ajustes aplicados.
  Riesgo: una pantalla de cliente que leyera la tabla vería las tandas vacías (no se encontró ninguna).
  Volver atrás: ver el encabezado de la migración (política anterior con `catalog_visible`).
- 2026-12-01 (F1.1, arreglos de pantalla del PR #154 que nunca se publicaron): checkout y portada muestran "De parte de
  <pública>" con `promoter_public`; un código inexistente o inactivo avisa antes de pagar y se puede quitar (no en links de
  seña); links `/r/juani/` con barra final; Públicas pide confirmar al cambiar las reglas de objetivos; el pago a una pública
  no se puede repetir si no se confirmó (relee la liquidación y deja el monto en 0); las ventanas no se cierran mientras
  guardan. Revisión independiente: 5 hallazgos, todos arreglados. Volver atrás: revertir el commit.
  Pruebas de pantalla: reloj fijo en el 15/11/2026 (`TEST_NOW` en `e2e/mock.ts`); de 26 en rojo en `main` a 6 (ya fallaban).
- 2026-12-01 (plan F4.2): Términos, Privacidad y 404 sin React: la cuenta de arriba es un link simple ("Acceder" o la
  inicial si hay sesión guardada). JS de Términos 98 → 16 KB comprimido. Solo interfaz. Volver atrás: sacar `lite` de esas páginas.
- 2026-12-01 (plan F1.7, panel): Inicio del dueño muestra las alarmas de `owner_health` en "Para resolver" (las mismas que
  llegan al celular), sin repetir las de mails y compras sin QR. Se consulta al abrir y cada 2 min. Solo interfaz. Volver atrás:
  revertir el PR.
- 2026-12-01 (plan F2.4 y parte de F2.5): `20261201005947_avisos_supabase_rendimiento`. Tres políticas (`benefits_read`,
  `benefit_links_read`, `payouts_read`) evalúan `auth.uid()` una vez por consulta (mismo resultado); `search_path` fijo en
  `bucket_of`, `client_event`, `dni_of_cuil`, `incoming_transfer_from`; 13 índices de claves foráneas. Advisors de
  rendimiento: 0 avisos de nivel WARN (antes 3). Volver atrás: políticas con `auth.uid()` sin `select`; `drop index`.
  Web: la analítica se manda cada 20 s en vez de 5 s (al salir o tocar un link, igual se manda).
- 2026-12-01 (plan de escalado F1.7): `20261201005539_alarmas_de_negocio`. Tarea `alarmas-de-negocio` cada 10 min:
  `private.health_check()` revisa compras pagadas sin QR, reservas vencidas sin liberar, mails trabados o con error,
  conciliación detenida con la venta abierta, pagos con error de conciliación y tareas que fallan; avisa al celular de los
  dueños de esa fecha (cola `push_outbox`), cada alarma como mucho cada 6 h. `owner_health(fecha)` para el panel.
  Primera corrida: sin problemas. Riesgo: bajo (solo agrega). Volver atrás: `select cron.unschedule('alarmas-de-negocio')`.
- 2026-12-01 (plan de escalado F2.1, decisión 007): `20261201003936_retencion_registros_tecnicos`. Función
  `private.purge_technical_logs()` y tarea `purgar-registros-tecnicos` (todos los días 07:17 UTC): borra historial de tareas
  programadas de más de 7 días y corridas de conciliación de más de 30 días (las fallidas, 90). Primera corrida a mano:
  197.161 filas de `cron.job_run_details` (quedan 45.367) y 631 de `recon_runs`. Ventas y entradas sin cambios (479/760).
  El espacio se reutiliza; el tamaño de la base baja recién con un `vacuum full`. Riesgo: bajo (solo registros técnicos).
  Volver atrás: `select cron.unschedule('purgar-registros-tecnicos')`; lo purgado no vuelve.
- 2026-11-30 (plan de escalado F1.1): registradas en `supabase_migrations.schema_migrations` las migraciones
  `20261124000100_borrar_como_accion` y `20261124000200_borrar_cuentas`, aplicadas a mano el 24/11 (solo el registro;
  no se ejecutó nada). Volver atrás: `delete from supabase_migrations.schema_migrations where version in ('20261124000100','20261124000200')`.
  Además quedaron en `main` los archivos de tres migraciones que ya estaban aplicadas (rrpp_arreglos, privacidad_publicas_catalogo,
  compatibilidad_catalogo_antes_cierre); su contenido es idéntico al aplicado.
- 2026-11-29 (PR #222, "Gestiona la web y las ventas por fiesta"): migraciones `20261129155613_portada_vigente`
  (`public_home`: la base elige la próxima fiesta vigente), `…155632_ajustes_parciales_evento` (guardado parcial de
  ajustes con bloqueo de fila), `…155637_intentos_checkout` (intentos de compra con clave), `…155643_historial_fiestas`,
  `…155648_configuracion_por_fiesta` (planos por fiesta), `…155653_oferta_venta` (`event_sale_offer`) y
  `…155659_estado_dispositivos`; `crear-pago` nueva versión; web y Worker que las usan. Detalle en
  [docs/arquitectura/varias-fiestas.md](../arquitectura/varias-fiestas.md). Volver atrás: revertir el PR; las funciones
  nuevas no las usa nada más; `crear-pago` a la versión anterior.
- 2026-10-26 (misión RRPP, PR #154 todavía abierto): `20261026175708_rrpp_arreglos` aplicada en Supabase (pagos
  simultáneos, cupón en comisión, privacidad, atribución, escalón mayor, listas, `promoter_public`). **El archivo de esa
  migración está en la rama `0ariell/rrpp-sql`/`0ariell/rrpp`, no en `main`**: hay que traerlo (plan de escalado, F1.1).
  Volver atrás: script probado en la misma rama.
- 2026-11-25 (pedido del dueño, PR #219): mapa de mesas de Vinicius con estados al final del VIP (`ViniciusTables.tsx`), barra de
  arriba nueva (marca en celular, Acceder chico con vidrio, capítulos en cápsula) y animaciones/carga/logo nuevo de Codex. Solo
  interfaz. Publicado por Cloudflare desde main. Volver atrás: revertir el PR #219.
- 2026-11-24 (pedido del dueño: revisión UX/UI del invitado). Reglamento "UX/UI para personas de afuera" en DESIGN.md; pantalla
  del invitado con estados claros (sin acceso, sesión vencida, sin señal, fecha sin datos), sin menús que no puede usar, textos con
  rótulo y unidad, "Así lo ve" del lado del dueño, pantalla de "mail sin acceso". `enviar-mails` v22: mail propio para invitados,
  rol "Dueño", día de la noche en todos los mails. Solo interfaz y textos. Volver atrás: revertir el PR (y la versión 21 de la función).
  Pendientes propuestos (SQL): personas adentro vs entradas usadas; separar gratis/regaladas de "vendidas" en `guest_view`.
- 2026-11-24 (pedido del dueño: CRUD + archivar aparte). Aplicadas por el dueño desde el SQL Editor (el conector pedía una
  confirmación que no llegaba): `20261124000100_borrar_como_accion` (owner_delete_event/ticket_type/batch/bar_product/benefit/goal:
  solo dueños, auditadas, se niegan con ventas/cobros/historial; políticas de DELETE directo de tandas, carta y tipos en `using(false)`;
  `my_events` suma deletable/delete_block) y `20261124000200_borrar_cuentas` (owner_remove_team_member, owner_cancel_invitation,
  owner_account_deletable, anonymize_and_detach_user solo service role, cuenta "Cuenta eliminada" 00000000-…-dead bloqueada,
  guarda del último dueño). Edge Function `borrar-cuenta` v1 (dueño o la propia persona; anonimiza y borra el login).
  Revisión de seguridad independiente (Opus): 1 alto (usaba nombre/DNI del perfil como llave) y 2 medios, arreglados y probados.
  Volver atrás: las funciones nuevas no las usa nada más; las políticas vuelven con `alter policy ... using (private.is_owner(event_id))`
  (ver la versión original en `20261013135713`); `trg_profile_invitations` anterior en `20261014011402`. Lo borrado no vuelve.
- 2026-11-23 (pedido del dueño): interruptores del invitado más específicos. `20261123191620_invitado_detalles`: columna
  `guest_access.details` (ventas_plata, ingreso_hora, ingreso_puertas, barra_plata/pagos/productos/detalle, comp_nombre/dni/mail/tel),
  `private.guest_access_of`, `owner_guest_set_access` (solo dueños, auditado), `guest_view`/`guest_buyers` solo envían lo prendido
  (sin plata no hay montos; compradores sin datos personales salvo los prendidos; búsqueda solo en campos visibles). No había invitados
  cargados. Volver atrás: funciones anteriores en `20261123184020_invitado.sql` (la columna queda).
- 2026-11-23 (pedido del dueño): rol **invitado** (solo mira una fecha). `20261123183813_invitado_rol` (enum) y `20261123184020_invitado`:
  tabla `guest_access` (interruptores ventas/ingreso/barra/compradores por persona y fecha, sin acceso directo), `guest_view`,
  `guest_buyers`, `owner_guest_list`, `owner_guest_set_scopes` (solo dueños, auditado `invitado.permisos`); el invitado queda excluido
  de catalog_visible, changes_ok, data_version, sync_markers, create_order_for, share_role y owner_create_event; al reactivarlo
  arranca con todo apagado (disparador `event_roles_guest_reset`). Revisión de seguridad independiente (Opus): sin críticos ni altos.
  Panel → Accesos del equipo → Invitado. Volver atrás: apagar el acceso de cada invitado; las funciones anteriores están en
  `supabase/migrations` (solo se sumó 'invitado' a la exclusión de 'cliente').
- 2026-11-23 (pedido del dueño): Editar la web v2 (investigación en `docs/editor-web.md`): esquema de la página, selección
  preview↔panel, edición directa (compu), deshacer/rehacer, herencia marca→fecha, paleta desde imagen/color, "Qué cambia" antes
  de publicar, hoja móvil, punto de enfoque, buscador de ajustes, borrador local con reintento. Solo interfaz. Volver atrás: revertir el PR.
- 2026-11-23 (pedido del dueño): "Queda 1 QR disponible" en Vinicius era el tope por persona, no el stock. `20261123032633_quedan_reales`:
  `catalog_batches` suma `remaining` (lugares reales) solo si la fecha tiene "Decir cuántas quedan"; la web con sesión lo usa
  (`store.ts`). FREE VIP de Vinicius: tope 5 por persona (`ticket_types.max_per_order` 1→5, `batches.max_per_dni` 1→5).
  Volver atrás: la versión anterior de `catalog_batches` es la misma sin `remaining` (y sin el join a events); topes en
  Panel → Precios y entradas.
- 2026-11-23: publicado el editor (Panel → Entradas y web → Editar la web, solo dueños) y la web que lee lo publicado
  (`webLook.ts`, `WebExtras.tsx`, fuentes en `public/fonts`, vista previa por postMessage con `?editor=1`). Volver atrás: revertir el PR
  o volver a una versión anterior desde Historial.
- 2026-11-22 (pedido del dueño: editor de la web desde el panel). `20261122212320_editor_web`: tablas `web_content`
  (borrador y publicado por alcance: 'marca' o id de fecha) y `web_versions` (historial), funciones `owner_web_get/save/publish/
  discard/restore` (solo dueños, publicar auditado `web.publicar`) y `web_public` (lo publicado, para la web); carpeta pública `web`
  (fotos/videos, suben solo dueños). Con las tablas vacías la web no cambia. `public/_headers`: img-src/media-src permiten
  Supabase (la portada de Vinicius no se veía por esto) y frame-ancestors 'self' (vista previa del editor dentro del panel).
  Volver atrás: las funciones nuevas no las usa nada más; para la web, borrar lo publicado con `owner_web_*` o revertir el PR.
- 2026-11-22 (pedido del dueño): "una cosa, un lugar" (DESIGN.md): sin editor rápido en Entradas (la fila abre la hoja), venta
  solo en Inicio, "cuántas quedan" solo en ⋯ de fechas, sin "Cambiar de fecha" repetido en el menú. Solo interfaz.
- 2026-11-22 (pedido del dueño): estados con vocabulario único (`src/lib/domain/status.ts`, ver DESIGN.md): 13 etiquetas en vez de
  40+ sinónimos. Solo textos. Volver atrás: revertir el PR.
- 2026-11-22 (pedido del dueño): interruptores para todo sí/no (venta abierta en Inicio y en ⋯ de fechas, ventas de cada pública,
  objetivos, producto disponible/se cuenta en la carta, acceso de cada persona, barra/puerta en Nueva fecha, avisos, seña en links),
  con confirmación al apagar lo delicado. "Precios y entradas" rediseñada: tarjetas sin acordeón con tandas a la vista, estado real
  (`typeState`), edición rápida de precio/cupo, hojas Editar entrada/tanda con un solo Guardar y "Avanzado", Nueva entrada con modelos
  (general con tandas, mesa, voucher, QR gratis). Solo interfaz: mismas funciones de datos. Volver atrás: revertir el PR.
- 2026-11-22 (pedido del dueño: revisión de menús): `20261122134508_fechas_cifras_y_opciones` (`my_events` suma recaudado
  por entradas e "inside" = QR usados, solo dueños/organizadores; `owner_event_options` cambia web/cuántas quedan de una fecha sin
  abrirla, auditado `evento.opciones`). Panel: menú del dueño por tarea (Ventas, Entradas y web, Equipo, Gente, La noche, La fecha,
  Sistema), nombres unificados (Dueño, Venta cerrada, Terminada, Carta de la barra), barra inferior con Ingreso/Barra para staff,
  buscador encuentra Fechas/Nueva fecha/Puesta en marcha, Datos del evento con un solo Guardar y Edad mínima. ¿Qué fecha?: menú ⋯
  (abrir/cerrar venta con doble toque, web, cuántas quedan, copiar link, ver en la web, editar, crear otra igual), cifras en la
  tarjeta y "Comparar fechas". Nueva fecha: ?desde= y preguntas de web/cuántas quedan. Volver atrás: revertir el PR (las funciones
  nuevas no cambian datos).
- 2026-11-20 (pedido del dueño): mostrar u ocultar fechas en la web. `20261120224936_fecha_visible_en_web`: `owner_set_web_visible`
  (solo dueños, auditado `evento.web`) guarda `settings.web_hidden`; `my_events` devuelve `web`. Panel → ¿Qué fecha? → menú "⋯" de la tarjeta → "Ocultar/Mostrar en la web"
  (el menú irá sumando opciones). La web y la vista previa no listan las ocultas y, si alguien tenía abierta una oculta, pasan a la
  primera visible (salvo link con ?fecha=). La venta y el equipo no cambian. Volver atrás: prender el interruptor.
- 2026-11-20 (pedido del dueño): **fiesta del 20/11 en Sucht cancelada por fuerza mayor.** Venta cerrada (`status` en_venta →
  pausada, auditado `evento.estado`). Mail "Comunicado oficial: se cancela la fiesta del 20/11 en Sucht" (texto del comunicado,
  estética de los mails de entradas) enviado por Resend desde entradas@, respuesta a hola@, a 143 personas en copia oculta
  (todos los usuarios + compradores/titulares de Sucht, sin la dirección de prueba), en 3 tandas: entregadas. Pendiente:
  reembolsar las 15 compras pagadas con plata ($470.000 en total). Volver atrás de la venta: Panel → Sucht → abrir la venta.
- 2026-11-20 (pedido del dueño): "Mostrar cuántas quedan" (ajuste `settings.show_remaining`, Panel → Datos del evento →
  Ajustes de venta). Prendido en Vinicius (auditado `evento.ajustes`): la tanda a la venta dice "Quedan N QR disponibles".
  Volver atrás: apagar el ajuste en el panel.
- 2026-11-20 (pedido del dueño): fecha de la noche. La del 27/11 (Vinicius) estaba en vie 27 01:15 (madrugada del jueves);
  pasó a **sáb 28/11 01:15** (`events.starts_at`, auditado `evento.fecha`). Web, panel, staff y vista previa muestran "el día de
  la noche" (antes de las 8 = noche anterior: "Vie 27/11", link `/fecha/27-11`); el formulario "Día + Hora" carga 01:15 como
  la madrugada siguiente. Sucht (vie 20/11 23:00) no cambia: FREE PASS hasta sáb 21 02:30, señas hasta sáb 21 04:00.
  Volver atrás: `update events set starts_at='2026-11-27 04:15+00'` y revertir el PR.
- 2026-11-20 (pedido del dueño): "cerrá todas las cajas en 0". La única abierta era de la fiesta de PRUEBA (Thomas Orellana,
  Barra 1, desde 21/10, 2 ventas de prueba): cerrada con `bar_shift_close` contado $0 (esperado $20.000 de prueba). No quedan
  cajas abiertas; no había plata a cargo de públicas. Calendarios del panel estilizados (`global.css`, PR #192).
- 2026-11-20 (pedido del dueño, avisado del riesgo legal: Disposición 954/2025 lo exige visible): se sacó el link "Botón de
  arrepentimiento" del pie de la web (`WebLayout.astro`). La página `/arrepentimiento` y Panel → Compradores siguen andando.
  Volver atrás: reponer el `<a href="/arrepentimiento">` en el pie.
- 2026-11-20 (reclamo de Mayra, pública): `20261120045800_equipo_ve_borradores`. El equipo con acceso activo ve sus fechas en
  borrador (antes solo dueños: con el 27/11 en borrador su panel quedaba vacío, "Falta tu código de venta"). La web sigue
  sin listarlas. Volver atrás: `alter policy "eventos visibles"` sin `my_staff_events()` (ver `20261013205012`).
- 2026-11-19 (pedido del dueño): fecha 27/11 (Vinicius) escondida de la web por ahora: `status` en_venta → borrador
  (no se lista ni se sacan entradas; las 31 FREE VIP ya sacadas siguen valiendo). Volver: Panel → esa fecha → abrir la venta.
- 2026-11-19 (pedido del dueño): regalos por tanda. `20261119202110_regalo_por_tanda`: `benefits.batch_id`, `create_benefit_v2`
  (+tanda) y `redeem_benefit` usa esa tanda aunque no esté a la venta. Panel → Beneficios → "Tanda". Datos: MC-63903 y MC-73150
  (3 General regaladas) pasaron a la tanda PASS con saldo $0 (no habían gastado; ajuste en `wallet_txns`), y los 5 links
  pendientes de "LLENAR SUCHT" salen en PASS. Volver atrás: `update benefits set batch_id = null`; saldos con ajuste inverso.
- 2026-11-19 (pedido del dueño): el aviso de prueba sale igual a uno real (💸, dos líneas, portada de la próxima fecha).
  `20261119200336_aviso_prueba_completo` (solo `push_test`). Volver atrás: versión anterior en `20261119180524`.
- 2026-11-19 (pedido del dueño): avisos más lindos. `20261119194710_avisos_mas_lindos` (solo `push_worker_batch`: título 💸/🎟️/🎁,
  segunda línea con fecha y "llevás N entradas", portada como imagen) y `enviar-avisos` v2 (manda la imagen). La web
  (`public/avisos-sw.js`) suma imagen grande, estrella blanca en la barra, botón "Ver ventas" y vibración. Que baje desde
  arriba lo decide Android (ajuste "ventana emergente"; pasos en Panel → Avisos al celular).
- 2026-11-19 (pedido del dueño): avisos al celular para dueños. Migración `20261119180524_avisos_al_celular` (tablas `push_subscriptions`,
  `push_outbox`, `private.push_keys`; disparador `orders_push_aviso` que encola un aviso por compra pagada, también gratis y
  regalos, y nunca frena la venta; cron `enviar-avisos` cada minuto) y Edge Function `enviar-avisos` v1 (web push con clave
  VAPID generada por la función y guardada en la base; nadie la vio). Panel → Avisos al celular (solo dueños).
  Probado con una compra que se deshizo. Volver atrás: `alter table orders disable trigger orders_push_aviso` y
  `select cron.unschedule('enviar-avisos')`; los dueños pueden apagar los avisos en su celular.
- 2026-11-19 (revisión general, pedido del dueño): `20261119151446_revision_general` (solo funciones): crear una fecha no reparte
  lo copiado a otras fechas y toma el equipo vigente de las fechas abiertas; las tandas con horario se corren a la fecha nueva;
  la conciliación prefiere pagos de su propia fiesta. Volver atrás: versiones anteriores en `20261119001031` y `20261118222800/703`.
Los anteriores al 15/11 están en `HISTORIAL.md` ("Cambios en producción, archivo").
- 2026-11-19 (pedido del dueño): fecha Vinicius ya en venta. La entrada "FREE VIP" (que el dueño había pasado al sector VIP)
  pasó a `sector = 'comun'`: con el tope VIP en 0 no se podía sacar ("No quedan lugares en el VIP") y la web la mostraba en
  una sección VIP aparte con Entradas vacía. Sigue marcada como VIP (`vip = true`). Probado con una compra que se deshizo.
  Volver atrás: Panel → Precios y entradas → la entrada → Sector VIP (y subir el tope VIP en Datos del evento).
- 2026-11-19 (pedido del dueño): fecha "Mala Costumbre X Vinicius" (27/11): entradas creadas a mano por SQL: FREE PASS (gratis,
  ingreso toda la noche, 400 lugares, 1 por DNI) y QR de premio (no se vende, 20). Tope de sala 400 (sin VIP).
  Probado en una transacción que se deshizo: la entrada gratis se saca bien. Sin barra (la maneja el lugar), con puerta.
  `20261119001031_barra_y_puerta_por_fecha`: `owner_create_event` guarda `settings.bar_enabled/door_enabled` y no copia la
  carta si no hay barra; `my_events` los devuelve. Panel, puerta y barra ocultan lo que la fecha no maneja.
  Volver atrás: Panel → Datos del evento → "Qué manejamos en esta fecha" (prender Barra/Puerta).
- 2026-11-18 (pedido del dueño): varias fechas. `20261118222703_qr_y_pagos_por_fecha`: un QR solo pasa en la puerta/barra de
  su fiesta (la app manda `x-mc-evento`; sin encabezado vale solo la fiesta de esta noche); la conciliación y las
  transferencias automáticas buscan la compra en todas las fechas reales y anotan el pago en la fiesta de la compra.
  `20261118222800_nueva_fecha_y_equipo_compartido`: `owner_create_event`, `my_events`, equipo y públicas compartidos entre
  fechas abiertas (disparadores `event_roles_share`/`promoters_share`), carpeta pública `portadas` (suben solo dueños).
  Riesgo: un error en el disparador del equipo haría fallar un alta/baja de acceso. Volver atrás: `alter table ... disable
  trigger event_roles_share / promoters_share`; las funciones de QR y conciliación anteriores están en las migraciones
  `20261021200321`, `20261103050137` y `20261019180630`.
- 2026-11-16 (pedido del dueño): entregadas las compras MC-71644 (Gasolina, 10 ingresos, $200.000 de consumo) y
  MC-58678 (General, $10.000), con sus pagos MP originales. Correos confirmados como entregados por Resend.
  Gasolina agotada; Rakata visible como vendida por fuera, manteniendo el bloqueo de compra.
  A pedido del dueño, Rakata registra $250.000 cobrados por medio Otro en `outside_sales`; el inicio suma ese
  importe una sola vez. Migración `20261116210849_cobros_ventas_por_fuera`, lectura/escritura solo dueño.
  `20261116210856_reinvitar_acceso_inactivo` permite reutilizar una invitación aceptada o revocada al reinvitar
  a alguien sin acceso activo. Conserva cuenta, código e historial; no reactiva a nadie hasta la acción del dueño.
  `conciliar-auto` v5 recupera pagos MP aprobados sin webhook; `mp-webhook` v16 agrega diagnóstico de rechazos
  sin exponer secretos. Riesgos, evidencia y vuelta atrás: `docs/ai/incidentes/2026-11-16-pagos.md`.
- 2026-11-15 (pedido del dueño): `20261115032059_mesas_pago_completo`. Columna `ticket_types.allow_deposit` (por defecto
  false = pago completo); `create_sales_link` rechaza señas si el producto no la admite y `create_sales_link_order_for`
  no deja usar un link con seña viejo de un producto que ahora se paga completo. Las 17 mesas/vouchers quedaron en pago
  completo. Se cambia en Panel → Precios y entradas → Configuración → Forma de pago. Volver atrás: marcar "Con seña".

- 2026-11-17 (pedido del dueño): `20261117002229_pago_publica_en_consumo`.
  - Agrega a `promoter_payouts` las columnas `method` (plata/consumo, por defecto plata) y `benefit_id`.
  - Nueva función `owner_pay_promoter_credit`, solo dueños: mismo tope que el pago en plata, con auditoría `liquidacion.pago_consumo`.
  - Crea un beneficio de saldo ya reclamado a nombre de la pública. Lo canjea en Mis beneficios y se carga en el QR de su entrada.
  - Panel → Públicas → Marcar pagado → "Consumo en la barra".
  - Volver atrás: la función nueva no la usa nada más; los pagos en plata no cambian.

- 2026-11-18 (pedido del dueño): barra con un solo fernet. Se apagó "Fernet Branca" ($10.000, `active=false`) y queda
  "Fernet con Coca" ($15.000), que había quedado prendido de la carta de prueba el 19/10. Sin ventas de barra todavía.
  Volver atrás: Panel → Barra: carta y ventas → prender "Fernet Branca".
  Ese día también se agregó a Combos "Fernet Branca + 4 Coca" a $120.000 (activo). Volver atrás: apagarlo en el mismo lugar.


## Archivo (antes del 15/11/2026)
- 2026-10-27 (sesión en la nube, pedido directo del dueño): secciones "Usuarios registrados" y "Analíticas de la web"
  del panel (solo dueños). Migraciones `20261027185556_analiticas` (tabla `page_events` + `track_page_events` +
  `site_analytics`) y `20261027185616_usuarios_registrados` (`registered_users`). Solo agregan; no tocan datos.
  La web pública mide visitas/clics/scroll sin Google (src/lib/analytics). Volver atrás: sacar el `<script>` de
  `WebLayout.astro` deja de medir; las funciones nuevas no las usa nada más.
  Ese día también `20261027200555_usuarios_cornudos_infieles` (agrega "cornudo o infiel" a `registered_users`).
- 2026-10-31 (pedido directo del dueño): tiempo real en todo el panel y apps de staff. `20261031074621_tiempo_real`:
  disparador `zz_avisar_cambio` en 39 tablas que manda `realtime.send` al canal privado `cambios:<fiesta>` (solo el nombre
  de la tabla; escucha el equipo, política `cambios_read`). `20261031074626_stock_en_vivo`: `bar_stock_left`.
  Ojo: Realtime crea las tablas diarias de mensajes solo cuando hay alguien conectado; si nadie entra por días, el
  primer panel que se abre las crea (comprobado). Volver atrás: el front sigue con su sondeo si no hay canal; los
  avisos nunca hacen fallar un cambio.
- 2026-11-03: `20261103043145_mp_detalle_transferencias` (columna `mp_payments.detail` + `recon_ingest`) y
  `conciliar-auto` v2 guardan el detalle completo de las transferencias que entran (solo dueños). Hallazgo: entre
  cuentas de Mercado Pago llega el CUIL y el mail de quien manda; desde un banco al CVU llega el CUIL de la cuenta
  receptora (el dueño), sin el que manda ni el motivo, solo monto, hora y un ID de operación (e2e_id).
- 2026-11-03: `20261103050137_transferencias_automaticas`: la conciliación (ahora cada 2 min) confirma sola las compras
  por transferencia cuando entra una transferencia de Mercado Pago con el DNI (del CUIL) o el mail del comprador y el
  mismo monto; `transfer_suggestions` sugiere el pago probable en el panel. Función `mp-reporte` (diagnóstico,
  solo con la clave interna) y en Mercado Pago quedaron creadas las configuraciones de reportes de liquidaciones y
  movimientos, sin programación automática. Volver atrás: `recon_finish` anterior (sin `auto_confirm_transfers`).
- 2026-11-03: el dueño cargó `MP_WEBHOOK_SECRET` en Supabase (clave secreta del webhook de Mercado Pago). Desde ahora
  `mp-webhook` rechaza con 401 los avisos sin firma válida (comprobado con un aviso falso). Si la clave estuviera mal,
  los avisos reales también darían 401. Corrección 16/11: esa versión de la conciliación solo confirmaba transferencias;
  no recuperaba compras MP sin webhook. No borrar el secreto para resolver un rechazo: diagnosticar la firma.
- 2026-11-10 (pedido del dueño, con plano): mesas rearmadas en la base. RAKATA, GASOLINA y REPLAY a $250.000 con
  $200.000 de consumo; ROMPE, PERREO y SAFAERA a $200.000 con $150.000. RAKATA marcada "vendida por fuera" (ya se vendió
  una detrás del DJ). LA MALA archivada (no se vende ni aparece en el mapa); su pase regalado MC-90856 se redujo
  de 25 a 10 ingresos (15 lugares de invitado anulados, ninguno usado; saldo de barra sin tocar). Volver atrás: Panel → Precios y entradas (restaurar LA MALA y editar precios).

## Cambios en la máquina del dueño
- 2026-10-26: `~/.codex/config.toml` `service_tier` pasó de `"priority"` (modo fast, doble de cupo) a `"default"`
  al apagar `/fast` en una terminal de Codex. Volver atrás: poner `service_tier = "priority"`.

