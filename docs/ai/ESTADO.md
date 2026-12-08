# Estado del trabajo

Actualizado: 2026-12-06 Â· lo mantiene el director (Claude). Plantilla fija, mÃ¡ximo 120 lÃ­neas.
Lo terminado va a [HISTORIAL.md](HISTORIAL.md); los cambios en producciÃ³n, a [produccion.md](produccion.md);
las decisiones del dueÃ±o, a [docs/decisiones/](../decisiones/README.md).

## MisiÃ³n vigente: plan de escalado y reconstrucciÃ³n
Hoja de ruta: [docs/plan-escalado.md](../plan-escalado.md) (fases F0 a F10). Pedido del dueÃ±o (30/11/2026): "empezÃ¡ a
desarrollar"; tiene todo permitido. Se sigue el plan en orden: si algo depende del dueÃ±o, se para y se le avisa
(regla en `CLAUDE.md`, 02/12).

### Hecho: F0 Â· GuÃ­as nuevas (PR #224, unido el 30/11)
GuÃ­as reescritas, `docs/` ordenado, decisiones 001â€“012, `check:docs`, prueba de guÃ­as 12/12 con Codex.

### Fase actual: F1 Â· Control y alarmas (lo que no depende del dueÃ±o)
- [x] F1.1 Repo = producciÃ³n: sumadas `20261026175708_rrpp_arreglos` (PR #154) y `20261116213942`/`214145` de
  privacidad de pÃºblicas (PR #171), idÃ©nticas a lo aplicado (md5); registradas las dos del 24/11. Pruebas de base 232/232.
  PR #154: sus arreglos de pantalla se trajeron a `main` el 01/12 (con revisiÃ³n independiente) â†’ **cerrarlo** en GitHub.
  PR #171: lo que faltaba (tandas privadas) se aplicÃ³ el 02/12 (`20261202120000_tandas_privadas`, web con
  `ticket_catalog`, revisiÃ³n Opus) â†’ **cerrar #154 y #171** en GitHub (lo hace el dueÃ±o o una sesiÃ³n con permiso).
- [x] F1.2 Edge Functions: `mp-webhook` idÃ©ntica por contenido; las demÃ¡s publicadas minutos antes de su Ãºltimo cambio
  en el repo (mismo PR). Sin seÃ±ales de cÃ³digo distinto. Falta: publicar desde CI con el commit (F1.3).
- [x] F1.7 Alarmas de negocio en producciÃ³n (cada 10 min, aviso al celular de los dueÃ±os) y en Inicio del panel (`owner_health`).
- [x] F1.6 Mediciones de partida: `npm run medir` â†’ [docs/metricas/2026-12-base.md](../metricas/2026-12-base.md). Portada LCP 3,21 s
  (objetivo 2,5), CLS de Mi cuenta 0,129, TÃ©rminos baja 98 KB de JS. Falta el panel con datos (sesiÃ³n de dueÃ±o).
- [x] F2.5 Inventario `docs/api.md` (01/12) y parte 2 (08/12): 17 funciones sin uso y sin llamadas en 7 dÃ­as
  cerradas en producciÃ³n (revisiÃ³n Opus sin bloqueantes); `catalog_batches` sigue abierta (la usa el catÃ¡logo pÃºblico).
- [x] F2.4 Advisors de rendimiento: 0 WARN. F2.5 parcial: `search_path` fijo en 4 funciones. F4.7 analÃ­tica cada 20 s.
- [x] F2.3 medida: `sync_markers` suma ~28 ms para un dueÃ±o (ninguna de las 20 partes pasa de 2,6 ms). No es urgente con
  este volumen: se rehace junto con el panel por consultas (F5), cuando cambie el formato que usa `store.ts`.
- [x] F2.1 RetenciÃ³n de registros tÃ©cnicos en producciÃ³n (cron 7 dÃ­as, conciliaciÃ³n 30/90 dÃ­as) y F2.1b (02/12):
  resumen diario de la analÃ­tica (`page_stats`) y borrado del detalle de mÃ¡s de 90 dÃ­as ya resumido.
- [x] `.gitattributes`: los `.sql` siempre con saltos de lÃ­nea Unix (las migraciones comparan texto exacto).
- [x] F1.3/F1.9 Sin GitHub Actions (decisiÃ³n 013): `npm run verificar` antes de unir; Cloudflare corre pruebas y guÃ­as
  antes de publicar.
- [x] F4.2 TÃ©rminos, Privacidad y 404 sin React: JS 98 â†’ 16 KB comprimido (01/12).
- [x] Pruebas de pantalla: reloj fijo en el 15/11/2026 (`TEST_NOW`) y 5 pruebas viejas al dÃ­a: de 26 en rojo a **1**.
  `anuncio` resuelta (05/12, [decisiÃ³n 015](../decisiones/015-boton-comprar-por-fecha.md)): el botÃ³n queda debajo del
  logo y el dueÃ±o elige "Arriba del logo" por fecha cuando hace anuncios; la prueba verifica esa opciÃ³n.
  Intermitentes: `editor-web` "ediciÃ³n directaâ€¦", `dashboard-ui` "movimiento reducido", `rrpp-navegador` "cambiar modoâ€¦".
- [x] F4.3 (03/12) Estilos en capas: CSS pÃºblico 30 â†’ 20 KB comprimido (meta < 12: el resto es base y componentes
  compartidos; se puede seguir recortando). 93 capturas idÃ©nticas antes/despuÃ©s.
- [x] F4.4 (04/12) La portada trae sus datos en la pÃ¡gina (Worker; vale solo si es de la fecha pedida y reciente: en
  producciÃ³n abre sin pedidos a la base). Mapa y pantalla de espera diferidos (JS 390 â†’ 381 KB); sin redibujar cada
  segundo. La meta < 80 KB comprimido no se alcanza con React (solo React pesa ~65 KB): cambiarlo serÃ­a una biblioteca
  nueva â†’ **decisiÃ³n del dueÃ±o**. Purga del cachÃ© al publicar: necesita un permiso de Cloudflare (dueÃ±o); hoy vence en 30 s.
  Capturas de compu del recorrido (`portada-d`, `web-anton-d`) fallan esperando fuentes tambiÃ©n en `main`.
- [x] F4.5 (04/12) Mi cuenta sin salto sin sesiÃ³n (CLS 0,129 por el esqueleto mÃ¡s alto que "IngresÃ¡") y checkout
  adelantado al elegir entradas. Login y registro ya daban 0; checkout 0,009.
- [x] (05/12) Borrar una fecha terminada con ventas ([decisiÃ³n 013](../decisiones/013-borrar-fecha-con-ventas.md)), en
  producciÃ³n; React se queda ([decisiÃ³n 014](../decisiones/014-react-se-queda.md)). Para borrar Sucht falta resolver su
  pago de MP en Transacciones; para Vinicius, cerrar su caja de barra.
- [x] F4.6 (05/12) Logo de portada en AVIF/WebP a 3 anchos; carga y portada piden el mismo archivo: 221 KB (dos
  tamaÃ±os) â†’ uno solo de 39â€“72 KB. Las portadas que sube el dueÃ±o ya se pasan a WebP al subirlas (hoy no es la imagen
  principal: solo la vista previa del video); los 2 tamaÃ±os para esas se hacen cuando alguna fecha la muestre grande.
- [x] F4.8 (05/12) Presupuesto de peso: `npm run peso` (sobre el build local) falla si una pÃ¡gina pasa su techo de JS o
  CSS comprimido (`scripts/medir.mjs`, BUDGETS); paso agregado en CI (correrÃ¡ cuando GitHub Actions arranque).
- [x] F2.6 parte 1 (02/12): convenciÃ³n de cÃ³digos (`docs/errores.md`), compra `MC101` y puerta `42501`; la web decide por
  cÃ³digo. Parte 2 (03/12): barra (`MC301`, `42501`). Parte 3 (05/12): caja y editor web `42501`, Ãºltimo dueÃ±o `MC401`;
  ningÃºn "sin permiso" sin cÃ³digo y la web ya no decide por texto. El resto, cuando una pantalla lo necesite.
- [ ] F3.1 Webhook: espera que el dueÃ±o vuelva a copiar `MP_WEBHOOK_SECRET` (Bloqueos).
- [x] F3.2 (05/12) Avisos de MP guardados primero (`private.webhook_events`): repetido no hace nada, error se reintenta,
  firma invÃ¡lida queda anotada con el motivo (sin el cuerpo). Prueba de la funciÃ³n con Deno simulado (`mpWebhook.test.ts`).
- [x] F3.3 (05/12) Devoluciones propias (`refunds`, se llena sola, con quiÃ©n y el nÃºmero de MP) y `order_money`
  (cobrado, devuelto, neto, pendiente) en producciÃ³n. Falta mostrarlo en el detalle de una compra (panel, F5).
- [x] F3.4 (05/12) ConciliaciÃ³n como red: 1 min la noche, 2 min si alguien espera o el webhook falla, 10 min si no,
  6 h sin movimiento; historial solo con novedades (latido en `recon_heartbeat`); alarma "webhook perdido" si recupera
  un pago. F3.5 (tablero de Sucht) se saltea por pedido del dueÃ±o.
- [x] F5.1 (05/12) Cliente de datos Ãºnico `src/lib/data/client.ts` (detalle en HISTORIAL).
- [x] F5.2â€“F5.4 (05â€“06/12) Consultas por pantalla (`useQuery`), resÃºmenes del servidor y **todas las secciones del
  panel sin "toda la base"** (detalle en HISTORIAL). Funciones nuevas en producciÃ³n: `sales_page`, `buyers_page`,
  `batch_collected`, `bar_stats` (verificadas contra cuentas a mano).
- [x] F5.5 (08/12) El panel ya no baja "toda la base": la barra lateral usa los datos bÃ¡sicos (el invitado, solo la
  fecha), "quiÃ©n cambiÃ³ esto" pide la Ãºltima fila del historial y el store solo carga si una pantalla lo usa (web
  pÃºblica, puerta, barra). Prueba `panel-sin-base-entera`. F5.6 (08/12): los estilos del editor web (38 KB) bajan solo
  al entrar al editor (antes, con cualquier pÃ¡gina del panel); el cÃ³digo ya se cargaba aparte.
- [x] F6.1 (08/12) Fecha por link: `/fecha/27-11` y `/e/<nombre>` los sirve el Worker sin redirigir, con la fecha ya
  resuelta en la pÃ¡gina; una fecha terminada lleva a la portada. `public_home` acepta el nombre (en producciÃ³n).
  Probar en la web publicada: `/fecha/<dÃ­a>` y `/e/<nombre>` de la prÃ³xima fecha a la venta.
- [x] F2.8 (02/12) Respaldo por fecha (antes se pisaban: solo habÃ­a de Vinicius) y copia diaria fuera de la base
  (almacenamiento privado `respaldos`, 30 dÃ­as, alarma si se atrasa). Falta: prueba de restauraciÃ³n mensual (necesita
  bajar un archivo con permiso de servicio: la hace el dueÃ±o o una sesiÃ³n con esa clave).

## Fechas y congelamiento
| Fiesta | Fecha de la noche | Estado | Sin publicar desde |
|---|---|---|---|
| Sucht Castelar | vie 20/11/2026 | Cancelada | â€” |
| Vinicius | vie 27/11/2026 (sÃ¡b 28 01:15) | Terminada | â€” |
| PrÃ³xima | sin cargar | â€” | 72 h antes |

## Copias de trabajo y ramas activas
- `D:/MalaCostumbre/wt-f1` (rama `0ariell/f1-control`): fase F1.
- SesiÃ³n en la nube: publica directo en `main` (sin permiso de API de GitHub para abrir PR).
- PR #154 (ya traÃ­do a `main`, falta cerrarlo) y PR #171 (`fix/privacidad-publicas`, desde el 16/11): ver F1.1.
- Codex: ninguno corriendo.

## Herramientas
- **Pruebas de base en Windows:** PostgreSQL 18 portÃ¡til en `%LOCALAPPDATA%\mc-tools\pg\pgsql\bin`;
  `powershell -File scripts/test-db-local.ps1 -Repo <carpeta>` (no capturar la salida de `scripts/test-db.ps1`: se cuelga).
- **Codex:** `codex exec` con sandbox ([docs/operacion/codex.md](../operacion/codex.md)). CLI 0.163.0.
- **Supabase:** conector con lectura y escritura; proyecto `tdjcdjnonufvieicazxz`.

## Bloqueos (necesitan al dueÃ±o o una web externa)
- **Cloudflare:** `main` publica bien (verificado el 30/11), pero las vistas previas de **todos los PR** fallan (configuraciÃ³n
  de builds que no son de producciÃ³n) y "/" sale de la cachÃ© antes del Worker: revisar Builds y Caching â†’ Cache Rules.
- **Webhook de Mercado Pago** rechaza con `firma_no_coincide` desde el 19/11: volver a copiar `MP_WEBHOOK_SECRET` en
  Supabase y probar con "Simular notificaciÃ³n". Mientras, la conciliaciÃ³n confirma en 1â€“2 min (y avisa "webhook perdido").
- **`claude -p` sin sesiÃ³n:** "OAuth session expired": el dueÃ±o tiene que volver a iniciar sesiÃ³n en Claude por consola
  (`claude` en una terminal â†’ `/login`). Mientras, las revisiones independientes las hace Codex o un subagente.
- **RRPP:** decisiones de negocio pendientes de la misiÃ³n 6 (ver HISTORIAL).

## PrÃ³ximo paso
F1 terminada salvo lo que depende del dueÃ±o (Bloqueos). Con su OK (02/12) se sigue con F2 en
orden: F2.5 terminada (08/12); F2.6 sigue de a una funciÃ³n. F5 terminada; F6.1 hecha, sigue F6.2. F4.1 espera F1.4 (Cloudflare: "/" sale de
la cachÃ© antes del Worker; sin eso la pantalla de espera no se aplicarÃ­a). DespuÃ©s, F3 (pagos) en cuanto el dueÃ±o copie
la clave del webhook; mientras, F4 (web rÃ¡pida) segÃºn el plan (va en paralelo con F2/F3).
