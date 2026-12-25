# Estado del trabajo

Actualizado: 2026-12-25 · lo mantiene el director (Claude). Plantilla fija, máximo 120 líneas.
Lo terminado va a [HISTORIAL.md](HISTORIAL.md); los cambios en producción, a [produccion.md](produccion.md);
las decisiones del dueño, a [docs/decisiones/](../decisiones/README.md).

## Misión vigente: después del plan (mejora continua)
El [plan de escalado](../plan-escalado.md) quedó **cerrado el 13/12/2026** ([decisión 020](../decisiones/020-plan-cerrado.md)):
lo hecho está en [HISTORIAL.md](HISTORIAL.md) y los números en [metricas/2026-12-cierre.md](../metricas/2026-12-cierre.md).
Desde ahora: la rutina de F10 y las tareas de abajo, en este orden. Algo fuera de esta lista se propone y se espera el OK
del dueño; si una tarea depende de él, se para y se le dice qué hacer (regla en `CLAUDE.md`).

### Cómo seguir (en orden)
- [ ] **F9.5** Revisión de permisos: hecha el 25/12, sin bloqueantes ([informe](revision-permisos-2026-12.md)). Falta que el dueño una el
  PR y aplicar `20261225200000_revision_permisos` en Supabase; avisarle
  antes, porque Supabase le pide confirmar y ese pedido vence en 1 minuto.
- [ ] **F4.1** Sacar "Comprobando acceso…" de las páginas públicas (el Worker decide la espera). Criterio: la web
  abre sin esa pantalla y las pruebas de la portada siguen en verde. Verificar Cloudflare al hacerla.
- [ ] **Peso de las páginas:** desde Sentry, Términos pasa su techo de JS (27 > 17 KB) y la medición cuenta 40 KB de CSS
  en login y Términos. Ajustar los techos de `scripts/medir.mjs` o recortar; `npm run peso` en verde.
- [ ] Medir el panel con datos reales (sesión de dueño): `node scripts/medir.mjs --storage <sesión>`.

### Rutina (F10)
- **Cada cambio:** `npm run listo` (revisión en paralelo si toca plata, permisos o base) y anotar producción.
- **Cada semana:** resumen automático a los dueños; `npm run listo -- --completo`.
- **Antes de cada fiesta:** ensayo, lista de la noche, congelamiento 72 h. **Después:** qué falló, tareas nuevas acá.
- **Cada mes:** `npm run eval:guias` (12/12), prueba de restauración del respaldo, índices sin uso, dependencias (con OK).
- Pruebas de pantalla intermitentes conocidas: `editor-web` "edición directa…", `dashboard-ui` "movimiento reducido",
  `rrpp-navegador` "cambiar modo…", `cuenta` "QR ampliado…" (1–2 de 6).

## Fechas y congelamiento
| Fiesta | Fecha de la noche | Estado | Sin publicar desde |
|---|---|---|---|
| Sucht Castelar | vie 20/11/2026 | Cancelada y borrada (09/12) | — |
| Vinicius | vie 27/11/2026 (sáb 28 01:15) | Terminada | — |
| Mala Costumbre X, Freak Party (General Rodríguez) | sáb 16/01/2027 22:00 | En venta (21/12); bus cargado el 22/12 (desde el 23/12 es un adicional, decisión 023); vaso + abanico cargado el 24/12 (10 u., stock compartido con el VIP que lo trae); el bus se vende hasta las 21:00 del 16/01; falta dirección exacta | mié 13/01 22:00 |

## Copias de trabajo y ramas activas
- Sesión en la nube: abre un PR y lo une el dueño (desde el 24/12).

## Herramientas
- **Pruebas de base en Windows:** PostgreSQL 18 portátil en `%LOCALAPPDATA%\mc-tools\pg\pgsql\bin`;
  `powershell -File scripts/test-db-local.ps1 -Repo <carpeta>` (no capturar la salida de `scripts/test-db.ps1`: se cuelga).
- **Ayudantes de Claude:** subagentes o `claude -p` según la tabla de modelos ([docs/operacion/delegar.md](../operacion/delegar.md)).
- **Antes de unir:** `npm run listo` (cadena completa) · `npm run revisar` (3 revisores en paralelo) · `npm run eval:guias`.
- **Supabase:** conector con lectura y escritura; proyecto `tdjcdjnonufvieicazxz`.

## En curso
- F9.5, arreglos de permisos: PR esperando al dueño. Lo último publicado: lugares guardados ([decisión 024](../decisiones/024-lugares-guardados.md), 24/12).

## Bloqueos (necesitan al dueño o una web externa)
- **Organizador:** decidir si ve la recaudación total de la fecha ([informe](revision-permisos-2026-12.md)); hoy la ve.
- **RRPP:** decisiones de negocio pendientes de la misión 6 (ver HISTORIAL).
- **2FA (F9.1):** los 2 dueños tienen que activar el código en el panel; recién ahí se prende "estricto".
- **Prueba de restauración del respaldo:** necesita una clave de servicio (la hace el dueño o una sesión con esa clave).
- **Con fecha (decisión 019):** construir la purga de cuentas sin uso antes de 10/2029 y la de compras antes de 10/2036.

## Próximo paso
Unir el PR de **F9.5**, aplicar su migración y anotarla en `produccion.md`. Después, F4.1 cuando el dueño diga.
