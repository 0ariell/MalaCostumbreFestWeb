> **Histórico.** Este documento es de una etapa anterior y no describe el sistema actual. Lo vigente está en [docs/README.md](../README.md).

# 2 · Plan de diseño

> Versión 2. La primera versión del prototipo tenía casi todos los rasgos de una interfaz generada por IA (ver §2.1). Esta versión parte de la marca real y de cómo se ve la cultura de la fiesta, no de una plantilla.

## 2.1 Diagnóstico: por qué se veía "hecho con IA"

Las guías sobre interfaces genéricas de 2026 coinciden en los mismos rasgos ([925 Studios](https://www.925studios.co/blog/ai-slop-web-design-guide), [Noqta](https://noqta.tn/en/blog/ai-design-slop-overused-ui-patterns-fix-2026), [925 Studios: fuentes y gradientes](https://www.925studios.co/blog/ai-slop-design-tells)), y el skill de diseño open source más usado para combatirlos, [pbakaus/impeccable](https://github.com/pbakaus/impeccable), los lista como "rechazos" por defecto. El prototipo v1 tenía estos:

| Rasgo genérico | Dónde estaba | Qué hacemos ahora |
|---|---|---|
| Etiqueta en mayúsculas con mucho espaciado arriba de cada título ("eyebrow") | 40+ lugares | **Eliminada.** El título se sostiene solo |
| Botón con gradiente violeta y halo brillante | Todos los CTA | Botón **sólido lila cromo con texto negro**, sin halo |
| Tarjetas iguales con el mismo radio grande y sombra | Toda la web y el panel | Radio chico (4–6 px), **filas y listas** en vez de tarjetas; tarjeta solo donde agrupa algo de verdad |
| Fila de "KPIs": número grande + etiqueta chica en cajas | Resumen de cada rol | **Banda de cifras** sin cajas + la jugada propia: **la grilla de 400** (§2.4) |
| Glow radial violeta de fondo | Hero | **Humo real** recortado del arte de la marca |
| Emoji / caracteres Unicode como íconos (✦) | Separadores | El **destello de 4 puntas del logo dibujado en SVG**, usado como marca, no como viñeta |
| Monoespaciada para "parecer técnico" | Todos los números | Monoespaciada **solo** para códigos y DNI; cifras con números tabulares de la fuente principal |
| Pill "en vivo" con puntito | Encabezados | Estado solo cuando es cierto y aporta |
| Fuente "segura" sin carácter | Cuerpo | **Archivo variable** (ver §2.3) |
| Elementos del navegador sin diseñar | Selección, scroll, foco | Selección, cursor de texto, scrollbar y foco con colores de la marca |

## 2.2 El mundo visual

La marca ya existe y manda: el board de **Mala Costumbre by TTF** (`public/brand/`). De ahí salen todas las decisiones:

- **Negro con humo violeta**, no un violeta plano.
- **Cromo lila**: el color está en las letras (el logo), no en los fondos.
- **"COSTUMBRE" en una sans muy ancha** y "MALA" en una serif con remates filosos.
- **El destello de 4 puntas** sobre el logo y en la elipse de TTF.
- **Marcas en las esquinas** con texto chico ("La fiesta que no se explica", "Reggaetón · Perreo · Bellakeo"): el lenguaje del flyer.

El otro referente es **el flyer de fiesta urbana**: line-up apilado y centrado con tamaños distintos, fecha enorme, la info clave en bloque, texto que corre. Y para la venta, lo que hacen DICE, Shotgun y Resident Advisor: **listas** limpias de entradas con precio a la derecha, no grillas de tarjetas.

Hay tres superficies con el mismo ADN y distinta intensidad:

| Superficie | Modo | Cuánto "mundo" lleva |
|---|---|---|
| Web pública | Persuadir | Todo: humo, logo, tipografía ancha, texto corriendo, line-up de flyer |
| Panel | Operar | Solo tipografía, paleta, densidad y **una** jugada propia (la grilla de 400). Navegación y controles estándar |
| Puerta y barra | Decidir en 1 segundo | Casi nada: pantalla completa verde o roja, nombre y DNI enormes |

## 2.3 Tipografía

**Una sola familia, Archivo variable** (Google Fonts, ancho 62–125% y peso 100–900, con números tabulares), más **JetBrains Mono** solo para códigos y DNI.

| Rol | Ajuste | Por qué |
|---|---|---|
| Display (fecha, títulos, precios grandes) | Archivo **125% de ancho**, 800, mayúsculas, interletra −0.01em | Repite el "COSTUMBRE" del logo |
| Line-up (web) | Archivo **62% de ancho**, 800, mayúsculas, apilado | Tipografía de flyer |
| Texto | Archivo 100%, 400/500, 16 px | Legible, con carácter grotesco |
| Datos del panel | Archivo 100%, `tabular-nums` | Columnas alineadas sin disfrazarse de "código" |
| Códigos, DNI | JetBrains Mono | Datos que se leen carácter por carácter |

El **ancho** es la firma tipográfica: expandido para la voz de la fiesta, condensado para listas largas, normal para leer.

## 2.4 Color y forma

| Token | Valor | Trabajo |
|---|---|---|
| `bg` | `#060409` | Fondo, negro con un toque violeta |
| `surface` / `surface-2` | `#0F0A16` / `#171021` | Zonas (riel del panel, filas destacadas) |
| `line` / `line-strong` | lila 12% / 24% | Divisores |
| `chrome` | `#D6CCFF` | **Acción primaria** (fondo del botón, texto negro) y selección |
| `violet` | `#8B5CF6` | Marca: activo, foco, series de datos |
| `violet-deep` | `#3B1F7A` | Ingresados en la grilla, fondo del activo en el riel |
| `ink` / `muted` / `faint` | `#F1EDFA` / `#A79FBA` / `#6B6380` | Texto |
| `ok` / `bad` / `warn` | verde / rojo / ámbar | **Solo estados** (pasa / no pasa / deuda) |

- **Radio**: 4 px en controles y 6 px en contenedores. Redondo completo solo en el stepper de cantidad y en los puntos de estado.
- **Profundidad**: sin halos. Sombra con desplazamiento real solo en lo que flota (modal, menú demo).
- **Íconos**: el destello de la marca en SVG; nada de emoji.

**La jugada propia del panel: la grilla de 400.** El aforo de Sucht es de 400 personas. El resumen del owner y la puerta lo dibujan como 400 casillas: vacías (disponibles), rellenas (vendidas, por canal) y encendidas (adentro). Se entiende de un vistazo cuánto falta vender y cuánto falta que entre, y no existe en ningún dashboard genérico.

## 2.5 Composición

- **Web**: hero con el logo sobre humo y las marcas de esquina del board; la fecha enorme en display ancho; una banda que corre con "Reggaetón · Perreo · Bellakeo · Vie 20 Nov · Sucht". **Entradas como lista de precios** (fila: nombre, qué incluye, escalera de tandas, precio, cantidad). La escalera de tandas muestra la tanda vendida tachada, la actual y la próxima con su precio: urgencia real, no inventada. Line-up como flyer. Info como lista de datos, no tarjetas.
- **Panel**: riel lateral teñido con la marca, título de página sin etiqueta arriba, una banda de cifras, y debajo tablas. Tarjetas solo para agrupar un formulario o una tabla.
- **Noche**: nada que no sea la decisión.

## 2.6 Movimiento

Un solo momento con intención: el **texto que corre** en la web (vernáculo de flyer/pantalla de club). El resto, transiciones cortas de estado (hover, presión de botón). Todo se apaga con `prefers-reduced-motion`.

## 2.7 Texto

Voseo, corto, concreto. Botones que dicen lo que hacen ("Registrar y emitir entrada", "Recibí la plata"). Errores que dicen qué pasó y qué hacer. Nada de frases de relleno.

## 2.8 Reglas para no volver atrás

Este documento es la referencia para cualquier pantalla nueva, la haga una persona o una IA:

1. Sin etiquetas en mayúsculas arriba de títulos.
2. Sin gradientes en botones ni en texto; sin halos de color.
3. Sin filas de tarjetas iguales como estructura de página.
4. Monoespaciada solo para códigos.
5. Un botón primario (lila cromo) por pantalla.
6. Colores de estado solo para estados.
7. Si un elemento podría estar en la web de cualquier otro producto, reescribirlo desde la marca.

## 2.9 Pendiente de marca

Logos **Mala Costumbre** y **TTF** por separado en PNG transparente o SVG; imagen para compartir 1200×630; fotos o video de ediciones anteriores para la landing.
