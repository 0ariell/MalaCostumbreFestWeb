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
rounded:
  ctl: "10px"
  box: "16px"
  plate: "18px"
  pill: "9999px"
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
    backgroundColor: "{colors.chrome}"
    rounded: "{rounded.ctl}"
    height: "44px"
    padding: "0 20px"
  plate:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.paper-ink}"
    rounded: "{rounded.plate}"
---

# Diseño · Mala Costumbre

Fuente de verdad de los tokens: `src/styles/global.css` (`@theme`). Primitivas: `src/components/ui/`.
Dirección elegida: **A · Backstage** (ver `docs/17-auditoria-diseno.md`). La web es la fiesta; el panel y el staff son herramientas de producción.

Los tokens del frontmatter describen las primitivas compartidas de las superficies afectadas; `global.css` conserva la autoridad de los temas y sus overrides. `.impeccable/design.json` extiende este archivo con estados, movimiento, breakpoints y muestras de componentes.

## Reglas Backstage
- **Cabecera de staff en una sola línea:** nombre y estado (señal, pendientes). Todo lo demás (pantalla completa, cierre, cambiar nombre, panel, salir) va en el menú "⋯".
- **La tarea ocupa la pantalla.** En la barra, la carta es una grilla plana; el pedido y el cobro van fijos abajo en el celular y como columna en la compu.
- **Sin tarjetas para agrupar.** Las secciones llevan un rótulo chico en mayúsculas y las listas son filas.
- **Selección:** fondo `chrome/15` con anillo `chrome` y un contador en una píldora sólida.
- **Primario deshabilitado:** solo contorno, sin relleno. Nunca se confunde con uno activo.
- **El número de la plata manda:** 32 px, ancho 110 %, tabular.
- **Sin emojis como íconos:** el texto alcanza ("Efectivo", "Transferencia"), y cuando hace falta un ícono se usa el set de `Icon.tsx`.
- **Escaneo a pantalla completa como diálogo,** con un "Cancelar" grande.

Estado de la implementación:
- [x] Barra
- [x] Escáner y puerta: cabecera de una línea, secciones con rótulo y cifras en franja
- [x] Panel: oscuro por defecto (el claro queda en el botón), franja de cifras, "Para resolver" como lista, tandas y listas en cajas simples
- [x] Precios y entradas: lo que más se toca (precio y cupo) arriba; los datos de cada entrada, plegados
- [x] Puesta en marcha: una lista, no una tarjeta por paso
- [x] Web: carrito vacío a pantalla, sin repetir la marca arriba en el celular

## Barra: cajas y control
- **Una caja por persona.** Antes de cobrar se abre con el fondo (pantalla "Abrí tu caja"); con $0 hay que marcarlo a propósito. Sin caja abierta no hay carta.
- **Cierre a ciegas:** el barman cuenta y carga; recién después ve "Faltan / Sobran / Justa" con lo que debía haber. No hay segundo intento. No hay totales acumulados de efectivo en su pantalla.
- **Deshacer:** siempre con motivo; los comunes son un toque ("Me equivoqué de producto"…), "Otro motivo" abre el campo. Pasados los 5 minutos el botón dice "Pedir anulación al encargado".
- **Encargado:** menú "Cajas y pedidos" (y una píldora "N pedidos" en la cabecera). Por caja: lo que debería tener en grande, "Retirar plata" primario y "Cerrar su caja" secundario. No retira de su propia caja.
- **Panel → Control de barra:** franja de cifras, "Para revisar" (alertas ordenadas, con punto rojo o ámbar y un texto "Importante / Mirar"), pedidos para deshacer y una lista de cajas que se abren para ver anulaciones, retiros y la nota del dueño. Abajo, el inventario (producto por producto: al abrir, entraron, rotas, vendidas, debería quedar, al cerrar, diferencia valorizada). Umbrales en `src/lib/domain/barControl.ts`.

## Web pública: "El board"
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
- **Botones** (`Pill`/`PillLink`):
  - blanca = la acción principal; contorno = secundaria; cromo = poco y a propósito;
  - deshabilitada = solo contorno.
- **Cuenta:** píldoras compactas y legibles en la cabecera: “Iniciar sesión” con contorno y “Registrarme” blanca; con sesión, “Mis entradas” y “Panel” según el acceso. Alto mínimo de 44 px y texto de 13 px en estos accesos.
- **Campos:** una sola línea abajo y texto de 18 px; con el foco, la línea se pone cromo y gruesa. Casilla propia (`Check`) y opciones en fila con punto (`ChoiceRow`).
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
- **Mapa de Sucht** (`VenueMap`): el plano del lugar dibujado en neón violeta (el arte que mandó la organización, rehecho en SVG). Es el único brillo de la web además del humo. En el capítulo VIP, arriba de la lista: tocar una mesa la elige (igual que "Reservar"); la elegida queda cromo con texto negro. Vendida: el neón de esa mesa se apaga (borde punteado, número tachado, "Vendida" en rojo suave). Todas vendidas: se apaga el lugar entero y en la pista se prende "Sold out" con un parpadeo de neón (quieto con `prefers-reduced-motion`), y el texto dice "Mesas agotadas". También se abre en grande desde La noche ("Mapa de Sucht"), solo para mirar. Las mesas se ubican por nombre: LA MALA, RAKATA, GASOLINA, SAFAERA, PERREO, ROMPE, REPLAY.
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

## Links de venta (`/panel/links`)
Superficie Backstage para públicas, con los mismos colores, temas, tipografía y navegación del panel. Productos y resumen se apilan en celular; desde 1280 px quedan en dos columnas, con el resumen fijo al desplazarse. General / Mesas y VIP separan el catálogo y los controles − / cantidad / + limitan la cantidad al cupo disponible.

El resumen muestra código aplicado, unidades, personas, total actual con cargos y consumo incluido; “Copiar link” es el primario, con WhatsApp y “Ver compra preparada” como secundarios. El enlace prepara la selección: no reserva ni fija precios; el servidor decide precio y cupo. Los productos o cantidades que dejaron de estar disponibles muestran una alerta y bloquean compartir. “Limpiar selección” permanece visible si el carrito original conserva cantidades, incluso cuando ya no hay productos válidos en el resumen.

## Correos de la marca
Compra, entrada recibida y reenvío comparten el marco negro, el logo real, título Archivo angosto y cromo en enlaces; cada QR va sobre una placa blanca. Nombre, tipo, cantidad de lugares y saldo de barra se leen antes de la acción “Abrir mi QR”. QR de 240 px, contenido de hasta 600 px y márgenes ajustados en celular; sin sombras decorativas. Archivo tiene fallback a Helvetica / Arial porque no todos los clientes cargan la fuente.

El botón abre el pase público mediante un token en el fragmento de la URL y no requiere cuenta. La placa mantiene el blanco para que el QR conserve contraste también en modo oscuro. Alta, recuperación e invitación usan el mismo marco y una placa de acción; sus plantillas están implementadas, pero el hook de Auth todavía no está configurado. Las capturas de correo son previews de navegador, no una certificación de todos los clientes de mail.

**Evidencia de esta actualización:** 14 capturas en `.impeccable/review/`: `home`, `catalog`, `links`, `links-stale`, `checkout`, `ticket-email` y `auth-email`, cada una en `mobile` y `desktop`. El alcance es el rediseño aprobado y los dos arreglos materiales revisados; no es una auditoría completa del sitio.

## Primitivas Backstage (`src/components/ui/primitives.tsx`)
- `Button` / `LinkButton`: los secundarios y ghost llevan borde visible `line-strong`; ghost conserva texto apagado y gana tinta y superficie al pasar el puntero. No depender de hover para que se reconozca una acción.
- `StatGrid` + `Stat`: una franja dividida por líneas. Nunca tarjetas sueltas de cifras.
- `ActionList` + `ActionCard`: filas tocables dentro de un bloque. Lo urgente lleva un punto `warn`, no un ícono en un círculo.
- `SectionLabel`: rótulo chico en mayúsculas sobre un bloque, con link a la derecha.
- `ListBox` + `ListRow`: lista con borde.
- `EmptyState`: borde punteado, sin ícono decorativo.
- **Menú lateral del panel:** plano, sin cajas anidadas. Los grupos (Día a día, Configuración, Control) son subtítulos chicos y la sección activa lleva fondo `surface-3` e ícono cromo. El evento muestra su estado con punto: verde en venta, ámbar pausada o agotada, gris en preparación.
- `Stat`: cifra de 26 px en el celular y 32 px en la compu, ancho 110 %, con la etiqueta chica arriba.
- `Switch` de entradas: dice "Visible" u "Oculta", no repite la frase arriba.

## Sistema actual
- **Tres superficies con voz propia:**
  - Web pública: oscura, con humo violeta y cromo.
  - Panel: claro, o con modo oscuro opcional (`body.panel-light`).
  - Staff: oscuro y de alto contraste.
- **Color:**
  - fondo `--color-bg`, superficies `surface/-2/-3`, líneas `line` y `line-strong`;
  - acción en `chrome`, violeta para marca y datos;
  - estados `ok`, `bad` y `warn`, que solo se usan para estados.
- **Tipografía:**
  - Archivo variable. El ancho es la firma: `.display` al 125 % para la voz de la fiesta, `.condensed` al 62 % para flyer.
  - `.title-page` y `.title-block` en las herramientas; `.code` para DNI y códigos; números tabulares.
- **Forma:** radios de 10 px en controles y 16 px en cajas. Controles de al menos 48 px de alto; en staff, botones de 64 px o más.
- **Movimiento:** corto y funcional, y siempre respeta `prefers-reduced-motion`.

## Densidad por superficie
| Superficie | Densidad | Tamaño mínimo de toque | Texto base |
|---|---|---|---|
| Web | Aireada | 48 px | 16 px |
| Panel | Media-alta, tablas en la compu | 44 px | 15–16 px |
| Staff | Mínima: una decisión por pantalla | 64 px | 18 px o más |

## Estados obligatorios en cada pantalla
Cargando, vacío (que diga qué hacer), error (en palabras humanas y con un "reintentar"), sin señal, éxito, y deshabilitado con el motivo.

## Patrones prohibidos
- Dashboard SaaS genérico: una grilla de tarjetas KPI iguales sin jerarquía.
- Tarjeta dentro de tarjeta, o una tarjeta para cada cosa. Una lista es una lista.
- Gradientes, glow o glassmorphism sin motivo. El único "efecto" permitido es el humo de la web.
- Sombras de adorno. En lo oscuro, la profundidad se marca con la superficie, no con sombra.
- Íconos decorativos repetidos en cada fila, o emojis como íconos de interfaz en herramientas de trabajo.
- Títulos repetidos (cabecera más h1 con el mismo texto) y párrafos explicativos antes de la acción.
- Texto gris sobre gris por debajo de 4,5:1.
- Un botón que se vea igual activo que deshabilitado.
- Componentes cuya única justificación sea "verse moderno".
