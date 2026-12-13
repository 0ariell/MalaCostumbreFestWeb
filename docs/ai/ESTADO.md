# Estado del trabajo

Actualizado: 2026-12-13 · lo mantiene el director (Claude). Plantilla fija, máximo 120 líneas.
Lo terminado va a [HISTORIAL.md](HISTORIAL.md); los cambios en producción, a [produccion.md](produccion.md);
las decisiones del dueño, a [docs/decisiones/](../decisiones/README.md).

## Misión vigente: plan de escalado y reconstrucción
Hoja de ruta: [docs/plan-escalado.md](../plan-escalado.md) (fases F0 a F10). Pedido del dueño (30/11/2026): "empezá a
desarrollar"; tiene todo permitido. Se sigue el plan en orden: si algo depende del dueño, se para y se le avisa
(regla en `CLAUDE.md`, 02/12). F0 hecha (PR #224, 30/11): guías, decisiones 001–012, `check:docs`.

### Fases en marcha: F8 · Diseño y código de interfaz (F7 terminada) (antes: F1 a F6; lo de F1 que depende del dueño, en Bloqueos)
- [x] F1.1 Repo = producción: sumadas `20261026175708_rrpp_arreglos` (PR #154) y `20261116213942`/`214145` de
  privacidad de públicas (PR #171), idénticas a lo aplicado (md5); registradas las dos del 24/11. Pruebas de base 232/232.
  PR #154 y #171: lo suyo ya está en `main`; quedan abiertos en GitHub (el dueño los deja así por ahora, 09/12).
- [x] F1.2 Edge Functions: `mp-webhook` idéntica por contenido; las demás publicadas minutos antes de su último cambio
  en el repo (mismo PR). Sin señales de código distinto. Falta: publicar desde CI con el commit (F1.3).
- [x] F1.7 Alarmas de negocio en producción (cada 10 min, aviso al celular de los dueños) y en Inicio del panel (`owner_health`).
- [x] F1.6 Mediciones de partida: `npm run medir` → [docs/metricas/2026-12-base.md](../metricas/2026-12-base.md). Portada LCP 3,21 s
  (objetivo 2,5), CLS de Mi cuenta 0,129, Términos baja 98 KB de JS. Falta el panel con datos (sesión de dueño).
- [x] F2.5 Inventario `docs/api.md` (01/12) y parte 2 (08/12): 17 funciones sin uso y sin llamadas en 7 días
  cerradas en producción (revisión Opus sin bloqueantes); `catalog_batches` sigue abierta (la usa el catálogo público).
- [x] F2.4 Advisors de rendimiento: 0 WARN; F2.5 parcial (`search_path` en 4 funciones); F4.7 analítica cada 20 s; F2.3 medida.
- [x] F2.1 Retención de registros técnicos en producción (cron 7 días, conciliación 30/90 días) y F2.1b (02/12):
  resumen diario de la analítica (`page_stats`) y borrado del detalle de más de 90 días ya resumido.
- [x] F1.3/F1.9 Sin GitHub Actions (decisión 013): `npm run verificar` antes de unir; Cloudflare corre pruebas y guías
  antes de publicar.
- [x] Pruebas de pantalla: reloj fijo en el 15/11/2026 (`TEST_NOW`) y 5 pruebas viejas al día: de 26 en rojo a **1**.
  `anuncio` resuelta (05/12, [decisión 015](../decisiones/015-boton-comprar-por-fecha.md)): el botón queda debajo del
  logo y el dueño elige "Arriba del logo" por fecha cuando hace anuncios; la prueba verifica esa opción.
  Intermitentes: `editor-web` "edición directa…", `dashboard-ui` "movimiento reducido", `rrpp-navegador` "cambiar modo…", `cuenta` "QR ampliado…" (1–2 de 6, desde antes de F9).
- [x] F4.2 (01/12) Términos, Privacidad y 404 sin React: JS 98 → 16 KB. F4.3 (03/12) Estilos en capas: CSS público 30 → 20 KB comprimido (meta < 12: el resto es base y componentes
  compartidos; se puede seguir recortando). 93 capturas idénticas antes/después.
- [x] F4.4 (04/12) La portada trae sus datos en la página (Worker; vale solo si es de la fecha pedida y reciente: en
  producción abre sin pedidos a la base). Mapa y pantalla de espera diferidos (JS 390 → 381 KB); sin redibujar cada
  segundo. La meta < 80 KB comprimido no se alcanza con React (solo React pesa ~65 KB): cambiarlo sería una biblioteca
  nueva → **decisión del dueño**. Purga del caché al publicar: necesita un permiso de Cloudflare (dueño); hoy vence en 30 s.
  Capturas de compu del recorrido (`portada-d`, `web-anton-d`) fallan esperando fuentes también en `main`.
- [x] F4.5 (04/12) Mi cuenta sin salto sin sesión (CLS 0,129 por el esqueleto más alto que "Ingresá") y checkout
  adelantado al elegir entradas. Login y registro ya daban 0; checkout 0,009.
- [x] (05/12) Borrar una fecha terminada con ventas ([decisión 017](../decisiones/017-borrar-fecha-con-ventas.md)), en
  producción; React se queda ([decisión 014](../decisiones/014-react-se-queda.md)). Sucht borrada el 09/12 (pedido del
  dueño: ignorar la plata); Vinicius queda como fecha pasada.
- [x] F4.6 (05/12) Logo de portada en AVIF/WebP a 3 anchos; carga y portada piden el mismo archivo: 221 KB (dos
  tamaños) → uno solo de 39–72 KB. Las portadas que sube el dueño ya se pasan a WebP al subirlas (hoy no es la imagen
  principal: solo la vista previa del video); los 2 tamaños para esas se hacen cuando alguna fecha la muestre grande.
- [x] F4.8 (05/12) Presupuesto de peso: `npm run peso` (sobre el build local) falla si una página pasa su techo de JS o
  CSS comprimido (`scripts/medir.mjs`, BUDGETS); paso agregado en CI (correrá cuando GitHub Actions arranque).
- [x] F2.6 parte 1 (02/12): convención de códigos (`docs/errores.md`), compra `MC101` y puerta `42501`; la web decide por
  código. Parte 2 (03/12): barra (`MC301`, `42501`). Parte 3 (05/12): caja y editor web `42501`, último dueño `MC401`;
  ningún "sin permiso" sin código y la web ya no decide por texto. El resto, cuando una pantalla lo necesite.
- [x] F3.1 (09/12) Webhook: el dueño volvió a cargar `MP_WEBHOOK_SECRET`; "Simular notificación" dio 200 con firma válida.
- [x] F3.2 (05/12) Avisos de MP guardados primero (`private.webhook_events`): repetido no hace nada, error se reintenta,
  firma inválida queda anotada con el motivo (sin el cuerpo). Prueba de la función con Deno simulado (`mpWebhook.test.ts`).
- [x] F3.3 (05/12) Devoluciones propias (`refunds`, se llena sola, con quién y el número de MP) y `order_money`
  (cobrado, devuelto, neto, pendiente) en producción. Falta mostrarlo en el detalle de una compra (panel, F5).
- [x] F3.4 (05/12) Conciliación como red: 1 min la noche, 2 min si alguien espera o el webhook falla, 10 min si no,
  6 h sin movimiento; historial solo con novedades (latido en `recon_heartbeat`); alarma "webhook perdido" si recupera
  un pago. F3.5 (tablero de Sucht) se saltea por pedido del dueño.
- [x] F5.1 (05/12) Cliente de datos único `src/lib/data/client.ts` (detalle en HISTORIAL).
- [x] F5.2–F5.4 (05–06/12) Consultas por pantalla (`useQuery`), resúmenes del servidor y **todas las secciones del
  panel sin "toda la base"** (detalle en HISTORIAL). Funciones nuevas en producción: `sales_page`, `buyers_page`,
  `batch_collected`, `bar_stats` (verificadas contra cuentas a mano).
- [x] F5.5 (08/12) El panel ya no baja "toda la base": la barra lateral usa los datos básicos (el invitado, solo la
  fecha), "quién cambió esto" pide la última fila del historial y el store solo carga si una pantalla lo usa (web
  pública, puerta, barra). Prueba `panel-sin-base-entera`. F5.6 (08/12): los estilos del editor web (38 KB) bajan solo
  al entrar al editor (antes, con cualquier página del panel); el código ya se cargaba aparte.
- [x] F6.1 (08/12) Fecha por link: `/fecha/27-11` y `/e/<nombre>` los sirve el Worker sin redirigir, con la fecha ya
  resuelta en la página; una fecha terminada lleva a la portada. `public_home` acepta el nombre (en producción).
  Probar en la web publicada: `/fecha/<día>` y `/e/<nombre>` de la próxima fecha a la venta.
- [x] F6.2 (09/12) Sin fecha fija en el código: `principal_event()` en la base (próxima a la venta en la web; si no,
  la última pública; nunca prueba, oculta ni borrada). La web la recuerda; Fechas ya no frena borrar Sucht por ser
  "principal"; mails y prueba sin id fijo; carrito por fecha. Queda (F6.3): `EVENT_CONTENT` (edad) y mapas `legacy_*`.
- [x] F6.3 (09/12) Plano del lugar como dato de cada fecha (`settings.venue_plan`: imagen + mesas con número, lugar,
  tamaño, forma y entrada). Editor en Datos del evento (agregar, arrastrar o flechas, sumar las que faltan, avisos);
  la web dibuja el plano con mesas vivas (`PlanMap`). Se borraron el mapa de Sucht y el de Vinicius en código.
  Desvío del plan: la tabla `venues` (biblioteca) se hace en F6.4, que copia el plano al crear una fecha.
  En producción (2 migraciones), revisión en 3 rondas. Queda chico: `EVENT_CONTENT` (edad de Sucht en el registro).
- [x] F7.1 (10/12) Cola sin señal en IndexedDB (revertir la web solo sin nada por subir). F7.2 (10/12) QR firmados `MC2` (Ed25519), interruptor por fecha. F7.3 (10/12) tablero **Celulares** (La noche). F7.4: lo hizo el dueño. F6.4 (10/12) lugares guardados; F6.5 no va. Ver HISTORIAL.
- [x] F2.8 (02/12) Respaldo por fecha (antes se pisaban: solo había de Vinicius) y copia diaria fuera de la base
  (almacenamiento privado `respaldos`, 30 días, alarma si se atrasa). Falta: prueba de restauración mensual (necesita
  bajar un archivo con permiso de servicio: la hace el dueño o una sesión con esa clave).
- [x] 09/12 Las 8 láminas de agentes al 100 % (decisión 016, solo Claude): `npm run listo` en verde con los 3 revisores en OK; trabas automáticas, `npm run listo`,
  revisión en paralelo, modelos según dificultad, `eval:guias` y resumen semanal. Desde el 09/12 `listo` corre solo las pantallas de las zonas tocadas; `--completo` antes de cada fiesta y cada semana.
- [x] F9.1 (13/12) 2FA de dueños, en producción con "estricto" apagado (detalle en HISTORIAL). Falta del dueño: que
  los 2 dueños lo activen en el panel; después se prende "estricto" (`private.mfa_policy`).
- [x] F9.2 (13/12) CSP sin `unsafe-inline` en scripts: huellas calculadas en el build (`scripts/csp.mjs`), prueba
  `e2e/csp.spec.ts` y sitio real sin bloqueos propios (detalle en HISTORIAL).
- [x] F9.3 (13/12) Sesión: se renueva sola antes de vencer y de a una pestaña por vez; cookie vía Worker evaluada: no
  por ahora (`docs/arquitectura`). Detalle en HISTORIAL.
- [x] F9.4 (13/12) Política de datos aprobada ([decisión 019](../decisiones/019-politica-datos.md)): mails recibidos 1 año
  (purga diaria, en producción) y `/privacidad` con plazos. Detalle en HISTORIAL.
## Fechas y congelamiento
| Fiesta | Fecha de la noche | Estado | Sin publicar desde |
|---|---|---|---|
| Sucht Castelar | vie 20/11/2026 | Cancelada y borrada (09/12) | — |
| Vinicius | vie 27/11/2026 (sáb 28 01:15) | Terminada | — |
| Próxima | sin cargar | — | 72 h antes |

## Copias de trabajo y ramas activas
- `D:/MalaCostumbre/wt-f1` (rama `0ariell/f1-control`): fase F1.
- Sesión en la nube: publica directo en `main` (sin permiso de API de GitHub para abrir PR).

## Herramientas
- **Pruebas de base en Windows:** PostgreSQL 18 portátil en `%LOCALAPPDATA%\mc-tools\pg\pgsql\bin`;
  `powershell -File scripts/test-db-local.ps1 -Repo <carpeta>` (no capturar la salida de `scripts/test-db.ps1`: se cuelga).
- **Ayudantes de Claude:** subagentes o `claude -p` según la tabla de modelos ([docs/operacion/delegar.md](../operacion/delegar.md)).
- **Antes de unir:** `npm run listo` (cadena completa) · `npm run revisar` (3 revisores en paralelo) · `npm run eval:guias`.
- **Supabase:** conector con lectura y escritura; proyecto `tdjcdjnonufvieicazxz`.

## Bloqueos (necesitan al dueño o una web externa)
- **RRPP:** decisiones de negocio pendientes de la misión 6 (ver HISTORIAL).
- **2FA (F9.1):** los 2 dueños tienen que activar el código en el panel; recién ahí se prende "estricto".
- **Con fecha (decisión 019):** construir la purga de cuentas sin uso antes de 10/2029 y la de compras antes de 10/2036.

## Próximo paso
F1 terminada salvo lo que depende del dueño (Bloqueos). F2.6 sigue de a una función. F5 y F6 terminadas (F6.5 no va:
D8 = no por ahora). F7 terminada (F7.4 la hizo el dueño). F8.1 a F8.3 hechas (panel 28 KB de CSS; ningún componente pasa de 400 líneas; `npm run capturas` compara 21 pantallas); F8.4 hecha (auditoría de la guía de interfaz); F8 terminada.
F9.1 a F9.4 hechas; sigue **F9.5** (revisión independiente completa de permisos). F4.1 destrabada
(Cloudflare resuelto el 09/12: verificarlo al hacerla). F3 terminada salvo F3.5 (salteada); F4 según el plan.
