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

## Web pública: "Historia" (portada en formato historia de Instagram)
La web vende, y el público llega desde Instagram: la portada se usa como una historia (barritas, tocar a la derecha avanza y a la izquierda vuelve, deslizar, flechas del teclado). Componente: `src/components/web/StoryLanding.tsx`. El contrato de dirección está en `.impeccable/surfaces/`.
- **Voz:** `.story-strong` (Archivo 62 %, 800, mayúsculas) como el texto "Strong" de IG. `.story-hl-*` para el texto con fondo (blanco, cromo o negro).
- **Stickers:** cuenta regresiva (blanco, levemente girado), "quedan N" en cromo y encuesta de cornudo o infiel. Una sola rotación por sticker, nunca en el texto que hay que leer seguido.
- **Que se agota, siempre con datos reales:**
  - tandas agotadas tachadas;
  - "quedan N" solo cuando queda el 20 % o menos (mínimo 15);
  - mesas "Vendida".
  - Nada inventado.
- **Se compra adentro de la historia:** el carrito es uno solo (`useTickets` + `subscribeCart`) y la barra de pago fija es la misma de la lista completa.
- **Avance automático:** solo la portada avanza sola, una vez (6 s; se pausa al mantener apretado). Con "reducir movimiento" no avanza nunca.
- **Debajo de la historia sigue la página completa** (todas las entradas, line-up, la noche y preguntas), para quien quiere leer todo y para los buscadores.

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
