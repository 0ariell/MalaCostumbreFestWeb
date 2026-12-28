# Decisiones de diseño (registro fechado)

Lo que se decidió y cuándo, en orden. Lo que sigue vigente ya está volcado en [DESIGN.md](../../DESIGN.md) o en
[pantallas.md](pantallas.md); esto es el porqué y el contexto. Las decisiones nuevas se agregan al final.

## Panel: voz de flyer (15/11/2026)
- **Títulos de pantalla** en la Archivo angosta y pesada de la fiesta (ancho 72 %, 800, mayúsculas, 36–56 px). Las
  **cifras grandes** (recaudado, aforo, saldo, `Stat`) van al 75 % y 800: recaudado 64 px en el celular y hasta 84 px en
  la compu, `Stat` 32/42 px.
- **Placa de lo recaudado** con el destello del logo grande y tenue en la esquina; al pasar el puntero gira 45°.
- **Tarjetas** con un filo de luz arriba en el tema oscuro; las de cifras con un degradé tonal muy suave de `surface-2`
  a `surface`.
- **Movimiento** (todo se apaga con "reducir movimiento"):
  - Lo único autoral: lo recaudado, el aforo y el saldo **cuentan** hasta su valor la primera vez de la sesión (900 ms).
    Si cambian en vivo, van del valor viejo al nuevo y destellan en cromo (`CountUp`).
  - Al entrar a una sección, el contenido llega en una ola corta (320 ms, como mucho 120 ms de demora entre bloques).
  - Las barras de progreso crecen desde cero.
  - Botones y opciones se achican un 2 % al tocarlos.
  - En la barra de abajo, la sección actual sube su ícono.
- **Controles de formulario:** `Choice` (opciones en botones en vez de listas cortas), `ToggleRow` (sí/no con
  explicación) y `Stepper` (− y +). Con cambios sin guardar, Guardar y Descartar quedan pegados abajo.
- **Sí/no = interruptor; acciones de un solo sentido = botón.** Un estado que se prende y se apaga (venta abierta,
  ventas de una pública, acceso, producto disponible, avisos) va con `Switch` (en filas y tablas) o `ToggleRow` (en
  formularios). Muestra el estado real, guarda al tocarlo y queda `busy` mientras guarda; si apagarlo es delicado, pide
  confirmar y no se mueve hasta que confirmás. Cerrar caja, archivar, borrar, anular, finalizar y las acciones masivas
  sobre una selección siguen siendo botones.

## Panel: rediseño v5 (16/11/2026)
El panel toma el lenguaje visual de la web.
- **Fondo:** casi negro (`#0a080f`) con un resplandor lila fijo arriba. En el tema claro, el resplandor es violeta
  suave.
- **Tarjeta del evento** en el menú lateral: placa lila con el nombre en letra de flyer.
- **Sección actual:** píldora lila sólida con texto oscuro, en el menú lateral y en la barra del celular (ahí con
  esquinas de 18 px, para que no corte las etiquetas).
- **Botones, pestañas, insignias y buscador:** píldoras.
- **Títulos de bloque** en letra de flyer (24 px, 22 px en el celular).
- **Tarjetas:** radio de 24 px y borde `line-strong`.
- **Campos:** radio de 14 px.
- En la barra del celular, "Precios y entradas" se muestra como "Entradas".

## Panel: pulido general (16/11/2026)
Criterio tomado de las skills `emil-design-eng`, `design-motion-principles` y `ui-design`: herramienta de uso diario,
movimiento corto, nada en bucle salvo lo que está cargando.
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

## Staff: barra, puerta y escáner (16/11/2026)
Mismo lenguaje que el panel v5, en `src/styles/staff.css` (`body.staff`).
- **Fondo** casi negro con un resplandor lila suave arriba.
- **Letra de flyer** en títulos, en el nombre de la caja/puerta, en las categorías de la carta y en el total del pedido
  (44 px en el celular).
- **Botones píldora** que se achican a 0,97 al tocarlos. Los productos de la carta se achican a 0,96.
- **Cuadro de resultado** de la puerta: radio de 26 px y sombra.
- **El resultado del escaneo no se anima:** se ve cientos de veces por noche y tiene que estar al instante.
- Con "reducir movimiento" no hay escala.


## Web: ambiente de pista (25/11/2026)
**Cargas y movimiento (25/11/2026):** `LoadingState` comparte el destello de la marca y mensajes según la tarea.
La portada conserva el logo completo y suma dos segundos después de recibir los datos, solo la primera vez en cada navegador (desde el 28/12/2026, [decisión 028](../decisiones/028-vender-mas.md));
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

**Plano de Vinicius (histórico):** el JPG original entregado por el dueño, con las mesas numeradas 1–7. Desde el
09/12/2026 (F6.3) ya no hay planos escritos en el código: el de Vinicius quedó cargado como dato de su fecha y cualquier
fecha arma el suyo en el panel (ver "Plano del lugar" en `pantallas.md`). El mapa en neón de Sucht se retiró con su fecha.

Pedido del dueño: acercar Fecha y VIP a la energía del flyer de Vinicius. Dirección corregida por el dueño: sin haces,
líneas ni cuadrícula. Dentro de la portada, nebulosas violetas hechas con gradientes elípticos superpuestos y
desenfoque
se funden con el negro entre los capítulos, con pocos destellos cromados. No usa imágenes de fondo ni texturas
ampliadas.
La nebulosa es una sola capa fija desde el borde superior; cabecera y navegación de capítulos quedan transparentes
para que no haya cortes entre Fecha, VIP y La noche ni al llegar arriba.
La capa de fondo queda en z-index negativo dentro de body aislado, por debajo de todos los contenidos.
El logo usa el original full entregado por el dueño (`Logotipo MALA COSTUMBRE cromado púrpura.png`, 1705×922),
conservado completo en `public/brand/logo-alfa.png` y servido en WebP con transparencia. Se muestra sin máscaras,
inversión ni modo de mezcla: el alfa real integra sus bordes con la nebulosa. Las dimensiones originales reservan
su espacio desde la carga; no se recortan sus puntas ni el brillo.
Usa los tokens cromo, violeta, violeta profundo y lila, sin animaciones en bucle. Se oculta con un fondo personalizado o
tema claro,
y no se superpone al video de portada. VIP amplía título y precios en Archivo angosto y conserva las acciones blancas;
las opciones usan una superficie violeta profunda y la selección sigue en cromo sólido. El panel y staff conservan su
estilo.
El título y las descripciones de la portada siguen la noche seleccionada, con el mismo formato que el Worker. El HTML
estático queda sin una fecha fija y la pantalla de espera mantiene sus etiquetas sin fecha ni lugar.

## Web: misma terminación que el panel (20/11/2026)
Pedido del dueño: aplicar el sistema del panel a la web de venta **sin cambiar disposición ni la voz de la fiesta**.
Criterio de las
skills `impeccable` (polish), `emil-design-eng` y `web-design-guidelines`. Solo estilo, en `global.css` y `Pill`
(`web/ui.tsx`):
- **Curvas compartidas** en `:root` (`--ease-out`, `--ease-in-out`, `--ease-drawer`), las mismas del panel.
- **Toque:** píldoras y botones redondos se achican a 0,97 (filas anchas a 0,99) con la propiedad `scale`, para no pisar
  `translate`.
- **Diálogos** desde 97 % con fondo oscurecido y desenfocado; en el celular suben como hoja (340 ms).
- **Desplegables** con flecha que gira y contenido que entra con un fundido de 200 ms (el menú de cuenta conserva el
  suyo).
- **Carga:** brillo que recorre el bloque en vez de parpadeo. Con "reducir movimiento" todo queda quieto.

## Web: superficies inspiradas en el panel (20/11/2026)
Pedido del dueño: estilizar la web de venta con el lenguaje del panel, conservando la estructura y la voz de la fiesta.
- **Fondo:** negro con el resplandor lila fijo arriba del panel. **Cabecera** translúcida con desenfoque.
- **Tarjeta (`.web-card`):** degradé tonal `#17121f → #0e0b14`, borde `line-strong`, radio 20 px (24 px `.web-card-xl`),
  filo de luz arriba y sombra profunda. Para tandas que no son la activa, "¿Vienen en grupo?", el inventario en compu,
  Mi cuenta, beneficios y premios. Agotada/cerrada: `.web-card-off` (apagada, sin sombra). La placa blanca sigue siendo
  lo importante.
- **Formas de pago:** cada una es una tarjeta; la elegida, borde y anillo cromo.
- **Pestañas de Mi cuenta:** píldora segmentada, la elegida en cromo sólido.
- **Barra de pago (`.web-dock`):** flota abajo como píldora translúcida, igual que la barra del celular del panel.

## Web: cuenta y animaciones (20/11/2026, pedido del dueño)
- **Menú de cuenta** (`AccountLink`): con sesión, círculo cromo con la inicial; sin sesión, "Acceder". El panel baja
  (clip + escala desde 95 %) y las opciones caen una tras otra en letra de flyer de 34 px; la página actual va en cromo.
  Cerrar sesión, chico abajo.
- **Mi cuenta:** sin el botón "Mis datos" (repetía la pestaña). Pestañas en letra de flyer con una barra cromo que se
  desliza (380 ms). Cada panel entra con un fundido corto. El pase lleva una franja cromo arriba y "cae" en su lugar
  (640 ms, cada pase 90 ms después). Opciones de la entrada a la vista. El saldo cuenta hasta su valor (`CountUp`).
- **Aparecer al llegar** (`src/lib/reveal.ts`): `data-reveal` (un bloque) y `data-reveal-list` (sus hijos, escalonados)
  entran al llegar a la pantalla, también al deslizar los capítulos en el celular. Se marca con `data-in`; sin
  IntersectionObserver o con "reducir movimiento" no se esconde nada.


## Documentación del sistema construido (19/10/2026)
Documentación del sistema construido actualizada el 19/10/2026. Evidencia visual: `.impeccable/review/dashboard/`
(oscuro/claro, 390/1440 px; inicio, entradas, ventas y búsqueda) y `.impeccable/review/dashboard-tour/`. Veredicto
independiente: **ship** al puntuar resueltas las cuatro correcciones del lote (selección, entrada repetida, tamaños
móviles y foco), con recaptura secuencial 5/5 y pruebas específicas 10/10. No equivale a una nueva auditoría completa
del producto. No se incorporó raster nuevo al producto.
