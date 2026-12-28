# Cómo volver atrás

Cada cambio en producción tiene anotada su vuelta atrás en [docs/ai/produccion.md](../ai/produccion.md). Esta es la guía
general por tipo de cambio. Ante la duda: primero frenar el daño (cerrar la venta, apagar un interruptor), después arreglar.

| Qué se rompió | Cómo se vuelve atrás | Cuánto tarda |
|---|---|---|
| **Una pantalla o la web** | Revertir el PR en GitHub (botón "Revert") y unir el revert; Cloudflare publica la versión anterior. Si Builds no anda: Cloudflare → Workers → Deployments → la versión anterior → "Rollback". | 2–10 min |
| **Una función de la base** (`create or replace`) | Buscar la definición anterior (`grep -l "function public.<nombre>" supabase/archivo/*.sql supabase/migrations/*.sql`: la anteúltima migración que la define, o la que indica el encabezado de la nueva), copiar ese `create or replace function` en una migración nueva, probarla con `test:db` y aplicarla. | 10 min |
| **Una tabla o columna nueva** | No se borra: se deja de usar (la web vieja no la lee). Borrarla es una decisión aparte. | — |
| **Un disparador** | `alter table <tabla> disable trigger <nombre>` y después corregir. | 1 min |
| **Una tarea programada** | `select cron.unschedule('<nombre>')` (la lista: `select jobname, schedule from cron.job`). | 1 min |
| **Una Edge Function** | Publicar la versión anterior del archivo (historia de git) con el mismo nombre. | 5 min |
| **Un permiso revocado** | `grant execute on function <firma> to authenticated` (o `anon`). | 1 min |
| **QR firmados** (F7.2) | De una fecha: Panel → Datos del evento → QR de las entradas → **Como antes** (o `owner_set_qr_mode(fecha, 'no')`); el mail, Mis entradas y la puerta vuelven al QR de siempre al actualizar la lista. Todo: primero todas las fechas en "Como antes" y dejar `qr_verify` como está (acepta los QR nuevos que ya salieron por mail); recién después, si hace falta, el encabezado de `20261211100000_qr_firmados.sql` y `git revert` (la web vieja usa `door_list_v2`, que sigue abierta). | 1–10 min |
| **2FA de dueños** (F9.1) | Si un dueño quedó afuera: `update private.mfa_policy set strict = false` (vuelve el período de gracia para quien no lo activó). Si perdió el celular con la app: en Supabase → Authentication → Users → esa cuenta → borrar su factor (MFA); al entrar, el panel le pide activarlo de nuevo. Todo, en este orden: `git revert`, volver a publicar las 5 funciones (devolver-pago, conciliar-mp, conciliar-auto, borrar-cuenta, entorno-prueba) y recién después deshacer la base como dice el encabezado de `20261213120000_dos_pasos_duenos.sql` (si se borra `owner_mfa_ok_for` antes, las funciones frenan a todos). | 1–10 min |
| **CSP sin unsafe-inline** (F9.2) | Si algo de la web deja de andar por un script bloqueado (en la consola del navegador dice "Content Security Policy"): sacar `&& node scripts/csp.mjs` del `build` en `package.json` y volver a publicar; queda la CSP de antes con `'unsafe-inline'`. | 5 min |
| **Renovación de sesión** (F9.3, solo web) | Si hay gente que queda afuera o pide entrar de nuevo seguido: `git revert` del commit entero de F9.3 (`auth.ts` y `auth.test.ts`; si queda solo la prueba nueva, Cloudflare no publica) y publicar. Sin cambios en la base. | 5 min |
| **Mails recibidos al año** (F9.4) | Volver a crear `private.purge_technical_logs` como en `20261205140000_webhook_events.sql` (sin el bloque de `inbound_emails`). Lo ya borrado no vuelve. | 5 min |
| **Tablero de celulares** (F7.3) | `git revert` del commit (la web vieja llama sin `p_status` y sigue andando); en la base, el encabezado de `20261211120000_estado_celulares.sql` (las columnas nuevas pueden quedar). | 5 min |
| **Dónde guardan puerta y barra lo de sin señal** (F7.1, IndexedDB) | Antes de revertir la web, que ningún celular de puerta o barra tenga "por subir" (con señal se suben solos): la versión anterior solo mira `localStorage` y no vería lo pendiente en IndexedDB. Si hay que revertir con cosas pendientes, publicar una versión puente que copie de IndexedDB (`mc-staff`) a `localStorage`. | 2–10 min |
| **Memoria corta de la portada, pago sin espera, código anunciado** (plan de infraestructura) | Código anunciado: sacar `&& node scripts/preload.mjs` del `build`. Pago sin espera: sacar esas rutas de `run_worker_first` en `wrangler.jsonc`. Todo lo de la web: `git revert` y publicar. Las Edge Functions: publicar la versión anterior de cada una. La base puede quedar como está. | 5 min |
| **Un ajuste de una fecha** | Panel → la fecha → el mismo ajuste (todo lo del negocio se cambia desde el panel). | 1 min |
| **La venta en problemas** | Panel → Inicio → cerrar la venta. La gente ve "Venta cerrada"; nada se pierde. | 10 s |

## Lo que no tiene vuelta atrás
- Datos borrados (por eso un agente no borra datos del negocio, [decisión 003](../decisiones/003-borrar-como-accion.md)).
- Mails y avisos enviados.
- Devoluciones de Mercado Pago ya hechas.
- Registros técnicos purgados ([decisión 007](../decisiones/007-limpieza-registros-tecnicos.md)).

## Respaldos
Hay un respaldo diario dentro de la base (`private.backups`, tarea `respaldo-diario`, 9 h UTC). Todavía no hay copia
fuera de Supabase (plan de escalado, F2.8).
