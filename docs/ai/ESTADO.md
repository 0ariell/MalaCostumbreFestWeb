# Estado del trabajo con IA

Actualizado: 2026-10-26 · rama `0ariell/director-claude` · lo mantiene el director (Claude).

## Misión en curso (2026-11-19): revisión general antes del 20/11
Varias fechas quedó terminado (resumen en `HISTORIAL.md`, misión 5; plan en `docs/ai/plan-multifiesta.md`).
- [x] Relevamiento: datos de producción sanos (sin sobreventa, reservas trabadas ni pagadas sin QR; mails enviados; crons ok).
- [x] Revisión de código (code-review medium sobre 3428624..HEAD): 8 hallazgos, todos arreglados en `20261119160000_revision_general`
  y en el front (fecha web compartida entre pestañas, staff sale de una fecha terminada, reintento de la lista de fechas,
  pantalla de espera por fecha en la vista previa).
- [ ] **Dueño:** el webhook de Mercado Pago sigue rechazando por `firma_no_coincide` (último 19/11 04:51 ART). Las compras con
  tarjeta igual se confirman en 1-2 min por la conciliación automática. Arreglo: volver a copiar la clave secreta del webhook
  en Supabase (`MP_WEBHOOK_SECRET`) y probar con "Simular notificación" en Mercado Pago.
- [ ] **Dueño (Cloudflare):** "/" sale de la caché y el worker no corre: la vista previa por fecha no se aplica en producción.
  Revisar Workers → `malacostumbrefestweb` (Builds) y Caching → Cache Rules del dominio.
- [ ] MC-57814 (10k, DNI 47.790.602) confirmada a mano sin transferencia que la respalde: el dueño decide (cobrar o anular).

## Autorización general del dueño (2026-10-26)
"Te autorizo a todo": push, PR, merge, deploy, migraciones y producción sin frenar a preguntar (el dueño no está).
Siguen las reglas duras de `AGENTS.md` (un agente no borra datos por su cuenta; borrar es solo acción de dueño desde el panel, ver AGENTS.md; nada de secretos ni protecciones) y nunca `gpt-6-astra`.
Todo lo que toque producción se anota abajo en "Cambios en producción" con riesgo y cómo volver atrás.

## Misión vigente (2026-10-26): auditar, arreglar y mejorar el sistema de RRPP
Pedido del dueño: "Audita, soluciona problemas, y mejora el sistema de RRPP de Mala Costumbre".
Referencia de negocio: `docs/14-plan-negocio.md` §4, `docs/11`, `docs/15`, `docs/05-seguridad.md`.
Cadena: planificar (Claude Sonnet) → auditar → filtrar (director/Opus) → arreglar (Codex) → probar → revisar → integrar.
- [ ] R1. Plan de agentes y modelos propuesto por Sonnet y aprobado por el director.
- [ ] R2. Auditoría servidor (`docs/ai/tareas/auditoria-rrpp-backend.md`) y navegador, con evidencia archivo:línea.
- [ ] R3. Hallazgos filtrados: confirmados contra el código, falsos positivos descartados, prioridades.
- [ ] R4. Arreglos de severidad media o mayor implementados, con pruebas (`npm test`, `scripts/test-db`, `astro check`).
- [ ] R5. Revisión independiente de lo que toca plata o permisos; informe `docs/18-auditoria-rrpp.md`.
- [ ] R6. Integración (PR, merge, migraciones y deploy) con registro de cambios en producción.

- [x] R1 hecho: plan de Sonnet (1 USD, 7 turnos) aprobado: A auditoría servidor (Codex sol high) ∥ B auditoría
  navegador (Sonnet medium) → C filtro (director) → D arreglos (Codex sol high crítico / luna low UI) → E revisión
  (Opus high, solo plata/permisos). Al spec de servidor se sumaron áreas 8 (consistencia SQL↔front) y 9 (devoluciones).

- [x] R2 hecho: informe servidor (Codex, 15 hallazgos: 5 altos, 10 medios) en `C:/Users/arlmp/AppData/Local/Temp/mc-rrpp/informe-B.md`;
  informe navegador (Sonnet, 13 hallazgos, 1 USD) en la misma carpeta, `informe-F.md`.
- [x] R3 hecho: confirmados por el director B1, B4, B6, B7, B14, B15 (código leído), B3 plausible; F1, F3, F4, F6
  confirmados, F7 bajado a baja. Filtro en `.../mc-rrpp/filtro-front.md`.
  **Necesitan decisión del dueño (no se tocan):** B2 contracargo/ajuste manual sigue comisionando; B5 premio canjeado
  y después ventas devueltas; B8 cambiar el % de comisión cambia lo histórico (recomendado: guardar % al vender);
  B9 devolución parcial no descuenta comisión; B10 reportes no suman el saldo de la seña; B12 seña vencida pierde
  comisión; B13 organizador con código vende pero no se liquida; F5 autocompra con el propio código; B11 (fallo al
  preparar pago deja cupo retenido) queda para una segunda tanda.

### En curso (R4)
- Run `run_7ab92816596f`. Auditoría A liberada (`ctx_e7b508edad07`, terminal cerrada).
- Servidor: worktree `C:/Users/arlmp/orca/workspaces/MalaCostumbreFestWeb/rrpp-sql` (rama `0ariell/rrpp-sql`),
  tarea `task_b0367b543864`, dispatch `ctx_49b22469892c`, terminal `term_f464c1f8-630f-4237-84c1-dab151a695c9`,
  spec `docs/ai/tareas/rrpp-arreglos-servidor.md` (B1, B3, B4, B6, B7, B14, B15 + RPC `promoter_public`).
- Navegador: worktree `.../rrpp` (rama `0ariell/rrpp`), tarea `task_db4f45b48f05`, dispatch `ctx_47a02258affc`,
  terminal `term_b3052013-a219-4b33-b975-cfa23f975572`, spec `docs/ai/tareas/rrpp-arreglos-navegador.md`.
- Después: revisión independiente Opus (solo servidor y pago), juntar ambas ramas en un PR.

### Bloqueos de esta misión
- **No hay PostgreSQL local** y bajarlo fue denegado por el clasificador de permisos de Claude Code. GitHub Actions
  falla al iniciar (`startup_failure`, desde antes) → `scripts/test-db` no corre en ningún lado. Consecuencia: las
  migraciones de arreglo quedan en `supabase/pendientes/` sin aplicar a producción. Para destrabar: instalar
  PostgreSQL 15+ (dueño) o arreglar Actions (Settings → Billing) y pasar `PGBIN`.
- **Cloudflare Workers Builds falla en main y en todos los PR** (desde antes de esta misión): `main` no se publica
  sola. Revisar el log en el panel de Cloudflare antes de dar por publicado algo.

### Próximo paso
Esperar los dos `worker_done` (`check --wait`), verificar diffs y pruebas, revisión Opus del SQL.

## Pendiente del dueño (no frena nada)
Ajustes de Orca → Agentes → Codex → Argumentos: cambiar `--dangerously-bypass-approvals-and-sandbox` por
`--sandbox workspace-write --ask-for-approval never` (habilita que Codex cree ayudantes con sandbox). Mientras tanto
el director lanza cada Codex con su propia terminal con sandbox. Historia de la configuración: `HISTORIAL.md`, misión 4.

## Cambios en producción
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

## Cambios en la máquina del dueño
- 2026-10-26: `~/.codex/config.toml` `service_tier` pasó de `"priority"` (modo fast, doble de cupo) a `"default"`
  al apagar `/fast` en una terminal de Codex. Volver atrás: poner `service_tier = "priority"`.

## Orca
- "Nested worker depth" = 2. Workers activos: ninguno (todo liberado y terminales cerradas).
- Codex se lanza con sandbox por terminal propia + `worker-start --terminal` (procedimiento en `AGENTS.md`).
- Los argumentos por defecto de Orca para agentes solo se cambian en sus Ajustes (no hay comando).
  Hoy: Codex `--dangerously-bypass-approvals-and-sandbox`, Claude `--dangerously-skip-permissions`.

## Modelos (relevado 2026-10-23)
- **Codex CLI 0.163.0**: por defecto `gpt-6.1-sol` · `medium`. Visibles: `gpt-6.1-sol` (actual), `gpt-6-astra`
  (máxima capacidad, **prohibido por el dueño: gasta demasiado cupo**), `gpt-6-luna` (económico), `gpt-6-sol`, `gpt-5.6-sol`, `gpt-5.6-terra`, `gpt-5.6-luna`.
  Esfuerzos `low`…`max` (y `ultra` en sol/astra). Con sandbox se eligen con `-m` y `-c model_reasoning_effort=`.
- **Claude Code 2.1.302**: `--model` `fable`/`opus`/`sonnet` o nombre completo; `--effort` `low`…`max`.
- **Confirmados funcionando:** Codex `gpt-6.1-sol` · `medium`, Codex `gpt-6-luna` · `low` (por Orca y con `-c`),
  Claude `sonnet` → `claude-sonnet-5-5` (`claude -p`). Los demás están en el catálogo, sin lanzar todavía.

## Decisiones
- 2026-10-23: reglas compartidas en `AGENTS.md`; `CLAUDE.md` las importa con `@AGENTS.md` (una sola copia).
- 2026-10-23: los workers de Orca son Codex con sandbox; la revisión con Claude va por `claude -p` de solo lectura.
- 2026-10-23: quitados de `.claude/settings.json` los permisos automáticos de SQL, migraciones, deploy y secretos.
- 2026-10-23: especialistas suspendidos hasta que Orca lance Codex con sandbox (si no, nacerían sin protección).
- 2026-10-26: nunca `gpt-6-astra` (cupo). Techo de Codex: `gpt-6.1-sol` · `high`/`xhigh`.

## Bloqueos y decisiones pendientes del dueño
- **Especialistas con sandbox:** cambiar en Ajustes de Orca → Agentes → Codex → Argumentos
  `--dangerously-bypass-approvals-and-sandbox` por `--sandbox workspace-write --ask-for-approval never`.
  Efecto: todo Codex que abra Orca (también fuera de este proyecto) queda con sandbox y sin aprobaciones manuales.
- **Claude en Orca** seguirá con `--dangerously-skip-permissions` salvo que se cambie también; no se usa como worker.
- `.codex/` y `.agents/` existen solo en el checkout principal (sin versionar): los worktrees no los tienen.
- El aviso de actualización de Codex (0.164.0) se salteó; vuelve con la próxima versión.
- Integración: commit local hecho; push/PR esperan autorización.
