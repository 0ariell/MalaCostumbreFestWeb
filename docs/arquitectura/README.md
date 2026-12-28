# Arquitectura (cómo está armado hoy)

Foto al 30/11/2026. Lo que cambia y por qué está en el [plan de escalado](../plan-escalado.md) (§4, arquitectura objetivo);
cómo se reparte la información entre fiestas, en [varias-fiestas.md](varias-fiestas.md).

```
 Navegador ──────────────────────────────────────────────────────────────────────────────
  Web pública  /, /fecha/dd-mm, /checkout, /mi-cuenta…   Astro estático + islas React (client:only)
  Panel        /panel/*                                  una app React, secciones a demanda (lazy)
  Staff        /staff/puerta, /escaner, /barra           apps instalables, funcionan sin señal
        │  pedidos REST/RPC directo a Supabase (sin servidor propio) + canal en vivo (Realtime)
        ▼
 Cloudflare Workers ─────────────────────────────────────────────────────────────────────
  Archivos estáticos de dist/ (/_astro/* con caché de un año)
  worker/index.ts: portada y links de fecha con sus datos y su vista previa, páginas con control de acceso y /salud;
  worker/cache.ts: una consulta (`public_boot`) con memoria de 10 s (30 s mientras renueva, 60 s si la base falla).
  Si algo falla, sirve la página igual
        │
        ▼
 Supabase (proyecto tdjcdjnonufvieicazxz) ───────────────────────────────────────────────
  Postgres: 54 tablas con RLS; lógica de negocio en funciones (RPC, ~300) en public y private
  Tareas programadas (pg_cron): liberar-reservas, enviar-mails, recordatorios-evento, enviar-avisos (cada minuto),
                                conciliar-auto (1 min la noche, 2–10 min, 6 h sin movimiento), respaldo-diario (9 h UTC)
  Edge Functions (Deno): crear-pago, mp-webhook, conciliar-mp, conciliar-auto, devolver-pago, mp-reporte,
                         enviar-mails, send-auth-email, recibir-mail, enviar-avisos, borrar-cuenta, entorno-prueba
  Realtime: canal privado "cambios:<fiesta>" avisa qué tabla cambió (nunca los datos)
  Storage: carpetas públicas portadas/ y web/ (suben solo dueños)
        │
        ▼
 Servicios: Mercado Pago (Checkout Pro, webhook firmado, reportes) · Resend (mails) · Web Push (avisos a dueños)
```

## Piezas clave del código
| Pieza | Dónde | Qué hace |
|---|---|---|
| Configuración de fecha y proyecto | `src/config/supabase.ts` | URL y clave pública; qué fecha usa la pestaña (link, sesión, lista guardada); encabezado `x-mc-evento` para el equipo |
| Sesión | `src/lib/data/auth.ts` | Login, renovación sola 5 min antes de vencer y de a una pestaña por vez (F9.3), roles verificados (caché local, gracia de 48 h sin red para staff) |
| Datos del panel | `src/lib/data/supabase/store.ts` | Baja las tablas según el rol, guarda copia en el celular y trae solo lo que cambió (`sync_markers` + tiempo real) |
| Datos de la web | `store.ts` (alcance público) + `public_home`, `catalog`, `my_bootstrap` | Catálogo en un pedido; con sesión, "todo lo mío" en un pedido |
| Consultas | `src/lib/data/query.ts` | `useQuery`: cada pantalla pide lo suyo, con caché y refresco por tablas (F5.2) |
| Datos básicos de la fecha | `src/lib/data/refs.ts` | `useRefs`: fecha, ajustes, tipos, tandas, públicas, roles, carta y equipo; compartido por las secciones que ya no leen "toda la base" (F5.4) |
| Cliente de datos | `src/lib/data/client.ts` | Única puerta a Supabase: sesión, tiempo, errores con código, paginación (F5.1) |
| Acciones | `src/lib/data/supabase/*.ts` | Una función por acción que llama a su RPC por el cliente de datos |
| Reglas puras | `src/lib/domain/` | Tandas, permisos, estados, QR, reportes (con pruebas) |
| Sin señal | `src/lib/door/` | Lista bajada al celular, cola de escaneos y cobros en IndexedDB (`durable.ts`, F7.1; si no abre, `localStorage`), sincronización cada 20 s y al volver la señal |
| Tiempo real | `src/lib/realtime/` | Un canal por pestaña; avisa qué tabla cambió |
| Plata de una compra | `public.refunds`, `order_money` (base) | Cada devolución o contracargo queda en `refunds` (lo anota un disparador al pasar a reembolsada, con quién, cómo y el número de MP); `order_money` da cobrado, devuelto y neto |
| Errores | `src/lib/monitoring.tsx`, `src/lib/errorLog.ts` | Guarda errores en el navegador; manda a Sentry si hay DSN |

## Seguridad
- RLS en todas las tablas; las escrituras importantes solo por funciones del servidor que validan rol y fecha.
- Claves de QR en `ticket_secrets`, nunca en el navegador salvo las de su dueño. Un QR solo pasa en su fiesta.
- QR firmados (F7.2): `MC2.<entrada>.<generación>.<firma Ed25519>`. Firma el servidor (`qr-firmar` y `enviar-mails`,
  con `_shared/qrsign.ts`; clave privada en `private.qr_signing`, solo `service_role`); la puerta comprueba sin señal
  con la clave pública (`door_qr_config`) y la generación de su lista (`door_list_v5`; las anteriores están cerradas desde el 25/12; un celular sin Ed25519 compara
  la huella de la firma, `qr_check`). La barra verifica igual que la puerta (`verify_qr` → `qr_verify`). Cada fecha elige: como antes,
  nuevos y viejos (por omisión) o solo nuevos (la lista ya no trae la clave del QR de siempre).
- Sesión en `localStorage`, no en cookie (evaluado en F9.3, 13/12): una cookie que el código no pueda leer obligaría
  a pasar cada pedido a la base, las funciones y el canal en vivo por el Worker (más demora y más usos del plan
  gratis en la noche) y le sacaría a puerta y barra la sesión guardada que usan sin señal. El riesgo que cubriría
  (un script metido que lea la sesión) ya lo corta la CSP de F9.2. Se vuelve a mirar si algún día hay un Worker
  delante de los datos o aparece un hallazgo de scripts metidos.
- **Código anunciado:** al terminar el build, `scripts/preload.mjs` deja en cada página la lista de su código, que se baja en un solo
  salto después de los estilos. Si se cambia el nombre de `StoryLanding` o `AccountLink`, el build frena y avisa.
- **Pantalla de espera:** si ninguna fecha está en espera, el Worker entrega `/checkout`, `/premios`, `/beneficio` y `/cornudos` sin el control;
  si alguna lo está o no se sabe, lo hace el navegador como siempre (`BaseLayout.astro`). Al activarla, tarda hasta 1 minuto en verse en todas.
- Cabeceras de seguridad y CSP en `public/_headers`. Scripts sin `'unsafe-inline'` (F9.2): al terminar el build,
  `scripts/csp.mjs` pone en `dist/_headers` la huella sha256 de cada script dentro de las páginas (los de Astro y los
  `is:inline`), así que un script nuevo en una página no necesita nada a mano. Lo que no se puede: manejadores en el
  HTML (`onclick="…"`) ni links `javascript:`; el build frena si aparece uno. Prueba: `e2e/csp.spec.ts`.
  Las Edge Functions validan su propio acceso (`verify_jwt = false`).

## Pruebas
- `npm test` (Vitest, reglas puras y datos), `npm run e2e` (Playwright contra Supabase simulado, `e2e/mock.ts`),
  `npm run test:db` / `scripts/test-db-local.ps1` (todas las migraciones + `supabase/tests/` en un Postgres descartable).
- Sin CI en GitHub (decisión 013): `npm run listo` antes de unir y Cloudflare corre pruebas y guías antes de publicar.
