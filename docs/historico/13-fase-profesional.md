> **Histórico.** Este documento es de una etapa anterior y no describe el sistema actual. Lo vigente está en [docs/README.md](../README.md).

# 13 · Fase profesional: de prototipo a plataforma

> Escrito el 13/10/2026 después de una auditoría completa en tres frentes: **UX** (86 capturas de la web real en celular y compu, todas las páginas, idas y vueltas con el botón atrás), **rendimiento** (tiempos medidos, peso de cada página, pedidos a Supabase) y **arquitectura** (código, base, seguridad, escala).
> Complementa al [12 · Plan maestro](12-plan-maestro.md): el 12 dice **qué** falta para la fiesta; este dice **cómo** se pasa a una web profesional sin romper nada en el camino.

---

## 0. Diagnóstico en una página

La web **no es lenta por pesada** (la página de inicio pesa ~180 KB). Es lenta por **idas y vueltas**: el primer pedido de datos sale recién a los ~4 s en 4G, porque los archivos no quedan en caché, el código se descarga en cadena y cada pedido a Supabase espera al anterior (detalle y arreglos en A.8). Y los "bugs" que vieron salen de **tres causas de fondo**, todas herencia del prototipo:

| # | Causa | Qué ven ustedes | Por qué pasa |
|---|---|---|---|
| **1** | **Se muestra la pantalla antes de tener los datos** | "No elegiste entradas" cuando sí elegiste · "Todavía no tenés entradas" cuando sí tenés · el panel dice "la venta no abrió" y "$0" durante 2–4 s · el pie de página salta | Las pantallas no distinguen *"todavía no cargó"* de *"está vacío"*. Con datos de prueba (locales, instantáneos) nunca se notaba. |
| **2** | **El panel recarga todo en cada toque** | Cada sección tarda 2–3 s, aparece "Verificando tu acceso…", flash blanco en modo oscuro, se pierde lo que estabas editando | Cada sección del panel es una página distinta: tocar el menú recarga la web entera, vuelve a verificar la sesión (2 veces) y vuelve a pedir datos en cadena. |
| **3** | **El botón atrás no está pensado** | Volver después de ingresar te deja en "Ingresar" ya logueado · volver desde Mis entradas muestra "Confirmando tu pago… no vuelvas a pagar" · el "Más" del panel y los carteles no se cierran con atrás · el scroll vuelve a otro lugar | Se navega con `location.href` (suma pasos al historial) en vez de *reemplazar*, y los menús/modales no registran su estado en el historial. |

Y por debajo, **lo que todavía no es profesional** (no se ve, pero es el riesgo real):

- **Nada controla un cambio antes de llegar a producción**: GitHub Actions nunca corrió, no hay entorno de prueba (todo apunta a la base real), las migraciones se aplican primero y se guardan después.
- **No hay forma de enterarse de un error**: ni registro de errores, ni alertas. Si a un comprador le falla algo, nadie se entera.
- **Todo asume un solo evento**: el ID del evento está fijo en 24 lugares, el contenido de la fiesta está en el código.
- **La puerta todavía no es real**, y el diseño actual del modo sin señal **no puede verificar la firma del QR** (hay que corregirlo *antes* de vender, ver C.3).

Lo que **está bien y se conserva**: seguridad de la base (RLS, precios calculados en el servidor, bloqueo de cupos, webhook idempotente, claves de QR inaccesibles), formularios bien hechos, marca visual, ahorro de tráfico de Supabase, pruebas de base y unitarias.

---

## 1. Reglas de esta fase

1. **El 20/11 manda.** Todo se ordena en tres tiempos: **antes de abrir la venta (01/11)**, **antes del congelamiento (17/11)** y **después de la fiesta (24/11 en adelante)**. Lo que pone en riesgo la noche, va después.
2. **Primero UX, después arquitectura** — pero lo que hace falta para que la UX no se rompa de nuevo (entorno de prueba, chequeos automáticos) va en paralelo desde el día 1.
3. **Mismas tecnologías de base**: Astro (web estática) + React + Tailwind + Supabase + Cloudflare + Mercado Pago. Sumamos librerías **solo donde se pagan solas** (tabla en §5). Nada de servidor propio.
4. **Cada cambio con evidencia**: una PR = un problema, con captura o medición de antes y después. Nada se mergea con chequeos en rojo.
5. **Presupuesto de calidad** (§6) como contrato: si una PR lo empeora, no entra.

---

## 2. Fase A · UX y diseño profesional (13/10 → 31/10, antes de abrir la venta)

Ordenado por impacto en la compra. Cada ítem dice qué se ve hoy, qué se hace y cómo se verifica.

### A.1 · Correcciones críticas del flujo de compra (semana del 13/10)

| # | Hoy | Arreglo | Listo cuando |
|---|---|---|---|
| ✅ A.1.1 | Checkout muestra **"No elegiste entradas"** 1–2 s antes del formulario; si tocás el botón, te manda al inicio. | Esperar a que estén los datos (igual que la lista de entradas) y mostrar el **esqueleto del formulario** mientras tanto. | En 4G lento nunca aparece "No elegiste entradas" con el carrito lleno. |
| ✅ A.1.2 | **Mi cuenta** dice "Todavía no tenés entradas" 2 s antes de mostrarlas. | Esqueleto de la entrada (misma forma y alto) hasta tener datos. El vacío solo se muestra con datos cargados. | Cero falsos vacíos. CLS < 0,1. |
| ✅ A.1.3 | Botones **"Ingresar / Crear cuenta"** del checkout miden 26 px de alto en celular (casi no se pueden tocar). | Corregir el layout (`flex-1` solo en pantallas anchas). | ≥ 48 px de alto. |
| ✅ A.1.4 | Al volver de Mercado Pago **sin sesión** (otro navegador, navegador interno de MP) queda 90 s "Confirmando tu pago" y nunca pide ingresar. | Si no hay sesión: "Ingresá para ver tu compra" con la cuenta precargada. Además, consulta pública del estado por un código corto de la orden (sin datos personales). | Volver de MP en incógnito muestra un camino claro en < 3 s. |
| ✅ A.1.5 | Atrás desde "Mis entradas" vuelve a "Confirmando tu pago… no vuelvas a pagar"; otro atrás abre MP. | Al confirmar, **reemplazar** la URL (`history.replaceState`) por la del resultado. | Atrás nunca reabre MP ni muestra el aviso de pago. |
| ✅ A.1.6 | Atrás desde MP puede dejar el botón "Pagar" trabado girando (caché atrás/adelante). | Reiniciar el estado al volver (`pageshow`). | Probado en Safari iOS y Chrome Android reales. |
| ✅ A.1.7 | *14/10: sin depender del mail. El pedido queda en la base (`regret_requests`) con código de trámite y fecha al instante (la constancia); plazo calculado solo; los dueños lo ven y devuelven en Panel → Compradores. Prueba `38_arrepentimiento.sql` + e2e.* **Arrepentimiento** sin formulario (falta el mail del proyecto): es obligatorio por ley. | Cargar el mail de contacto (decisión §11 del plan maestro) y formulario con código de trámite. | El botón funciona sin estar logueado. |
| ✅ A.1.8 | El FAQ promete **transferir** entradas pero el botón está deshabilitado. | Sacar la promesa hasta que exista, o hacerla (etapa 6.3). | Nada promete algo que no hace. |

### A.2 · Regla de los cuatro estados (toda la web y el panel) — ✅ 14/10 (`src/components/ui/DataState.tsx`: `DataState`, `Skeleton`, `SkeletonGroup`, `ErrorState`; adoptado en panel, entradas, checkout y Mi cuenta)

Toda pantalla que muestra datos tiene **exactamente cuatro estados**, y nunca se mezclan:

| Estado | Qué se muestra | Regla |
|---|---|---|
| **Cargando** | Esqueleto con la **misma forma y alto** que el contenido final | Nunca "0", "$0", "vacío" ni "no abrió" mientras carga. Sin saltos de diseño. |
| **Vacío** | Explicación + acción ("Todavía no hay ventas · Compartí tu link") | Solo con datos ya cargados. |
| **Error** | Qué pasó + qué hacer + botón "Reintentar" | Nunca un toast que se va solo para un error que bloquea. |
| **Con datos** | El contenido | Si hay datos guardados en el celular, se muestran **al instante** y se actualizan solos (con una marca discreta "actualizando…"). |

Se implementa con **un solo componente** (`<DataState>`) que reciben todas las secciones, así no depende de que cada pantalla "se acuerde".

### A.3 · Navegación y botón atrás

| Regla | Dónde aplica |
|---|---|
| Redirecciones (después de ingresar, al confirmar pago, links de pública) **reemplazan** el paso del historial, no lo suman. | Ingresar → volver al checkout; pago confirmado; `/r/slug` (ya está bien). |
| Si ya tenés sesión, `/login` te lleva directo a donde ibas. | Login, registro. |
| Menús, hojas y carteles **se cierran con atrás** (registran su estado en el historial). | "Más" del panel, Reembolsar, Confirmaciones, Olvidé mi contraseña. |
| **Filtros y pestañas en la URL** (`?q=juana&canal=online`): se pueden compartir, sobreviven a recargar y a volver. | Ventas, Compradores, Listas. |
| **Cambios sin guardar avisan** antes de salir ("Tenés cambios sin guardar · Guardar / Descartar"). | Todos los formularios del panel. |
| **Scroll restaurado** donde estabas: el contenido de arriba tiene alto fijo desde el primer pintado. | Inicio (entradas, FAQ), listados. |

### A.4 · El panel como aplicación (no 16 páginas) — ✅ 13/10

Es el cambio de UX más grande y **solo afecta al equipo** (no a compradores), por eso entra antes de la venta.

> **Hecho (13/10)**, medido con datos simulados a 400 ms por pedido: cambiar de sección **~0,35 s y 0 pedidos** (antes 2,2–3 s y 4–26 pedidos, con recarga completa). Reabrir el panel: ~1 s y 1 pedido. Tema oscuro sin destello. "Más" y modales se cierran con atrás. Salir con cambios sin guardar pide confirmar. Filtros de Ventas y búsqueda de Compradores en la dirección. Precios y Compradores en tarjetas en el celular. Todas las secciones respetan los cuatro estados (esqueleto mientras carga, error con Reintentar).
> Pendiente dentro de A.4: montos con formato en los campos de precio (hoy teclado numérico).


- **Una sola página** para todo el panel con navegación interna: tocar una sección es instantáneo (< 100 ms), sin "Verificando tu acceso…" ni recargas.
- **Secciones cargadas a demanda** (la de puerta no se baja si sos de barra).
- La sesión se verifica **una vez**, no en cada toque.
- **Tema oscuro/claro aplicado antes de pintar** (se acaba el flash blanco).
- En celular, las **tablas pasan a tarjetas** con las acciones visibles (hoy "Guardar" en Precios y "Reembolsar" quedan fuera de la pantalla a la derecha).
- Montos en los campos con formato ($18.000) y teclado numérico.
- El "Verificando…" de puerta/barra y la pantalla de "sin acceso" con el mismo diseño, encabezado y un camino de vuelta a la web.

### A.5 · Sistema de diseño v5 (consolidar lo que hay) — ✅ 14/10 (títulos `.title-page`/`.title-block`, `Card size="lg"`, muestra en `/muestra` solo en desarrollo. Radix no hizo falta: el modal usa `<dialog>` nativo, accesible y con Atrás; se suma si aparece un menú o combobox complejo. 14/10 bis: íconos en las 17 secciones, `MoneyInput` con formato $ en todos los campos de plata, "Mis entradas" y "Ver la web" en el menú Más, enlaces del encabezado de staff de 44 px)

No es rediseñar la marca (está buena): es **que todo use las mismas piezas**.

| Pieza | Hoy | v5 |
|---|---|---|
| Títulos de página | 5 estilos distintos | 3 niveles: `display` (web pública), `h1` panel 28 px, `h2` tarjeta 20 px. Un componente `<PageHeader>`. |
| Botones | 36, 44, 48 y 52 px mezclados; links que imitan botones | 3 tamaños (52 principal, 44 normal, 36 solo en tablas de escritorio). Siempre el componente `<Button>`. |
| Encabezados | 3 distintos + pantallas sin encabezado | Uno para la web, uno para el panel/staff; ambos con camino a "Mis entradas" y al inicio. |
| Tema | Oscuro → claro → oscuro en un mismo recorrido | Web oscura; panel con preferencia guardada **y aplicada antes de pintar**; login del equipo con el tema del panel. |
| Carga | Esqueleto, "Cargando…", "Verificando…" y nada | Solo esqueletos (§A.2). |
| Errores | Arriba, abajo o en toast según la pantalla | Al lado del campo + resumen arriba con foco; errores que bloquean, en pantalla, no en toast. |
| Íconos del menú | 8 de 16 con ícono | Todos con ícono. |
| Espaciado de tarjetas | `p-5`, `p-6`, `p-8` sueltos | 2 variantes: `card` y `card-lg`. |
| Montos | `18000` en campos, `$18.000` en el resto | Siempre con formato. |
| Componentes complejos | Modal y hoja hechos a mano, sin menú ni pestañas accesibles | Primitivas accesibles probadas (**Radix**) con nuestros colores: Diálogo, Confirmación, Menú, Pestañas, Tooltip, Combobox. |

Se documenta en una **página interna de muestra** (`/panel/_ui`, solo en desarrollo) con cada pieza en sus estados: así ninguna IA ni persona inventa un botón nuevo.

### A.6 · Accesibilidad (piso WCAG 2.2 AA) — ✅ 14/10 (contraste, áreas tocables, saltar al contenido, notch, barras con nombre; axe automático en `e2e/web.spec.ts` ✅)

- Color "tenue" (`--faint`) a contraste ≥ 4,5:1 (hoy 3,2–3,6:1, falla en textos chicos).
- Toda área tocable ≥ 44×44 px (hoy: logo 12 px de alto, links de pie 20 px, checkboxes de Usuarios 13 px, estrella del panel 16 px).
- `<main>` y "saltar al contenido" en todas las páginas, también panel y staff.
- Barras de progreso con nombre ("Vendidas 120 de 400").
- Nada importante solo en tooltip (en celular no existen).
- Encabezado respetando el notch del iPhone.
- Verificado con axe automático en cada PR (ver §6).

### A.7 · Detalles de la página pública — ✅ 14/10 (barra de compra fija, line-up sin TBA, nombres sin cortar, fuentes propias)

- Barra de compra **siempre visible** en celular mientras haya entradas en el carrito (hoy desaparece al bajar).
- Esqueleto de entradas con el alto real (hoy 2×214 px fijo: provoca el salto de scroll al volver).
- Line-up: no mostrar "TBA" ×4; si no está, ocultar la sección o mostrar "Line-up muy pronto".
- "Tus compras": nombres sin cortar.
- Fuentes propias servidas desde la web (hoy bloquean desde Google Fonts).

### A.8 · Velocidad (medido en 4G lento, celular de gama media)

**Hallazgo central**: la lentitud no es por peso ni por procesador (el bloqueo es < 80 ms en todas las páginas). Es por **idas y vueltas**: el primer pedido a Supabase arranca recién **a los 4,1–4,3 s** de abrir cualquier página, incluso en visitas repetidas. Con la venta abierta, las entradas aparecerían a los **7–9 s**.

| Página | Primer pintado | Contenido principal | Datos de Supabase | Salto (CLS) |
|---|---|---|---|---|
| Inicio | 1,6 s | 3,3 s | 5,6 s | 0,06 |
| Checkout | 2,1 s | 2,1 s | 5,7 s | 0,22 |
| Mi cuenta | 2,2 s | 2,2 s | 5,6 s | 0,22 |
| Ingresar | 1,5 s | 1,5 s | 4,3 s | **0,53** |
| Panel | **4,3 s (en blanco)** | 4,3 s | 5,1 s | 0 |
| Términos | 2,0 s | 2,0 s | 5,1 s (¡pide datos sin necesidad!) | 0 |

| # | Causa | Arreglo | Ganancia | Carril |
|---|---|---|---|---|
| ✅ A.8.1 | Los archivos de la web **nunca quedan en caché**: cada navegación vuelve a preguntar por 13–21 archivos. | Caché de un año para `/_astro/*` (tienen nombre único por versión) y de una semana para `/brand/*`. | −1 a −2 s en cada página después de la primera. **1 línea.** | Codex |
| ✅ A.8.2 | Cada link interno hace una **redirección** (falta la `/` final): ~0,6 s cada una. | Configurar el formato de URLs y corregir los links. | −0,6 s por navegación. | Codex |
| ✅ A.8.3 | Un componente global (`DataStatus`) arranca **toda la capa de datos en todas las páginas**, incluso Términos; con sesión de dueño, consulta cada 5 s desde la portada. | Sacarlo del layout; el aviso de error va dentro de cada pantalla con datos. Consultas periódicas solo en panel y staff. | Páginas legales sin pedidos; menos tráfico. | Codex (layout) + Claude (store) |
| ✅ A.8.4 | El catálogo se pide **en cadena** (evento → tipos → tandas), y cada pedido paga un "permiso previo" del navegador (CORS) por usar una cabecera propia. | **Un solo pedido** con todo anidado, sin cabecera propia (sin permiso previo), y que arranque desde el HTML sin esperar al código de la página. | Entradas visibles a ~1,5–2 s en vez de 5,5+ s. | Claude |
| ✅ A.8.5 | Con sesión, cadena **sesión → roles → datos → claves del QR**: ~8–12 s en 4G hasta ver el QR. | Mostrar con la sesión guardada y verificar en paralelo; un pedido único "todo lo mío" (`my_bootstrap`). | QR visible en < 3 s. | Claude |
| ✅ A.8.6 | Fuentes de Google **bloquean el primer pintado**; la tipografía pesa 89 KB (el archivo más grande de la web). | Fuente propia recortada a castellano, precargada, con fuente de respaldo de medidas iguales; sacar la monoespaciada. | −0,7 s en primer pintado; sin salto del título. | Codex |
| ✅ A.8.7 | Imagen principal (humo) en JPEG y descubierta tarde; logos de 48 KB mostrados a 96 px. | AVIF/WebP al tamaño real, precargada. | −0,5 a −1 s en contenido principal. | Codex |
| ✅ A.8.8 | Formularios (ingresar, checkout, mi cuenta) se dibujan solo en el navegador: el pie salta. | Dibujarlos desde el servidor o reservar su alto. Cuenta regresiva estática. | CLS < 0,1. | Codex |
| A.8.9 | Panel en blanco 4,3 s, con las 16 secciones y la librería de QR en un solo paquete. | Ver A.4 + carga diferida de secciones y de `qrcode`. | Panel visible < 1,5 s; cambios de sección instantáneos. | Claude |
| 🟡 A.8.10 | Re-verificación de sesión cada 60 s y en cada foco (2 pedidos) y re-dibujo de todo por minuto; `sync_markers` hace ~20 conteos cada 5 s. | Verificar solo cerca del vencimiento; tabla de versiones mantenida por la base; consultas cada ≥ 15 s. | Menos tráfico y batería. | Claude |
| 🟡 A.8.11 | Panel con miles de ventas: recálculo de reportes en cada dibujo, búsqueda sin pausa, caché de 4 MB escrita de golpe. | Selectores, cálculos memorizados, búsqueda diferida, caché por tabla en IndexedDB. | Fluido con 2.000 entradas. | Claude |
| ✅ A.8.12 | Políticas de seguridad de la base que se evalúan **fila por fila**. | Reescribirlas para que se evalúen una vez por consulta. | Consultas más rápidas al crecer. | Claude |

---

## 3. Fase B · Base técnica para no romper nada (en paralelo, 13/10 → 31/10)

Esto es lo que hace que la Fase A no vuelva a romperse y que el día de apertura no haya sorpresas.

| # | Qué | Por qué | Esfuerzo |
|---|---|---|---|
| B.1 | ✅ *workflow listo (14/10): build+tests, base de datos y punta a punta; falta activar Actions → E.1.* **Chequeos automáticos funcionando** (GitHub Actions) y `main` protegida. Mientras tanto, Cloudflare corre los tests antes de publicar (`npm test && npm run build`). | Hoy cualquier cambio llega a la web sin control. | S |
| B.2 | **Entorno de prueba (staging)**: segundo proyecto de Supabase gratis + Mercado Pago de prueba. Cada PR publica una vista previa contra staging. La web **deja de tener la base real "por defecto"**: si falta configuración, no compila. | Probar sin tocar la base real ni plata real. | M |
| ✅ B.3 | **`supabase/config.toml` y migraciones por CLI**: configuración de Auth, funciones y cron versionada. Las migraciones van primero a staging, después a producción, siempre desde el repo. | Hoy se aplican primero y se guardan después: no hay forma de saber si coinciden. | S |
| 🟡 B.4 | **Registro de errores (Sentry, plan gratis)** en la web y en las funciones de pago, sin DNI ni mails. Alertas por mail a los dos dueños si falla un pago. **Límites de error** con "Reintentar" en cada isla (hoy un error deja el panel en blanco). | Enterarse antes que el cliente. | S |
| 🟡 B.5 | **Anti-bots en registro e ingreso (Cloudflare Turnstile)**, integrado a Supabase Auth. | Evita que cuentas falsas acaparen entradas el día de apertura. | S–M |
| B.6 | **Clave secreta del webhook** cargada (hoy opcional). | Evita que cualquiera gaste la cuota de funciones. | S |
| B.7 | **Supabase Pro del 27/10 al 27/11** (~US$25/mes). | Saca la pausa automática, suma respaldos diarios, más tráfico y soporte. El seguro más barato. | S |
| ✅ B.8 | **Datos personales mínimos**: el panel del dueño deja de bajar *todos* los perfiles registrados (hoy baja nombre, DNI, mail y teléfono de cualquier usuario y lo guarda en el celular). Solo el equipo; los compradores salen de sus órdenes. | Ley 25.326 y menos tráfico. | S |
| ✅ B.9 | **Dos arreglos de base**: (a) un único chequeo de aforo en todos los caminos que emiten entradas (hoy el pago tardío y el efectivo no lo miran); (b) un contracargo de MP también anula el saldo de barra. | Nunca vender de más; no dejar saldo gastable en una entrada devuelta. | S |
| B.10 | ✅ *14/10: `npm run e2e` (carpeta `e2e/`) con Supabase simulado: catálogo con un pedido, barra de compra, CLS, áreas tocables, axe, peso de la portada, panel sin recargas + atrás, puerta sin señal. Contra staging real cuando exista (E.10).* **Pruebas de punta a punta (Playwright)** contra staging: comprar → MP prueba → entrada → QR; panel de cada rol; botón atrás en los flujos de §A.3. | Lo que hoy probamos a mano, que lo pruebe una máquina en cada PR. | M |
| B.11 | **Registro de cambios de la base desde el repo**: nada más "aplicada con el conector" directo a producción. | Trazabilidad. | — |

---

## 4. Fase C · Lo que la noche necesita (01/11 → 16/11)

| # | Qué | Clave |
|---|---|---|
| ✅ C.1 | **Arreglar el diseño del QR antes de vender** (13/10: clave de verificación K = sha256(secreto) para el QR, la puerta sin señal y `check_in_token` en línea; probado contra el navegador) | Hoy el modo sin señal recibe un *hash* de la clave pero el QR se firma con la clave: sin señal, la puerta solo podría mirar el número de entrada (que está impreso debajo del QR). Se corrige derivando la clave de verificación y firmando con ella. **Tiene que estar antes del 01/11** porque cambia el QR de las entradas vendidas. Además: el "QR del mail" (fijo) obliga a pedir DNI en puerta. |
| ✅ C.2 | **App de puerta real** (13/10: `check_in_token` con señal, búsqueda por DNI con `door_admit`, resultado grande con vibración, lector nativo en Android y zxing en iPhone) | Escaneo con la cámara nativa del navegador (más rápido que la librería actual, que además no se usa), validación en el servidor, una entrada entra una sola vez aunque se escanee en dos puertas. |
| ✅ C.3 | **Modo sin señal** (13/10: lista `door_list` en el celular, misma regla que la base, cola guardada que se sube sola con `door_sync`, duplicados entre puertas para revisar, service worker solo en `/staff/` con interruptor `/staff/sw-off.txt`. Falta probarlo con 2 celulares reales en el ensayo) | La app de staff se instala en el celular (solo `/staff`, nunca en la web pública), baja la lista antes de abrir, guarda los ingresos y sincroniza al volver la señal. Interruptor de apagado por si algo falla. |
| ✅ C.4 | **Barra** (13/10: `bar_lookup` verifica el QR rotativo y muestra el saldo; `bar_charge` con referencia única: un doble toque o un reintento no cobra dos veces. Sin señal no se ve el saldo: se cobra todo aparte) | Cobro con saldo del QR + resto en efectivo o QR de MP. |
| ✅ C.5 | **Conciliación con Mercado Pago** (13/10: botón para dueños en Ventas, función `conciliar-mp` de solo lectura; totales de los dos lados, comisión de MP y diferencias: pago sin entrada, entrada sin pago, devuelto en MP, monto distinto. A demanda en vez de diario: no necesita tareas programadas) | Tarea programada que compara los pagos de MP con las órdenes y muestra diferencias en Puesta en marcha. |
| C.6 | **Copias fuera de Supabase** | Descarga antes de abrir y el 21/11 + copia automática nocturna a Cloudflare R2 (10 GB gratis). |

| ✅ C.7 | **Venta en efectivo, caja y listas** (13/10) | Las públicas venden en efectivo con su tope; si el comprador no tiene cuenta, la entrada aparece en su "Mis entradas" apenas se registra con ese mail. Rendición y conciliación habilitadas. Listas con cupo, sin DNI repetido, baja lógica y horario; la puerta las busca y les da ingreso (también sin señal). |

**Congelamiento 17/11 → 23/11**: solo arreglos de emergencia, por PR, probados en staging.

---

## 5. Fase D · Plataforma profesional (desde el 24/11)

Acá se cambia la arquitectura de fondo. No antes, porque toca la sesión y los datos de todos.

### D.1 · Arquitectura objetivo

```
Navegador
 ├─ Web pública (Astro estático, rápida, buena para Google)
 │    islas chicas: selector de entradas, checkout, mi cuenta
 ├─ /panel/*  una app React con rutas internas (wouter), secciones a demanda
 ├─ /staff/*  app instalable (puerta, barra) con modo sin señal
 │
 │  capa de datos única:
 │    supabase-js (sesión, PKCE, 2FA, anti-bots) + tipos generados de la base
 │    TanStack Query (caché, reintentos, actualización inteligente, persistencia en IndexedDB)
 │    Zod (mismas reglas de validación en formularios y en el servidor)
 ▼
Supabase (único backend)
 ├─ Postgres + RLS + RPC con códigos de error estables
 ├─ Edge Functions: crear-pago, mp-webhook, devolver-pago, mails (código compartido _shared/)
 ├─ tablas propias de pagos, devoluciones y avisos de MP (hoy se reconstruye desde el historial)
 └─ versiones por tabla con disparadores (reemplaza los conteos cada 5 s)
Cloudflare: web estática + R2 para copias · Sentry: errores · Resend: mails
```

### D.2 · Orden de migración

| # | Qué | Esfuerzo | Por qué en este orden |
|---|---|---|---|
| D.1 | Limpieza del prototipo: sacar la capa de datos de demo del código de producción, métodos falsos de la interfaz (`loginAsDemo`, `simulatePayment`, el `Proxy` que finge funciones que no existen), librería de escaneo sin uso. Biome (formato + reglas) y chequeo antes de cada commit. | S | Base limpia antes de mover nada. |
| D.2 | **supabase-js + tipos generados** reemplaza los ~400 líneas de sesión y REST hechas a mano. Activa 2FA para dueños. | M | Desbloquea todo lo demás. |
| D.3 | **TanStack Query** sección por sección (primero envolviendo el store actual, después consultas por tabla). Se conserva la idea de "bajar solo lo que cambió". El dueño deja de bajar tablas enteras: consultas resumidas y paginadas. | L | Termina con "cualquier cambio re-dibuja todo el panel". |
| D.4 | **Zod + React Hook Form** en los formularios del panel; mapa único de códigos de error → mensaje. | M | Hoy la validación está repetida en 3–4 lugares y no coincide. |
| D.5 | **Radix** para diálogos, menús, pestañas, combobox (con nuestros tokens). | M | Accesibilidad y teclado resueltos. |
| D.6 | Tablas de **pagos, devoluciones y avisos de MP**. | M | Antes de un segundo evento. |
| D.7 | CI completo: pruebas de base con pgTAP, Playwright en cada vista previa, presupuesto de peso por página. | M | |
| D.8 | Seguridad de cabeceras sin scripts en línea, fuentes propias. | S | |

### D.3 · Escala: varios eventos y varias productoras

| # | Qué | Esfuerzo |
|---|---|---|
| D.9 | **Varios eventos**: el evento sale de la URL (`/e/mala-costumbre-2026`), el contenido (nombre, fecha, line-up, FAQ) pasa a la base y se edita desde el panel; las páginas públicas se generan al publicar (siguen siendo estáticas y rápidas). Selector de evento en el panel. | L |
| D.10 | **Varias productoras**: tabla de organizaciones y miembros, RLS por organización (y el arreglo de perfiles), respaldos y tareas por organización. | L |
| D.11 | **Mercado Pago por productora** (credenciales guardadas en la bóveda de Supabase o Marketplace con comisión de plataforma), remitente de mail y textos legales propios. Necesita decisiones de producto, legales y de facturación. | L |
| D.12 | Entradas con firma de clave pública (un celular de puerta robado no puede falsificar) y sincronización en vivo entre puertas. | M |

**Hasta dónde llega sin cambiar de arquitectura**: con D.1–D.8, miles de compradores por evento y varios eventos a la vez. Los límites que aparecen antes son de *servicios*, no de código: mails (Resend gratis: 100/día) y tráfico de Supabase gratis (5 GB/mes) — ambos se resuelven con planes pagos chicos cuando haya ingresos.

---

## 6. Librerías: qué sumamos y qué no

| Librería | Decisión | Cuándo | Costo | Motivo |
|---|---|---|---|---|
| **wouter** (rutas del panel) | ✅ | Fase A (A.4) | ~2 KB | Panel instantáneo. Más chico y simple que TanStack Router para ~16 rutas. |
| **Sentry** | ✅ | Fase B | ~20 KB, carga diferida | Ver errores reales. Gratis. |
| **Cloudflare Turnstile** | ✅ | Fase B | script externo | Anti-bots nativo de Supabase Auth. |
| **Playwright** | ✅ | Fase B | solo desarrollo | Pruebas de punta a punta. |
| **Service worker + idb-keyval** (solo `/staff`) | ✅ | Fase C | ~5 KB | Puerta sin señal. |
| **supabase-js + tipos generados** | ✅ | Fase D | ~35 KB | Sesión robusta, 2FA, tipos reales. |
| **TanStack Query** | ✅ | Fase D | ~13 KB | Caché y estados de carga profesionales. |
| **Zod** | ✅ | Fase D (antes para variables de entorno) | ~3 KB (mini) | Una regla de validación para todo. |
| **React Hook Form** | ✅ panel | Fase D | ~9 KB | Formularios con cambios sin guardar, Enter para guardar. |
| **Radix** (estilo shadcn, copiado) | ✅ selectivo | Fase D | 3–8 KB c/u | Diálogos/menús accesibles. |
| **Biome** | ✅ | Fase D | solo desarrollo | Formato y reglas en una herramienta rápida. |
| **size-limit** | ✅ | Fase D | solo desarrollo | Presupuesto de peso por página en CI. |
| Fuentes propias (`@fontsource`) | ✅ | Fase A/D | — | Sin bloqueo de Google Fonts. |
| Astro con servidor (Actions, server islands) | ❌ | — | — | Pasaría cada visita a cuota de Workers y crearía un segundo backend. |
| View Transitions de Astro en el panel | ❌ | — | — | Choca con la app del panel; wouter lo resuelve directo. |
| TanStack Router | ❌ | — | — | Demasiado para 16 rutas. |
| Storybook | ❌ | — | — | Alcanza con la página de muestra `/panel/_ui`. |
| date-fns, i18n | ❌ | — | — | `Intl` alcanza; un solo idioma. |

---

## 7. Presupuesto de calidad (el contrato de cada PR)

| Medida | Objetivo | Hoy (peor caso medido) |
|---|---|---|
| Saltos de diseño (CLS) | < 0,1 (meta 0,05) | 0,72 Mi cuenta · 0,63 Registro · 0,53 Login |
| Contenido principal (LCP), 4G lento | ≤ 2,5 s | 3,3 s inicio · panel 4,3 s en blanco |
| Primer pintado (FCP) | ≤ 1,8 s | 1,5–2,2 s · panel 4,3 s |
| Entradas o "Mis entradas" visibles | ≤ 2,5 s (≤ 1 s desde caché) | 5,6 s (y 8–12 s estimado con sesión) |
| Cambiar de sección en el panel | < 100 ms | 2,2–3,0 s |
| Respuesta al tocar (INP) | ≤ 200 ms (≤ 150 ms en puerta y venta) | sin medir con datos reales |
| Pedidos a Supabase antes de los primeros datos | 1, sin permiso previo | 2 en cadena + permisos previos |
| Pedidos por página pública sin sesión | ≤ 1 (y 0 en páginas legales) | 2 en todas, incluso legales |
| Pedidos por página con sesión de comprador | ≤ 3 | 9 |
| Archivos re-validados al navegar | 0 | 13–21 por página |
| Tráfico en segundo plano | ninguno sin sesión · ≤ 4 pedidos/min en panel | consulta cada 5 s en cualquier página |
| JS por página pública (brotli) | ≤ 60 KB (páginas legales 0) | 71–85 KB |
| JS panel (base + sección actual, brotli) | ≤ 110 KB | 109 KB con las 16 secciones |
| Fuentes | 1 archivo ≤ 60 KB, propio, precargado | 2 de Google, 89 KB + 31 KB, bloquean |
| Áreas tocables | ≥ 44 px | varias de 12–26 px |
| Contraste de texto | ≥ 4,5:1 | 3,2:1 |
| Falsos vacíos ("no tenés…", "$0") | 0 | 4 pantallas |
| Errores de consola | 0 | — |
| Pruebas | unitarias + base + punta a punta en verde | punta a punta: no existen |

Se mide en cada PR (Playwright + axe + size-limit) y se publica el resultado en la PR.

---

## 8. Calendario

| Semana | UX (Fase A) | Base técnica (Fase B/C) |
|---|---|---|
| 13–19/10 | A.1 flujo de compra · A.2 cuatro estados · A.3 botón atrás | B.1 chequeos · B.2 staging · B.3 config.toml · B.4 Sentry |
| 20–26/10 | A.4 panel como app · A.6 accesibilidad | B.5 anti-bots · B.8 datos mínimos · B.9 aforo · B.10 Playwright · **C.1 QR** |
| 27/10–31/10 | A.5 sistema v5 · A.7 detalles · **ensayo 1** | B.6 webhook · B.7 Pro · revisión final |
| **01/11** | **Apertura de la venta** | |
| 01–16/11 | Solo arreglos de lo que aparezca | C.2–C.6 puerta, sin señal, barra, conciliación, copias · **ensayo 2 (13/11)** |
| 17–23/11 | **Congelado** | **Congelado** |
| 24/11 → | Fase D | Fase D |

---

## 9. Lo que NO se hace antes del 20/11

1. Cambiar la sesión o la capa de datos (supabase-js, TanStack Query) — toca a todos los usuarios.
2. Cambiar el formato del QR **después** de abrir la venta (por eso C.1 va antes del 01/11).
3. Varios eventos o productoras, renombrar tablas o columnas.
4. Servidor propio, cambiar de hosting, actualizar versiones mayores de Astro/React/Tailwind.
5. Service worker fuera de `/staff`.
6. Cambiar mail de confirmación, contraseñas o direcciones de retorno sin probarlo en staging.
7. Migraciones directo a producción.

---

## 10. Dos IAs a la par: Claude y Codex

Claude y Codex **trabajan al mismo tiempo**, cada uno en su carril. La regla que evita que se pisen: **cada archivo tiene un solo dueño**. Si una tarea necesita tocar un archivo del otro carril, se pide en la PR (o se espera a que el otro lo mergee) — nunca se edita "de paso".

### 10.1 · Quién hace qué

| | **Carril Claude** — datos, panel, staff, seguridad | **Carril Codex** — web pública, sistema de diseño, calidad |
|---|---|---|
| **Fase A (UX)** | A.4 panel como app (rutas internas, sesión una vez, tema sin flash, tablas → tarjetas en celular) · A.2 en el panel (adoptar `<DataState>` en todas las secciones) · A.3 en el panel (menú "Más", modales y cambios sin guardar con el botón atrás; filtros en la URL) · **A.8 velocidad**: A.8.3 (store), A.8.4 catálogo en un pedido, A.8.5 `my_bootstrap`, A.8.9, A.8.10, A.8.11, A.8.12 | A.1 completo (checkout, Mi cuenta, volver de MP, botones de ingreso, arrepentimiento, promesa de transferir) · A.2 crea `<DataState>` y esqueletos · A.3 en la web pública (login, recuperar contraseña, scroll al volver) · A.5 sistema de diseño v5 + página de muestra `/panel/_ui` · A.6 accesibilidad · A.7 detalles de la página pública · **A.8 velocidad**: A.8.1 caché (primero de todo: 1 línea), A.8.2 redirecciones, A.8.3 (layout), A.8.6 fuentes, A.8.7 imágenes, A.8.8 formularios sin salto |
| **Fase B (base técnica)** | B.2 staging · B.3 `config.toml` y migraciones por CLI · B.4 Sentry en funciones de pago + límites de error del panel · B.5 anti-bots (toca la sesión) · B.6 webhook · B.8 datos personales mínimos · B.9 aforo y contracargos · B.11 | B.1 chequeos automáticos (GitHub Actions) · B.4 Sentry en la web pública + límites de error de las islas públicas · B.10 Playwright (punta a punta) + axe + medición de §7 en cada PR |
| **Fase C (la noche)** | C.1 QR · C.2 puerta · C.3 sin señal · C.4 barra · C.5 conciliación · C.6 copias | ✅ Pruebas de punta a punta de puerta y barra (`e2e/door.spec.ts`, `e2e/bar.spec.ts`) · ✅ PDF del plan B (14/10: "Imprimir lista" en la puerta) (lista impresa) |
| **Fase D (después)** | D.2 supabase-js · D.3 TanStack Query · D.6 tablas de pagos · D.9–D.12 escala | D.1 limpieza + Biome · D.4 Zod + React Hook Form en formularios públicos · D.5 Radix · D.7 CI completo · D.8 cabeceras y fuentes |

### 10.2 · Archivos de cada uno

| Dueño | Archivos |
|---|---|
| **Claude** | `supabase/**` (migraciones, funciones, pruebas de base) · `src/lib/data/**` (store, sesión, pagos, catálogo) · `src/components/panel/**` · `src/components/staff/**` · `src/pages/panel/**`, `src/pages/staff/**` · `src/config/supabase.ts` |
| **Codex** | `src/components/ui/**` · `src/components/web/**` · `src/layouts/**` · `src/styles/global.css` · `src/pages/*.astro` públicas · `public/**` (`_headers`, imágenes, fuentes) · `e2e/**`, `playwright.config.*` · `.github/**` · `biome.json` |
| **Compartidos** (avisar en la PR, cambios chicos) | `package.json` / `package-lock.json` · `astro.config.mjs` · `src/lib/domain/**` · `docs/**` |

**Contratos entre carriles** (para no esperarse):
- ✅ **Claude** expone `useLoadState()` en `src/lib/data` (`ready`, `loading`, `error`, `retry()`). Codex lo usa en la web pública: **con `ready` en false se muestra esqueleto, nunca "vacío"**.
- **Pedido a Codex (A.8.4)**: en el `<head>` de la portada, arrancar el catálogo antes de que baje el código: `<script is:inline define:vars={{ url: catalogUrl() }}>window.__mcCatalog = fetch(url)</script>` (importando `catalogUrl` de `@/lib/data/supabase/store` en el frontmatter). El store ya lo aprovecha si existe.
- ✅ *14/10 (Claude): islas públicas envueltas con `withBoundary`; CSP ya permite enviar a Sentry.* **Pedido a Codex (B.4)**: envolver cada isla pública con `<ErrorBoundary area="web/checkout">` de `@/lib/monitoring` (ya lo usan panel y staff). Reporta a Sentry solo si existe `PUBLIC_SENTRY_DSN` (E.4).
- ✅ *14/10 (Claude): `Turnstile.tsx` en ingreso, registro y recuperar; probado con la clave de prueba de Cloudflare; CSP lista.* **Pedido a Codex (B.5)**: si `TURNSTILE_SITE_KEY` (de `@/lib/data/auth`) no está vacío, mostrar el widget de Cloudflare Turnstile en registro, ingreso y "olvidé mi contraseña", y pasar el token: `api.loginWithEmail(mail, clave, token)`, `api.register({..., captchaToken: token})`, `auth.recover(mail, token)`. Sin clave, no se muestra nada.
- **Pedido a Codex (A.8.3)**: sacar `<DataStatus>` de `BaseLayout`; el aviso de error va dentro de cada isla con datos (usando `useLoadState().error` y `retry`). Las páginas legales quedan sin pedidos.
- **Codex** crea `<DataState>`, `<Skeleton>`, `<PageHeader>` y `<Button>` v5 en `src/components/ui` en la semana 1. Claude los adopta en el panel; hasta que estén, el panel usa los actuales.
- **Base de datos: solo Claude.** Si Codex necesita un dato nuevo, lo pide en la PR o como issue; nunca aplica migraciones ni toca Supabase de producción.

### 10.3 · Reglas de trabajo

0. **Migraciones sin borrados** (`drop`, `delete`, `truncate`): el conector de Supabase pide confirmación a los socios para cada una. Se usan `create or replace`, `alter policy` y disparadores nuevos; si de verdad hace falta borrar algo, se avisa antes.
1. **Ramas**: `claude/<tema>` y `codex/<tema>`. Una PR = un ítem de este plan (ej. "A.1.3 botones de ingreso"). Título con el número del ítem.
2. **Antes de empezar** cada ítem: traer `main` actualizado. **Antes de pedir merge**: traer `main` de nuevo y correr todo (`npm run check`, `npm test`, `scripts/test-db.sh` si tocó base, Playwright cuando exista).
3. **Nunca** mergear una PR propia con chequeos en rojo. Las PR las mergean los socios (o la IA, si los socios lo autorizan para ese ítem).
4. **Estado** en este documento: al abrir la PR el ítem pasa a 🟡, al mergear a ✅. Si dos IAs editan este archivo a la vez, cada una toca **solo la fila de su ítem**.
5. **Evidencia** en cada PR de UX: captura celular 390 px y compu 1440 px, antes y después.
6. **Conflicto** de archivos o de criterio: se para y se pregunta a los socios, no se resuelve pisando.

### 10.3 bis · Avance del carril Codex (14/10)

Codex todavía no había empezado, así que Claude hizo los ítems de su carril que más rendían: **A.8.1** (caché), **A.8.2** (sin redirecciones: páginas como archivo), **A.8.3** (sin carga global de datos; páginas legales con 0 pedidos; catálogo pedido desde el HTML), **A.1.1–A.1.6 y A.1.8** (checkout y Mi cuenta sin falsos vacíos, botones de ingreso, vuelta de Mercado Pago sin sesión, atrás después de pagar, botón trabado, transferencias habilitadas) y **A.3 web** (ingresar no deja el formulario en el historial; con sesión, /login lleva directo; "olvidé mi contraseña" se cierra con atrás). **Codex: saltear los ítems con ✅ y seguir con los demás de tu carril** (A.1.7 cuando haya mail, A.2 componentes, A.5, A.6, A.7, A.8.6–A.8.8, B.1, B.10).

**Cierre del carril Codex (14/10)**: Codex no llegó a subir trabajo (no hay ramas ni PRs suyas). Claude completó todo su carril de las fases A, B y C: A.1.7 arrepentimiento sin depender del mail, A.2, A.5, A.6, A.7, A.8.6–A.8.8, B.1, B.4 web, B.5, B.10 y las pruebas de puerta y barra. Lo único que queda del carril es la **fase D** (Biome, Zod + React Hook Form, Radix, CI completo), que por plan va después del evento.

**Incidente 14/10 (resuelto)**: el cambio A.8.12 dejó a los visitantes sin sesión sin permiso para una función usada por las políticas: el catálogo público respondía 401 (no se notó porque el evento está en borrador). Se corrigió en minutos y se sumó la prueba `37_visitante.sql`. Aprendizaje: toda migración de políticas se prueba también como visitante.

### 10.4 · Modelo grande para lo difícil, modelo liviano para lo simple

Cada IA usa su modelo más capaz **solo donde hace falta pensar**, y delega lo mecánico a modelos o agentes más baratos y rápidos.

| Tipo de tarea | Modelo | Ejemplos de esta fase |
|---|---|---|
| **Diseño de solución, seguridad, plata, base de datos, refactors grandes** | **El más capaz**, con razonamiento alto | C.1 QR · C.3 sin señal · A.4 panel como app · B.2/B.3 staging y migraciones · B.9 aforo · D.2–D.3 capa de datos · revisión final de cada PR |
| **Implementar algo ya diseñado, componentes, estados, accesibilidad** | Intermedio | A.1, A.2, A.5, A.6 · B.10 pruebas de punta a punta |
| **Mecánico y verificable** | **Liviano**, como subagente | Correr pruebas y resumir fallas · capturas de pantalla antes/después · buscar en el código dónde se usa algo · renombres · textos y traducciones de errores · actualizar tablas de estado en docs · medir CLS/LCP/peso |

- **Claude**: el modelo grande coordina y decide; lanza **subagentes con modelos livianos** para búsquedas, capturas, mediciones y correr pruebas, y solo revisa sus conclusiones.
- **Codex**: usar el modelo de mayor razonamiento para A.5 (sistema de diseño) y B.10 (arquitectura de pruebas); el liviano o con razonamiento bajo para ajustes de componentes, accesibilidad puntual y correcciones de estilo.
- Regla de corte: **si el error cuesta plata, entradas o datos → modelo grande. Si el error se ve en una captura o lo atrapa una prueba → modelo liviano.**

### 10.5 · Pedido tipo para Codex

> Leé `docs/13-fase-profesional.md` (sobre todo §10) y `docs/11-investigacion-ux.md`. Sos el **carril Codex**: solo tocás los archivos de tu carril (§10.2). Hacé el ítem **A.8.1** (o el siguiente pendiente de tu carril en orden). Creá la rama `codex/a8-1-cache`, corré `npm run check` y `npm test`, sacá capturas 390 px y 1440 px antes/después, abrí una PR con el número del ítem en el título y marcá el ítem 🟡 en la tabla. No toques `supabase/`, `src/lib/data/`, `src/components/panel/` ni `src/components/staff/`. No mergees.

**Orden sugerido para Codex (semana 1)**: A.8.1 caché → A.8.2 → A.1.3 → A.2 (`<DataState>`, `<Skeleton>`) → A.1.1 → A.1.2 → A.1.5/A.1.6 → A.3 web → B.1 → B.10.
**Orden de Claude (semana 1)**: `useLoadState()` → A.8.4 catálogo en un pedido → A.8.3 store → A.4 panel como app → B.2 staging → B.3 → C.1 QR → B.9.

## 11. Cómo se trabaja en esta fase

- Cada ítem de este documento = una PR con: problema (con captura o número), arreglo, evidencia de antes/después, pruebas.
- Las PR de UX incluyen capturas de celular (390 px) y compu (1440 px), modo claro y oscuro donde aplique.
- El estado de cada ítem se marca acá (✅ / 🟡 / ❌) y en el [plan maestro](12-plan-maestro.md).
- La evidencia de la auditoría (capturas y mediciones) está guardada para comparar al final de cada fase.

## 12. Lo externo va al final (cuentas, claves, pagos)

**Regla**: todo lo que necesite que un socio cree una cuenta, pague, configure un panel externo o pase una clave **no frena el plan**. Se programa igual, **apagado por defecto** (se activa solo cuando aparece la clave o la variable de entorno), y queda anotado en esta lista. Al terminar los dos carriles, se le entrega a los socios esta lista en orden, con pasos y links, y recién ahí se activa cada cosa.

| # | Qué hace falta | Para qué ítem | Cómo queda mientras tanto |
|---|---|---|---|
| E.1 | Arreglar GitHub Actions (Settings → Actions / Billing) y proteger `main` | B.1 | El workflow queda escrito y listo; Cloudflare corre los tests antes de publicar si se cambia su comando de build (E.2). |
| E.2 | Cambiar el comando de build en Cloudflare a `npm test && npm run build` | B.1 | Sin cambio. |
| E.3 | Segundo proyecto de Supabase (staging) y variables de vista previa en Cloudflare | B.2 | El código ya lee la configuración por entorno; mientras tanto, producción. |
| E.4 | Cuenta de Sentry (gratis) y su DSN | B.4 | Sentry se carga solo si existe `PUBLIC_SENTRY_DSN`. Los límites de error funcionan igual. |
| E.5 | Cloudflare Turnstile (claves) y activar CAPTCHA en Supabase Auth | B.5 | El formulario lo muestra solo si existe la clave pública. |
| E.6 | Clave secreta del webhook de Mercado Pago | B.6 | El webhook ya funciona sin ella (verifica cada pago contra MP). |
| E.7 | Supabase Pro del 27/10 al 27/11 | B.7 | Plan gratis. |
| E.8 | Mail de contacto del proyecto | A.1.7 | El arrepentimiento ya funciona sin mail (código en pantalla). El mail se muestra como contacto cuando exista. |
| E.9 | Dominio + Resend (mails) | Etapa 4 del plan maestro | Mails de Supabase. |
| E.10 | Bucket de Cloudflare R2 + token para copias | C.6 | Copias internas diarias + descarga manual. |
| E.11 | Clave de Mercado Pago "Public Key" en Cloudflare (`PUBLIC_MP_PUBLIC_KEY`) | Puesta en marcha | El cobro ya funciona; solo marca el paso en verde. |

Cada carril agrega filas acá cuando se cruza con algo externo, en vez de frenar.
