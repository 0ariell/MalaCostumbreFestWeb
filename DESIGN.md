---
name: Mala Costumbre
description: El board de la fiesta y las herramientas Backstage.
colors:
  web-black: "#000000"
  paper: "#ffffff"
  paper-ink: "#0b0812"
  chrome: "#d6ccff"
  ink: "#f1edfa"
  surface: "#120c1c"
  line-strong: "rgb(214 204 255 / 0.2)"
  panel-dark-bg: "#100e16"
  panel-dark-surface: "#1a1722"
  panel-dark-surface-2: "#221e2e"
  panel-dark-surface-3: "#30283f"
  panel-dark-line: "rgb(226 217 250 / .10)"
  panel-dark-line-strong: "rgb(226 217 250 / .22)"
  panel-dark-ink: "#f3effa"
  panel-dark-muted: "#b4adc3"
  panel-dark-faint: "#9b92ad"
  panel-dark-chrome: "#d5c5f7"
  panel-dark-on-chrome: "#120a1f"
  panel-light-bg: "#f3f1f7"
  panel-light-surface: "#ffffff"
  panel-light-surface-2: "#f5f2fa"
  panel-light-surface-3: "#e9e2f5"
  panel-light-line: "rgb(69 46 103 / .10)"
  panel-light-line-strong: "rgb(69 46 103 / .22)"
  panel-light-ink: "#211b2f"
  panel-light-muted: "#675d78"
  panel-light-faint: "#736782"
  panel-light-chrome: "#5e37b7"
  panel-light-on-chrome: "#ffffff"
  panel-hero: "#d5caf1"
  panel-hero-ink: "#291d43"
  panel-hero-muted: "#5b4c71"
typography:
  body:
    fontFamily: '"Archivo", "Helvetica Neue", Arial, sans-serif'
    fontSize: "16px"
    lineHeight: 1.5
  flyer:
    fontFamily: '"Archivo", "Helvetica Neue", Arial, sans-serif'
    fontWeight: 800
    lineHeight: 0.9
    letterSpacing: "-0.005em"
    fontVariation: '"wdth" 62'
  panel-page:
    fontFamily: '"Archivo", "Helvetica Neue", Arial, sans-serif'
    fontSize: "clamp(28px, 2.7vw, 36px)"
    fontWeight: 650
    lineHeight: 1.15
    letterSpacing: "-0.04em"
    fontVariation: '"wdth" 110'
  panel-section:
    fontFamily: '"Archivo", "Helvetica Neue", Arial, sans-serif'
    fontSize: "16px"
    fontWeight: 600
    letterSpacing: "-0.02em"
rounded:
  ctl: "10px"
  box: "16px"
  plate: "18px"
  pill: "9999px"
  panel-box: "20px"
  panel-control: "12px"
  panel-hero: "22px"
  panel-dialog: "24px"
  panel-tab: "15px"
  panel-stat: "18px"
  panel-table: "16px"
spacing:
  panel-gap-small: "12px"
  panel-gap: "16px"
  panel-section-gap: "24px"
  panel-work-gap: "28px"
components:
  button-public:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.web-black}"
    rounded: "{rounded.pill}"
    height: "56px"
    padding: "0 28px"
  button-public-outline:
    backgroundColor: transparent
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    height: "56px"
    padding: "0 28px"
  button-panel:
    backgroundColor: "{colors.panel-dark-chrome}"
    textColor: "{colors.panel-dark-on-chrome}"
    rounded: "{rounded.panel-control}"
    height: "44px"
    padding: "0 20px"
  panel-hero:
    backgroundColor: "{colors.panel-hero}"
    textColor: "{colors.panel-hero-ink}"
    rounded: "{rounded.panel-hero}"
    padding: "26px"
  panel-input:
    rounded: "{rounded.panel-control}"
    height: "46px"
  plate:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.paper-ink}"
    rounded: "{rounded.plate}"
---

# Diseño · Mala Costumbre

## Overview

**Creative North Star: "A · Backstage"**

La web es la fiesta; el panel y el staff son herramientas de producción. La identidad pública conserva el board negro, la placa blanca, el humo y Archivo angosto. Staff conserva su densidad mínima y contraste para operar de noche.

El panel construido trabaja como un dossier de producción: grafito violeta, superficies berenjena y cromo lila, o perla en tema claro. La jerarquía combina una portada asimétrica con tarjetas de cifras y listas agrupadas. Esta expresión del panel no reemplaza la identidad pública ni el sistema de staff.

**Key Characteristics:**
- Archivo variable y cifras tabulares.
- Recaudación dominante, cifras secundarias y listas operativas diferenciadas.
- Navegación por rol, selección compartida y búsqueda local de secciones.
- Profundidad contenida y movimiento que respeta la preferencia del usuario.

## Colors

La paleta conserva cromo para acción y selección, y los colores semánticos para estados. Los tokens `panel-dark-*` y `panel-light-*` del frontmatter registran el tema construido; `panel-hero` conserva el mismo fondo en ambos temas. Los valores light de tinta, cromo y on-chrome se heredan de `global.css`; el resto del panel se redefine en `panel.css`.

**The Estado Rule.** Verde, rojo y ámbar comunican estados operativos; no sustituyen al cromo como acento de navegación.

## Typography

Archivo variable, con Helvetica Neue / Arial como fallback. La web mantiene flyer al ancho 62 % y marca al 125 %; las herramientas usan ancho 110 % en títulos y cifras cuando lo define la primitiva. Código y DNI conservan la familia monoespaciada compartida.

El panel usa título de página `panel-page`, secciones `panel-section`, texto de apoyo de 14 px con interlínea 1.6 y etiquetas de 10–13 px. La recaudación va de 34 a 48 px en escritorio y a 42 px en móvil; cifras de portada secundarias de 30–42 px, reducidas a 28 px en móvil (barra 22–28 px). `Stat` conserva 26 px móvil y 32 px desde 640 px, con variantes densas de 28/24/22 px según cantidad. Campos: 16 px por debajo de 640 px y 14 px desde allí; resultados de búsqueda: título de 14 px, grupo de 11 px.

## Layout

El panel tiene contenido de hasta 1280 px, padding horizontal de 16/32/40/48 px según breakpoint. Desde 1024 px, lateral de 256 px y barra de ubicación sticky de 72 px; desde 1280 px el lateral mide 272 px. En móvil hay cabecera de 64 px, navegación inferior flotante con safe area y espacio reservado al pie del contenido.

La portada muestra recaudación a todo el ancho y dos cifras debajo en móvil. Desde 640 px mantiene recaudación sobre dos columnas y organiza pendientes/accesos en dos columnas (1.25:1). Desde 1024 px las tres tarjetas se alinean en proporción 1.45:1:1. Las grillas genéricas de cinco/seis cifras usan tres columnas entre 1024 y 1535 px; a partir de 1536 px recuperan su fila. Ritmo de espacios: 12/16 px entre cifras, 24/28 px entre bloques y 18 px entre bloques de portada en móvil.

## Elevation & Depth

El panel combina superficies tonales con `panel-card-shadow` en tarjetas/listas y `panel-hover-shadow` al elevar enlaces de cifras 3 px, únicamente con puntero hover. Los valores exactos de ambos temas están en la extensión de sombras del sidecar. Los diálogos tienen sombra `0 24px 90px rgb(0 0 0 / .35)` y backdrop oscuro al 68 % con blur de 5 px; la navegación móvil tiene `0 8px 32px rgb(0 0 0 / .20)`. Las placas blancas de la web llevan un halo lila muy suave (`0 18px 50px` al 14 %), como la placa del evento del panel.

## Shapes

Los radios compartidos originales permanecen en web/staff. En panel: cajas/listas/entradas 20 px, controles y selección lateral 12 px, portada y contorno de navegación móvil 22 px, diálogos 24 px (solo esquinas superiores en móvil), pestañas inferiores 15 px, estadísticas 18 px (16 px en móvil), tablas y control de venta 16 px. La cuenta regresiva usa 14 px, avatar 12 px y contador de pendientes 8 px. Son contextos distintos, no un radio universal.

## Components

### Panel: comportamiento construido

- Portada: control de venta separado, recaudación en hero lila con desglose de medios de pago, aforo con progreso y saldo de barra con acceso. Pendientes y accesos son filas dentro de contenedores; el estado sin pendientes es un bloque propio.
- Menús: Inicio aparece una sola vez; grupos según roles y permisos. Con varios grupos, acordeón accesible con `aria-expanded` e `inert` al cerrar. Una única placa de selección se mueve por `transform` durante 280 ms (`cubic-bezier(.16,1,.3,1)`); `ResizeObserver` actualiza posición/tamaño al cambiar el menú. La barra móvil comparte ese patrón; Más representa las secciones fuera de sus accesos directos.
- Grupos del menú, por tarea (`src/components/panel/nav.ts`). Arriba siempre Inicio y Cambiar de fecha. Dueño, en este orden:
  **Ventas** (Todas las ventas, Transacciones, Compradores, Links de venta) · **Entradas y web** (Precios y entradas, Beneficios y premios, Editar la web, Analíticas de la web) ·
  **Equipo** (Públicas, Accesos del equipo) · **Gente** (Usuarios registrados, Personas bloqueadas) ·
  **La noche** (Escaneos de QR, Control de barra, Carta de la barra, Operación, Control de ingreso, Cobrar en barra) ·
  **La fecha** (Datos del evento, Puesta en marcha, siempre visible) · **Sistema** (Avisos al celular, Bandeja, Historial, Entorno de pruebas, Soporte técnico).
  Públicas y organizadores ven lo suyo bajo **Mi actividad**. Cada función aparece una sola vez, en el rol más específico; lo de barra o puerta solo si la fecha lo maneja.
  Dentro de un mismo menú no se repiten íconos. Palabras fijas de estado: Borrador, Venta abierta, Venta cerrada, Entradas agotadas, Terminada; el rol se llama "Dueño".
  Celular: Inicio + 2 accesos del rol + Más; puerta o barra sin ventas suman "Ingreso" o "Barra" (su app). El buscador también encuentra Cambiar de fecha y Nueva fecha.
- Búsqueda: diálogo “Buscar sección”, desde botón o Ctrl/Cmd+K cuando no hay otro diálogo abierto. Filtra nombres, nombre corto y grupo de las secciones autorizadas, ignora tildes y mayúsculas y combina palabras. No consulta compradores ni ventas. Campo enfocado al abrir, contador accesible, estado vacío, Tab/Enter para navegar y Escape o Atrás para cerrar. Al cambiar de sección el foco pasa al contenido después del cierre nativo del diálogo.
- Campos: borde fuerte y fondo del tema; foco cromo con anillo del 12 %, radio de control y alto mínimo de 46 px (búsqueda 50 px). El botón de control de venta mide 38 px en escritorio y 44 px en móvil.
- Movimiento: controles/menús 160 ms, hover de cifras y flechas 180 ms, progreso 480 ms, entrada de diálogo 200 ms y backdrop 180 ms. `prefers-reduced-motion` elimina animaciones/transiciones, desplazamiento suave y traslación de hover en el panel.

Fuente de verdad: `src/styles/global.css` (`@theme`) y, para el panel, los overrides de `src/styles/panel.css`. Primitivas: `src/components/ui/`.
Dirección elegida: **A · Backstage** (ver `docs/17-auditoria-diseno.md`). La web es la fiesta; el panel y el staff son herramientas de producción.

Los tokens del frontmatter describen las primitivas compartidas de las superficies afectadas; `global.css` y los overrides de `panel.css` conservan la autoridad de los temas. `.impeccable/design.json` extiende este archivo con estados, movimiento, breakpoints y muestras de componentes.

### Panel: voz de flyer (15/11/2026)
- **Títulos de pantalla** en la Archivo angosta y pesada de la fiesta (ancho 72 %, 800, mayúsculas, 36–56 px). Las **cifras grandes** (recaudado, aforo, saldo, `Stat`) van al 75 % y 800: recaudado 64 px en el celular y hasta 84 px en la compu, `Stat` 32/42 px.
- **Placa de lo recaudado** con el destello del logo grande y tenue en la esquina; al pasar el puntero gira 45°.
- **Tarjetas** con un filo de luz arriba en el tema oscuro; las de cifras con un degradé tonal muy suave de `surface-2` a `surface`.
- **Movimiento** (todo se apaga con "reducir movimiento"):
  - Lo único autoral: lo recaudado, el aforo y el saldo **cuentan** hasta su valor la primera vez de la sesión (900 ms). Si cambian en vivo, van del valor viejo al nuevo y destellan en cromo (`CountUp`).
  - Al entrar a una sección, el contenido llega en una ola corta (320 ms, como mucho 120 ms de demora entre bloques).
  - Las barras de progreso crecen desde cero.
  - Botones y opciones se achican un 2 % al tocarlos.
  - En la barra de abajo, la sección actual sube su ícono.
- **Controles de formulario:** `Choice` (opciones en botones en vez de listas cortas), `ToggleRow` (sí/no con explicación) y `Stepper` (− y +). Con cambios sin guardar, Guardar y Descartar quedan pegados abajo.
- **Sí/no = interruptor; acciones de un solo sentido = botón.** Un estado que se prende y se apaga (venta abierta, ventas de una pública, acceso, producto disponible, avisos) va con `Switch` (en filas y tablas) o `ToggleRow` (en formularios). Muestra el estado real, guarda al tocarlo y queda `busy` mientras guarda; si apagarlo es delicado, pide confirmar y no se mueve hasta que confirmás. Cerrar caja, archivar, borrar, anular, finalizar y las acciones masivas sobre una selección siguen siendo botones.

### Panel: rediseño v5 (16/11/2026)
El panel toma el lenguaje visual de la web.
- **Fondo:** casi negro (`#0a080f`) con un resplandor lila fijo arriba. En el tema claro, el resplandor es violeta suave.
- **Tarjeta del evento** en el menú lateral: placa lila con el nombre en letra de flyer.
- **Sección actual:** píldora lila sólida con texto oscuro, en el menú lateral y en la barra del celular (ahí con esquinas de 18 px, para que no corte las etiquetas).
- **Botones, pestañas, insignias y buscador:** píldoras.
- **Títulos de bloque** en letra de flyer (24 px, 22 px en el celular).
- **Tarjetas:** radio de 24 px y borde `line-strong`.
- **Campos:** radio de 14 px.
- En la barra del celular, "Precios y entradas" se muestra como "Entradas".

### Panel: pulido general (16/11/2026)
Criterio tomado de las skills `emil-design-eng`, `design-motion-principles` y `ui-design`: herramienta de uso diario, movimiento corto, nada en bucle salvo lo que está cargando.
- **Curvas compartidas** en `body.panel`: `--ease-out` (.23,1,.32,1), `--ease-in-out` y `--ease-drawer` (.32,.72,0,1).
- **Botones y pestañas** se achican a 0,97 al tocarlos. No se usa `transition: all`.
- **Hover** solo con puntero fino.
- **Entrada a una sección:** 240 ms, 6 px y desenfoque de 2 px.
- **Cabecera y barra de abajo del celular:** translúcidas con desenfoque, porque el contenido pasa por debajo.
- **Tablas:**
  - fila marcada al pasar el puntero;
  - bordes laterales más anchos;
  - cifras tabulares;
  - una sombra en el borde aparece solo cuando hay columnas para deslizar.
- **Desplegables:** la flecha gira y el contenido entra con un fundido de 200 ms.
- **Diálogos** aparecen desde 97 %. En el celular, la hoja "Más" sube como cajón (340 ms) y lleva una manija.
- **Avisos** suben desde abajo con `@starting-style`.
- **Carga:** brillo que recorre el bloque en vez de parpadeo.
- El punto "En vivo" ya no late: un anillo fijo alcanza.

### Staff: barra, puerta y escáner (16/11/2026)
Mismo lenguaje que el panel v5, en `src/styles/staff.css` (`body.staff`).
- **Fondo** casi negro con un resplandor lila suave arriba.
- **Letra de flyer** en títulos, en el nombre de la caja/puerta, en las categorías de la carta y en el total del pedido (44 px en el celular).
- **Botones píldora** que se achican a 0,97 al tocarlos. Los productos de la carta se achican a 0,96.
- **Cuadro de resultado** de la puerta: radio de 26 px y sombra.
- **El resultado del escaneo no se anima:** se ve cientos de veces por noche y tiene que estar al instante.
- Con "reducir movimiento" no hay escala.

### Reglas Backstage
- **Cabecera de staff en una sola línea:** nombre y estado (señal, pendientes). Todo lo demás (pantalla completa, cierre, cambiar nombre, panel, salir) va en el menú "⋯".
- **La tarea ocupa la pantalla.** En la barra, la carta es una grilla plana; el pedido y el cobro van fijos abajo en el celular y como columna en la compu.
- **Staff sin tarjetas para agrupar.** En staff, las secciones llevan un rótulo chico en mayúsculas y las listas son filas. El panel usa tarjetas jerarquizadas y listas dentro de contenedores.
- **Selección:** fondo `chrome/15` con anillo `chrome` y un contador en una píldora sólida.
- **Primario deshabilitado:** solo contorno, sin relleno. Nunca se confunde con uno activo.
- **El número de la plata manda:** 32 px, ancho 110 %, tabular.
- **Sin emojis como íconos:** el texto alcanza ("Efectivo", "Transferencia"), y cuando hace falta un ícono se usa el set de `Icon.tsx`.
- **Escaneo a pantalla completa como diálogo,** con un "Cancelar" grande.

Estado de la implementación:
- [x] Barra
- [x] Escáner y puerta: cabecera de una línea, secciones con rótulo y cifras en franja
- [x] Panel: oscuro por defecto, claro persistido como alternativa; portada con recaudación dominante, grilla de tarjetas de cifras y "Para resolver" como lista agrupada
- [x] Precios y entradas: tarjetas siempre abiertas, precio y cupo editables en el lugar (ver "Precios y entradas" abajo)
- [x] Puesta en marcha: una lista, no una tarjeta por paso
- [x] Web: carrito vacío a pantalla, sin repetir la marca arriba en el celular

### Barra: cajas y control
- **En vivo:** la cabecera muestra con quién está conectada la caja ("En vivo con 1 celular"). Menú → "Conectar un celular" muestra un QR grande con tres pasos. El celular-escáner tiene una sola acción grande ("Escanear QR del cliente") y abajo el pedido de la caja, solo para mirar; avisa "Cobrado" cuando la caja cobra. Sin señal, cada equipo sigue solo.
- **Una caja por persona.** Antes de cobrar se abre con el fondo (pantalla "Abrí tu caja"); con $0 hay que marcarlo a propósito. Sin caja abierta no hay carta.
- **Cierre a ciegas:** el barman cuenta y carga; recién después ve "Faltan / Sobran / Justa" con lo que debía haber. No hay segundo intento. No hay totales acumulados de efectivo en su pantalla.
- **Deshacer:** siempre con motivo; los comunes son un toque ("Me equivoqué de producto"…), "Otro motivo" abre el campo. Pasados los 5 minutos el botón dice "Pedir anulación al encargado".
- **Encargado:** menú "Cajas y pedidos" (y una píldora "N pedidos" en la cabecera). Por caja: lo que debería tener en grande, "Retirar plata" primario y "Cerrar su caja" secundario. No retira de su propia caja.
- **Panel → Control de barra:** grilla de tarjetas de cifras, "Para revisar" (alertas ordenadas, con punto rojo o ámbar y un texto "Importante / Mirar"), pedidos para deshacer y una lista de cajas que se abren para ver anulaciones, retiros y la nota del dueño. Abajo, el inventario (producto por producto: al abrir, entraron, rotas, vendidas, debería quedar, al cerrar, diferencia valorizada). Umbrales en `src/lib/domain/barControl.ts`.

### Web pública: "El board"
La web vende; el panel y el staff operan (Backstage). La web es el arte de la marca hecho sistema (`public/brand/mala-costumbre-ttf-board.jpg`). Piezas en `src/components/web/ui.tsx` y clases en `global.css` (`body.web`).

**Base**
- **Fondo y color:** negro de verdad (#000), humo de fondo y el cromo del logo. El lila solo marca "elegido" o lo que apura.
- **Voz:** `.flyer` (Archivo al 62 %, 800, mayúsculas) para todos los títulos (`Flyer`) y Archivo normal para leer. La letra ancha (`.display`) queda solo para la palabra "Mala Costumbre" de la marca.

**Superficies**
- **Placa** (`Plate`, `.plate`): blanca con texto negro, para lo importante de cada pantalla y nada más:
  - la tanda que se vende;
  - el pase con QR (el QR se lee mejor sobre blanco);
  - el talón de la compra;
  - los datos para transferir;
  - la cuenta regresiva.
- **Lo demás:** filas sobre negro con líneas finas (`Rows`/`Row`). No hay tarjetas con borde violeta.

**Marcas del board**
- `.board-frame`: cuatro esquinas finas, solo para momentos clave (compra lista, beneficio, 404, estados vacíos); ocultas por debajo de 1024 px. La portada usa su propia composición responsive.
- `.board-mark`: reservado a composiciones del board en compu; la portada responsive no lleva rótulos de esquina. Nunca como etiqueta arriba de un título.

**Componentes**
- **Botones** (`Pill`/`PillLink`): blanco para la acción principal, contorno para las secundarias, cromo para la selección y fondo oscuro sobre placas blancas. Las acciones compactas tienen al menos 44 px de alto y los controles de ícono miden 44 × 44 px. El foco se distingue en fondos oscuros y claros. Las acciones deshabilitadas quedan en contorno.
- **Cuenta:** «Acceder» y el avatar abren un panel de hasta 224 px con filas de 44 px, texto de 14 px y una indicación de página actual. Se cierra con Escape, al salir con Tab o al tocar afuera.
- **Campos:** en caja (radio 14 px, borde `line-strong`, fondo apenas más claro), texto de 17 px; con el foco, borde cromo y anillo cromo del 18 % (como el panel). Casilla propia (`Check`) y opciones en fila con punto (`ChoiceRow`).
- **Capítulos** (`ChapterRail`): nombres tocables en píldoras con borde; el actual tiene fondo cromo y texto negro, acompañado por una sola línea cromo que avanza. La portada móvil ofrece Fecha, Entradas, VIP cuando hay productos y La noche. La compra conserva Tus datos, Pago, Listo como indicadores. El capítulo actual sale de lo que se ve (IntersectionObserver), no de una animación.
- **Vibe en checkout:** “¿Cornudo o infiel?” sigue siendo opcional y compacto; dos píldoras con punto y `aria-pressed`, cromo al elegir y contorno al descansar. Un segundo toque quita la selección. No ocupa un capítulo de la portada ni altera la compra.

**Pantallas**
- **Portada** (`StoryLanding`):
  - desde 1024 px, evento e inventario en dos columnas dentro de un ancho máximo de 1400 px: logo real, fecha, lugar y cuenta regresiva a la izquierda; General / Mesas y VIP y productos a la derecha. El inventario es un solo contenedor con borde fino y radio de 22 px; no se encierra la web en un teléfono;
  - por debajo de 1024 px, el flyer en capítulos: se toca a la derecha o a la izquierda, se desliza, o se usan el teclado y los nombres;
  - se compra adentro, con la barra de pago fija (`CartBar`);
  - no avanza sola;
  - “La noche se nos hizo mala costumbre…” es la única frase de marca de la portada, una vez por composición;
  - "que se agota" solo con datos reales.
- **Mapa de Sucht** (`VenueMap`): el plano del lugar dibujado en neón violeta (el arte que mandó la organización, rehecho en SVG). Es el único brillo de la web además del humo. En el capítulo VIP, al final de la lista y plegado ("Mapa de mesas", se despliega al tocar y la lista baja hasta él): tocar una mesa la elige (igual que "Reservar"); la elegida queda cromo con texto negro. Vendida: la mesa se apaga y queda rayada, con "Vendida" en cromo (sin rojo: no es un error). Todas vendidas: se apaga el lugar y en la pista se prende "Sold out" como tubo de neón, con un parpadeo al encender (quieto con `prefers-reduced-motion`). En la lista, lo que se puede comprar va arriba y lo vendido abajo, en placas chicas rayadas con el sello "Vendida". Sin mesas (estén cuales estén): cartel de neón "Sold out" arriba de toda la sección VIP, y el acceso desde Entradas lo avisa. También se abre en grande desde La noche ("Mapa de Sucht"), solo para mirar. Las mesas se ubican por nombre: LA MALA, RAKATA, GASOLINA, SAFAERA, PERREO, ROMPE, REPLAY.
- **Tira de géneros:** Reggaeton · Perreo · Bellakeo sobre cromo, con Pausar / Reanudar visible; recorrido lineal de 32 s. Con `prefers-reduced-motion` queda quieta, y el carrusel cambia sin desplazamiento suave.
- **Debajo de la portada:** tira de géneros y preguntas; sin encuesta de portada.
- **Checkout preparado:** código de pública visible; la selección inválida, sin disponibilidad suficiente o con venta cerrada muestra “Revisá tu selección” antes del formulario, con “Elegir entradas” y “Vaciar carrito”.
- **Pie:** +18, términos, privacidad y botón de arrepentimiento (obligatorio). Nada más.

**Prohibido en la web**
- Tarjetas de plantilla.
- Emojis como íconos.
- Etiquetas en mayúsculas espaciadas arriba de los títulos.
- Texto con fondo al estilo IG.
- Stickers girados.
- Avance automático.
- Repetir la marca o el eslogan para llenar.

**Verificación:** el recorrido `TOUR=1 OUT=/carpeta npx playwright test e2e/tour` saca todas las pantallas públicas en celular y compu.

### Web: ambiente de pista (25/11/2026)
**Cargas y movimiento (25/11/2026):** `LoadingState` comparte el destello de la marca y mensajes según la tarea.
La portada conserva el logo completo y suma dos segundos después de recibir los datos, una sola vez por visita;
los errores y el editor no esperan. La pantalla de carga tiene una entrada breve propia, seguida por las entradas del
contenido. Panel, staff, QR, compra, beneficios, formularios e islas antes de hidratar usan estados de carga con texto;
los esqueletos reservan el espacio y las acciones usan el indicador común. Las actualizaciones conservan los datos.
En la web, logo, títulos, navegación, botones y listas aparecen una vez al llegar a pantalla con opacidad y transform,
sin blur animado ni capas promovidas permanentemente. Los cambios de DOM se preparan juntos antes de pintar,
para que ningún título aparezca y vuelva a ocultarse. La espera continúa sin repetir su entrada al hidratar.
Se limita la cantidad
de entradas simultáneas y las listas escalonan como máximo seis elementos. Al terminar, la animación no retiene un
transform que cree capas o encierre controles fijos. El teclado muestra sus controles de inmediato; reducir movimiento
desactiva las entradas y los indicadores animados. La vista previa del editor permanece quieta para editar sin saltos.

**Plano de Vinicius:** el JPG original entregado por el dueño, con las mesas numeradas 1–7, se abre desde
«Mapa de mesas» al comienzo de VIP y desde «Mapa de Vinicius» en La noche. El diálogo permite ampliar el plano
y volver a ajustarlo al ancho, mantiene Cerrar visible y admite Escape. La imagen conserva sus proporciones;
los estados de disponibilidad siguen en la lista de mesas. El plano de Sucht sigue asociado a su propia sede.

Pedido del dueño: acercar Fecha y VIP a la energía del flyer de Vinicius. Dirección corregida por el dueño: sin haces,
líneas ni cuadrícula. Dentro de la portada, nebulosas violetas hechas con gradientes elípticos superpuestos y desenfoque
se funden con el negro entre los capítulos, con pocos destellos cromados. No usa imágenes de fondo ni texturas ampliadas.
La nebulosa es una sola capa fija desde el borde superior; cabecera y navegación de capítulos quedan transparentes
para que no haya cortes entre Fecha, VIP y La noche ni al llegar arriba.
La capa de fondo queda en z-index negativo dentro de body aislado, por debajo de todos los contenidos.
El logo usa el original full entregado por el dueño (`Logotipo MALA COSTUMBRE cromado púrpura.png`, 1705×922),
conservado completo en `public/brand/logo-alfa.png` y servido en WebP con transparencia. Se muestra sin máscaras,
inversión ni modo de mezcla: el alfa real integra sus bordes con la nebulosa. Las dimensiones originales reservan
su espacio desde la carga; no se recortan sus puntas ni el brillo.
Usa los tokens cromo, violeta, violeta profundo y lila, sin animaciones en bucle. Se oculta con un fondo personalizado o tema claro,
y no se superpone al video de portada. VIP amplía título y precios en Archivo angosto y conserva las acciones blancas;
las opciones usan una superficie violeta profunda y la selección sigue en cromo sólido. El panel y staff conservan su estilo.
El título y las descripciones de la portada siguen la noche seleccionada, con el mismo formato que el Worker. El HTML
estático queda sin una fecha fija y la pantalla de espera mantiene sus etiquetas sin fecha ni lugar.

### Web: misma terminación que el panel (20/11/2026)
Pedido del dueño: aplicar el sistema del panel a la web de venta **sin cambiar disposición ni la voz de la fiesta**. Criterio de las
skills `impeccable` (polish), `emil-design-eng` y `web-design-guidelines`. Solo estilo, en `global.css` y `Pill` (`web/ui.tsx`):
- **Curvas compartidas** en `:root` (`--ease-out`, `--ease-in-out`, `--ease-drawer`), las mismas del panel.
- **Toque:** píldoras y botones redondos se achican a 0,97 (filas anchas a 0,99) con la propiedad `scale`, para no pisar `translate`.
- **Diálogos** desde 97 % con fondo oscurecido y desenfocado; en el celular suben como hoja (340 ms).
- **Desplegables** con flecha que gira y contenido que entra con un fundido de 200 ms (el menú de cuenta conserva el suyo).
- **Carga:** brillo que recorre el bloque en vez de parpadeo. Con "reducir movimiento" todo queda quieto.

### Web: superficies inspiradas en el panel (20/11/2026)
Pedido del dueño: estilizar la web de venta con el lenguaje del panel, conservando la estructura y la voz de la fiesta.
- **Fondo:** negro con el resplandor lila fijo arriba del panel. **Cabecera** translúcida con desenfoque.
- **Tarjeta (`.web-card`):** degradé tonal `#17121f → #0e0b14`, borde `line-strong`, radio 20 px (24 px `.web-card-xl`), filo de luz arriba y sombra profunda. Para tandas que no son la activa, "¿Vienen en grupo?", el inventario en compu, Mi cuenta, beneficios y premios. Agotada/cerrada: `.web-card-off` (apagada, sin sombra). La placa blanca sigue siendo lo importante.
- **Formas de pago:** cada una es una tarjeta; la elegida, borde y anillo cromo.
- **Pestañas de Mi cuenta:** píldora segmentada, la elegida en cromo sólido.
- **Barra de pago (`.web-dock`):** flota abajo como píldora translúcida, igual que la barra del celular del panel.

### Web: cuenta y animaciones (20/11/2026, pedido del dueño)
- **Menú de cuenta** (`AccountLink`): con sesión, círculo cromo con la inicial; sin sesión, "Acceder". El panel baja (clip + escala desde 95 %) y las opciones caen una tras otra en letra de flyer de 34 px; la página actual va en cromo. Cerrar sesión, chico abajo.
- **Mi cuenta:** sin el botón "Mis datos" (repetía la pestaña). Pestañas en letra de flyer con una barra cromo que se desliza (380 ms). Cada panel entra con un fundido corto. El pase lleva una franja cromo arriba y "cae" en su lugar (640 ms, cada pase 90 ms después). Opciones de la entrada a la vista. El saldo cuenta hasta su valor (`CountUp`).
- **Aparecer al llegar** (`src/lib/reveal.ts`): `data-reveal` (un bloque) y `data-reveal-list` (sus hijos, escalonados) entran al llegar a la pantalla, también al deslizar los capítulos en el celular. Se marca con `data-in`; sin IntersectionObserver o con "reducir movimiento" no se esconde nada.

### Precios y entradas (`/panel/entradas`, 22/11/2026)
- **Encabezado:** una sola acción, "Nueva entrada"; Ordenar, Seleccionar varias y Ver archivadas van en el "⋯". Debajo, una línea con los lugares cargados por sector (`Sala común 285/300 · VIP 100/100`) y "Cambiar topes". Si la fecha no vende (venta cerrada, borrador, terminada) se avisa una vez arriba y las tarjetas no dicen "En venta".
- **Filtro** con contadores (Todas · En venta · Agotadas · Ocultas · Por fuera), solo con más de 5 entradas.
- **Una tarjeta por entrada, sin acordeón:** nombre, chip de estado real (`typeState` en `batches.ts`: En venta, Próxima, Agotada, Reservada, Cerrada, Oculta, Vendida por fuera, Sin precio), chips de tipo (Sector VIP, Voucher, Gratis, Solo se regala), interruptor Visible y "⋯" (Editar entrada, Agregar tanda, vendida por fuera, Archivar).
- **Tandas como filas** siempre visibles: nombre y estado, precio grande (22 px, ancho 110 %), "vendidas/cupo" con barra fina también en el celular y una flecha que abre la hoja. La tanda en venta lleva un fondo cromo al 9 %, sin borde de color.
- **Mesas** juntas en un bloque "Mesas", una fila por mesa (dos líneas en el celular): nombre, personas y consumo, estado, precio, Visible y "⋯".
- **Edición rápida:** tocar el precio o el cupo abre debajo de la fila un editor con esos dos campos; Enter guarda, Escape cancela y el foco vuelve a donde estaba.
- **Hojas** (`Modal`: sube desde abajo en el celular): Editar entrada, Editar tanda y Nueva entrada. Lo básico arriba y un único desplegable "Avanzado" (se abre solo si ya tiene algo cargado). Un solo Guardar, pegado abajo. Cerrar con cambios pregunta "¿Descartar los cambios?" en el mismo pie, sin otra ventana encima.
- **Nueva entrada con modelos:** Entrada general con tandas (3 tandas sugeridas, precios que suben), Mesa, Voucher VIP, QR gratis y Otra; después un formulario con la tabla de tandas y un solo "Crear".
- **Palabras:** "entrada" y "tanda" (nunca "ítem"); el acceso VIP se llama "Sello VIP en la puerta"; "Cargo de servicio".
- **Movimiento:** menús 180 ms y editor 200 ms con `--ease-out`, toques a 0,98; todo se apaga con "reducir movimiento". Estilos en `src/styles/entradas.css`.

### Links de venta (`/panel/links`)
Superficie Backstage para públicas, con los mismos colores, temas, tipografía y navegación del panel. Productos y resumen se apilan en celular; desde 1280 px quedan en dos columnas, con el resumen fijo al desplazarse. General / Mesas y VIP separan el catálogo y los controles − / cantidad / + limitan la cantidad al cupo disponible.

El resumen muestra código aplicado, unidades, personas, total actual con cargos y consumo incluido; “Copiar link” es el primario, con WhatsApp y “Ver compra preparada” como secundarios. El enlace prepara la selección: no reserva ni fija precios; el servidor decide precio y cupo. Los productos o cantidades que dejaron de estar disponibles muestran una alerta y bloquean compartir. “Limpiar selección” permanece visible si el carrito original conserva cantidades, incluso cuando ya no hay productos válidos en el resumen.

### Correos de la marca
Compra, entrada recibida y reenvío comparten el marco negro, el logo real, título Archivo angosto y cromo en enlaces; cada QR va sobre una placa blanca. Nombre, tipo, cantidad de lugares y saldo de barra se leen antes de la acción “Abrir mi QR”. QR de 240 px, contenido de hasta 600 px y márgenes ajustados en celular; sin sombras decorativas. Archivo tiene fallback a Helvetica / Arial porque no todos los clientes cargan la fuente.

El botón abre el pase público mediante un token en el fragmento de la URL y no requiere cuenta. La placa mantiene el blanco para que el QR conserve contraste también en modo oscuro. Alta, recuperación e invitación usan el mismo marco y una placa de acción; sus plantillas están implementadas, pero el hook de Auth todavía no está configurado. Las capturas de correo son previews de navegador, no una certificación de todos los clientes de mail.

**Evidencia de esta actualización:** 14 capturas en `.impeccable/review/`: `home`, `catalog`, `links`, `links-stale`, `checkout`, `ticket-email` y `auth-email`, cada una en `mobile` y `desktop`. El alcance es el rediseño aprobado y los dos arreglos materiales revisados; no es una auditoría completa del sitio.

### Selección múltiple (`src/components/panel/Bulk.tsx`)
En las listas con varias cosas para cambiar (Entradas y archivadas, Accesos: invitaciones y personas, Públicas, Carta de barra, Bloqueados, Transferencias, links de Beneficios, QR de Compradores, recordatorios de Operación): casilla en cada fila, "Seleccionar todas" arriba y, con algo elegido, una barra fija abajo (arriba de la navegación en el celular) con las acciones y "Cancelar". Lo que borra, quita acceso o rechaza pide confirmar con la lista de nombres. Vos mismo no aparecés para elegir en Accesos. Con un solo ítem no hay casillas.

## Primitivas Backstage (`src/components/ui/primitives.tsx`)
- `Button` / `LinkButton`: los secundarios y ghost llevan borde visible `line-strong`; ghost conserva texto apagado y gana tinta y superficie al pasar el puntero. No depender de hover para que se reconozca una acción.
- `StatGrid` + `Stat`: en staff, una franja dividida por líneas; en el panel, una grilla de tarjetas de cifras con espacios y jerarquía propia.
- `ActionList` + `ActionCard`: filas tocables dentro de un bloque. Lo urgente lleva un punto `warn`, no un ícono en un círculo.
- `SectionLabel`: rótulo chico en mayúsculas en staff; en panel, título de sección sin mayúsculas forzadas, con link a la derecha.
- `ListBox` + `ListRow`: lista con borde.
- `EmptyState`: borde punteado, sin ícono decorativo.
- **Menú lateral del panel:** grupos planos con un solo rol y plegables con varios. La sección activa tiene una selección compartida en `surface-3`, borde y trazo cromo interior, ícono cromo y punto de estado. El evento muestra su estado con punto: verde en venta, ámbar pausada o agotada, gris en preparación.
- `Stat`: cifra de 26 px en el celular y 32 px en la compu, ancho 110 %, con la etiqueta chica arriba.
- `Switch` de entradas: dice "Visible" u "Oculta", no repite la frase arriba.

### Sistema actual
- **Tres superficies con voz propia:**
  - Web pública: oscura, con humo violeta y cromo.
  - Panel: oscuro por defecto, con claro opcional (`body.panel-light`); la elección se guarda en `mc-panel-theme`.
  - Staff: oscuro y de alto contraste.
- **Color:**
  - fondo `--color-bg`, superficies `surface/-2/-3`, líneas `line` y `line-strong`;
  - acción en `chrome`, violeta para marca y datos;
  - estados `ok`, `bad` y `warn`, que solo se usan para estados.
- **Tipografía:**
  - Archivo variable. El ancho es la firma: `.display` al 125 % para la voz de la fiesta, `.condensed` al 62 % para flyer.
  - `.title-page` y `.title-block` en las herramientas; `.code` para DNI y códigos; números tabulares.
- **Forma compartida:** radios base de 10 px en controles y 16 px en cajas; el panel los redefine según Shapes. En staff, botones de 64 px o más; en panel, campos de 46 px y controles compactos según contexto.
- **Movimiento:** corto y funcional, y siempre respeta `prefers-reduced-motion`.

### Densidad por superficie
| Superficie | Densidad | Tamaño mínimo de toque | Texto base |
|---|---|---|---|
| Web | Aireada | 48 px | 16 px |
| Panel | Media-alta, tablas en la compu | 44 px | 15–16 px |
| Staff | Mínima: una decisión por pantalla | 64 px | 18 px o más |

### Estados obligatorios en cada pantalla
Cargando, vacío (que diga qué hacer), error (en palabras humanas y con un "reintentar"), sin señal, éxito, y deshabilitado con el motivo.

### Patrones prohibidos
- Dashboard SaaS genérico: una grilla de tarjetas KPI iguales sin jerarquía.
- Tarjeta dentro de tarjeta, o una tarjeta para cada cosa. Una lista es una lista.
- Gradientes, glow o glassmorphism sin motivo. El humo pertenece a la web; el panel usa capas tonales y las sombras documentadas.
- Sombras de adorno fuera del vocabulario documentado. El panel combina capas tonales, sombra suave de tarjeta y elevación al hover; staff conserva profundidad por superficie.
- Íconos decorativos repetidos en cada fila, o emojis como íconos de interfaz en herramientas de trabajo.
- Títulos repetidos (cabecera más h1 con el mismo texto) y párrafos explicativos antes de la acción.
- Texto gris sobre gris por debajo de 4,5:1.
- Un botón que se vea igual activo que deshabilitado.
- Componentes cuya única justificación sea "verse moderno".

## Do's and Don'ts

- Do mantener recaudación, estadísticas y listas en niveles visuales distintos.
- Do aplicar los overrides del panel solo dentro de esa superficie.
- Do conservar permisos, datos y confirmaciones al extender navegación o búsqueda.
- Don't convertir cada fila de una lista en una tarjeta independiente.
- Don't aplicar al panel la antigua obligación de franja sin tarjetas de staff.
- Don't usar una captura como prueba de todos los estados, roles o transacciones.

Documentación del sistema construido actualizada el 19/10/2026. Evidencia visual: `.impeccable/review/dashboard/` (oscuro/claro, 390/1440 px; inicio, entradas, ventas y búsqueda) y `.impeccable/review/dashboard-tour/`. Veredicto independiente: **ship** al puntuar resueltas las cuatro correcciones del lote (selección, entrada repetida, tamaños móviles y foco), con recaptura secuencial 5/5 y pruebas específicas 10/10. No equivale a una nueva auditoría completa del producto. No se incorporó raster nuevo al producto.

## Gráficos del panel
Viven en `src/components/panel/Charts.tsx` (sin biblioteca): `TimeChart` (columnas en el tiempo, una o dos series apiladas), `RankBars` (ranking con barra fina) y `Segmented` (chips para elegir período o filtro).
- Colores: `--color-chart` para la serie principal y `--color-chart-bad` para rechazos. Validados con la skill dataviz (banda de luz, croma, daltonismo y contraste) en oscuro (`#8f6ef0`, `#e5484d` sobre `#120c1c`) y en claro (`#7646cc`, `#c43743` sobre blanco). No usar verde y ámbar juntos en un mismo gráfico: se confunden con daltonismo.
- Barras de 24 px como máximo, punta redondeada de 4 px y base recta, 2 px de aire entre partes apiladas, grilla de 1 px tenue con tres marcas (0, mitad, tope).
- El texto nunca va del color de la serie. Con dos series hay leyenda; con una, el título dice qué se mide.
- Detalle al pasar el dedo o el mouse, y con las flechas del teclado (Inicio/Fin para los extremos). Debajo hay una tabla oculta con lo mismo para lectores de pantalla.
- Sin datos en el período: un recuadro con la frase de qué falta, nunca un gráfico vacío con ejes.
- Estados (conciliación, rechazos) se muestran como filas con nombre y número; el color acompaña, no es lo único que distingue.


## Modo prueba
Mientras el navegador está en la fiesta de prueba, arriba de todo hay una franja amarilla (`.prueba-franja`, `#f5b544` con texto casi negro) que dice "MODO PRUEBA · nada de esto es real" y, si corresponde, "estás como …", con "Volver a mi cuenta" / "Herramientas" y "Salir de la prueba". Además un marco amarillo de 3 px rodea la pantalla. El amarillo es exclusivo de este modo: no usarlo en otra cosa.

## Aviso al escanear (puerta y barra)
Cada escaneo suena y vibra, para no tener que mirar la pantalla en la fila (`src/components/staff/feedback.ts`):
aprobado = dos tonos cortos que suben y una vibración corta; rechazado = un zumbido grave y tres vibraciones.
Un grupo esperando "¿cuántos entran?" solo da un toque corto. En iPhone el sonido arranca después del primer toque a la pantalla
y la vibración no existe en Safari (solo en Android).

## Estados: vocabulario único (22/11/2026)
Una palabra y un color por estado en todo el sistema (fuente: `src/lib/domain/status.ts`):
En venta (verde) · Próxima (lila) · Agotada (ámbar) · Cerrada (ámbar) · Oculta · Borrador · Terminada (grises) ·
Pagada (verde) · Pendiente (ámbar) · Anulada (rojo) · Devuelta · Usada · Archivada (grises).
Se juntaron sinónimos (Agotado/Sold out/No disponible/Sin stock/Vendida → Agotada; Venta abierta/Disponible/Activa → En venta;
Venta cerrada/Pausada → Cerrada; Confirmada/Verificada → Pagada; Pendiente de pago/Reservada → Pendiente; Vencida/Anulado → Anulada).
"Devuelta" queda aparte porque dice que se devolvió plata. Los chips de tipo (VIP, Mesa, Voucher, Gratis, Solo se regala,
Vendida por fuera) no son estados. El cartel de neón "Sold out" del mapa es arte de la marca, no una etiqueta.

## Una cosa, un lugar (22/11/2026)
Cada dato o ajuste se EDITA en un solo lugar; en los demás, a lo sumo se muestra o se enlaza ("Ver y gestionar").
- Precio, cupo y todo lo de una tanda: su hoja (toda la fila la abre). Sin lápices ni editores rápidos aparte.
- Mesas: el precio abre la hoja de su tanda; el ⋯ no repite "Precio y consumo".
- Venta abierta/cerrada (y programar): Inicio. El ⋯ de "¿Qué fecha?" no la repite.
- Cómo se ve una fecha en la web (en la web, decir cuántas quedan): ⋯ de "¿Qué fecha?". Datos del evento no lo repite.
- Cambiar de fecha: la fecha abierta (tarjeta del menú lateral en la compu, cabecera en el celular) y el buscador.
- Transferencias por confirmar: la lista vive en Ventas; Inicio solo avisa con un link.
Crear (Nueva fecha, Nueva entrada) no cuenta como repetición: es elegir el valor inicial.

## CRUD + archivar (23/11/2026)
Cuatro verbos, cada uno con su peso visual:
- **Borrar** = para siempre. En rojo (`danger`, `--color-bad-ink`, ícono `trash`), al final del menú y separado. Confirma con
  `useConfirmDelete` (`src/components/ui/useConfirm.tsx`): en lo importante (una fecha, una entrada) hay que escribir el
  nombre para habilitar "Borrar para siempre"; en lo chico (tanda, producto, beneficio, objetivo) alcanza el botón.
  Solo dueños y solo sin ventas, cobros ni historial: si no se puede, la opción se ve apagada pero legible (`aria-disabled`,
  sigue con foco) y la segunda línea dice por qué y qué hacer ("Tiene 35 vendidas: archivala"). El servidor vuelve a chequear.
- **Archivar** = se saca de la vista y se recupera ("Ver archivadas"). Estilo neutro, sin rojo: es reversible.
- **Anular** = deja sin efecto algo con plata (una venta, un link regalado) que queda en el historial.
- **Quitar acceso** = desactiva a una persona; su historial queda.
Dónde: ⋯ de cada fecha ("Borrar la fecha"), ⋯ de cada entrada ("Archivar" y "Borrar entrada"), hoja de la tanda
("Borrar tanda", doble toque), fila de la carta ("Borrar", solo si nunca se vendió; si no, apagar "Disponible"),
tarjeta del beneficio ("Borrar beneficio") y lista de objetivos (tacho al lado del interruptor).

## Reglamento de UX/UI para personas de afuera (24/11/2026)
Para quien no hizo el sistema: el rol **Invitado** (dueño del lugar, socio, sponsor), el que llega por un mail de invitación
y cualquier pantalla que vea alguien de afuera. Se verifica mirando la pantalla con los ojos de esa persona, en 390 y 1440,
oscuro y claro. Pantallas: `sections/Invitado.tsx`, el inicio y la cabecera de `PanelApp.tsx`, `Fechas.tsx`, `AuthForm.tsx`
y la invitación de `enviar-mails/email.ts`.
1. **Nada a la vista que no pueda usar.** Sin buscador de secciones, avisos en vivo, menús ni "Cambiar" si tiene una sola
   fecha. Ningún link puede llevar a "No tenés acceso".
2. **Dice qué es y qué no.** Arriba: qué fecha (nombre, día de la noche en palabras, lugar) y "Es solo para mirar: ves lo que
   te habilitó quien te invitó". Ningún botón que parezca cambiar algo, salvo Actualizar.
3. **Cada número con su rótulo y su unidad.** "318 de 400 en total", "96 unidades", "18 personas", "3% de los QR leídos".
   Sin abreviaturas ("u."), sin "disponibles" cuando es el total.
4. **Sin jerga interna.** Nada de "lecturas", "sin señal", "saldo de entradas", "cobrado por fuera", "equipo", "herramientas"
   ni nombres de roles internos. Si un término del negocio hace falta ("pública"), se aclara una vez: "Por pública (quién vendió)".
5. **La plata se explica.** Si un total incluye o descuenta algo, la línea de abajo lo dice ("Incluye $X cobrados fuera de la
   web · Ya descuenta $Y devueltos"). Los medios de pago dicen qué parte del total son.
6. **Vacío = un aviso por bloque, nunca ceros sueltos.** Antes de la noche, "Todavía no empezó el ingreso" en vez de 0, 0 % y
   un gráfico vacío. Cada aviso dice por qué está vacío y cuándo se va a llenar.
7. **Los errores dicen qué pasó y qué hacer**, según el caso: sin acceso (se borra lo que estaba a la vista y se ofrece
   "Ver mis fechas"), sesión vencida ("Volver a ingresar"), sin conexión (reintenta solo cuando vuelve internet), otro error
   (Reintentar). Nunca "Reintentar" para algo que no se arregla reintentando.
8. **Nunca datos viejos de algo que ya no puede ver.** Si la base dice que no tiene acceso, la pantalla se vacía en el acto.
   Si es solo la red, se mantiene lo último con la hora ("Estos son los datos de las 21:31").
9. **Si cambian sus permisos, la pantalla se acomoda sola** (cada minuto y con Actualizar), también la lista de compradores.
10. **El mail manda la persona al lugar correcto:** dice qué va a ver, que es solo para mirar, que use ese mismo mail y qué
    hacer si al entrar no ve nada. Ingreso y registro desde una invitación repiten "el mail al que te llegó la invitación".
11. **Mail equivocado o invitación cancelada:** la pantalla muestra con qué mail entró y ofrece "Ingresar con otro mail".
12. **Fechas y horas en la voz de la noche:** el día es el de la noche (antes de las 8 es la noche anterior), también en el mail.
13. **Datos personales con aviso:** donde se ven, una línea recuerda usarlos solo para lo que se pidió; solo se busca por lo
    que se ve. El dueño, al lado de los interruptores, lee en una frase "Así lo ve Carla: …".
14. **Teclado y lector de pantalla:** cada bloque es una sección con título; los gráficos tienen tabla oculta; los avisos de
    estado usan `role="alert"`/`aria-live`; el placeholder es un ejemplo, no la etiqueta.

## Editar la web (`/panel/editar-web`, 22/11/2026; v2 23/11/2026, solo dueños)
Patrones y por qué: `docs/editor-web.md`. Estilos en `src/styles/editorweb.css`.
- **Barra fija arriba:** "Qué editás" (Toda la marca o una fecha) con el estado en la misma línea (Guardando… / Cambios sin publicar: N / Igual que la web / Sin guardar: se reintenta solo), deshacer y rehacer, Celular / Computadora (en la compu), el "⋯" (Historial, Descartar cambios) y **Publicar**, la única acción principal. En el celular: [deshacer][Editar | Ver][Publicar] y el "⋯" al lado de "Qué editás".
- **Esquema de la página** (izquierda): buscador "Buscar ajuste"; "Estilo" y "Datos de la marca" arriba; después las secciones en el orden real, una lista dentro de un contenedor (no una tarjeta por fila). Cada fila: ícono en chip cromo, nombre, resumen, ojo (mostrar u ocultar) y manija (arrastrar o flechas con la manija enfocada). Portada y Entradas con candado. Tocar una fila entra a sus ajustes ("← Volver", el nombre y el ojo).
- **Vista previa** (derecha; en el celular, "Ver" a pantalla completa con botón flotante "Volver a editar"): tocar algo abre sus ajustes (en el celular, en una hoja abajo, y la web se achica arriba); doble clic edita textos simples ahí mismo (solo con mouse). Contorno lila con el nombre al pasar el mouse; lo elegido se resalta un momento. Las marcas las pone `src/components/web/editorBridge.ts`, que se baja solo en la vista previa (la portada no paga nada).
- **Estilo:** temas como mini webs; "Sacar colores del flyer" (portada de la fecha o una foto, sin subirla) y "Desde un color", con 3 propuestas que se leen bien; letras con su vibra y una muestra real; en una fecha, cada grupo dice "De la marca" o "Cambiado para esta fecha · Volver al de la marca".
- **Publicar** abre "¿Publicar los cambios?" con la lista de lo que cambia; tocar un ítem lleva al campo.
- El campo al que se llega (desde la vista previa o la búsqueda) se marca con un anillo cromo que se apaga en 1,4 s. Detalle entra en 220 ms; la hoja sube en 340 ms (`--ease-drawer`). Todo se apaga con "reducir movimiento".
- **Mesa de edición:** en escritorios amplios quedan a la vista el esquema, la vista previa y los ajustes de la selección. En pantallas más angostas se vuelve al esquema o a la hoja. La vista previa tiene tamaños de celular, tablet y computadora, permite alternar entre el borrador y lo publicado y puede apagar el inspector para probar botones con un carrito de prueba.
- **Composición por fecha:** en Portada se puede subir un logo propio, cambiar su tamaño, mover el botón en celular y mostrar u ocultar la cuenta regresiva. Los borradores anteriores siguen usando la composición original.
- **Composición visual:** cada fecha puede activar un lienzo vertical a partir de un diseño de evento o campaña. El esquema reúne secciones plegables y bloques reordenables, incluso entre secciones. El inspector de la selección separa contenido y apariencia. Celular da la base y tablet y computadora pueden sobrescribir parámetros.
- **Edición directa:** el inspector habilita controles en el lienzo para mover un bloque a una posición libre o cambiar sus medidas. Un gesto guarda un paso en el historial. Posición, capa, bordes, tipografía y animación también se pueden ajustar por pantalla. El CSS escrito aplica declaraciones a la selección y usa la misma validación que la web publicada.
- **Identidad inicial:** un proyecto nuevo parte de una identidad vacía y colores neutros. El perfil propio de Mala Costumbre se carga en su instalación. `PUBLIC_SITE_BRAND=blank` permite verificar una instalación sin esa identidad. Desde Datos de la marca se editan los logos, el nombre, el icono, la descripción, la imagen de redes y el pie.
- **Campañas:** las secciones pueden tener un horario de inicio y fin en hora de Buenos Aires. El inspector muestra también los bloques ocultos y programados, mientras que la vista previa sin inspector reproduce lo que ve el público. La venta siempre conserva un bloque conectado al catálogo de la fecha.
- **Revisión y recuperación:** antes de publicar se señalan avisos de contraste y descripciones de fotos. El respaldo JSON conserva los enlaces de los archivos y se puede importar a un borrador del mismo alcance. El autoguardado verifica el estado del servidor y pausa ante una revisión distinta, conservando la copia de la pestaña.
