# Historial de misiones con IA

Resumen de misiones terminadas. Lo vigente está en `ESTADO.md`.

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
(copia en `docs/ai/codex/`). Lección: los mensajes de Codex a Orca van entre comillas simples y en texto plano.
Commit local `4219f19`.

## 2026-11-18/19 · Misión 5: varias fechas (20/11 Sucht + 27/11 Vinicius)
Panel por fecha ("¿Qué fecha?", "Nueva fecha", "Cambiar de fecha", puesta en marcha en borrador), barra/puerta por fecha,
QR válido solo en su fiesta, transferencias y conciliación entre fechas, equipo y públicas compartidos, web con selector de
noche y link `/fecha/dd-mm`, vista previa por fecha (worker). PR #175–#182. Detalle original:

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


## Cambios en producción, archivo (antes del 15/11/2026)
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
