# Historial de misiones con IA

Resumen de misiones terminadas. Lo vigente está en `ESTADO.md`; los cambios en producción, en `produccion.md`.
Hasta el 30/11/2026 la delegación pasaba por Orca (las referencias a Runs, tareas y dispatches son de esa época).

## 2026-12-13 · F9.4 Política de datos (en producción)
- El dueño aprobó las 4 recomendaciones ([decisión 019](../decisiones/019-politica-datos.md),
  [politica-datos.md](../producto/politica-datos.md)): compras 10 años y después sin datos personales (A), cuentas sin
  uso 3 años con aviso (B), texto de mails recibidos 1 año (C), `/privacidad` con plazos (D).
- C en producción: la purga diaria (`private.purge_technical_logs`) vacía los mails de más de un año; prueba
  `supabase/tests/99zz_zretencion_mails.sql`. D publicado (Sentry sumado a proveedores). A y B se construyen antes de
  10/2036 y 10/2029 (recordatorio en ESTADO, Bloqueos).

## 2026-12-13 · F9.3 Sesión (en producción, solo web)
- [x] `auth.ts`: renovación sola 5 min antes de vencer (cada minuto, con la pantalla a la vista y señal; también al volver
  la señal o la pestaña). Con varias pestañas, una sola renueva (`navigator.locks` 'mc-auth-refresh'); la que espera usa
  la renovada. Si el servidor rechaza una clave ya usada por otra pestaña, se queda con la de esa pestaña en vez de
  cerrar la sesión de todas. Sin candado disponible, sigue sin él. Pruebas: 10 nuevas en `auth.test` (sacando el
  candado fallan 3). Revisión de 3 en OK (2 rondas: la 1ra pidió seguir sin candado y probar mejor las dos pestañas).
- [x] Cookie de sesión vía Worker: evaluada, no por ahora (`docs/arquitectura/README.md`: obligaría a pasar todos los
  pedidos por el Worker y le sacaría a puerta y barra la sesión sin señal; el riesgo lo cubre la CSP de F9.2).
- Prueba intermitente encontrada: `cuenta` "QR ampliado…" falla 1–2 de cada 6 también antes de F9 (anotada en ESTADO).

## 2026-12-13 · F9.2 CSP sin `unsafe-inline` en scripts (en producción)
- [x] `scripts/csp.mjs` corre al final de `npm run build`: calcula la huella sha256 de cada script dentro de las páginas
  (12: islas de Astro y los `is:inline` de los layouts y páginas), la pone en `dist/_headers` en lugar de
  `'unsafe-inline'` y frena si aparece un `onclick=`/`javascript:` o si la cabecera pasa 2000 caracteres (hoy 1252).
  `style-src` sigue con `'unsafe-inline'` (estilos de React; fuera del alcance de F9.2). El Worker de la portada solo
  agrega un `<script type="application/json">` (datos, no se ejecuta). Pruebas: `csp.test` (5) y `e2e/csp.spec.ts` (15,
  sirve cada página con la CSP del build; sacando 3 huellas a propósito fallan 4). Cloudflare no mete scripts propios en
  el HTML. En el sitio real, ningún bloqueo propio; solo el contador de visitas de Cloudflare, bloqueado desde antes.

## 2026-12-13 · F9.1 2FA de dueños (en producción, "estricto" apagado)
- [x] `20261213120000_dos_pasos_duenos`: `private.owner_mfa_ok()` (aal2; o cuenta sin 2FA mientras `private.mfa_policy.strict`
  esté apagado) dentro de `has_role(…, 'owner')`, `is_any_owner`, `my_owned_events`, `is_real_owner`, `owner_health`,
  `refunds_pending` y la regla "mi perfil" de `profiles`. `owner_mfa_ok_for` (solo servidor) para devolver-pago,
  conciliar-mp, conciliar-auto, borrar-cuenta y entorno-prueba (`_shared/mfa.ts`). Web: `DosPasos` (panel: activar con
  QR o clave, o escribir el código; puerta y barra: solo el código y solo con señal), `auth.mfa` en `auth.ts`,
  `mfaNeed` en `src/lib/domain/mfa.ts`. Pruebas: base `99zz_zdos_pasos` (DP1–DP5), `mfa.test`, `mfaShared.test`,
  `devolverPago.test` (403 sin segundo paso) y e2e `dos-pasos` (3). La prueba de pantalla encontró que pegar el código
  con espacios lo cortaba: arreglado. `mfaFunciones.test`: las otras 4 funciones dan 403 sin segundo paso y no hacen nada
  más. La base cuenta solo factores TOTP (igual que la web). Pendiente chico conocido: comprar como dueño
  (`create_order_for`, cortesías) no pide el segundo paso; no da plata ni datos, queda para cuando "estricto" se prenda.
  En `ESTADO.md` se sacó la línea vieja de `.gitattributes` (los finales de línea ya estaban resueltos desde F0).

## 2026-12-13 · F8.4 Auditoría de diseño (web y panel)
- [x] Revisado todo `src/` contra la guía de interfaz (`web-design-guidelines`): sin `transition: all`, sin pegar bloqueado,
  sin zoom bloqueado, botones y enlaces bien usados, foco visible global, saltar al contenido, `lang`, `color-scheme`,
  `theme-color`, tamaños táctiles. Arreglado: la hora de apertura de la venta en la portada se mostraba en la hora del
  celular (ahora siempre Buenos Aires, como el resto); la búsqueda de Developer sin nombre accesible; los 3 campos de mail
  de destinatario ya no ofrecen autocompletado ni corrector. Queda como mejora chica (no urgente): `<img>` de portada
  y de fotos del editor sin ancho y alto declarados (la pantalla ya reserva el lugar con CSS, CLS medido bajo).
  `impeccable detect` (13/12, a pedido del dueño): 5 fallas, todas de documentación (DESIGN.md no declaraba las 5 tipografías
  elegibles de "Editar la web"): declaradas, ahora 0 fallas. Quedan 680 avisos "fuera de la escala" (tamaños de 11 a 34 px,
  sobre todo 13/14/15 px, y unos radios y colores de la vista previa del editor y de la impresión): la escala real quedó
  escrita en DESIGN.md y no se tocó código. El rebote de "spring" en VisualPage es una opción que elige el dueño. También
  se aflojó la regla de delegar (CLAUDE.md): no es obligatoria si el ayudante repetiría las mismas búsquedas. 9 pruebas de pantallas tocadas y 21 capturas de referencia: iguales.

## 2026-12-13 · F8.3 Capturas de referencia
- [x] `e2e/capturas.spec.ts`: 21 pantallas (portada, checkout, cuenta, login, registro, términos y 404 en celular; panel
  Inicio, Ventas, Entradas, Evento, Operación, Celulares y Usuarios en celular y compu) se comparan contra imágenes base
  guardadas en `e2e/capturas.spec.ts-snapshots/` (4 MB). Falla si cambia más del 1 % de los puntos. `npm run capturas`
  compara, `npm run capturas:actualizar` renueva la base. Solo Linux (las letras cambian entre sistemas) y a pedido: no
  entra en `npm run listo`. Dos corridas seguidas dieron 21/21 iguales. Nota: Inicio del panel se ve con el aviso "No
  pudimos traer los números" porque el servidor simulado no trae el resumen (así estaba en el recorrido).

## 2026-12-10 · F8.2 Componentes de menos de 400 líneas
- [x] Se partieron en piezas, sin cambiar comportamiento, los archivos grandes: editor web (`editorweb/Partes`,
  `ScopeEditor`), Transacciones, Entradas (`NewEntrySheet`, `Partes`), Usuarios (`Miembro`), Invitado (`Paneles`),
  Públicas, barra (`BarBits`), panel (`MoreSheet`, `NoAccess`), resultado de compra y la portada pública
  (`landing/comun`, `Ventas`, `Portada`, `Escritorio`). El más grande queda en 392 (`BarApp`). La lógica pura movida (vendida, dirección, puertas, plazo de pago, "hace N min",
  tandas iniciales) tiene pruebas nuevas (`landing/comun.test.ts`, `sections/partes.test.ts`, 15). Tipos 0 errores, 531 pruebas,
  338 pruebas de pantalla en verde (fallan solo las 2 intermitentes conocidas: editor :376 y RRPP "cambiar modo").

## 2026-12-10 · shadcn/ui (decisión 018)
- [x] El dueño autorizó shadcn y similares. Se sumaron `radix-ui`, `clsx`, `tailwind-merge`, `components.json` y
  `src/lib/utils.ts` (`cn`). Primera pieza: `src/components/ui/shadcn/dropdown-menu.tsx`, adaptada (colores y radios de la
  casa, íconos propios, sin lucide), reemplaza por dentro el menú "⋯" de Precios y entradas y del editor (misma API):
  ahora suma letra inicial, posición automática arriba/abajo y portal. Una opción que no se puede sigue en el recorrido
  y se lee apagada. ~38 KB más al abrir esas dos pantallas. 40 pruebas de pantalla con el menú: pasan (falla solo la
  intermitente del editor :376).

## 2026-12-10 · F8.1 Un solo sistema de estilos
- [x] `entradas.css` se pide al entrar a Precios y entradas o al editor web (`useStylesheet`), ya no con cada página
  del panel: CSS del panel 30,4 → 28,0 KB comprimido (meta < 30). `panel.css` queda como piel del panel (tokens claro y
  oscuro, barra lateral, movimiento): no son utilidades. DESIGN.md suma la lista de cosas prohibidas que trajo el dueño
  (degradados de relleno, 3 tarjetas de funciones, etiquetas sobre títulos, íconos que laten, emojis, datos inventados…)
  y el ciclo de pulido; AGENTS.md lo enlaza en el paso 5. F7.4 (ensayo de carga) la hizo el dueño.

## 2026-12-10 · F7.3 Tablero de celulares
- [x] `20261211120000_estado_celulares`: cada celular de puerta y barra reporta cada minuto (y al cambiar lo pendiente)
  batería y carga (Android; iPhone no la da), tipo de señal y, en la puerta, cuándo bajó la lista
  (`src/lib/door/deviceStatus.ts`); la base guarda "todo subido" (último reporte sin pendientes). Reglas en
  `src/lib/domain/devices.ts`: rojo si tiene pendientes y no da noticias, o si con señal no suben en 5 min, o batería
  ≤ 10 %; ámbar con batería ≤ 20 %, lista de más de 6 h o callado sin pendientes. Panel → La noche → **Celulares**
  (cada 15 s, lo grave primero, los de otras noches aparte); Operación muestra el resumen. Pruebas: `99zz_zcelulares.sql`,
  `devices.test.ts`, `deviceStatus.test.ts`, `e2e/celulares.spec.ts`. Revisión 1.ª ronda: pruebas y guías bloqueó por
  registros sin anotar, recorrido de capturas y una prueba del reporte con estado; corregido.

## 2026-12-10 · F7.2 QR firmados
- [x] `20261211100000_qr_firmados`: QR nuevo `MC2.<entrada>.<generación>.<firma Ed25519>`; clave privada en
  `private.qr_signing` (solo `service_role`), firmas guardadas en `private.qr_signatures`; la generación cambia al
  transferir o repartir. Firma la Edge Function `qr-firmar` (la despierta la base al crear o transferir entradas y cada
  minuto si quedó algo) y `enviar-mails` antes de armar los mails (`_shared/qrsign.ts`). En línea, `qr_verify` compara
  con la firma guardada; sin señal, la puerta comprueba con la clave pública (`door_qr_config`) y la generación de
  `door_list_v3`. Modo por fecha (`owner_set_qr_mode`, auditado): como antes / nuevos y viejos (omisión) / solo nuevos
  (la lista no trae la clave del QR viejo, motivo `qr_viejo`). `qr_static` no cambia (los mails "recibida" lo usan para
  no repetirse); el mail usa `qr_display`. Pruebas: `99zz_qr_firmados.sql`, `qrFirmado.test.ts` (firma del servidor
  comprobada por la puerta), e2e puerta sin señal con QR firmado y tarjeta del panel. Revisión 1.ª ronda (seguridad bloqueó):
  la barra usaba `verify_qr` (solo MC1) → ahora pasa por `qr_verify`; `door_list_v2` sin clave en "solo nuevos"; celular
  sin Ed25519 compara la huella de la firma (`qr_check`) en vez de dejar pasar; aviso a la función sin hacer fila en las
  compras; mails de fechas "solo nuevos" esperan si no se pudo firmar; vuelta atrás en orden seguro. 2.ª ronda: los 3 OK.
  `20261211110000_qr_firmados_prueba`: la fecha de prueba abierta también firma. En producción: 332 QR firmados, firma
  validada por el código de la puerta; e2e completo 335 pasan (falla solo `editor-web` :376, que ya fallaba).

## 2026-12-10 · F7.1 Cola sin señal en IndexedDB
- [x] `src/lib/door/durable.ts`: lista de la puerta, ingresos y ventas sin señal en IndexedDB (lectura desde memoria,
  grabación estricta); lo de `localStorage` se pasa solo y lo que choca se fusiona sin duplicar; sin IndexedDB sigue en
  `localStorage`; si no abre en un celular que ya lo usaba, aviso y la caja no cierra. Ventas e ingresos sin señal se
  confirman cuando quedaron grabados; aviso en rojo sin espacio (se apaga solo); borrados que fallan se repiten; varias
  pestañas se avisan entre sí. Al volver la señal la puerta sube todo seguido. Pruebas: 16 en `durable.test.ts` y 3 e2e
  nuevas (500 ingresos sin señal con recarga, paso desde `localStorage`, sin espacio). Revisión: la 1.ª ronda pidió
  estos arreglos (seguridad y lógica en OK, pruebas bloqueó por la falta de anotación en producción); la 2.ª, todo OK, y
  se cerraron igual sus observaciones medias (deshacer y limpiar la cola esperan la grabación; ingresos sin señal de a uno).

## 2026-12-10 · F6.4 Lugares guardados
- [x] Tabla `venues` (solo por funciones de dueño) con entradas, tandas, precios, cupos, topes por sector y plano.
  "Guardar este lugar" en Datos del evento y "Lugar guardado" en Nueva fecha (la fecha nace con todo eso y el plano
  apunta a sus mesas nuevas). Pruebas de base y 4 e2e; revisión en OK en la 1.ª ronda; en producción.

## 2026-12-05 · F5.1 Cliente de datos único
- [x] F5.1 (05/12) Cliente de datos único `src/lib/data/client.ts` (`rpc`, `request`, `select` paginado; sesión, tiempo
  máximo, cancelación, reintento solo de lecturas, códigos `PGRST301`/`42501`/`SERVER`/`OFFLINE`/`ABORT`; 14 pruebas).
  Lo usan los 30 módulos de datos y el pago simulado; 2 revisiones Opus sin bloqueantes (arreglos aplicados).
  Excepciones a propósito: `store.ts` (se retira en F5.5), puerta y barra (cola sin señal, F7), `auth.ts`,
  `startCheckout` (lee el cuerpo entero del error) y las lecturas públicas tempranas de la portada (sin cargar la sesión: F4.4).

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
(la copia que estaba en `docs/ai/codex/` se borró el 08/12, decisión 016). Lección: los mensajes de Codex a Orca van entre comillas simples y en texto plano.
Commit local `4219f19`.

## 2026-11-18/19 · Misión 5: varias fechas (20/11 Sucht + 27/11 Vinicius)
Panel por fecha ("¿Qué fecha?", "Nueva fecha", "Cambiar de fecha", puesta en marcha en borrador), barra/puerta por fecha,
QR válido solo en su fiesta, transferencias y conciliación entre fechas, equipo y públicas compartidos, web con selector de
noche y link `/fecha/dd-mm`, vista previa por fecha (worker). PR #175–#182. Detalle original:

Plan: `docs/historico/plan-multifiesta.md`. Decisiones del dueño: todo separado por fiesta en el panel; públicas y equipo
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

## 2026-10-26 → 11/2026 · Misión 6: auditar y arreglar el sistema de RRPP (cerrada sin integrar del todo)
Auditoría servidor (Codex, 15 hallazgos) y navegador (Sonnet, 13), filtro del director, arreglos y revisión Opus.
El servidor se aplicó en producción (`20261026175708_rrpp_arreglos`); el navegador quedó en el **PR #154, abierto**
(rama `0ariell/rrpp`, que también trae el archivo de la migración). Pendiente: traer la migración a `main` y decidir el PR
(plan de escalado, F1.1). Decisiones de negocio que quedaron para el dueño (sin tocar): B2 contracargo o ajuste manual
sigue comisionando; B5 premio canjeado y después ventas devueltas; B8 cambiar el % de comisión cambia lo histórico
(recomendado: guardar el % al vender); B9 devolución parcial no descuenta comisión; B10 reportes sin el saldo de la seña;
B12 seña vencida pierde comisión; B13 organizador con código vende pero no se liquida; F5 autocompra con el propio código;
B11 fallo al preparar el pago deja cupo retenido (en parte resuelto por los intentos de compra del 29/11).
Informes en `docs/ai/tareas/` (specs) y en la rama `0ariell/director-claude`.

## 2026-11-19 · Misión 7: revisión general antes del 20/11
Datos de producción sanos (sin sobreventa, reservas trabadas ni pagadas sin QR). Code review sobre 3428624..HEAD:
8 hallazgos arreglados (`20261119151446_revision_general` y front). Quedaron para el dueño: webhook de Mercado Pago con
`firma_no_coincide`, caché de "/" en Cloudflare y MC-57814 (confirmada sin transferencia). Siguen en `ESTADO.md`.
La fiesta del 20/11 en Sucht se canceló por fuerza mayor (ver `produccion.md`).

## 2026-11-30 · Misión 8: plan de escalado y reconstrucción
Relevamiento completo (código, base en solo lectura, producción) y plan en `docs/plan-escalado.md`. El dueño decidió
empezar por reescribir las guías (fase F0) y dejar de usar Orca. Sigue en `ESTADO.md`.

## 2026-12-02 · F2.2 y F2.7 (pasados desde `ESTADO.md`)
- F2.2: una sola tarea por minuto (`tick`): ~7.200 → 1.440 ejecuciones por día, fallas aisladas y contadas.
- F2.7: línea base de migraciones (`00000000000000_baseline.sql`, las 150 viejas en `supabase/archivo/`);
  `scripts/baseline.sh` la genera y comprueba que la base quede idéntica. Pruebas de base en ~9 s.

## 2026-12-05/06 · F5.2, F5.3 y F5.4 (pasados desde `ESTADO.md`)
- F5.2: hook propio `useQuery` (`src/lib/data/query.ts`): comparte pedidos, copia en IndexedDB por cuenta y fecha,
  refresco por tablas en vivo y al volver a la ventana (opcional), cancela si nadie mira. Revisión Opus.
- F5.3: resúmenes en la base: `owner_dashboard` (Inicio), `sales_page` (Ventas), `buyers_page` (Compradores).
- F5.4: datos básicos compartidos (`src/lib/data/refs.ts`, `RefsGate`/`useBaseDB` en `shared.tsx`) y cada sección con
  su propio pedido: Inicio, Ventas, Compradores (bloqueados aparte), Precios y entradas (`batch_collected`), Públicas,
  Barra (`bar_stats`), Bloqueados e Historial (`src/lib/data/lists.ts`), Evento, Accesos, Links, Beneficios, Equipo,
  Puesta en marcha, Nueva fecha y las que solo usaban la fecha. Al guardar, las acciones del catálogo, del equipo y
  de ventas refrescan los datos básicos. Revisiones independientes en cada tramo (bloqueantes arreglados).
