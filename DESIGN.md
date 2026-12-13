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
  titulo-anton:
    fontFamily: '"Anton", "Helvetica Neue", Arial, sans-serif'
  titulo-bebas:
    fontFamily: '"Bebas Neue", "Helvetica Neue", Arial, sans-serif'
  titulo-unbounded:
    fontFamily: '"Unbounded", "Helvetica Neue", Arial, sans-serif'
  titulo-syne:
    fontFamily: '"Syne", "Helvetica Neue", Arial, sans-serif'
  titulo-dela:
    fontFamily: '"Dela Gothic One", "Helvetica Neue", Arial, sans-serif'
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

Sistema de diseño: lo estable. Cómo se ve cada pantalla está en [docs/diseno/pantallas.md](docs/diseno/pantallas.md);
por qué se decidió cada cosa, en [docs/diseno/decisiones.md](docs/diseno/decisiones.md). Fuente de verdad en código:
`src/styles/global.css` (`@theme`), los overrides de `src/styles/panel.css` y `src/styles/staff.css`, y las primitivas de
`src/components/ui/`. `.impeccable/design.json` extiende este archivo con estados, movimiento y muestras.

## Dirección: "A · Backstage"
La web es la fiesta; el panel y el staff son herramientas de producción.
- **Web pública ("El board"):** negro de verdad, humo y nebulosa violeta, el cromo del logo y la placa blanca para lo
  importante. Voz de flyer: Archivo angosta y pesada en mayúsculas.
- **Panel:** dossier de producción en grafito violeta y berenjena (oscuro por defecto) o perla (claro, se recuerda en
  `mc-panel-theme`). Lo recaudado domina; cifras secundarias y listas en niveles distintos.
- **Staff (puerta, escáner, barra):** oscuro, alto contraste, una decisión por pantalla, sin adornos.

## Color
- Fondo `--color-bg`, superficies `surface`, `surface-2`, `surface-3`, líneas `line` y `line-strong`.
- **Cromo** para acción, selección y foco; **violeta** para marca y datos.
- **Estados** `ok` (verde), `bad` (rojo) y `warn` (ámbar), solo para estados: nunca como acento de navegación.
- **Amarillo** exclusivo del modo prueba (`.prueba-franja`): no se usa para otra cosa.
- Gráficos: `--color-chart` y `--color-chart-bad`; nunca verde y ámbar juntos en un gráfico (daltonismo).
- Contraste mínimo 4,5:1 en texto; nada de gris sobre gris.

## Tipografía
- **Archivo** variable (fuente propia recortada a castellano, con fallback Helvetica Neue / Arial). El ancho es la firma:
  `.flyer` al 62 % (títulos de la web), `.display` al 125 % (solo la palabra "Mala Costumbre"), 72–110 % en las
  herramientas según la primitiva. `.code` (monoespaciada) para DNI y códigos.
- Escala de tamaños en uso: 11–13 px etiquetas y notas, 14–15 px texto de apoyo y listas, 17–18 px
  énfasis, 20–34 px cifras y títulos de bloque. Cuando algo nuevo no entra, se usa el escalón más cercano.
- Títulos elegibles en "Editar la web" (`titulo-*`): Anton, Bebas Neue, Unbounded, Syne y Dela Gothic One; se bajan solo
  si la fecha la eligió. La casa sigue siendo Archivo.
- Cifras siempre tabulares. La plata manda: número grande, ancho 110 %.
- Panel: títulos `panel-page` y `panel-section`, apoyo de 14 px con interlínea 1,6, etiquetas de 10–13 px. Campos de 16 px
  en el celular (evita el zoom de iOS) y 14 px en la compu.

## Espacio, forma y profundidad
| Superficie | Densidad | Toque mínimo | Texto base |
|---|---|---|---|
| Web | Aireada | 48 px | 16 px |
| Panel | Media-alta, tablas en la compu | 44 px | 15–16 px |
| Staff | Mínima: una decisión por pantalla | 64 px | 18 px o más |

- Panel hasta 1280 px de contenido; lateral de 256/272 px desde 1024 px; en el celular, cabecera de 64 px y navegación
  inferior flotante con área segura.
- Radios por contexto (no hay un radio universal): base 10 px en controles y 16 px en cajas; el panel usa 20 px en
  tarjetas, 12–14 px en controles, 24 px en diálogos. Detalle en `.impeccable/design.json`.
- Profundidad contenida: capas tonales, sombra suave de tarjeta y elevación de 3 px al pasar el puntero. Los diálogos
  oscurecen el fondo al 68 % con desenfoque.

## Movimiento
- Corto y funcional: controles 160 ms, menús 180 ms, diálogos 200 ms, hojas del celular 340 ms. Curvas compartidas
  `--ease-out`, `--ease-in-out`, `--ease-drawer`. Botones se achican a 0,97 al tocarlos (con `scale`, nunca `transition: all`).
- Hover solo con puntero fino. Carga = brillo que recorre el bloque, no parpadeo. Nada en bucle salvo lo que está cargando.
- **El resultado del escaneo no se anima:** se ve cientos de veces por noche y tiene que estar al instante.
- `prefers-reduced-motion` apaga entradas, escalas, conteos y desplazamientos suaves en todas las superficies.

## Componentes
- **Web** (`src/components/web/ui.tsx`): `Plate` (placa blanca: la tanda en venta, el pase con QR, el talón, los datos para
  transferir, la cuenta regresiva), `Rows`/`Row` (filas sobre negro), `Pill`/`PillLink` (blanco = principal, contorno =
  secundaria, cromo = selección), `Flyer`, `ChapterRail`, `CartBar`, `Check`, `ChoiceRow`.
- **Panel y staff** (`src/components/ui/primitives.tsx`): `Button`/`LinkButton` (secundarios con borde visible),
  `Stat`/`StatGrid`, `ActionList`/`ActionCard` (lo urgente con un punto `warn`), `SectionLabel`, `ListBox`/`ListRow`,
  `EmptyState`, `Switch`, `ToggleRow`, `Choice`, `Stepper`, `Modal` (hoja desde abajo en el celular), `useConfirmDelete`.
- **Gráficos** (`src/components/panel/Charts.tsx`, sin biblioteca): `TimeChart`, `RankBars`, `Segmented`; siempre con
  tabla oculta para lectores de pantalla y aviso en palabras cuando no hay datos.
- **Íconos:** solo el set de `src/components/ui/Icon.tsx`. Nunca emojis como íconos.

## Estados
- **Cada pantalla tiene:** cargando, vacío (que diga qué hacer), error (en palabras humanas y con "Reintentar" solo si
  reintentar sirve), sin señal, éxito, y deshabilitado con el motivo.
- **Vocabulario único** (fuente `src/lib/domain/status.ts`), una palabra y un color por estado:
  En venta (verde) · Próxima (lila) · Agotada · Cerrada (ámbar) · Oculta · Borrador · Terminada (grises) ·
  Pagada (verde) · Pendiente (ámbar) · Anulada (rojo) · Devuelta · Usada · Archivada (grises).
  Los chips de tipo (VIP, Mesa, Voucher, Gratis, Solo se regala, Vendida por fuera) no son estados.
- **Sí/no = interruptor; acción de un solo sentido = botón.** Un interruptor muestra el estado real, guarda al tocarlo y,
  si apagar es delicado, pide confirmar. Cerrar caja, archivar, borrar, anular y las acciones masivas son botones.

## Reglas de la casa
- **Una cosa, un lugar:** cada dato o ajuste se edita en un solo lugar; en los demás se muestra o se enlaza.
  Crear (Nueva fecha, Nueva entrada) no cuenta como repetición.
- **Cuatro verbos con su peso:** *Borrar* (para siempre, rojo, al final del menú, confirma escribiendo el nombre en lo
  importante; apagado y legible con el motivo si no se puede) · *Archivar* (reversible, neutro) · *Anular* (deja sin
  efecto algo con plata, queda en el historial) · *Quitar acceso* (desactiva a una persona, su historial queda).
- **Personas de afuera** (invitado, quien llega por una invitación): nada a la vista que no pueda usar, cada número con
  rótulo y unidad, sin jerga interna, la plata explicada, vacío con un aviso por bloque. Reglamento completo en
  [pantallas.md](docs/diseno/pantallas.md#personas-de-afuera-invitado-e-invitaciones).
- **Fechas en la voz de la noche:** antes de las 8 de la mañana cuenta como la noche anterior ("Vie 27/11").
- **Staff:** cabecera de una sola línea (nombre y estado; lo demás en "⋯"), la tarea ocupa la pantalla, sin tarjetas para
  agrupar, escaneo a pantalla completa con "Cancelar" grande, sonido y vibración distintos para aprobado y rechazado.

## Prohibido
- Dashboard SaaS genérico: grilla de tarjetas KPI iguales sin jerarquía. Tarjeta dentro de tarjeta o una por cada fila.
- Gradientes, glow o glassmorphism sin motivo (el humo y la nebulosa son de la web; el panel usa capas tonales).
- En la web: tarjetas de plantilla, etiquetas en mayúsculas espaciadas arriba de los títulos, texto con fondo estilo IG,
  stickers girados, avance automático, repetir la marca o el eslogan para llenar.
- Íconos decorativos repetidos en cada fila; emojis como íconos.
- Títulos repetidos (cabecera más h1 con el mismo texto) y párrafos explicativos antes de la acción.
- Un botón que se vea igual activo que deshabilitado (el primario deshabilitado queda en contorno).
- Componentes cuya única justificación sea "verse moderno".
- Lo que delata una interfaz hecha "por defecto" (lista del dueño, 10/12/2026): degradados violetas de relleno (el violeta
  es dato y marca, no fondo decorativo), la fila de 3 tarjetas de "funciones" con ícono arriba, etiquetas chicas encima
  de cada título, íconos que laten o titilan (solo lo que está en vivo o cargando se mueve), texto con brillo o
  degradado, emojis, un ícono en cada renglón, tableros o capturas falsas de adorno, muros de texto y nombres o datos
  inventados que parezcan reales en pantallas, ejemplos y textos de ayuda (en pruebas, nombres obvios de prueba).

## Cómo se verifica
**Ciclo de pulido** antes de dar por terminada una pantalla, mirando capturas reales de cada estado (no el código):
1. **Datos extremos:** nombres larguísimos, montos de 8 cifras, 0 y 500 filas, sin foto, sin conexión.
2. **Sin saltos al cargar:** el esqueleto ocupa lo mismo que el contenido; nada empuja a otra cosa al llegar.
3. **En el celular de verdad:** 390 px, con el pulgar (toques de 44 px o más), teclado abierto y área segura.
4. **Movimiento:** corto, con propósito y apagado con `prefers-reduced-motion`.
5. **Detalles:** radios que encajan (el de adentro = el de afuera menos el espacio), alineación óptica de íconos y
   texto, cifras tabulares, foco visible con teclado, contraste en claro y oscuro.
Para algo nuevo se parte de una referencia (una pantalla propia que ya funciona o una real que se nombra), no de cero.

Recorrido de capturas `TOUR=1 OUT=<carpeta> npx playwright test e2e/tour` (390×844 y 1440×900), teclado, tema claro y
oscuro del panel, y los estados de arriba. Flujo completo en [AGENTS.md](AGENTS.md#flujo-para-cualquier-trabajo-de-pantalla-uxui).

**Capturas de referencia** (`npm run capturas`, solo Linux): compara 21 pantallas clave contra las imágenes guardadas en
`e2e/capturas.spec.ts-snapshots/`; falla si cambia más del 1 % de los puntos. Si el cambio fue a propósito (un arreglo de
diseño), se mira la diferencia y se actualiza con `npm run capturas:actualizar`. Correrlo antes de cada fiesta y cada semana.
