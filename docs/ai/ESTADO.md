# Estado del trabajo

Actualizado: 2026-12-01 · lo mantiene el director (Claude). Plantilla fija, máximo 120 líneas.
Lo terminado va a [HISTORIAL.md](HISTORIAL.md); los cambios en producción, a [produccion.md](produccion.md);
las decisiones del dueño, a [docs/decisiones/](../decisiones/README.md).

## Misión vigente: plan de escalado y reconstrucción
Hoja de ruta: [docs/plan-escalado.md](../plan-escalado.md) (fases F0 a F10). Pedido del dueño (30/11/2026): "empezá a
desarrollar"; tiene todo permitido; lo que necesite de él o de webs externas se saltea y se junta al final.

### Hecho: F0 · Guías nuevas (PR #224, unido el 30/11)
Guías reescritas, `docs/` ordenado, decisiones 001–012, `check:docs`, prueba de guías 12/12 con Codex.

### Fase actual: F1 · Control y alarmas (lo que no depende del dueño)
- [x] F1.1 Repo = producción: sumadas `20261026175708_rrpp_arreglos` (PR #154) y `20261116213942`/`214145` de
  privacidad de públicas (PR #171), idénticas a lo aplicado (md5); registradas las dos del 24/11. Pruebas de base 232/232.
  PR #154: sus arreglos de pantalla se trajeron a `main` el 01/12 (con revisión independiente) → **cerrarlo** en GitHub.
  PR #171: chocan 13 archivos. Verificado 01/12: **cualquiera sin cuenta lee `sold`/`reserved`/`quota` de `batches`**
  por REST (política "tandas visibles" + permisos de columna). Arreglo = traer de #171 el cambio de `store.ts` (los que
  no son dueños leen `catalog_batches`) + `privacidad_publicas_2.sql` como migración, con `test:db` y revisión Opus.
  Tarea crítica (permisos): próxima en la lista. Después, cerrar #171.
- [x] F1.2 Edge Functions: `mp-webhook` idéntica por contenido; las demás publicadas minutos antes de su último cambio
  en el repo (mismo PR). Sin señales de código distinto. Falta: publicar desde CI con el commit (F1.3).
- [x] F1.7 Alarmas de negocio en producción (cada 10 min, aviso al celular de los dueños) y en Inicio del panel (`owner_health`).
- [x] F1.6 Mediciones de partida: `npm run medir` → [docs/metricas/2026-12-base.md](../metricas/2026-12-base.md). Portada LCP 3,21 s
  (objetivo 2,5), CLS de Mi cuenta 0,129, Términos baja 98 KB de JS. Falta el panel con datos (sesión de dueño).
- [x] F2.5 (parte 1) Inventario `docs/api.md`: 147 funciones llamables desde afuera, 14 sin sesión, 20 sin uso en el
  código (casi todas versiones viejas reemplazadas por `_v2`). Parte 2: mirar 7 días y cerrar las que nadie llame.
- [x] F2.4 Advisors de rendimiento: 0 WARN. F2.5 parcial: `search_path` fijo en 4 funciones. F4.7 analítica cada 20 s.
- [x] F2.3 medida: `sync_markers` suma ~28 ms para un dueño (ninguna de las 20 partes pasa de 2,6 ms). No es urgente con
  este volumen: se rehace junto con el panel por consultas (F5), cuando cambie el formato que usa `store.ts`.
- [x] F2.1 Retención de registros técnicos en producción (cron 7 días, conciliación 30/90 días). Falta F2.1b:
  resumen diario de la analítica antes de purgar `page_events`.
- [x] `.gitattributes`: los `.sql` siempre con saltos de línea Unix (las migraciones comparan texto exacto).
- [x] F1.9 `check:docs` en CI (el paso existe; CI sigue sin arrancar por la facturación).
- [x] F4.2 Términos, Privacidad y 404 sin React: JS 98 → 16 KB comprimido (01/12).
- [x] Pruebas de pantalla: reloj fijo en el 15/11/2026 (`TEST_NOW`) y 5 pruebas viejas al día: de 26 en rojo a **1**.
  La que queda es real: `anuncio` — en el celular "Comprar" está a 596 px (la vista previa de anuncios de Instagram
  muestra 360) porque el logo grande quedó entre la fecha y el precio. **Decisión del dueño** (diseño de la portada).
  Intermitentes: `editor-web` "edición directa…", `dashboard-ui` "movimiento reducido", `rrpp-navegador` "cambiar modo…".
- [ ] F4.6 El logo de portada nuevo pesa 135 KB (el anterior 20) y en la primera visita se bajan dos tamaños (620 y 840).
- [ ] F2.2 Medido 01/12: ~7.600 corridas/día de 12–38 ms (alarmas: 2 s cada 10 min). Bajo costo hoy; se hace con revisión.
- [ ] F3.5 No hace falta pantalla nueva: Sucht tiene 11 compras pagadas ($170.000) sin anotar como devueltas; el dueño
  las marca desde Ventas → compra → "Anular: ya devolví la plata" (o "Devolver por Mercado Pago" si no las devolvió).

## Fechas y congelamiento
| Fiesta | Fecha de la noche | Estado | Sin publicar desde |
|---|---|---|---|
| Sucht Castelar | vie 20/11/2026 | Cancelada (15 compras por devolver) | — |
| Vinicius | vie 27/11/2026 (sáb 28 01:15) | Terminada | — |
| Próxima | sin cargar | — | 72 h antes |

## Copias de trabajo y ramas activas
- `D:/MalaCostumbre/wt-f1` (rama `0ariell/f1-control`): fase F1.
- Sesión en la nube: publica directo en `main` (sin permiso de API de GitHub para abrir PR).
- PR #154 (ya traído a `main`, falta cerrarlo) y PR #171 (`fix/privacidad-publicas`, desde el 16/11): ver F1.1.
- Codex: ninguno corriendo.

## Herramientas
- **Pruebas de base en Windows:** PostgreSQL 18 portátil en `%LOCALAPPDATA%\mc-tools\pg\pgsql\bin`;
  `powershell -File scripts/test-db-local.ps1 -Repo <carpeta>` (no capturar la salida de `scripts/test-db.ps1`: se cuelga).
- **Codex:** `codex exec` con sandbox ([docs/operacion/codex.md](../operacion/codex.md)). CLI 0.163.0.
- **Supabase:** conector con lectura y escritura; proyecto `tdjcdjnonufvieicazxz`.

## Bloqueos (necesitan al dueño o una web externa)
- **GitHub Actions** no arranca (`startup_failure`): Settings → Billing. Sin eso, CI no corre (las pruebas se corren a mano).
- **Cloudflare:** `main` publica bien (verificado el 30/11), pero las vistas previas de **todos los PR** fallan (configuración
  de builds que no son de producción) y "/" sale de la caché antes del Worker: revisar Builds y Caching → Cache Rules.
- **Webhook de Mercado Pago** rechaza con `firma_no_coincide` desde el 19/11: volver a copiar `MP_WEBHOOK_SECRET` en
  Supabase y probar con "Simular notificación". Mientras, la conciliación confirma en 1–2 min.
- **Sentry:** crear el proyecto (plan gratis) y cargar el DSN (`PUBLIC_SENTRY_DSN` en Cloudflare y en las funciones).
- **`claude -p` sin sesión:** "OAuth session expired": el dueño tiene que volver a iniciar sesión en Claude por consola
  (`claude` en una terminal → `/login`). Mientras, las revisiones independientes las hace Codex o un subagente.
- **Plata:** Sucht: 11 compras pagadas ($170.000) sin anotar como devueltas (el dueño dijo que ya devolvió todo) y MC-57814 confirmada sin transferencia (cobrar o anular).
- **RRPP:** decisiones de negocio pendientes de la misión 6 (ver HISTORIAL).

## Próximo paso
Lo del dueño (Bloqueos y la portada del anuncio). Después: privacidad de tandas (PR #171, ver F1.1);
F2.5 parte 2 (cerrar las funciones sin uso, desde el 08/12).
