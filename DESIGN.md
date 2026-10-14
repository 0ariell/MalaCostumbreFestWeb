# Diseño · Mala Costumbre

Fuente de verdad de los tokens: `src/styles/global.css` (`@theme`). Primitivas: `src/components/ui/`.
Dirección elegida: **A · Backstage** (ver `docs/17-auditoria-diseno.md`). La web es la fiesta; el panel y el staff son herramientas de producción.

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
- `.board-frame`: cuatro esquinas finas, solo para momentos clave (portada, compra lista, beneficio, 404, estados vacíos).
- `.board-mark`: rótulos de esquina, solo en el marco de la portada en compu. Nunca como etiqueta arriba de un título.

**Componentes**
- **Botones** (`Pill`/`PillLink`):
  - blanca = la acción principal; contorno = secundaria; cromo = poco y a propósito;
  - deshabilitada = solo contorno.
- **Campos:** una sola línea abajo y texto de 18 px; con el foco, la línea se pone cromo y gruesa. Casilla propia (`Check`) y opciones en fila con punto (`ChoiceRow`).
- **Capítulos** (`ChapterRail`): nombres que se tocan y una sola línea cromo que avanza. La comparten la portada (Fecha, Entradas, VIP, Encuesta, La noche) y la compra (Tus datos, Pago, Listo). El capítulo actual sale de lo que se ve (IntersectionObserver), no de una animación.

**Pantallas**
- **Portada** (`StoryLanding`):
  - el flyer en capítulos: se toca a la derecha o a la izquierda, se desliza, o se usan el teclado y los nombres;
  - se compra adentro, con la barra de pago fija (`CartBar`);
  - no avanza sola;
  - "que se agota" solo con datos reales.
- **Debajo de la portada:** solo las preguntas.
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

## Primitivas Backstage (`src/components/ui/primitives.tsx`)
- `StatGrid` + `Stat`: una franja dividida por líneas. Nunca tarjetas sueltas de cifras.
- `ActionList` + `ActionCard`: filas tocables dentro de un bloque. Lo urgente lleva un punto `warn`, no un ícono en un círculo.
- `SectionLabel`: rótulo chico en mayúsculas sobre un bloque, con link a la derecha.
- `ListBox` + `ListRow`: lista con borde.
- `EmptyState`: borde punteado, sin ícono decorativo.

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
