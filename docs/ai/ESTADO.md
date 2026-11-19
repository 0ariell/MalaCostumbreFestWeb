# Estado del trabajo con IA

Actualizado: 2026-10-26 · rama `0ariell/director-claude` · lo mantiene el director (Claude).

## Misión en curso (2026-11-18): varias fechas (27/11 además del 20/11)
Plan: `docs/ai/plan-multifiesta.md`. Decisiones del dueño: todo separado por fiesta en el panel; públicas y equipo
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

## Autorización general del dueño (2026-10-26)
"Te autorizo a todo": push, PR, merge, deploy, migraciones y producción sin frenar a preguntar (el dueño no está).
Siguen las reglas duras de `AGENTS.md` (nada de DROP/DELETE/TRUNCATE, secretos ni protecciones) y nunca `gpt-6-astra`.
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
