# Plan de escalado y reconstrucción · Mala Costumbre

> **Cerrado el 13/12/2026** ([decisión 020](decisiones/020-plan-cerrado.md)). Resultado: [metricas/2026-12-cierre.md](metricas/2026-12-cierre.md).
> Sin hacer y pasadas a "cómo seguir" (`docs/ai/ESTADO.md`): F9.5 y F4.1.

Redactado el 30/11/2026 por el director (Claude). Es un plan, no un cambio: no se tocó código, producción ni datos.
Horizonte: **7 a 10 semanas** de trabajo continuo, en 11 fases (F0 a F10), más mejora continua después.
**Primero van las guías** (F0): los `.md` que leen las IAs y las personas antes de trabajar se reformulan antes que el código,
porque todo lo demás se va a hacer siguiendo esas guías (pedido del dueño, 30/11/2026).
Reemplaza a la "Fase D" de `docs/13-fase-profesional.md` §5, que quedó planificada y sin ejecutar.

---

## 0. En una página (para el dueño)

**Cómo está hoy.** El sistema funciona y vende: 479 compras, 760 entradas, 209 cuentas, 3 fechas. Tiene buenas bases
(seguridad en la base de datos, 313 pruebas de lógica, 229 pruebas de pantallas, modo sin señal en la puerta).
Pero se construyó a toda velocidad para una noche, y eso dejó cinco problemas de fondo:

1. **No siempre está claro qué está publicado.** Una migración de octubre (`20261026175708_rrpp_arreglos`) está aplicada en
   producción pero su archivo solo está en el PR #154, abierto desde octubre; y dos migraciones del 24/11 se aplicaron a mano
   sin quedar registradas. *(Actualizado el 30/11: lo del 29/11 —`public_home` y 7 migraciones— sí estaba en GitHub, PR #222;
   la copia local estaba atrasada.)*
2. **Las alarmas no existen.** Las pruebas automáticas de GitHub no arrancan, la publicación automática de Cloudflare falla,
   no hay aviso de errores (Sentry sin configurar) y el webhook de Mercado Pago rechaza pagos hace 11 días sin que nadie se entere
   salvo mirando a mano.
3. **El panel baja la base entera al celular.** Con 500 compras anda; con 5.000 se va a poner lento y gastar datos.
4. **La web pública tarda en mostrar las entradas.** Todo se dibuja recién cuando llega el código y después pide los datos:
   en una conexión buena, los datos empiezan a pedirse a los **3 s**. En 4G, 5–7 s.
5. **Cada fecha nueva necesita programar.** El mapa de mesas de Vinicius está escrito en el código; la fecha "principal" está
   fija en la configuración.

6. **Las guías quedaron viejas y mezcladas.** `AGENTS.md`, `PRODUCT.md`, `README.md` y `PLAN.md` siguen diciendo
   "un solo evento, Sucht 20/11"; `DESIGN.md` (544 líneas) mezcla el sistema de diseño con un diario de cambios;
   `ESTADO.md` tiene 261 líneas y una misión de octubre marcada "en curso"; hay 21 planes viejos que se contradicen.
   Cada IA que arranca lee eso y trabaja sobre una foto equivocada.

**Qué propone el plan.** No tirar nada ni reescribir de cero: reconstruir por partes, de abajo hacia arriba, siempre con la
web andando. **Primero reescribir las guías** (días 1–4), después ordenar y poner alarmas (semana 1–2), después la base y
los pagos (semanas 2–4), después velocidad de la web y del panel (semanas 4–7), después fechas y lugares sin programar,
apps de puerta/barra y diseño (semanas 7–10). Cada paso tiene una prueba que dice "listo" y una forma de volver atrás.

**Qué necesita de vos** (detalle en §9): 7 decisiones, más aprobar las guías nuevas. Las tres urgentes: arreglar la facturación de GitHub (para que
corran las pruebas), revisar el error de Cloudflare, y volver a copiar la clave del webhook de Mercado Pago.

---

## 1. Cómo se hizo este relevamiento

- Código leído: `src/` (290 archivos, 33.686 líneas), `supabase/` (133 migraciones, 12.670 líneas; 83 archivos de pruebas SQL,
  5.265 líneas; 12 Edge Functions, 1.958 líneas), `e2e/` (66 archivos), `scripts/`, `public/`, `worker/`, configuración
  (`astro.config.mjs`, `wrangler.jsonc`, `package.json`, `.github/workflows/ci.yml`, `supabase/config.toml`) y `docs/`.
  Los archivos centrales se leyeron completos; el resto, por búsqueda dirigida (patrones de consultas, temporizadores,
  textos fijos de fechas, `client:only`, redefiniciones de funciones SQL).
- Peso de la web: medido sobre el build de `dist/` (26/11) con un script que sigue las importaciones de cada página.
- Base de datos: conector de Supabase **solo lectura** (advisors de rendimiento y seguridad, `pg_stat_statements`,
  tamaños de tablas, cron, migraciones registradas, logs de 24 h).
- Producción: una carga de `https://malacostumbrefest.com.ar/` en el navegador integrado (conexión de escritorio, sin limitar).
- **No medido** (queda como tarea F1.6): Lighthouse en 4G simulado, tiempos del panel con datos reales, prueba de carga.

---

## 2. La foto de hoy (números de partida)

| Medida | Valor hoy | Fuente |
|---|---|---|
| JS que baja la portada | **367 KB (125 KB comprimido)** | build `dist/`, índice de importaciones |
| JS que baja una página legal (Términos, Privacidad, 404) | **292 KB (98 KB comprimido)** sin necesitarlo | idem |
| CSS que baja cualquier página pública | **162 KB (30 KB comprimido)**, incluye estilos del panel | `dist/_astro/BaseLayout.*.css` |
| CSS del panel | 247 KB (46 KB comprimido) | idem |
| Portada en producción (escritorio) | TTFB 1,37 s · DOM listo 2,95 s · primer pedido de datos a los **3,06 s** (dura 0,96 s) · 26 pedidos · 438 KB | navegador, 30/11 |
| Base de datos | 84 MB, de los cuales **42 MB son historial de cron** (242.285 filas desde el 13/10, nunca se limpia) | `pg_stat_user_tables`, `cron.job_run_details` |
| Tablas que crecen sin límite | `recon_runs` 24.392 filas · `page_events` 20.919 · `realtime.messages` ~3.000/día | idem |
| Tareas programadas | 4 cada minuto + 1 cada 2 min + respaldo diario: **≈ 7.000 ejecuciones/día** aunque no haya fiesta | `cron.job` |
| Consulta más cara del panel | `sync_markers`: 16.089 llamadas, **41,8 ms promedio**, pico 3,3 s; 17 conteos por llamada | `pg_stat_statements` |
| Tiempo total de base por tareas de fondo | `expire_reservations` 1.428 s · `mail_tick` 1.251 s · recordatorios 828 s · conciliación (3 funciones) 1.830 s | idem |
| Funciones SQL | 296 (217 nombres distintos en migraciones; `my_events` y `confirm_mp_payment` redefinidas 5 veces) | `pg_proc`, migraciones |
| Advisors de seguridad | 139 funciones `security definer` ejecutables por cualquier usuario con sesión, 12 por anónimos, 4 sin `search_path`, `pg_net` en `public`, protección de contraseñas filtradas apagada | `get_advisors security` |
| Advisors de rendimiento | 30 claves foráneas sin índice, 3 políticas RLS que se evalúan fila por fila, 15 índices nunca usados | `get_advisors performance` |
| Pruebas | 313 unitarias · 229 de punta a punta · 83 archivos SQL (que **no corren en ningún lado**) | repo |
| Repo ↔ producción | 1 migración (`20261026175708_rrpp_arreglos`) **en producción y no en `main`** (solo en el PR #154); 2 migraciones del 24/11 en el repo y **no registradas** en la base | `schema_migrations`, `git` |

---

## 3. Diagnóstico con evidencia

Severidad: 🔴 crítico (puede costar plata o una noche) · 🟠 alto (frena crecer) · 🟡 medio · ⚪ bajo.

### 3.0 Guías del proyecto (los `.md` que se leen antes de trabajar)

Inventario: `AGENTS.md` 143 líneas, `CLAUDE.md` 58, `PRODUCT.md` 36 (con renglones de 1.000+ caracteres), `DESIGN.md` 544,
`README.md` 53, `PLAN.md` 32, `docs/` 23 documentos (2.881 líneas), `docs/ai/` 8 archivos (ESTADO 261, HISTORIAL 92,
plan-multifiesta 175, 3 specs de tareas, 3 incidentes, regla de Codex).

| # | Hallazgo | Evidencia | Sev. |
|---|---|---|---|
| G1 | **Identidad vieja**: las guías describen "un solo evento" en Sucht el 20/11. Hoy hay varias fechas, Sucht se canceló y la próxima es Vinicius. Una IA nueva diseña para un evento único. | `AGENTS.md:3`, `PRODUCT.md:4` ("Es un solo evento"), `README.md:3`, `PLAN.md:3,10` ("hasta el 20/11") | 🟠 |
| G2 | **`ESTADO.md` no dice el estado**: 261 líneas (su propia regla es < 150), encabezado "Actualizado 2026-10-26", una misión de RRPP de octubre con workers "en curso" que ya no existen, y el registro de cambios en producción mezclado con la misión. | `docs/ai/ESTADO.md:3,30-62`; `CLAUDE.md` "Mantener el estado" | 🟠 |
| G3 | **Reglas que se contradicen**: `AGENTS.md` pide autorización explícita para push/merge/deploy; `ESTADO.md` registra "te autorizo a todo" del 26/10 como permanente. No está claro cuál manda hoy. | `AGENTS.md` "Reglas que no se rompen"; `ESTADO.md:22-25` | 🟠 |
| G4 | **`AGENTS.md` mezcla tres cosas**: reglas (estables), manual de Orca/Codex con comandos y fallas de versiones puntuales (Orca 1.4.238, Codex 0.163.0) y política de modelos. Las reglas importantes quedan enterradas entre detalles operativos que cambian cada semana. | `AGENTS.md` secciones "Codex con sandbox", "Problemas conocidos" | 🟡 |
| G5 | **`PRODUCT.md` es un listado de funciones**, no una guía de producto: "Lo que existe hoy" ocupa 20 renglones gigantes con detalles de pantalla (qué botón, qué menú). No dice hacia dónde va el producto ni qué no se hace. | `PRODUCT.md:15-30` | 🟡 |
| G6 | **`DESIGN.md` mezcla sistema y diario**: tokens y componentes (lo estable) con 8+ secciones fechadas de decisiones puntuales ("Web: misma terminación que el panel (20/11/2026)"). Tiene reglas por lugar escritas como regla general ("Mapa de Sucht… mesas LA MALA, RAKATA…"). | `DESIGN.md:287,321,339,348,356` | 🟡 |
| G7 | **Planes viejos que confunden**: 17 documentos numerados (dos "11", dos "12") de etapas pasadas; `PLAN.md` los presenta como "historia", pero ningún archivo dice "esto ya no vale". `03-arquitectura.md` describe Cloudflare Pages (se usa Workers); `12-plan-maestro.md` es un calendario a la noche del 20/11. | `ls docs/`; `docs/03-arquitectura.md:14,120`; `astro.config.mjs:5-6` | 🟡 |
| G8 | **Falta lo que hace falta para operar**: no hay cómo publicar, cómo volver atrás, qué hacer ante un incidente, inventario de funciones de la base (`api.md`), códigos de error, glosario (fecha, tanda, seña, pública, conciliado…), ni registro de decisiones del dueño en un solo lugar (están dispersas en ESTADO, CLAUDE, AGENTS y memoria). | búsqueda en `docs/` | 🟠 |
| G9 | **Guías fuera del repo**: `.codex/` (hooks) y `.agents/` (skills de Codex) no están versionados: los worktrees de Orca no los tienen, así que Codex trabaja distinto según dónde lo lancen. | `git status` (`?? .agents/`, `?? .codex/`); `ESTADO.md` "Bloqueos" | 🟡 |
| G10 | **Nadie controla que las guías sigan al día**: ningún chequeo automático de largo, links rotos o menciones vencidas; la doc se actualiza "cuando alguien se acuerda". | `.github/workflows/ci.yml` (sin paso de docs) | 🟡 |

### 3.1 Operación, despliegue y control de versiones

| # | Hallazgo | Evidencia | Sev. |
|---|---|---|---|
| O1 | **Producción no coincide del todo con `main`.** `20261026175708_rrpp_arreglos` está aplicada en Supabase y su archivo solo existe en las ramas `0ariell/rrpp-sql`/`0ariell/rrpp` (PR #154, abierto desde el 26/10). *(30/11: `public_home` y las 7 migraciones del 29/11 están en `main` desde el PR #222; el relevamiento inicial se hizo sobre una copia local atrasada.)* | `supabase_migrations.schema_migrations` vs `supabase/migrations/`; `gh pr view 154` | 🟠 |
| O2 | Migraciones aplicadas a mano desde el SQL Editor quedan sin registro (`20261124000100_borrar_como_accion`, `20261124000200_borrar_cuentas`). Un `supabase db push` futuro intentaría aplicarlas de nuevo. | `docs/ai/ESTADO.md` "Cambios en producción" 24/11; ausentes en `schema_migrations` | 🟠 |
| O3 | **CI no corre**: GitHub Actions termina en `startup_failure` (facturación). El workflow existe y está bien armado. | `.github/workflows/ci.yml:1-45`; ESTADO "Bloqueos" | 🔴 |
| O4 | **Cloudflare Workers Builds falla en `main` y en los PR**: no se sabe qué versión está publicada ni cuándo. | ESTADO "Bloqueos"; `wrangler.jsonc:6` | 🔴 |
| O5 | Las pruebas de base (`scripts/test-db.sh`) no corren en CI. *(30/11: hay un PostgreSQL 18 portátil en la máquina del dueño; `scripts/test-db-local.ps1` corre las 227 migraciones y pruebas en verde.)* | `scripts/test-db.sh:6-20`; `scripts/test-db-local.ps1` | 🟡 |
| O6 | No hay entorno de prueba aparte: lo "de prueba" es una fiesta sandbox dentro de la base real. | `src/config/supabase.ts:7-19`, `supabase/functions/entorno-prueba` | 🟠 |
| O7 | Las Edge Functions se publican a mano; versiones en producción (`enviar-mails` v22, `send-auth-email` v21, `crear-pago` v20…) sin forma de comprobar que salen del commit actual. Las 12 tienen `verify_jwt = false` (cada una valida por su cuenta). | `list_edge_functions`; `supabase/config.toml:51-83` | 🟠 |
| O8 | Sin aviso de errores: `reportError` solo manda a Sentry si existe `PUBLIC_SENTRY_DSN`, que no está configurado. Los errores quedan en el navegador de quien los sufre. | `src/lib/monitoring.tsx:4-11,56`; `src/lib/errorLog.ts` | 🟠 |
| O9 | Sin alarmas de negocio: el webhook de MP rechaza con `firma_no_coincide` desde el 19/11 y solo se sabe mirando logs. | ESTADO misión 19/11; `supabase/functions/mp-webhook/index.ts:29-34` | 🔴 |
| O10 | Respaldos dentro de la misma base (`private.backups`, 14 filas, 2,6 MB): si se pierde el proyecto, se pierden con él. | `pg_stat_user_tables`; migración `20261013154035_respaldos` | 🟠 |
| O11 | Guías y estado desordenados: ver §3.0 (G1–G10). Archivo suelto `cls` en la raíz. | §3.0 | 🟡 |

### 3.2 Base de datos

| # | Hallazgo | Evidencia | Sev. |
|---|---|---|---|
| B1 | `cron.job_run_details` ocupa 42 MB de 84 MB y crece ~7.000 filas/día; nunca se purga. Con el plan gratis (500 MB) es lo primero que llena la base. | consulta de tamaños; `cron.job` | 🟠 |
| B2 | Tareas cada minuto todo el día aunque no haya venta: `liberar-reservas`, `enviar-mails`, `recordatorios-evento`, `enviar-avisos` (1/min) y `conciliar-mp` (cada 2 min, vía Edge Function). Suman ~6.000 s de base por mes de trabajo en vacío. | `cron.job`; `pg_stat_statements` | 🟡 |
| B3 | `sync_markers` hace 17 `max()+count()` por llamada y la llama cada panel abierto cada 5–60 s. Promedio 41,8 ms, pico 3,3 s. Ya estaba marcado como pendiente (A.8.10).  *(1/12: medido por partes, ~28 ms para un dueño y ninguna parte pasa de 2,6 ms; con este volumen no es urgente: va con F5.)* | `pg_get_functiondef(sync_markers)`; `src/lib/data/supabase/store.ts:177-191,470-473`; `docs/13-fase-profesional.md` A.8.10 | 🟠 |
| B4 | Tablas sin retención: `recon_runs` (una fila por conciliación cada 2 min), `page_events` (analítica), `realtime.messages`. | tamaños | 🟡 |
| B5 | 30 claves foráneas sin índice; 3 políticas con `auth.*()` fila por fila (`promoter_payouts.payouts_read`, `benefits.benefits_read`, `benefit_links.benefit_links_read`); 15 índices sin uso. | advisors de rendimiento | 🟡 |
| B6 | 139 funciones `security definer` ejecutables por `authenticated` y 12 por `anon`. Muchas son correctas (validan rol adentro), pero no hay inventario que diga cuál debe ser pública. 4 funciones sin `search_path` (`bucket_of`, `client_event`, `dni_of_cuil`, `incoming_transfer_from`). `pg_net` en `public`. | advisors de seguridad | 🟠 |
| B7 | Historia de migraciones difícil de seguir: 133 archivos, 217 funciones, las importantes redefinidas 3–5 veces (`my_events`, `confirm_mp_payment`, `refund_info`, `pass_check`, `mail_prepare`). Para saber qué hace hoy una función hay que leer la última migración que la toca… o la base. | `grep "create or replace function"` | 🟡 |
| B8 | Errores de RPC sin códigos estables: el front traduce mensajes de texto. | `src/lib/data/auth.ts:79` (`humanAuthError`), RPC en `src/lib/data/supabase/*.ts` | 🟡 |
| B9 | Base muy chica para su complejidad: 3 eventos, 479 órdenes, 209 perfiles. **Nada está saturado hoy**: el problema es de forma, no de tamaño. Es el mejor momento para ordenar. | consultas de conteo | — |

### 3.3 Pagos (Mercado Pago)

| # | Hallazgo | Evidencia | Sev. |
|---|---|---|---|
| P1 | Webhook rechaza (`firma_no_coincide`). El código de verificación sigue la plantilla oficial; lo más probable es la clave guardada (`MP_WEBHOOK_SECRET`). Mientras tanto la conciliación cada 2 min tapa el agujero (las compras se confirman con 1–2 min de demora). | `supabase/functions/_shared/mp.ts:56-93`; ESTADO 19/11 | 🔴 |
| P2 | La conciliación es el camino principal de hecho y es cara: `recon_ingest` + `recon_finish` + `recon_worker_*` = 4 RPC por corrida, 24.392 corridas. | `pg_stat_statements`; `supabase/functions/conciliar-auto/index.ts` | 🟡 |
| P3 | Sucht cancelada: 15 compras pagadas ($470.000) sin devolver; MC-57814 confirmada sin respaldo. Son decisiones del dueño, no de código. | ESTADO "Cambios en producción" 20/11 y misión 19/11 | 🔴 (negocio) |
| P4 | Pagos, devoluciones y avisos de MP se reconstruyen desde varias tablas e historial (era D.6 de la Fase D, sin hacer). | `docs/13-fase-profesional.md` D.6; tablas `mp_payments`, `payment_attempts`, `order_refund_reservations` | 🟡 |

### 3.4 Web pública (rendimiento y arquitectura)

| # | Hallazgo | Evidencia | Sev. |
|---|---|---|---|
| W1 | **Todas las páginas públicas se dibujan solo en el navegador** (`client:only="react"`): el HTML llega vacío, se espera el JS (React + la isla) y recién después se piden los datos. Google y la vista previa de WhatsApp no ven contenido. | `src/pages/index.astro:19`, `login.astro:8`, `checkout.astro:6`, `mi-cuenta.astro:6`, `registro.astro:7`, `qr.astro:7`… | 🟠 |
| W2 | **Pantalla "Comprobando acceso…" bloqueante** en toda página que no sea portada/login/panel: esconde el cuerpo hasta que responde Supabase (hasta 15 s de espera; si falla, la página queda tapada con "Reintentar"). | `src/layouts/BaseLayout.astro:57-60,93-121` (fetch en `:103`) | 🟠 |
| W3 | Páginas legales y 404 bajan 98 KB comprimidos de JS que no usan (React + capa de datos). | build: `terminos.html`, `privacidad.html`, `404.html` | 🟡 |
| W4 | Un solo CSS global de 162 KB para la web pública que incluye utilidades del panel y del editor; el panel suma 3 hojas más (`EditorWeb`, `PanelApp`, `entradas`). | `src/layouts/BaseLayout.astro:2`; `dist/panel.html`; `src/styles/*.css` 178 KB de fuente | 🟡 |
| W5 | La portada (`StoryLanding.tsx`, 831 líneas) mezcla catálogo, carrito, mapa de mesas, cuenta regresiva y editor; con cuenta regresiva vuelve a dibujar todo cada 1 s. | `src/components/web/StoryLanding.tsx:122-133` | 🟡 |
| W6 | **Lugares escritos en el código**: el mapa de mesas de Vinicius es un componente propio que se activa por nombre del lugar. Una fecha en otro lugar con mesas = programar. | `src/components/web/StoryLanding.tsx:18-19,694`; `VenueMap.tsx`, `ViniciusTables.tsx` | 🟠 |
| W7 | Qué fecha muestra la web se decide en el navegador con 4 fuentes (link, pestaña, otra pestaña, lista guardada) y un script en línea que duplica esa lógica. Funciona, pero es frágil y no lo ve el servidor. | `src/config/supabase.ts:44-104`; `src/pages/index.astro:16` | 🟡 |
| W8 | El Worker de la portada consulta Supabase en cada visita a "/" (con caché de 60 s del pedido) y suma ~1,4 s de TTFB; además "/" sale de caché y el Worker a veces no corre (pendiente del dueño en ESTADO). La fecha "principal" está fija en `EVENT_ID` (hoy Sucht, cancelada). | `worker/index.ts:20-30,73-99`; `wrangler.jsonc:21` | 🟡 |
| W9 | Analítica propia manda lotes cada 5 s mientras la página está abierta (13.815 llamadas a `track_page_events`). | `src/lib/analytics/track.ts:80`; `pg_stat_statements` | ⚪ |
| W10 | El catálogo anónimo pide `select=*` sobre `events` (incluye todo `settings`) y tipos/tandas completos. | `src/lib/data/supabase/store.ts:237-240` | ⚪ |

### 3.5 Panel, puerta y barra (capa de datos en el navegador)

| # | Hallazgo | Evidencia | Sev. |
|---|---|---|---|
| D1 | **El dueño baja 13 tablas enteras al navegador** (perfiles sin filtro de fecha, órdenes, entradas, billeteras, barra, auditoría…) y calcula todos los reportes en el celular. Se guarda en `localStorage` hasta 4 MB. | `src/lib/data/supabase/store.ts:30,40-51,122-131,203-212` | 🟠 |
| D2 | Sincronización por sondeo + tiempo real + control completo cada 15 min; varias pantallas además tienen su propio `setInterval`. | `store.ts:378,470-493`; `Analiticas.tsx:43`, `Invitado.tsx:43`, `realtime/changes.ts:115-116` | 🟡 |
| D3 | Capa de datos hecha a mano (sesión, REST, tiempo real, ~1.000 líneas): funciona y está probada, pero cada función nueva repite el patrón `fetch` + traducción de errores en 31 archivos. | `src/lib/data/auth.ts`, `src/lib/data/supabase/*.ts` (31), `src/lib/realtime/live.ts` | 🟡 |
| D4 | La fecha activa del panel vive en `localStorage` y cambiarla recarga la página. Correcto para hoy; limita trabajar dos fechas a la vez. | `src/config/supabase.ts:21-31,109-118` | ⚪ |
| D5 | Puerta/barra sin señal: cola en `localStorage` (pasó a IndexedDB en F7.1), sincroniza cada 20 s; sesión válida 48 h sin red. Bien pensado; faltaba firma criptográfica del QR para validar sin red con seguridad (era D.12): hecha en F7.2. | `src/lib/door/offline.ts`, `door.ts:359`, `bar.ts:524`; `auth.ts:28` | 🟡 |
| D6 | Secciones del panel ya se cargan a demanda (`lazy`), bien. Pero `EditorWeb` pesa 124 KB y su CSS (39 KB) se carga con el panel aunque no se abra. | `src/components/panel/PanelApp.tsx:87`; `dist/panel.html` | ⚪ |

### 3.6 Seguridad

| # | Hallazgo | Evidencia | Sev. |
|---|---|---|---|
| S1 | Sin 2FA para dueños; protección de contraseñas filtradas apagada. | advisors (`auth_leaked_password_protection`) | 🟠 |
| S2 | CSP con `'unsafe-inline'` en scripts (hay varios scripts en línea en el layout). | `public/_headers:7`; `BaseLayout.astro:42-45,77-162` | 🟡 |
| S3 | Token de sesión en `localStorage` (cualquier script inyectado lo lee). | `src/lib/data/auth.ts:8,64-71` | 🟡 |
| S4 | Inventario de funciones públicas y sus permisos (ver B6). | advisors | 🟠 |
| S5 | Se sacó del pie el link al Botón de arrepentimiento (riesgo legal avisado, Disposición 954/2025). | ESTADO 20/11 | 🟡 (legal) |

### 3.7 Diseño y código de interfaz

| # | Hallazgo | Evidencia | Sev. |
|---|---|---|---|
| U1 | Componentes gigantes: `StoryLanding` 831, `EditorWeb` 588, `Transacciones` 556, `Entradas` 518, `Usuarios` 505 líneas. Difícil de cambiar sin romper. | `wc -l` | 🟡 |
| U2 | Tres sistemas de estilos conviviendo: `global.css` (52 KB fuente), `panel.css` (49 KB), `editorweb.css` (47 KB) + utilidades Tailwind sueltas. | `src/styles/` | 🟡 |
| U3 | Buen piso: tokens, primitivas (`src/components/ui/`), vocabulario de estados único (`src/lib/domain/status.ts`), pruebas de accesibilidad con axe y recorrido de capturas (`e2e/tour`). Se conserva. | `DESIGN.md`; `e2e/panel-a11y.spec.ts` | — |

---

## 4. Arquitectura objetivo

### 4.1 Principios
1. **Reconstruir por reemplazo gradual** ("enredadera"): cada pieza nueva convive con la vieja detrás de un interruptor hasta probarse. Nunca un "gran salto".
2. **Lo que está en producción está en `main`**, y lo que está en `main` se publica solo. Sin excepciones.
3. **El servidor resume, el navegador muestra.** Los reportes se calculan en la base; el celular baja resúmenes y listas paginadas.
4. **El HTML trae el contenido.** La web pública se ve sin esperar el JS; el JS solo agrega interacción (comprar, elegir).
5. **Fechas, lugares y marcas son datos**, no código.
6. **Sin bibliotecas nuevas** salvo que el dueño apruebe una decisión concreta (§9, D4).
7. **Congelamiento antes de cada noche**: desde 72 h antes de una fecha no se publica nada que no sea arreglo urgente.

### 4.2 Diagrama

```
                Cloudflare (Workers + caché)
 ┌──────────────────────────────────────────────────────────────┐
 │ Worker "borde" (todas las páginas públicas)                  │
 │  · resuelve la fecha por URL (/fecha/27-11, /e/<slug>)        │
 │  · inyecta en el HTML: catálogo + identidad + estado de venta │
 │    (caché 30-60 s, se purga al publicar desde el panel)       │
 │  · pantalla de espera decidida ACÁ (no en el navegador)       │
 │ Archivos estáticos /_astro/* (caché 1 año)                    │
 └──────────────┬───────────────────────────────────────────────┘
                │
 Navegador      ▼
 ├─ Web pública: HTML con contenido + islas chicas
 │    (selector de entradas, carrito, checkout, mi cuenta)
 │    páginas legales: 0 KB de JS
 ├─ /panel (app React): consultas por pantalla, resúmenes del servidor,
 │    listas paginadas, caché en IndexedDB, avisos en vivo por tabla
 └─ /staff (puerta, barra; instalable): cola sin señal en IndexedDB,
      QR firmados con clave pública (valida sin red), estado del dispositivo
                │
                ▼
 Supabase
 ├─ Postgres
 │   · esquema "api" = única superficie pública (RPC con códigos de error estables)
 │   · esquema "private" = lógica interna; RLS como red de seguridad
 │   · tabla de versiones por fecha+tabla (disparadores) reemplaza sync_markers
 │   · vistas/resúmenes: owner_dashboard, ventas por hora, ranking, barra
 │   · retención: cron 7 días, recon 30 días, analítica agregada por día
 │   · tareas programadas que se encienden solo con venta abierta o noche en curso
 ├─ Edge Functions: pagos (crear, webhook, devolver, conciliar), mails, avisos;
 │   código compartido en _shared/, desplegadas desde CI con su commit
 └─ Pagos: tablas propias mp_payments / refunds / webhook_events (idempotentes)

 Operación: GitHub Actions (build, unitarias, SQL en Postgres de servicio, e2e, presupuesto de peso)
            → vista previa por PR → main publica web + migraciones + funciones
            Sentry (errores front y funciones) · alarmas de negocio a los dueños (push/mail)
            Respaldo diario fuera de la base (R2 o almacenamiento de Supabase)
```

### 4.3 Frontend objetivo
- **Astro sigue** (estático + Worker). Las páginas públicas se generan con contenido base y el Worker las completa con los
  datos de la fecha (catálogo y look publicado) para que el primer HTML ya muestre las entradas.
- **Islas chicas**: la portada se parte en `Hero` (sin JS), `Catalogo` (isla), `Mapa` (isla, carga diferida), `Carrito`
  (isla), `Extras` (diferida). La cuenta regresiva se dibuja sola, sin re-dibujar la página.
- **Mapas de lugar como datos**: un formato de "plano" (mesas, sectores, coordenadas) guardado por lugar y editable;
  `VenueMap` lo dibuja. Vinicius pasa a ser un plano más.
- **CSS en tres capas**: base pública (objetivo < 12 KB comprimido), panel, editor (solo al abrir el editor).
- **Capa de datos única** `src/lib/data/` con un cliente (`rpc(nombre, args)`) que devuelve errores con código, y hooks
  por consulta (`useQuery`-like propio de ~150 líneas o TanStack Query si el dueño lo aprueba).
- **Panel**: cada sección pide lo suyo (resumen + página de 50 filas), escucha solo sus tablas, y guarda caché en
  IndexedDB. El "store de toda la base" se retira cuando la última sección deja de usarlo.

### 4.4 Backend objetivo
- **Superficie pública chica y documentada**: inventario `docs/api.md` generado desde la base (nombre, quién la puede
  llamar, qué devuelve, códigos de error). Todo lo que no figure ahí no se puede ejecutar desde afuera.
- **Línea base de migraciones**: una migración "foto" (`baseline`) que recrea el esquema actual; las 140 anteriores se
  archivan. Desde ahí, una migración por cambio, siempre con su prueba SQL.
- **Versiones por tabla**: tabla `private.table_versions(event_id, table_name, version, updated_at)` incrementada por
  disparadores; el panel pregunta "¿qué versión hay?" (una fila por tabla, sin conteos).
- **Tareas inteligentes**: un único `tick` cada minuto que mira si hay algo para hacer (reserva por vencer, mail en cola,
  aviso pendiente) y no hace nada si no; o cron que se apaga fuera de ventanas de venta.
- **Pagos idempotentes**: `webhook_events` guarda cada aviso (id de MP único); `confirm_mp_payment` queda como única
  puerta; la conciliación pasa a red de seguridad cada 10 min y cada 1 min solo la noche de la fiesta.

---

## 5. Fases

Orden de dependencias (cada flecha = "necesita que termine antes"):

```
F0 Guías nuevas
        │
        ▼
F1 Control y alarmas ──► F2 Base ordenada ──► F3 Pagos ──────────────┐
        │                     │                                      ▼
        │                     ├─► F5 Panel por consultas ──► F7 Puerta/barra
        │                     │                                      │
        └─► F4 Web rápida ────┴─► F6 Fechas y lugares como datos ◄───┘
                                          │
                              F8 Diseño y código ─► F9 Seguridad ─► F10 Mejora continua
```
F4 y F2 pueden ir en paralelo (archivos distintos). F8 puede empezar en paralelo con F5 en pantallas que F5 no toca.

> Desde el 08/12/2026 ([decisión 016](decisiones/016-solo-claude.md)) no se usa Codex: donde una fase dice "Codex", lo hace
> Claude con un ayudante (luna → Haiku, sol·medium → Sonnet, sol·high → Opus).

Convención de cada tarea: **ID · qué · quién (§8) · tamaño** (S < 1 día, M 1–3 días, L 3–5 días).

**Única excepción al orden**: mientras se hace F0, **nadie publica desde `main`** (ni web, ni migraciones, ni funciones),
porque producción tiene cambios que `main` no tiene (O1) y se pisarían. Eso se resuelve en F1.1.

---

### F0 · Guías nuevas (días 1–4) — *lo primero: todo lo demás se hace siguiendo estas guías*

**Objetivo**: que cualquier persona o IA que abra el proyecto entienda en 10 minutos qué es hoy, qué reglas mandan, cómo
se trabaja, cómo se publica y vuelve atrás, y qué decidió el dueño; sin leer planes viejos ni adivinar.

**Mapa de guías objetivo** (cada archivo tiene un solo trabajo; si algo no entra en su trabajo, va a otro archivo):

```
Raíz (lo que todo agente lee al arrancar)
 ├─ README.md        Qué es, cómo correrlo, mapa de carpetas y de la documentación          (≤ 80 líneas)
 ├─ AGENTS.md        SOLO reglas que no se rompen + flujo de trabajo + definición de "listo" (≤ 100 líneas)
 ├─ CLAUDE.md        Rol del director + importa AGENTS.md y ESTADO.md + recordatorios        (≤ 60 líneas)
 ├─ PRODUCT.md       Qué es el producto hoy (varias fechas), para quién, principios,
 │                   qué NO hacemos, hacia dónde va                                          (≤ 120 líneas)
 └─ DESIGN.md        Sistema de diseño: tokens, tipografía, componentes, reglas de UX       (≤ 250 líneas)

docs/
 ├─ README.md            Índice: qué documento manda para cada tema (vigente / histórico)
 ├─ plan-escalado.md     Hoja de ruta (este plan)
 ├─ glosario.md          Palabras del negocio: fecha, tanda, seña, pública, mesa, conciliado, adentro…
 ├─ producto/funciones.md  El listado detallado de funciones que hoy está en PRODUCT.md
 ├─ diseno/decisiones.md   Las decisiones fechadas que hoy están en DESIGN.md
 ├─ arquitectura/        README.md: cómo está armado HOY, con diagrama; varias-fiestas.md
 ├─ datos.md             Tablas, qué guarda cada una, cuánto tiempo, quién la ve
 ├─ api.md               Funciones de la base: quién la llama, desde qué pantalla, errores (se completa en F2.5)
 ├─ errores.md           Códigos de error estables (completo desde F2.6, 13/12)
 ├─ decisiones/          Una ficha por decisión del dueño (número, fecha, qué, por qué, cómo se revierte)
 ├─ operacion/
 │    ├─ publicar.md       Cómo se publica web, migraciones y funciones (y quién puede)
 │    ├─ volver-atras.md   Cómo se revierte cada tipo de cambio
 │    ├─ incidentes.md     Qué hacer si falla la venta, los pagos, los mails o la puerta (+ los informes de incidentes)
 │    ├─ noche.md          Guía de la noche (hoy 16-guia-noche.md), con checklist T-7, T-72 h, T+2
 │    └─ delegar.md        Cómo delega Claude en ayudantes (antes codex.md; decisión 016)
 ├─ ai/
 │    ├─ ESTADO.md         Plantilla fija: misión, criterios, en curso, bloqueos, próximo paso       (≤ 120 líneas)
 │    ├─ produccion.md     Registro de cambios en producción (sale de ESTADO.md; con riesgo y vuelta atrás)
 │    ├─ HISTORIAL.md      Misiones terminadas
 │    ├─ plantillas/       spec-tarea.md (contrato de 7 puntos), informe-worker.md, revision.md
 │    └─ tareas/           Specs de tareas en curso
 └─ historico/           Planes 01–17, PLAN.md y plan-multifiesta.md, cada uno con un aviso arriba:
                         "Histórico: no describe el sistema actual. Lo vigente está en …"
```

| ID | Tarea | Quién | Tam. |
|---|---|---|---|
| F0.1 | **Relevar y decidir**: tabla "dónde está hoy cada regla, decisión y dato" (AGENTS, CLAUDE, ESTADO, memoria de Claude, PRODUCT, DESIGN, docs). Marcar contradicciones (G3) y llevarlas al dueño en una sola pregunta. | Director | S |
| F0.2 | **`AGENTS.md` nuevo**: solo reglas duras (datos, borrado, secretos, autorizaciones, sin bibliotecas nuevas, flujo UX), jerarquía y política de modelos resumida, **definición de "listo"** de cada PR (pruebas, capturas si es visual, guía actualizada, `ESTADO.md`, vuelta atrás anotada). El manual de Codex pasó a `docs/operacion/codex.md` (sin Orca); desde el 08/12 es `docs/operacion/delegar.md` (solo Claude). Una regla clara de autorización (según D13). | Director | M |
| F0.3 | **`PRODUCT.md` nuevo**: producto de varias fechas y lugares, usuarios y momentos, principios, "qué no hacemos", hacia dónde va (enlaza a este plan). El listado de funciones pasa a `docs/producto/funciones.md`, ordenado por área y con renglones cortos. | Director (con `impeccable` shape para principios) | M |
| F0.4 | **`DESIGN.md` nuevo**: sistema de diseño (tokens, tipografía, componentes, primitivas, estados, vocabulario único, "una cosa, un lugar", reglas para personas de afuera). Lo fechado va a `docs/diseno/decisiones.md`; lo de un lugar (mapa de Sucht/Vinicius) pasa a "planos de lugar" como dato (anticipa F6.3). | Codex `gpt-6.1-sol·medium` (división y limpieza) + director revisa | M |
| F0.5 | **`ESTADO.md` con plantilla fija** (≤ 120 líneas): misión vigente (este plan y su fase), criterios, workers activos, bloqueos, próximo paso. La misión RRPP de octubre se cierra en `HISTORIAL.md` con lo que quedó pendiente. "Cambios en producción" se mueve a `docs/ai/produccion.md`. | Director | S |
| F0.6 | **`docs/` ordenado**: `git mv` de los planes viejos a `docs/historico/` con aviso arriba; `docs/README.md` índice; `glosario.md`; `arquitectura.md` actual (Workers, Worker de portada, Supabase, crons, Edge Functions); `datos.md` inicial; `decisiones/` con las decisiones ya tomadas (nunca astra, borrar como acción, autorización, CRUD + archivar, sin efectivo de públicas…); incidentes a `operacion/incidentes.md`. Se corrigen todos los links. Se borra `cls`. | Codex `gpt-6-luna·low` (mover y enlazar) + director (contenido de arquitectura y decisiones) | M |
| F0.7 | **Runbooks mínimos**: `publicar.md`, `volver-atras.md`, `incidentes.md` (venta caída, pagos que no confirman, mails que no salen, puerta sin señal), escritos para que el dueño los pueda seguir. Se completan en F1 cuando CI y Cloudflare anden. | Director | M |
| F0.8 | **Plantillas para delegar**: `docs/ai/plantillas/spec-tarea.md` (contrato de 7 puntos con ejemplo), `informe-worker.md`, `revision.md` (pedido estándar a Opus/Sonnet de solo lectura). | Director | S |
| F0.9 | **Guías de Codex versionadas** (según D14): `.codex/hooks.json` y `.agents/skills/` al repo (o documentar por qué no), para que todos los worktrees trabajen igual. | Director | S |
| F0.10 | **Control automático de las guías**: `scripts/check-docs.mjs` (sin bibliotecas) que falla si: un link interno está roto, `AGENTS.md` > 100 líneas, `ESTADO.md` > 120, un archivo vigente menciona "un solo evento" o rutas que no existen, o un archivo de `docs/historico/` no tiene el aviso. Se suma a CI en F1.3 (y mientras tanto se corre a mano). | Codex `gpt-6-luna·low` | S |
| F0.11 | **Prueba de las guías con un agente nuevo**: `claude -p` con `sonnet · low`, solo lectura, sin contexto, responde 12 preguntas fijas (¿qué fechas hay?, ¿quién puede publicar?, ¿cómo se vuelve atrás una migración?, ¿qué es una tanda?, ¿qué modelo uso para una tarea de pagos?, ¿qué está prohibido borrar?, ¿dónde está el estado?…). Se corrige lo que conteste mal y se repite. Las preguntas quedan en `docs/ai/plantillas/preguntas-guias.md` para repetir cada mes. | Director | S |

**Criterios de aceptación**
- `AGENTS.md` ≤ 100 líneas, `CLAUDE.md` ≤ 60, `ESTADO.md` ≤ 120, `DESIGN.md` ≤ 250, `PRODUCT.md` ≤ 120, sin renglones de más de 300 caracteres.
- `grep -rn "un solo evento\|Cloudflare Pages\|hasta el 20/11" *.md docs --exclude-dir=historico` → vacío.
- `scripts/check-docs.mjs` sin errores (0 links rotos).
- La prueba F0.11 contesta bien 12 de 12 preguntas, citando el archivo.
- Ninguna regla, decisión o dato se perdió: cada fila de la tabla de F0.1 tiene su lugar nuevo (revisión cruzada del director).
- Cada decisión del dueño figura una sola vez, en `docs/decisiones/`, y las guías la enlazan en vez de copiarla.
- El dueño aprobó `AGENTS.md`, `PRODUCT.md` y la regla de autorización (D13).

**Riesgos**: (1) perder una regla al reescribir → la tabla de F0.1 se usa como lista de control y se revisa antes de unir;
(2) una sesión de Codex en curso busca un archivo que se movió → se usa `git mv` (la historia se conserva), se avisa en
`ESTADO.md` y se dejan 2 semanas unas líneas "se movió a …" en las rutas viejas más usadas (`docs/16-guia-noche.md`,
`docs/14-plan-negocio.md`); (3) que las guías nuevas vuelvan a desbordarse → topes de largo en F0.10.
**Volver atrás**: es un solo PR de documentación; revertirlo devuelve todo como estaba. No toca código ni producción.

---

### F1 · Control y alarmas (semana 1) — *nada se mueve hasta terminar esta fase*

**Objetivo**: que lo publicado sea exactamente `main`, que las pruebas corran solas y que un problema avise.

| ID | Tarea | Quién | Tam. |
|---|---|---|---|
| F1.1 | **Recuperar lo que está en producción y no en `main`**: traer el archivo `20261026175708_rrpp_arreglos.sql` desde la rama del PR #154 (y decidir el resto del PR), comparar las funciones de producción con las de las migraciones (`pg_get_functiondef` contra un Postgres armado con `supabase/migrations/`) y registrar en `schema_migrations` las dos del 24/11 (solo el registro). | Director | M |
| F1.2 | Comparar el código de las 12 Edge Functions publicadas con el repo (`get_edge_function` vs archivo) y traer diferencias. | Director | S |
| F1.3 | *(08/12: reemplazada por la decisión 013, sin GitHub Actions: pruebas antes de unir y en el build de Cloudflare.)* **CI andando** (requiere D1 del dueño): GitHub Actions con Postgres como servicio para `test-db.sh`; si la facturación no se arregla, alternativa: `test-db` en un contenedor dentro del job de Cloudflare o en una máquina del dueño. | Codex `gpt-6.1-sol·medium` | M |
| F1.4 | **Cloudflare**: leer el log de Builds (requiere D2), arreglar el comando o la versión de Node, y confirmar que un push a `main` publica. Revisar la regla de caché de "/". | Director + dueño | S |
| F1.5 | **Sentry** (requiere D3): DSN en Cloudflare y en las Edge Functions; `reportError` ya está listo (`src/lib/monitoring.tsx`). Alarmas: error nuevo en checkout o pagos → mail al dueño. | Codex `gpt-6-luna·low` | S |
| F1.6 | **Mediciones de partida**: Lighthouse móvil (4G simulado) de portada, checkout, mi cuenta, login y panel; tiempo del panel con datos reales (copia anónima); guardar en `docs/metricas/2026-12-base.md`. Script reutilizable `scripts/medir.mjs` (usa Playwright, ya instalado). | Codex `gpt-6-luna·low` | S |
| F1.7 | **Alarmas de negocio** (sin librerías): una función `private.health_check()` cada 10 min que detecte: webhook rechazando > 3 veces/hora, mails en cola > 15 min, compras pagadas sin QR, reservas trabadas, conciliación sin correr > 10 min; avisa por push a dueños (ya existe `push_outbox`). | Codex `gpt-6.1-sol·high` (toca pagos) + revisión Opus | M |
| F1.8 | Calendario de congelamiento: anotar en `ESTADO.md` las fechas de fiestas y las ventanas de 72 h sin publicar. | Director | S |
| F1.9 | Sumar `scripts/check-docs.mjs` (F0.10) a CI y completar `docs/operacion/publicar.md` y `volver-atras.md` con el circuito real ya andando. | Director | S |

**Criterios de aceptación**
- `supabase db diff` (o comparación de `pg_dump --schema-only` contra un Postgres armado con `supabase/migrations/`) da **cero diferencias**.
- Un PR de prueba muestra en GitHub: build ✔, unitarias ✔, SQL ✔, e2e ✔.
- Un push a `main` aparece publicado en Cloudflare en < 10 min y la versión se ve en `/version.json` (nuevo, con el commit).
- Un error forzado en una página de prueba aparece en Sentry en < 1 min.
- `health_check` detecta un caso simulado en la fiesta sandbox y llega el aviso.
- Archivo de métricas de partida creado.

**Riesgos**: F1.1 puede encontrar cambios que nadie recuerda; se traen tal cual (sin "arreglarlos") y se revisan aparte.
**Volver atrás**: todo es aditivo (archivos al repo, configuración de CI, una función de chequeo que se apaga con
`select cron.unschedule('health-check')`).

---

### F2 · Base de datos ordenada y liviana (semanas 2–3)

| ID | Tarea | Quién | Tam. |
|---|---|---|---|
| F2.1 | **Retención**: purga diaria de `cron.job_run_details` (> 7 días), `recon_runs` (> 30 días), `realtime.messages` (lo maneja Supabase; verificar), `page_events` → agregado diario `page_stats` y purga del detalle > 90 días. Es borrar registros técnicos, no datos del negocio: **necesita OK del dueño (D5)** por la regla "un agente nunca borra datos". | Codex `gpt-6.1-sol·high` + revisión Opus | S |
| F2.2 | **Tareas que se apagan solas**: un `private.tick()` único cada minuto que solo hace trabajo si hay reservas por vencer, mails/avisos en cola o una fecha en las próximas 24 h; conciliación cada 10 min fuera de la noche y cada 1 min durante. | Codex `gpt-6.1-sol·high` | M |
| F2.3 | **Versiones por tabla**: `private.table_versions` + disparadores en las 17 tablas de `sync_markers`; `sync_markers` v2 lee esa tabla (misma forma de respuesta, el front no cambia). | Codex `gpt-6.1-sol·high` + revisión Opus | M |
| F2.4 | Advisors de rendimiento: índices de las 30 claves foráneas (solo las de tablas que se consultan), arreglar las 3 políticas fila-por-fila, quitar índices sin uso tras 30 días de observación. | Codex `gpt-6-luna·low` | S |
| F2.5 | Advisors de seguridad: `search_path` fijo en las 4 funciones, mover `pg_net` a `extensions`, **inventario de las 151 funciones públicas** (tabla en `docs/api.md`: quién la llama, desde qué pantalla) y `revoke execute` en las que el front no usa. | Codex `gpt-6.1-sol·high` + revisión Opus | L |
| F2.6 | **Códigos de error estables**: convención `raise exception using errcode = 'MC###'` + tabla `docs/errores.md`; el front traduce por código. Se migra función por función (empezando por compra y puerta). **Hecho 13/12** (ningún error sin código). | **Hecho (13/12)** · Claude | M |
| F2.7 | **Línea base de migraciones**: `supabase/migrations/00000000000000_baseline.sql` generada del esquema real; las 140 viejas pasan a `supabase/archivo/`. `test-db.sh` arranca de la línea base. | Codex `gpt-6.1-sol·high` | M |
| F2.8 | **Respaldo fuera de la base**: la Edge Function del respaldo diario escribe además un archivo en el almacenamiento (bucket privado) o R2; retención 30 días; prueba de restauración mensual en un Postgres local. | Codex `gpt-6.1-sol·medium` | M |

**Criterios de aceptación**
- Base < 45 MB y estable semana a semana; `job_run_details` < 60.000 filas.
- Sin fiesta en las próximas 24 h, ejecuciones con trabajo real/día < 500 (hoy ≈ 7.000).
- `sync_markers` promedio < 5 ms y pico < 50 ms (hoy 41,8 / 3.338 ms).
- Advisors: 0 WARN de rendimiento; seguridad sin `function_search_path_mutable` ni `extension_in_public`; cada función
  `security definer` que queda ejecutable está en `docs/api.md`.
- `test-db.sh` verde en CI desde la línea base; `pg_dump --schema-only` de producción = esquema de CI.
- Un respaldo restaurado en local reproduce los conteos de `orders`, `tickets`, `mp_payments`.

**Riesgos**: F2.3 toca cada escritura (un disparador roto frena ventas) → se prueba en `test-db` con concurrencia
(ya existe `supabase/tests/22_concurrencia.sql`) y se aplica fuera de ventana de venta. F2.5 puede cortar una pantalla que
usaba una función "olvidada" → se revoca en dos pasos (registrar llamadas 7 días con `pg_stat_statements`, después revocar).
**Volver atrás**: F2.2/F2.3: la versión anterior de cada función queda en la migración previa (se reaplica);
disparadores con `alter table … disable trigger`. F2.5: `grant execute` de vuelta. F2.7 no cambia la base.

---

### F3 · Pagos sólidos (semana 3)

| ID | Tarea | Quién | Tam. |
|---|---|---|---|
| F3.1 | **Webhook**: el dueño vuelve a copiar la clave (D6). Si sigue fallando: registrar (sin secretos) qué parte del manifiesto llega y probar contra el ejemplo oficial; agregar prueba con un aviso real anonimizado en `src/lib/payments.test.ts`. | Director + dueño | S |
| F3.2 | **`webhook_events`** (id de MP único, cuerpo, resultado, intentos): el webhook guarda primero y procesa después; repetido = no hace nada. | Codex `gpt-6.1-sol·high` + revisión Opus | M |
| F3.3 | Tablas propias de **devoluciones** (`refunds`: monto, motivo, estado MP, quién) y vista única "estado de plata de una compra". `devolver-pago` escribe ahí. | Codex `gpt-6.1-sol·high` + revisión Opus | M |
| F3.4 | Conciliación como red: corre cada 10 min (1 min la noche), registra solo cuando encuentra algo, y alarma si recupera un pago que el webhook no trajo (señal de webhook roto). | Codex `gpt-6.1-sol·high` | S |
| F3.5 | **Pendientes del dueño con plata**: tablero "Devoluciones pendientes" para las 15 de Sucht y la decisión sobre MC-57814 (D7). Solo interfaz y lectura; las devoluciones las aprieta el dueño. | Codex `gpt-6.1-sol·medium` | S |

**Criterios**: 10 pagos de prueba en sandbox de MP confirmados por webhook en < 10 s; aviso repetido no duplica nada
(prueba SQL); 0 rechazos de firma en 72 h; conciliación < 300 corridas/día sin fiesta.
**Riesgos**: crítico (plata). Se aplica con la venta pausada o en horario sin compras, con revisión independiente Opus.
**Volver atrás**: el webhook viejo queda como versión anterior de la función (redeploy de la versión 16); las tablas
nuevas no reemplazan nada hasta que el código las usa.

---

### F4 · Web pública rápida (semanas 3–5, en paralelo con F2/F3)

| ID | Tarea | Quién | Tam. |
|---|---|---|---|
| F4.1 | **Sacar la pantalla "Comprobando acceso…" del navegador**: el Worker decide la espera por fecha (ya lo hace para "/") y lo extiende a todas las páginas públicas; el layout ya no esconde el cuerpo. | Codex `gpt-6.1-sol·medium` | M |
| F4.2 | **Páginas legales sin JS** (términos, privacidad, 404, cornudos sin contador): sin islas ni capa de datos. | Codex `gpt-6-luna·low` | S |
| F4.3 | **CSS en capas**: hoja pública mínima; panel y editor aparte; el editor solo al abrir "Editar la web". | Codex `gpt-6.1-sol·medium` | M |
| F4.4 | **Portada con contenido en el HTML**: el Worker inyecta catálogo + look publicado de la fecha (JSON en la página, caché 30–60 s, purga al publicar); `StoryLanding` hidrata desde ese JSON (sin el pedido de los 3 s). Se parte en `Hero` (estático), `Catalogo`, `Mapa` (diferido), `Carrito`, `Extras`. Cuenta regresiva aislada. | Codex `gpt-6.1-sol·high` (diseño) | L |
| F4.5 | Checkout, login, registro y mi cuenta: esqueleto en el HTML (alto reservado ya existe) y JS mínimo por página; prefetch del checkout al tocar "Comprar". | Codex `gpt-6.1-sol·medium` | M |
| F4.6 | Imágenes: portada de cada fecha en AVIF/WebP a 2 tamaños al subirla (Edge Function o transformación de Supabase Storage), `fetchpriority=high` en la principal. | Codex `gpt-6.1-sol·medium` | M |
| F4.7 | Analítica: `sendBeacon` cada 15–30 s y al salir (hoy cada 5 s). | Codex `gpt-6-luna·low` | S |
| F4.8 | **Presupuesto de peso en CI**: el script de F1.6 falla el PR si una página supera su presupuesto (§7). | Codex `gpt-6-luna·low` | S |

**Criterios** (Lighthouse móvil 4G simulado, mediana de 3): portada LCP < 2,5 s y entradas visibles < 2,5 s; CLS < 0,1;
JS de portada < 80 KB comprimido; páginas legales 0 KB de JS; CSS público < 12 KB comprimido; `e2e` + recorrido de capturas
(`TOUR=1`) sin diferencias no buscadas; vista previa de WhatsApp muestra la fecha correcta (prueba del Worker).
**Riesgos**: si el Worker falla, la página tiene que seguir funcionando como hoy (el Worker ya responde la página tal cual
ante cualquier error, `worker/index.ts:97-99`; se mantiene esa regla). Cambios visuales → flujo UX obligatorio de `AGENTS.md`.
**Volver atrás**: cada tarea es un PR propio; revertir el PR. F4.4 con interruptor `?ssr=0` mientras convive.

---

### F5 · Panel por consultas (semanas 4–6)

| ID | Tarea | Quién | Tam. |
|---|---|---|---|
| F5.1 | **Cliente de datos único** `src/lib/data/client.ts`: `rpc()`, `select()` con paginación, errores por código (F2.6), reintento y cancelación; reemplaza el `fetch` repetido en los 31 módulos (uno por PR, con sus pruebas). | Codex `gpt-6.1-sol·high` | L |
| F5.2 | **Consultas por pantalla** (hook propio o TanStack Query según D4) con caché en IndexedDB y suscripción a "versión de tabla" (F2.3). | Codex `gpt-6.1-sol·high` | L |
| F5.3 | **Resúmenes del servidor**: `owner_dashboard(event)` (ventas, recaudado, adentro, ritmo por hora, por pública), `sales_page(event, filtros, cursor)`, `buyers_page`, `bar_summary` ya existe. Inicio, Ventas, Compradores, Ranking, Analíticas pasan a estas RPC. | Codex `gpt-6.1-sol·high` + revisión Opus (permisos) | L |
| F5.4 | Migrar secciones de a una (orden por uso: Inicio → Ventas → Compradores → Entradas → Públicas → Barra → resto). Cada una deja de leer el store global. | Codex `gpt-6.1-sol·medium` por sección | L |
| F5.5 | Retirar el store de "toda la base" cuando nada lo use; puerta y barra siguen con su descarga propia (F7). | Codex `gpt-6.1-sol·medium` | M |
| F5.6 | `EditorWeb` y su CSS solo al entrar al editor. | Codex `gpt-6-luna·low` | S |

**Criterios** (con una copia de datos ×10 generada en la fiesta sandbox: ~5.000 órdenes, 8.000 entradas): panel del dueño
visible < 1,5 s en 4G; Inicio baja < 50 KB; ninguna pantalla baja más de 200 KB; `localStorage` del panel < 200 KB;
cambiar de sección < 300 ms; todas las e2e del panel verdes; sin pedidos periódicos con la pestaña oculta.
**Riesgos**: diferencias de números entre el cálculo viejo (navegador) y el nuevo (servidor). Mitigación: durante la
convivencia, en la fiesta sandbox se calculan los dos y una prueba compara.
**Volver atrás**: por sección, interruptor `panel_v2` en `settings` de la fecha; apagarlo vuelve al store viejo.

---

### F6 · Fechas, lugares y marcas como datos (semanas 5–7)

| ID | Tarea | Quién | Tam. |
|---|---|---|---|
| F6.1 | **Fecha por URL** en la web (`/fecha/27-11` sirve la página, no redirige; `/e/<slug>` para eventos con nombre) resuelta en el Worker; el navegador deja de adivinar (`src/config/supabase.ts:44-104` se simplifica). | Codex `gpt-6.1-sol·high` | M |
| F6.2 | Sacar valores fijos: `EVENT_ID` de `wrangler.jsonc`, `realEventId` de `src/config/supabase.ts:5`, IDs en `e2e/` → "fecha principal" = configuración de marca en la base. | Codex `gpt-6.1-sol·medium` | M |
| F6.3 | **Planos de lugar**: tabla `venues` + `venue_layouts` (sectores, mesas con posición y forma), editor simple en el panel (mover mesas, numerarlas, asignar entrada). Vinicius se carga como dato; se borran `ViniciusMap`/`ViniciusTables` y `isVinicius()`. **Hecho 09/12** con un desvío: el plano va en los ajustes de cada fecha (`settings.venue_plan`); las tablas de lugares pasan a F6.4, que lo copia al crear una fecha. | Codex `gpt-6.1-sol·high` (diseño) | L |
| F6.4 | Biblioteca de lugares y "crear fecha desde lugar": tipos de entrada, cupos y plano precargados. **Hecho 10/12**: tabla `venues` con la plantilla en JSON (entradas, tandas, topes por sector y plano), en Datos del evento y Nueva fecha. | Codex `gpt-6.1-sol·medium` | M |
| F6.5 | *(Solo si D8 = sí)* **Varias productoras**: `organizations`, miembros, RLS por organización, MP por productora en la bóveda. | Codex `gpt-6.1-sol·high` + especialista revisión + Opus | L×2 |

**Criterios**: crear una fecha nueva en un lugar nuevo con mesas sin tocar código (prueba e2e que lo hace de punta a punta);
dos fechas a la venta a la vez, cada una con su link y su vista previa; `grep -r "Vinicius\|Sucht\|d7138412" src worker` vacío.
**Riesgos**: el plano de Vinicius tiene que quedar idéntico (captura antes/después). **Volver atrás**: los componentes
viejos se borran en un PR aparte, después de una fiesta real con el plano nuevo.

---

### F7 · Puerta y barra a prueba de noche (semanas 6–7)

| ID | Tarea | Quién | Tam. |
|---|---|---|---|
| F7.1 | Cola sin señal en IndexedDB (hoy `localStorage`, tope ~5 MB y bloqueante). **Hecho 10/12**: `src/lib/door/durable.ts` (lista, ingresos y ventas; pasa lo viejo sola; si no abre, sigue en `localStorage`); al volver la señal sube todo seguido. | Codex `gpt-6.1-sol·medium` | M |
| F7.2 | **QR firmados** (Ed25519 con Web Crypto, sin librerías): la puerta valida firma y lista descargada sin red; la clave privada solo en la base. Compatible con QR viejos durante una fecha. **Hecho 10/12**: `MC2.<entrada>.<generación>.<firma>`; firma la función `qr-firmar` (la despierta la base) y `enviar-mails` antes de mandar; interruptor por fecha en Datos del evento (nuevos y viejos / solo nuevos / como antes). Desvío: la clave privada se guarda en la base pero firma una Edge Function (Postgres no trae Ed25519). | Codex `gpt-6.1-sol·high` + revisión Opus | L |
| F7.3 | Estado de cada dispositivo (ya existe `estado_dispositivos` en producción, F1.1): batería, señal, cola pendiente, última sincronización; tablero en el panel la noche. **Hecho 10/12**: cada reporte (cada minuto) lleva batería, carga y señal si el navegador las da (iPhone no) y la hora de la lista; la base guarda "todo subido" (último reporte sin pendientes). Panel → La noche → **Celulares**: lo grave primero (pendientes sin noticias o que no suben), los de otras noches aparte; Operación muestra el resumen. | Codex `gpt-6.1-sol·medium` | M |
| F7.4 | **Ensayo de carga** antes de cada fecha grande: script con Playwright que simula 300 compras en 10 min y 3 puertas escaneando 1.000 QR en la fiesta sandbox; reporte en `docs/metricas/`. **Hecho por el dueño (10/12)**: el ensayo ya se hizo; se saltea. | Codex `gpt-6.1-sol·medium` | M |

**Criterios**: 2 h en modo avión con 500 escaneos → al volver la señal, 0 pérdidas y 0 dobles ingresos (e2e
`staff-sin-senal` ampliada); escaneo < 300 ms en un celular de gama media; ensayo de carga sin errores y p95 de compra < 2 s.
**Volver atrás**: validación por firma detrás de interruptor por fecha; la validación actual sigue disponible.

---

### F8 · Diseño y código de interfaz (semanas 6–8, en paralelo)

Siguiendo el flujo UX/UI obligatorio de `AGENTS.md` (PRODUCT.md, DESIGN.md, skills `impeccable` y `frontend-design`, recorrido de capturas).

| ID | Tarea | Quién | Tam. |
|---|---|---|---|
| F8.1 | Un solo sistema de estilos: tokens en `global.css`, componentes en `src/components/ui/`; `panel.css` y `editorweb.css` se reducen a lo que no es utilidad. **Hecho 10/12**: lo que quedaba en `panel.css` es la piel propia del panel (tokens claro/oscuro, barra lateral, movimiento), no utilidades; `entradas.css` ya no baja con todo el panel sino al entrar a Precios y entradas o al editor: CSS del panel 30,4 → 28,0 KB comprimido. Se sumaron a DESIGN.md la lista de cosas prohibidas del dueño y el ciclo de pulido (datos extremos, saltos al cargar, celular, movimiento, detalles). shadcn/ui entra adaptado ([decisión 018](decisiones/018-shadcn.md)): primero el menú "⋯". | **Hecho (10/12)** · Claude | L |
| F8.2 | Partir componentes > 400 líneas (`EditorWeb`, `Transacciones`, `Entradas`, `Usuarios`, `Invitado`, `Publicas`) en pantalla + piezas + lógica pura probada. **Hecho 10/12**: 17 archivos partidos en piezas sin cambiar comportamiento; el más grande queda en 392 líneas; la lógica pura movida tiene pruebas propias (15). Los tamaños de las tablas de diagnóstico de arriba son los de antes. | **Hecho (10/12)** · Claude | L |
| F8.3 | **Capturas de referencia**: el recorrido `e2e/tour` guarda imágenes base y compara en CI (diferencia > 1 % = revisar). **Hecho 13/12**: `npm run capturas` compara 21 pantallas (web en celular, panel en celular y compu) contra imágenes base; solo Linux y a pedido (no está en `listo`, decisión 013: sin CI). | **Hecho (13/12)** · Claude | M |
| F8.4 | Auditoría `impeccable audit` + `web-design-guidelines` de web y panel, con lista de arreglos priorizada. **Hecho 13/12** (parte `web-design-guidelines`; detalle en HISTORIAL; `impeccable detect` también: 0 fallas tras documentar las tipografías en DESIGN.md). | **Hecho (13/12)** · Claude | M |

**Criterios**: ningún archivo de componente > 400 líneas; CSS total del panel < 30 KB comprimido; axe sin violaciones
serias; capturas de referencia en CI.

---

### F9 · Seguridad y cumplimiento (semana 8)

| ID | Tarea | Quién | Tam. |
|---|---|---|---|
| F9.1 | 2FA obligatorio para dueños; protección de contraseñas filtradas encendida (D9). **Hecho 13/12** en producción con "estricto" apagado hasta que los 2 dueños activen el código (detalle en HISTORIAL); contraseñas filtradas: la prendió el dueño (el aviso de Supabase sigue: puede pedir el plan Pro). | **Hecho (13/12)** · Claude | M |
| F9.2 | CSP sin `unsafe-inline` en scripts: los scripts del layout a archivos o con hash. **Hecho 13/12** (con hash calculado en el build; detalle en HISTORIAL). | **Hecho (13/12)** · Claude | M |
| F9.3 | Sesión: renovación cerca del vencimiento; evaluar cookie de sesión vía Worker para la web pública. **Hecho 13/12** (cookie: no por ahora; detalle en HISTORIAL). | **Hecho (13/12)** · Claude | M |
| F9.4 | Política de datos: qué se guarda, cuánto tiempo, quién lo ve (Ley 25.326 y registros de cobros). El link de arrepentimiento queda fuera del pie (D10 = no). **Hecho 13/12** ([decisión 019](decisiones/019-politica-datos.md); purgas de cuentas y compras con fecha). | **Hecho (13/12)** · Claude | S |
| F9.5 | Revisión independiente completa de permisos (Opus `high`) sobre el inventario de F2.5. | Claude `opus·high` | M |

**Criterios**: advisors de seguridad sin WARN evitables; e2e de 2FA; informe de revisión sin críticos ni altos abiertos.

---

### F10 · Mejora continua (desde la semana 9, permanente)

- **Cada PR**: build, unitarias, SQL, e2e, presupuesto de peso, capturas, chequeo de guías (`check-docs`) y guía actualizada si cambió una regla o una función, revisión del director (y Opus si toca plata o permisos).
- **Cada semana**: informe automático (función programada) a dueños: errores nuevos, advisors, tamaño de base, tiempos
  p95 de compra y de panel, rechazos de webhook, mails fallidos.
- **Antes de cada fecha** (T-7 días): ensayo de carga (F7.4), checklist de la noche (`docs/16-guia-noche.md`), congelamiento T-72 h.
- **Después de cada fecha** (T+2 días): reunión corta de "qué falló", con tareas nuevas en el estado.
- **Cada mes**: repetir la prueba de las guías con un agente nuevo (F0.11) y corregir lo que conteste mal; prueba de restauración de respaldo; revisar índices sin uso; actualizar dependencias (con OK).

---

## 6. Calendario sugerido

| Semana | Fases | Hito visible para el dueño |
|---|---|---|
| 1 (1–4/12) | **F0** | Guías nuevas aprobadas: cualquier IA entiende el proyecto sin planes viejos |
| 1–2 (5–14/12) | F1 | Producción = repo; pruebas y publicación automáticas; avisos de error |
| 2–3 (8–21/12) | F2 | Base liviana; tareas de fondo que no gastan |
| 3–4 (15–28/12) | F2 cierre · F3 · F4 inicio | Webhook confirmando en segundos; devoluciones ordenadas |
| 4–5 (22/12–4/1) | F4 · F5 inicio | Portada con entradas visibles en < 2,5 s en 4G |
| 6–7 (5–18/1) | F5 · F6 inicio | Panel rápido con miles de ventas |
| 7–8 (19/1–1/2) | F6 · F7 · F8 | Fechas y lugares nuevos sin programar; puerta a prueba de modo avión |
| 9 (2–8/2) | F8 cierre · F9 | Seguridad reforzada (2FA) |
| 10+ | F10 | Informe semanal y ensayos antes de cada fecha; guías revisadas cada mes |

Si hay una fiesta en el medio, esa semana se congela (solo arreglos) y el calendario corre una semana.

---

## 7. Métricas: antes y después

| Métrica | Antes (30/11) | Objetivo | Cómo se mide |
|---|---|---|---|
| JS portada (comprimido) | 125 KB | < 80 KB | script de F1.6 sobre `dist/` |
| JS páginas legales | 98 KB | 0 KB | idem |
| CSS público (comprimido) | 30 KB | < 12 KB | idem |
| CSS panel (comprimido) | 46 KB | < 30 KB | idem |
| Portada: primer pedido de datos | 3,06 s (escritorio) | 0 (datos en el HTML) | navegador, `performance` |
| Portada: LCP móvil 4G | por medir (F1.6) | < 2,5 s | Lighthouse ×3 |
| Portada: TTFB | 1,37 s | < 0,6 s (caché del Worker) | idem |
| CLS páginas públicas | por medir | < 0,1 | Lighthouse |
| Panel dueño: visible en 4G | por medir (A.8: 4,3 s en blanco) | < 1,5 s | script con datos ×10 |
| Panel: datos bajados al abrir | 13 tablas completas | < 50 KB (Inicio) | `remoteStore.bytesIn()` / red |
| `sync_markers` promedio / pico | 41,8 / 3.338 ms | < 5 / 50 ms | `pg_stat_statements` |
| Ejecuciones de fondo / día sin fiesta | ≈ 7.000 | < 500 con trabajo real | `cron.job_run_details` |
| Tamaño de base | 84 MB (42 de cron) | < 45 MB estable | `pg_database_size` |
| Confirmación de pago con tarjeta | 1–2 min (por conciliación) | < 10 s (webhook) | `webhook_events` |
| Rechazos de webhook | todos desde 19/11 | 0 | logs + `health_check` |
| Pruebas que corren en CI | 0 (CI no arranca) | 4 grupos en cada PR | GitHub |
| Guías: largo de AGENTS / ESTADO / DESIGN | 143 / 261 / 544 líneas | ≤ 100 / ≤ 120 / ≤ 250 | `scripts/check-docs.mjs` |
| Guías: menciones vencidas ("un solo evento", "Cloudflare Pages", "hasta el 20/11") | 6+ archivos vigentes | 0 fuera de `docs/historico/` | `grep` |
| Guías: preguntas que un agente nuevo contesta bien | sin medir | 12 de 12 | `claude -p` sonnet low (F0.11) |
| Diferencias repo ↔ producción | 7 migraciones + `public_home` + 2 sin registro | 0 | `db diff` semanal |
| Advisors WARN | rendimiento 3 · seguridad 157 | 0 · solo los documentados | `get_advisors` |
| Tiempo para crear una fecha en un lugar nuevo con mesas | requiere programar | < 30 min desde el panel | e2e F6 |

---

## 8. Delegación (Codex directo, sin Orca, según `AGENTS.md`)

> **Actualizado el 08/12/2026 ([decisión 016](decisiones/016-solo-claude.md)):** ya no se usa Codex. Donde la tabla dice
> Codex, lo hace Claude con un ayudante: `gpt-6-luna` → Haiku, `gpt-6.1-sol·medium` → Sonnet, `gpt-6.1-sol·high` → Opus.
> Cómo se delega: [docs/operacion/delegar.md](operacion/delegar.md).

Desde el 30/11 no se usa Orca ([decisión 004](decisiones/004-sin-orca.md)). Todo Codex se lanza con `codex exec` en modo
sandbox, en su propia copia de trabajo, con la tarea escrita con [la plantilla](ai/plantillas/spec-tarea.md); el director
verifica el diff y las pruebas antes de unir (guía de entonces: `docs/operacion/codex.md`; hoy [delegar.md](operacion/delegar.md)). Nunca `gpt-6-astra`.
Como mucho 2 Codex a la vez y sobre archivos distintos.

| Tipo | Tareas | Codex | Revisión independiente |
|---|---|---|---|
| Lo hace el director | **F0.1, F0.2, F0.3, F0.5, F0.7, F0.8, F0.9, F0.11** y el contenido de F0.4/F0.6 (las guías las escribe quien dirige; el dueño aprueba), F1.1 (investigación), F1.2, F1.4, F1.8, F1.9, F3.1, F8.4 (skills), F9.4, mantener `ESTADO.md`, verificar cada entrega | — | — |
| Simple | F0.6 (mover y enlazar), F0.10, F1.5, F1.6, F2.4, F4.2, F4.7, F4.8, F5.6, F8.3 | `gpt-6-luna` · `low` | `sonnet · low` si toca más de lo pedido |
| Mediana | F0.4 (dividir DESIGN.md), F1.3, F2.6, F2.8, F3.5, F4.1, F4.3, F4.5, F4.6, F5.4 (por sección), F5.5, F6.2, F6.4, F7.1, F7.3, F7.4, F8.1, F8.2, F9.2 | `gpt-6.1-sol` · `medium` | `sonnet · medium` |
| Compleja | F2.2, F2.7, F4.4, F5.1, F5.2, F6.1, F6.3 | `gpt-6.1-sol` · `high` | `opus · high` |
| Crítica (plata, permisos, SQL de producción) | F1.1 (traer migraciones), F1.7, F2.1, F2.3, F2.5, F3.2, F3.3, F3.4, F5.3, F6.5, F7.2, F9.1, F9.3 | `gpt-6.1-sol` · `high` (`xhigh` solo con evidencia) | **obligatoria** `opus · high` (`claude -p … --tools Read,Grep,Glob`) |
| Revisión global | F9.5 | — | `opus · high` |

Paralelos posibles (archivos que no se pisan): F2 (SQL) ∥ F4 (web); F5 (panel) ∥ F8.2 en componentes de staff; F6.3 ∥ F7.
Nunca dos workers sobre `StoryLanding.tsx`, `global.css` o `ui.tsx` a la vez (Codex suele estar editándolos en el
checkout principal: confirmar antes de lanzar).

---

## 9. Decisiones que necesita tomar el dueño

**Respuestas del dueño (30/11/2026):** D1–D2 y D6–D7 pendientes (necesitan al dueño o webs externas; se saltean y se juntan
al final). D3 Sentry: **sí**. D5 limpieza de registros técnicos: **sí** ("borrá lo que quieras"). D9 2FA: **sí**.
D10 link de arrepentimiento en el pie: **no**. D13 permisos: **todo permitido** ([decisión 001](decisiones/001-autorizacion.md)).
D14 `.codex/` y `.agents/` al repo: **sí**. Además: **sin Orca** y **las guías primero**. Fichas en [docs/decisiones/](decisiones/README.md).

| # | Decisión | Opciones | Recomendación | Bloquea |
|---|---|---|---|---|
| D1 | Arreglar la facturación de GitHub Actions | a) arreglar en Settings → Billing · b) correr las pruebas en otra máquina | **a** (gratis en repos privados hasta 2.000 min/mes; se usan ~300) | F1.3 y todo lo demás |
| D2 | Revisar Cloudflare Workers Builds y la regla de caché de "/" | pasarme el error del log o darme acceso de lectura | cualquiera de las dos | F1.4, F4 |
| D3 | Sentry para avisos de error | a) plan gratis de Sentry · b) solo alarmas propias por push/mail | **a + b** | F1.5 |
| D4 | Biblioteca para el panel | a) TanStack Query (estándar, ~13 KB) · b) hook propio de ~150 líneas | **b** para empezar (regla "sin bibliotecas nuevas"); pasar a **a** si el propio pasa de 300 líneas | F5.2 |
| D5 | Permitir borrar **registros técnicos** viejos (historial de tareas > 7 días, conciliaciones > 30 días, analítica detallada > 90 días, que queda resumida por día) | sí / no / otros plazos | **sí**: no son ventas, pagos ni personas | F2.1 |
| D6 | Webhook de Mercado Pago | volver a copiar la clave en Supabase y "Simular notificación" | hacerlo ya (5 min) | F3 |
| D7 | Plata pendiente: 15 compras de Sucht sin devolver ($470.000) y MC-57814 (cobrar o anular) | devolver todo / ofrecer pasar a otra fecha / caso por caso | definir antes de F3.5 | F3.5 |
| D8 | ¿Mala Costumbre va a vender para **otras productoras**? | sí / no por ahora | **no por ahora**: se deja preparado (F6) sin el costo de F6.5 | F6.5 |
| D9 | 2FA obligatorio para dueños | sí / no | **sí** (son quienes ven y mueven la plata) | F9.1 |
| D10 | Volver a poner el link "Botón de arrepentimiento" en el pie (la norma lo pide visible) | sí / no | **sí** | F9.4 |
| D11 | Plan pago de Supabase (Pro, ~25 USD/mes) | ahora / cuando haya ventas grandes | **cuando una fecha supere ~2.000 entradas**: da respaldos diarios propios, más tráfico y ramas de prueba | F2.8, O6 |
| D13 | **Regla de autorización** (contradicción G3): ¿sigue valiendo el "te autorizo a todo" del 26/10 o vuelve la regla de `AGENTS.md` (pedir OK antes de push/merge/deploy/migraciones)? | a) autorización general con registro · b) OK por cada cambio · c) general para web, OK para base y pagos | **c**: lo visual sale solo; lo que toca plata o datos espera tu OK | F0.2 |
| D14 | ¿Versionar en el repo las guías de Codex (`.codex/`, `.agents/`)? | sí / no | **sí**, salvo que tengan datos personales (se revisan antes) | F0.9 |
| D15 | Aprobar las guías nuevas (`AGENTS.md`, `PRODUCT.md`, `DESIGN.md`) | leerlas en un PR y decir "va" o pedir cambios | revisarlas antes de que empiece F1 | F0 → F1 |
| D12 | Pendiente ya anotado: borrar una fecha terminada con ventas | proponer el diseño | se trata aparte (`CLAUDE.md`, recordatorios) | — |

---

## 10. Riesgos generales

| Riesgo | Probabilidad | Impacto | Mitigación |
|---|---|---|---|
| Publicar algo roto cerca de una fiesta | media | alto | congelamiento T-72 h; CI obligatorio; interruptores por fecha |
| Diferencias de números entre panel viejo y nuevo | media | alto (confianza) | comparación automática en la fiesta sandbox durante F5 |
| Codex y otra sesión editando lo mismo | media | medio | un worktree por tarea; director confirma archivos antes de lanzar |
| Cambios en pagos | baja | muy alto | solo con venta pausada, revisión Opus, versión anterior lista para volver |
| Plan gratis de Supabase se queda corto en una noche grande | baja hoy | alto | F2 baja el consumo; D11 si se pasa de ~2.000 entradas |
| Pérdida de la base | muy baja | muy alto | F2.8 respaldo fuera + prueba de restauración mensual |
| El plan se queda a mitad | media | medio | cada fase deja el sistema mejor que antes y funciona sola |

**Regla general para volver atrás**: cada tarea es un PR (revertible); cada migración tiene anotada en `ESTADO.md` la
versión anterior de lo que cambia; cada comportamiento nuevo grande tiene un interruptor por fecha en `settings`.

---

## 11. Anexo · Qué se conserva (no se toca porque está bien)

- RLS en todas las tablas y la regla "la base es la autoridad" (`store.ts:129`, migraciones `rls_rapido*`).
- Pruebas SQL (`supabase/tests/`, 83 archivos), unitarias (313) y e2e con Supabase simulado (229).
- Modo sin señal de puerta y barra (`src/lib/door/offline.ts`) y la gracia de sesión de 48 h.
- Vocabulario único de estados (`src/lib/domain/status.ts`) y reglas de `DESIGN.md`.
- Caché de un año de `/_astro/*` y fuentes propias (`public/_headers:10-15`).
- El Worker que nunca puede dejar la web caída (`worker/index.ts:97-99`).
- Lógica pura separada de la interfaz (`src/lib/domain/`, 45 archivos con pruebas).
