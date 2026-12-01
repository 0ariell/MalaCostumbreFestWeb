# Estado del trabajo

Actualizado: 2026-11-30 · lo mantiene el director (Claude). Plantilla fija, máximo 120 líneas.
Lo terminado va a [HISTORIAL.md](HISTORIAL.md); los cambios en producción, a [produccion.md](produccion.md);
las decisiones del dueño, a [docs/decisiones/](../decisiones/README.md).

## Misión vigente: plan de escalado y reconstrucción
Hoja de ruta: [docs/plan-escalado.md](../plan-escalado.md) (fases F0 a F10). Pedido del dueño (30/11/2026): "empezá a
desarrollar"; tiene todo permitido; lo que necesite de él o de webs externas se saltea y se junta al final.

### Fase actual: F0 · Guías nuevas
- [x] F0.1 Relevar reglas, decisiones y datos (tabla en el PR de F0).
- [x] F0.2 `AGENTS.md` nuevo (reglas, cómo se trabaja, definición de listo, sin Orca).
- [x] F0.3 `PRODUCT.md` nuevo; detalle en `docs/producto/funciones.md`.
- [x] F0.4 `DESIGN.md` nuevo; pantallas y decisiones en `docs/diseno/`.
- [x] F0.5 Este `ESTADO.md` con plantilla; producción y misiones viejas fuera.
- [x] F0.6 `docs/` ordenado (histórico, índice, glosario, arquitectura, datos, decisiones).
- [x] F0.7 Instructivos: publicar, volver atrás, incidentes, Codex.
- [x] F0.8 Plantillas para delegar.
- [x] F0.9 `.codex/` y `.agents/` en el repo.
- [x] F0.10 `scripts/check-docs.mjs` + `npm run check:docs`.
- [x] F0.11 Prueba de las guías con un agente nuevo: Codex `gpt-6-luna` solo lectura, 12/12 tras corregir 2 huecos.

### Siguiente: F1 · Control y alarmas (lo que no depende del dueño)
- F1.1 Traer a `main` la migración `20261026175708_rrpp_arreglos` (aplicada en producción, solo está en el PR #154) y
  comparar el esquema de producción con el de las migraciones.
- F1.2 Comparar las 12 Edge Functions publicadas con el repo.
- F1.6 Mediciones de partida. F1.7 Alarmas de negocio. F1.9 `check:docs` en CI.

## Fechas y congelamiento
| Fiesta | Fecha de la noche | Estado | Sin publicar desde |
|---|---|---|---|
| Sucht Castelar | vie 20/11/2026 | Cancelada (15 compras por devolver) | — |
| Vinicius | vie 27/11/2026 (sáb 28 01:15) | Terminada | — |
| Próxima | sin cargar | — | 72 h antes |

## Copias de trabajo y ramas activas
- `D:/MalaCostumbre/wt-guias` (rama `0ariell/guias-f0`): fase F0.
- PR #154 (`0ariell/rrpp`, abierto desde el 26/10): arreglos de públicas del navegador + archivo de la migración RRPP.
- Codex: ninguno corriendo.

## Herramientas
- **Pruebas de base en Windows:** PostgreSQL 18 portátil en `%LOCALAPPDATA%\mc-tools\pg\pgsql\bin`;
  `powershell -File scripts/test-db-local.ps1 -Repo <carpeta>` (no capturar la salida de `scripts/test-db.ps1`: se cuelga).
- **Codex:** `codex exec` con sandbox ([docs/operacion/codex.md](../operacion/codex.md)). CLI 0.163.0.
- **Supabase:** conector con lectura y escritura; proyecto `tdjcdjnonufvieicazxz`.

## Bloqueos (necesitan al dueño o una web externa)
- **GitHub Actions** no arranca (`startup_failure`): Settings → Billing. Sin eso, CI no corre (las pruebas se corren a mano).
- **Cloudflare Workers Builds** falla en `main` y en los PR, y "/" sale de la caché antes del Worker: revisar el log de
  Builds y Caching → Cache Rules del dominio.
- **Webhook de Mercado Pago** rechaza con `firma_no_coincide` desde el 19/11: volver a copiar `MP_WEBHOOK_SECRET` en
  Supabase y probar con "Simular notificación". Mientras, la conciliación confirma en 1–2 min.
- **Sentry:** crear el proyecto (plan gratis) y cargar el DSN (`PUBLIC_SENTRY_DSN` en Cloudflare y en las funciones).
- **`claude -p` sin sesión:** "OAuth session expired": el dueño tiene que volver a iniciar sesión en Claude por consola
  (`claude` en una terminal → `/login`). Mientras, las revisiones independientes las hace Codex o un subagente.
- **Plata:** 15 compras de Sucht sin devolver ($470.000) y MC-57814 confirmada sin transferencia (cobrar o anular).
- **RRPP:** decisiones de negocio pendientes de la misión 6 (ver HISTORIAL).

## Próximo paso
Unir el PR de F0 y seguir con F1.1 (migración RRPP a `main`, comparar esquema) y F2.1 (retención).
