# Pantallas: cómo se ve y se comporta cada una

Especificación detallada por pantalla. Las reglas generales (tokens, tipografía, estados, prohibidos) están en
[DESIGN.md](../../DESIGN.md); las decisiones fechadas que llevaron a esto, en [decisiones.md](decisiones.md).

## Panel

- Portada: control de venta separado, recaudación en hero lila con desglose de medios de pago, aforo con progreso y
  saldo de barra con acceso. Pendientes y accesos son filas dentro de contenedores; el estado sin pendientes es un
  bloque propio.
- Menús: Inicio aparece una sola vez; grupos según roles y permisos. Con varios grupos, acordeón accesible con
  `aria-expanded` e `inert` al cerrar. Una única placa de selección se mueve por `transform` durante 280 ms
  (`cubic-bezier(.16,1,.3,1)`); `ResizeObserver` actualiza posición/tamaño al cambiar el menú. La barra móvil comparte
  ese patrón; Más representa las secciones fuera de sus accesos directos.
- Grupos del menú, por tarea (`src/components/panel/nav.ts`). Arriba siempre Inicio y Cambiar de fecha. Dueño, en este
  orden:
  **Ventas** (Todas las ventas, Transacciones, Compradores, Links de venta) · **Entradas y web** (Precios y entradas,
  Beneficios y premios, Editar la web, Analíticas de la web) ·
  **Equipo** (Públicas, Accesos del equipo) · **Gente** (Usuarios registrados, Personas bloqueadas) ·
  **La noche** (Escaneos de QR, Control de barra, Carta de la barra, Celulares, Operación, Control de ingreso, Cobrar en barra) ·
  **La fecha** (Datos del evento, Puesta en marcha, siempre visible) · **Sistema** (Avisos al celular, Bandeja,
  Historial, Entorno de pruebas, Soporte técnico).
  Públicas y organizadores ven lo suyo bajo **Mi actividad**. Cada función aparece una sola vez, en el rol más
  específico; lo de barra o puerta solo si la fecha lo maneja.
  Dentro de un mismo menú no se repiten íconos. Palabras fijas de estado: Borrador, Venta abierta, Venta cerrada,
  Entradas agotadas, Terminada; el rol se llama "Dueño".
  Celular: Inicio + 2 accesos del rol + Más; puerta o barra sin ventas suman "Ingreso" o "Barra" (su app). El buscador
  también encuentra Cambiar de fecha y Nueva fecha.
- Búsqueda: diálogo “Buscar sección”, desde botón o Ctrl/Cmd+K cuando no hay otro diálogo abierto. Filtra nombres,
  nombre corto y grupo de las secciones autorizadas, ignora tildes y mayúsculas y combina palabras. No consulta
  compradores ni ventas. Campo enfocado al abrir, contador accesible, estado vacío, Tab/Enter para navegar y Escape o
  Atrás para cerrar. Al cambiar de sección el foco pasa al contenido después del cierre nativo del diálogo.
- Campos: borde fuerte y fondo del tema; foco cromo con anillo del 12 %, radio de control y alto mínimo de 46 px
  (búsqueda 50 px). El botón de control de venta mide 38 px en escritorio y 44 px en móvil.
- Movimiento: controles/menús 160 ms, hover de cifras y flechas 180 ms, progreso 480 ms, entrada de diálogo 200 ms y
  backdrop 180 ms. `prefers-reduced-motion` elimina animaciones/transiciones, desplazamiento suave y traslación de hover
  en el panel.

Fuente de verdad: `src/styles/global.css` (`@theme`) y, para el panel, los overrides de `src/styles/panel.css`.
Primitivas: `src/components/ui/`.
Dirección elegida: **A · Backstage** (ver `docs/historico/17-auditoria-diseno.md`). La web es la fiesta; el panel y el staff son
herramientas de producción.

Los tokens del frontmatter describen las primitivas compartidas de las superficies afectadas; `global.css` y los
overrides de `panel.css` conservan la autoridad de los temas. `.impeccable/design.json` extiende este archivo con
estados, movimiento, breakpoints y muestras de componentes.

### Precios y entradas
- **Encabezado:** una sola acción, "Nueva entrada"; Ordenar, Seleccionar varias y Ver archivadas van en el "⋯". Debajo,
  una línea con los lugares cargados por sector (`Sala común 285/300 · VIP 100/100`) y "Cambiar topes". Si la fecha no
  vende (venta cerrada, borrador, terminada) se avisa una vez arriba y las tarjetas no dicen "En venta".
- **Filtro** con contadores (Todas · En venta · Agotadas · Ocultas · Por fuera), solo con más de 5 entradas.
- **Una tarjeta por entrada, sin acordeón:** nombre, chip de estado real (`typeState` en `batches.ts`: En venta,
  Próxima, Agotada, Reservada, Cerrada, Oculta, Vendida por fuera, Sin precio), chips de tipo (Sector VIP, Voucher,
  Gratis, Solo se regala; en un adicional: Bus, Estacionamiento, Para retirar, Solo con una entrada), interruptor Visible y "⋯" (Editar entrada, Adicionales que lleva, Agregar tanda, vendida por fuera, Archivar).
- **Tandas como filas** siempre visibles: nombre y estado, precio grande (22 px, ancho 110 %), "vendidas/cupo" con barra
  fina también en el celular y una flecha que abre la hoja. La tanda en venta lleva un fondo cromo al 9 %, sin borde de
  color.
- **Mesas** juntas en un bloque "Mesas", una fila por mesa (dos líneas en el celular): nombre, personas y consumo,
  estado, precio, Visible y "⋯".
- **Edición rápida:** tocar el precio o el cupo abre debajo de la fila un editor con esos dos campos; Enter guarda,
  Escape cancela y el foco vuelve a donde estaba.
- **Hojas** (`Modal`: sube desde abajo en el celular): Editar entrada, Editar tanda y Nueva entrada. Lo básico arriba y
  un único desplegable "Avanzado" (se abre solo si ya tiene algo cargado). Un solo Guardar, pegado abajo. Cerrar con
  cambios pregunta "¿Descartar los cambios?" en el mismo pie, sin otra ventana encima.
- **Nueva entrada con modelos:** Entrada general con tandas (3 tandas sugeridas, precios que suben), Mesa, Voucher VIP,
  QR gratis, Adicional (qué es, nombre, talles, precio, stock, si se vende suelto) y Otra; después un formulario con la tabla de tandas y un solo "Crear".
- **Adicionales que lleva** (hoja): una caja por elección con lo que lee el comprador, entre qué elige (con precio y stock),
  si va incluido o se cobra aparte, cuántos y por compra o persona; abajo, la regla en una frase y para cuántas entradas
  alcanza el stock. La tarjeta de la entrada muestra esa frase; la del adicional, con qué entradas viene.
- **Palabras:** "entrada" y "tanda" (nunca "ítem"); el acceso VIP se llama "Sello VIP en la puerta"; "Cargo de
  servicio".
- **Movimiento:** menús 180 ms y editor 200 ms con `--ease-out`, toques a 0,98; todo se apaga con "reducir movimiento".
  Estilos en `src/styles/entradas.css`.


### Links de venta
Superficie Backstage para públicas, con los mismos colores, temas, tipografía y navegación del panel. Productos y
resumen se apilan en celular; desde 1280 px quedan en dos columnas, con el resumen fijo al desplazarse. General / Mesas
y VIP separan el catálogo y los controles − / cantidad / + limitan la cantidad al cupo disponible.

El resumen muestra código aplicado, unidades, personas, total actual con cargos y consumo incluido; “Copiar link” es el
primario, con WhatsApp y “Ver compra preparada” como secundarios. El enlace prepara la selección: no reserva ni fija
precios; el servidor decide precio y cupo. Los productos o cantidades que dejaron de estar disponibles muestran una
alerta y bloquean compartir. “Limpiar selección” permanece visible si el carrito original conserva cantidades, incluso
cuando ya no hay productos válidos en el resumen.


### Selección múltiple
En las listas con varias cosas para cambiar (Entradas y archivadas, Accesos: invitaciones y personas, Públicas, Carta de
barra, Bloqueados, Transferencias, links de Beneficios, QR de Compradores, recordatorios de Operación): casilla en cada
fila, "Seleccionar todas" arriba y, con algo elegido, una barra fija abajo (arriba de la navegación en el celular) con
las acciones y "Cancelar". Lo que borra, quita acceso o rechaza pide confirmar con la lista de nombres. Vos mismo no
aparecés para elegir en Accesos. Con un solo ítem no hay casillas.


### Gráficos del panel
Viven en `src/components/panel/Charts.tsx` (sin biblioteca): `TimeChart` (columnas en el tiempo, una o dos series
apiladas), `RankBars` (ranking con barra fina) y `Segmented` (chips para elegir período o filtro).
- Colores: `--color-chart` para la serie principal y `--color-chart-bad` para rechazos. Validados con la skill dataviz
  (banda de luz, croma, daltonismo y contraste) en oscuro (`#8f6ef0`, `#e5484d` sobre `#120c1c`) y en claro (`#7646cc`,
  `#c43743` sobre blanco). No usar verde y ámbar juntos en un mismo gráfico: se confunden con daltonismo.
- Barras de 24 px como máximo, punta redondeada de 4 px y base recta, 2 px de aire entre partes apiladas, grilla de 1 px
  tenue con tres marcas (0, mitad, tope).
- El texto nunca va del color de la serie. Con dos series hay leyenda; con una, el título dice qué se mide.
- Detalle al pasar el dedo o el mouse, y con las flechas del teclado (Inicio/Fin para los extremos). Debajo hay una
  tabla oculta con lo mismo para lectores de pantalla.
- Sin datos en el período: un recuadro con la frase de qué falta, nunca un gráfico vacío con ejes.
- Estados (conciliación, rechazos) se muestran como filas con nombre y número; el color acompaña, no es lo único que
  distingue.


### Modo prueba
Mientras el navegador está en la fiesta de prueba, arriba de todo hay una franja amarilla (`.prueba-franja`, `#f5b544`
con texto casi negro) que dice "MODO PRUEBA · nada de esto es real" y, si corresponde, "estás como …", con "Volver a mi
cuenta" / "Herramientas" y "Salir de la prueba". Además un marco amarillo de 3 px rodea la pantalla. El amarillo es
exclusivo de este modo: no usarlo en otra cosa.


### Editar la web
Patrones y por qué: `docs/diseno/editor-web.md`. Estilos en `src/styles/editorweb.css`.
- **Barra fija arriba:** "Qué editás" (Toda la marca o una fecha) con el estado en la misma línea (Guardando… / Cambios
  sin publicar: N / Igual que la web / Sin guardar: se reintenta solo), deshacer y rehacer, Celular / Computadora (en la
  compu), el "⋯" (Historial, Descartar cambios) y **Publicar**, la única acción principal. En el celular:
  [deshacer][Editar | Ver][Publicar] y el "⋯" al lado de "Qué editás".
- **Esquema de la página** (izquierda): buscador "Buscar ajuste"; "Estilo" y "Datos de la marca" arriba; después las
  secciones en el orden real, una lista dentro de un contenedor (no una tarjeta por fila). Cada fila: ícono en chip
  cromo, nombre, resumen, ojo (mostrar u ocultar) y manija (arrastrar o flechas con la manija enfocada). Portada y
  Entradas con candado. Tocar una fila entra a sus ajustes ("← Volver", el nombre y el ojo).
- **Vista previa** (derecha; en el celular, "Ver" a pantalla completa con botón flotante "Volver a editar"): tocar algo
  abre sus ajustes (en el celular, en una hoja abajo, y la web se achica arriba); doble clic edita textos simples ahí
  mismo (solo con mouse). Contorno lila con el nombre al pasar el mouse; lo elegido se resalta un momento. Las marcas
  las pone `src/components/web/editorBridge.ts`, que se baja solo en la vista previa (la portada no paga nada).
- **Estilo:** temas como mini webs; "Sacar colores del flyer" (portada de la fecha o una foto, sin subirla) y "Desde un
  color", con 3 propuestas que se leen bien; letras con su vibra y una muestra real; en una fecha, cada grupo dice "De
  la marca" o "Cambiado para esta fecha · Volver al de la marca".
- **Publicar** abre "¿Publicar los cambios?" con la lista de lo que cambia; tocar un ítem lleva al campo.
- El campo al que se llega (desde la vista previa o la búsqueda) se marca con un anillo cromo que se apaga en 1,4 s.
  Detalle entra en 220 ms; la hoja sube en 340 ms (`--ease-drawer`). Todo se apaga con "reducir movimiento".
- **Mesa de edición:** en escritorios amplios quedan a la vista el esquema, la vista previa y los ajustes de la
  selección. En pantallas más angostas se vuelve al esquema o a la hoja. La vista previa tiene tamaños de celular,
  tablet y computadora, permite alternar entre el borrador y lo publicado y puede apagar el inspector para probar
  botones con un carrito de prueba.
- **Composición por fecha:** en Portada se puede subir un logo propio, cambiar su tamaño, mover el botón en celular y
  mostrar u ocultar la cuenta regresiva. Los borradores anteriores siguen usando la composición original.
- **Composición visual:** cada fecha puede activar un lienzo vertical a partir de un diseño de evento o campaña. El
  esquema reúne secciones plegables y bloques reordenables, incluso entre secciones. El inspector de la selección separa
  contenido y apariencia. Celular da la base y tablet y computadora pueden sobrescribir parámetros.
- **Edición directa:** el inspector habilita controles en el lienzo para mover un bloque a una posición libre o cambiar
  sus medidas. Un gesto guarda un paso en el historial. Posición, capa, bordes, tipografía y animación también se pueden
  ajustar por pantalla. El CSS escrito aplica declaraciones a la selección y usa la misma validación que la web
  publicada.
- **Identidad inicial:** un proyecto nuevo parte de una identidad vacía y colores neutros. El perfil propio de Mala
  Costumbre se carga en su instalación. `PUBLIC_SITE_BRAND=blank` permite verificar una instalación sin esa identidad.
  Desde Datos de la marca se editan los logos, el nombre, el icono, la descripción, la imagen de redes y el pie.
- **Campañas:** las secciones pueden tener un horario de inicio y fin en hora de Buenos Aires. El inspector muestra
  también los bloques ocultos y programados, mientras que la vista previa sin inspector reproduce lo que ve el público.
  La venta siempre conserva un bloque conectado al catálogo de la fecha.
- **Revisión y recuperación:** antes de publicar se señalan avisos de contraste y descripciones de fotos. El respaldo
  JSON conserva los enlaces de los archivos y se puede importar a un borrador del mismo alcance. El autoguardado
  verifica el estado del servidor y pausa ante una revisión distinta, conservando la copia de la pestaña.


## Personas de afuera (invitado e invitaciones)
Para quien no hizo el sistema: el rol **Invitado** (dueño del lugar, socio, sponsor), el que llega por un mail de
invitación
y cualquier pantalla que vea alguien de afuera. Se verifica mirando la pantalla con los ojos de esa persona, en 390 y
1440,
oscuro y claro. Pantallas: `sections/Invitado.tsx`, el inicio y la cabecera de `PanelApp.tsx`, `Fechas.tsx`,
`AuthForm.tsx`
y la invitación de `enviar-mails/email.ts`.
1. **Nada a la vista que no pueda usar.** Sin buscador de secciones, avisos en vivo, menús ni "Cambiar" si tiene una
   sola
   fecha. Ningún link puede llevar a "No tenés acceso".
2. **Dice qué es y qué no.** Arriba: qué fecha (nombre, día de la noche en palabras, lugar) y "Es solo para mirar: ves
   lo que
   te habilitó quien te invitó". Ningún botón que parezca cambiar algo, salvo Actualizar.
3. **Cada número con su rótulo y su unidad.** "318 de 400 en total", "96 unidades", "18 personas", "3% de los QR
   leídos".
   Sin abreviaturas ("u."), sin "disponibles" cuando es el total.
4. **Sin jerga interna.** Nada de "lecturas", "sin señal", "saldo de entradas", "cobrado por fuera", "equipo",
   "herramientas"
   ni nombres de roles internos. Si un término del negocio hace falta ("pública"), se aclara una vez: "Por pública
   (quién vendió)".
5. **La plata se explica.** Si un total incluye o descuenta algo, la línea de abajo lo dice ("Incluye $X cobrados fuera
   de la
   web · Ya descuenta $Y devueltos"). Los medios de pago dicen qué parte del total son.
6. **Vacío = un aviso por bloque, nunca ceros sueltos.** Antes de la noche, "Todavía no empezó el ingreso" en vez de 0,
   0 % y
   un gráfico vacío. Cada aviso dice por qué está vacío y cuándo se va a llenar.
7. **Los errores dicen qué pasó y qué hacer**, según el caso: sin acceso (se borra lo que estaba a la vista y se ofrece
   "Ver mis fechas"), sesión vencida ("Volver a ingresar"), sin conexión (reintenta solo cuando vuelve internet), otro
   error
   (Reintentar). Nunca "Reintentar" para algo que no se arregla reintentando.
8. **Nunca datos viejos de algo que ya no puede ver.** Si la base dice que no tiene acceso, la pantalla se vacía en el
   acto.
   Si es solo la red, se mantiene lo último con la hora ("Estos son los datos de las 21:31").
9. **Si cambian sus permisos, la pantalla se acomoda sola** (cada minuto y con Actualizar), también la lista de
   compradores.
10. **El mail manda la persona al lugar correcto:** dice qué va a ver, que es solo para mirar, que use ese mismo mail y
    qué
    hacer si al entrar no ve nada. Ingreso y registro desde una invitación repiten "el mail al que te llegó la
    invitación".
11. **Mail equivocado o invitación cancelada:** la pantalla muestra con qué mail entró y ofrece "Ingresar con otro
    mail".
12. **Fechas y horas en la voz de la noche:** el día es el de la noche (antes de las 8 es la noche anterior), también en
    el mail.
13. **Datos personales con aviso:** donde se ven, una línea recuerda usarlos solo para lo que se pidió; solo se busca
    por lo
    que se ve. El dueño, al lado de los interruptores, lee en una frase "Así lo ve Carla: …".
14. **Teclado y lector de pantalla:** cada bloque es una sección con título; los gráficos tienen tabla oculta; los
    avisos de
    estado usan `role="alert"`/`aria-live`; el placeholder es un ejemplo, no la etiqueta.


## Staff: puerta, escáner y barra
- **Cabecera de staff en una sola línea:** nombre y estado (señal, pendientes). Todo lo demás (pantalla completa,
  cierre, cambiar nombre, panel, salir) va en el menú "⋯".
- **La tarea ocupa la pantalla.** En la barra, la carta es una grilla plana; el pedido y el cobro van fijos abajo en el
  celular y como columna en la compu.
- **Staff sin tarjetas para agrupar.** En staff, las secciones llevan un rótulo chico en mayúsculas y las listas son
  filas. El panel usa tarjetas jerarquizadas y listas dentro de contenedores.
- **Selección:** fondo `chrome/15` con anillo `chrome` y un contador en una píldora sólida.
- **Primario deshabilitado:** solo contorno, sin relleno. Nunca se confunde con uno activo.
- **El número de la plata manda:** 32 px, ancho 110 %, tabular.
- **Sin emojis como íconos:** el texto alcanza ("Efectivo", "Transferencia"), y cuando hace falta un ícono se usa el set
  de `Icon.tsx`.
- **Escaneo a pantalla completa como diálogo,** con un "Cancelar" grande.

Estado de la implementación:
- [x] Barra
- [x] Escáner y puerta: cabecera de una línea, secciones con rótulo y cifras en franja
- [x] Panel: oscuro por defecto, claro persistido como alternativa; portada con recaudación dominante, grilla de
  tarjetas de cifras y "Para resolver" como lista agrupada
- [x] Precios y entradas: tarjetas siempre abiertas, precio y cupo editables en el lugar (ver "Precios y entradas"
  abajo)
- [x] Puesta en marcha: una lista, no una tarjeta por paso
- [x] Web: carrito vacío a pantalla, sin repetir la marca arriba en el celular


### Aviso al escanear
Cada escaneo suena y vibra, para no tener que mirar la pantalla en la fila (`src/components/staff/feedback.ts`):
aprobado = dos tonos cortos que suben y una vibración corta; rechazado = un zumbido grave y tres vibraciones.
Un grupo esperando "¿cuántos entran?" solo da un toque corto. En iPhone el sonido arranca después del primer toque a la
pantalla
y la vibración no existe en Safari (solo en Android).


### Barra: cajas y control
- **En vivo:** la cabecera muestra con quién está conectada la caja ("En vivo con 1 celular"). Menú → "Conectar un
  celular" muestra un QR grande con tres pasos. El celular-escáner tiene una sola acción grande ("Escanear QR del
  cliente") y abajo el pedido de la caja, solo para mirar; avisa "Cobrado" cuando la caja cobra. Sin señal, cada equipo
  sigue solo.
- **Una caja por persona.** Antes de cobrar se abre con el fondo (pantalla "Abrí tu caja"); con $0 hay que marcarlo a
  propósito. Sin caja abierta no hay carta.
- **Cierre a ciegas:** el barman cuenta y carga; recién después ve "Faltan / Sobran / Justa" con lo que debía haber. No
  hay segundo intento. No hay totales acumulados de efectivo en su pantalla.
- **Deshacer:** siempre con motivo; los comunes son un toque ("Me equivoqué de producto"…), "Otro motivo" abre el campo.
  Pasados los 5 minutos el botón dice "Pedir anulación al encargado".
- **Encargado:** menú "Cajas y pedidos" (y una píldora "N pedidos" en la cabecera). Por caja: lo que debería tener en
  grande, "Retirar plata" primario y "Cerrar su caja" secundario. No retira de su propia caja.
- **Panel → Control de barra:** grilla de tarjetas de cifras, "Para revisar" (alertas ordenadas, con punto rojo o ámbar
  y un texto "Importante / Mirar"), pedidos para deshacer y una lista de cajas que se abren para ver anulaciones,
  retiros y la nota del dueño. Abajo, el inventario (producto por producto: al abrir, entraron, rotas, vendidas, debería
  quedar, al cerrar, diferencia valorizada). Umbrales en `src/lib/domain/barControl.ts`.


## Web pública: "El board"
La web vende; el panel y el staff operan (Backstage). La web es el arte de la marca hecho sistema
(`public/brand/mala-costumbre-ttf-board.jpg`). Piezas en `src/components/web/ui.tsx` y clases en `global.css`
(`body.web`).

**Base**
- **Fondo y color:** negro de verdad (#000), humo de fondo y el cromo del logo. El lila solo marca "elegido" o lo que
  apura.
- **Voz:** `.flyer` (Archivo al 62 %, 800, mayúsculas) para todos los títulos (`Flyer`) y Archivo normal para leer. La
  letra ancha (`.display`) queda solo para la palabra "Mala Costumbre" de la marca.

**Superficies**
- **Placa** (`Plate`, `.plate`): blanca con texto negro, para lo importante de cada pantalla y nada más:
  - la tanda que se vende;
  - el pase con QR (el QR se lee mejor sobre blanco);
  - el talón de la compra;
  - los datos para transferir;
  - la cuenta regresiva.
- **Lo demás:** filas sobre negro con líneas finas (`Rows`/`Row`). No hay tarjetas con borde violeta.

**Marcas del board**
- `.board-frame`: cuatro esquinas finas, solo para momentos clave (compra lista, beneficio, 404, estados vacíos);
  ocultas por debajo de 1024 px. La portada usa su propia composición responsive.
- `.board-mark`: reservado a composiciones del board en compu; la portada responsive no lleva rótulos de esquina. Nunca
  como etiqueta arriba de un título.

**Componentes**
- **Botones** (`Pill`/`PillLink`): blanco para la acción principal, contorno para las secundarias, cromo para la
  selección y fondo oscuro sobre placas blancas. Las acciones compactas tienen al menos 44 px de alto y los controles de
  ícono miden 44 × 44 px. El foco se distingue en fondos oscuros y claros. Las acciones deshabilitadas quedan en
  contorno.
- **Cuenta:** «Acceder» y el avatar abren un panel de hasta 224 px con filas de 44 px, texto de 14 px y una indicación
  de página actual. Se cierra con Escape, al salir con Tab o al tocar afuera.
- **Campos:** en caja (radio 14 px, borde `line-strong`, fondo apenas más claro), texto de 17 px; con el foco, borde
  cromo y anillo cromo del 18 % (como el panel). Casilla propia (`Check`) y opciones en fila con punto (`ChoiceRow`).
- **Capítulos** (`ChapterRail`): nombres tocables en píldoras con borde; el actual tiene fondo cromo y texto negro,
  acompañado por una sola línea cromo que avanza. La portada móvil ofrece Fecha, Entradas, VIP cuando hay productos y La
  noche. La compra conserva Tus datos, Pago, Listo como indicadores. El capítulo actual sale de lo que se ve
  (IntersectionObserver), no de una animación.
- **Vibe en checkout:** “¿Cornudo o infiel?” sigue siendo opcional y compacto; dos píldoras con punto y `aria-pressed`,
  cromo al elegir y contorno al descansar. Un segundo toque quita la selección. No ocupa un capítulo de la portada ni
  altera la compra.

**Pantallas**
- **Portada** (`StoryLanding`):
  - desde 1024 px, evento e inventario en dos columnas dentro de un ancho máximo de 1400 px: logo real, fecha, lugar y
    cuenta regresiva a la izquierda; General / Mesas y VIP y productos a la derecha. El inventario es un solo contenedor
    con borde fino y radio de 22 px; no se encierra la web en un teléfono;
  - por debajo de 1024 px, el flyer en capítulos: se toca a la derecha o a la izquierda, se desliza, o se usan el
    teclado y los nombres;
  - se compra adentro, con la barra de pago fija (`CartBar`);
  - no avanza sola;
  - “La noche se nos hizo mala costumbre…” es la única frase de marca de la portada, una vez por composición;
  - "que se agota" solo con datos reales.
- **Plano del lugar** (`PlanMap`, F6.3): es un dato de cada fecha, no código. La imagen que sube el dueño y, encima,
  cada mesa en su lugar con su número. En el capítulo VIP va abierto al final de la lista ("Mapa de mesas"): libre =
  borde blanco que late (quieto con `prefers-reduced-motion`), se toca para reservarla (igual que "Reservar"); elegida =
  blanca con tilde; vendida = apagada con el número tachado (sin rojo: no es un error); cerrada = apagada. Abajo, la
  leyenda Libre / Elegida / Vendida. Las mesas se cruzan por el id de la entrada (renombrar no rompe el plano); una mesa
  sin entrada es solo dibujo y no se toca. También se abre en grande desde La noche ("Mapa de <lugar>"), con
  "Ampliar plano", y ahí también se puede elegir. Sin plano (o con uno viejo que no sirve) no aparece nada.
  En la lista, lo que se puede comprar va arriba y lo vendido abajo, en placas chicas rayadas con el sello "Vendida".
  Sin mesas: cartel de neón "Sold out" arriba de toda la sección VIP, y el acceso desde Entradas lo avisa.
- **Editor del plano** (panel, Datos del evento → Plano del lugar): subir o cambiar la imagen, "Agregar mesa", "Sumar
  las N mesas que faltan" (una por cada entrada de mesa que no está en el plano), arrastrar o elegir y tocar dónde va,
  flechas del teclado (con Mayúscula, de a 5 %). El tamaño: arrastrando la esquina de la mesa elegida, con Alt + flechas
  o escribiendo ancho y alto; una mesa nueva sale del tamaño de la última. La mesa elegida muestra número, entrada que la
  vende (o "solo dibujo"), forma, ancho y alto, "Duplicar abajo", "Mismo tamaño en todas" y "Quitar mesa". Avisos antes de guardar: mesas a la venta fuera del plano,
  dos mesas con la misma entrada o el mismo número.
- **Lugar guardado** (panel, Datos del evento, solo dueños; `LugarCard`): nombre del lugar (sale el de la fecha) y
  "Guardar este lugar" (si el nombre ya existe pide confirmar que se reemplaza); lista con qué trae cada uno ("4 entradas ·
  7 mesas · plano · aforo 650") y Borrar con confirmación; si la fecha no tiene entradas, "Cargar lugar". En Nueva fecha,
  paso 1, el selector "Lugar guardado" (solo si hay alguno) y en el paso 2 el interruptor "Entradas, precios y plano de
  <lugar>"; si la fecha se crea pero el lugar falla, lo avisa y ofrece "Ir a la fecha nueva".
- **Tira de géneros:** Reggaeton · Perreo · Bellakeo sobre cromo, con Pausar / Reanudar visible; recorrido lineal de 32
  s. Con `prefers-reduced-motion` queda quieta, y el carrusel cambia sin desplazamiento suave.
- **Debajo de la portada:** tira de géneros y preguntas; sin encuesta de portada.
- **Checkout preparado:** código de pública visible; la selección inválida, sin disponibilidad suficiente o con venta
  cerrada muestra “Revisá tu selección” antes del formulario, con “Elegir entradas” y “Vaciar carrito”.
- **Pie:** +18, términos y privacidad. El link "Botón de arrepentimiento" no va en el pie por decisión del dueño
  ([decisión 009](../decisiones/009-pie-sin-arrepentimiento.md)); la página `/arrepentimiento` sigue andando.

**Prohibido en la web**
- Tarjetas de plantilla.
- Emojis como íconos.
- Etiquetas en mayúsculas espaciadas arriba de los títulos.
- Texto con fondo al estilo IG.
- Stickers girados.
- Avance automático.
- Repetir la marca o el eslogan para llenar.

**Verificación:** el recorrido `TOUR=1 OUT=/carpeta npx playwright test e2e/tour` saca todas las pantallas públicas en
celular y compu.


## Correos de la marca
Compra, entrada recibida y reenvío comparten el marco negro, el logo real, título Archivo angosto y cromo en enlaces;
cada QR va sobre una placa blanca. Nombre, tipo, cantidad de lugares y saldo de barra se leen antes de la acción “Abrir
mi QR”. QR de 240 px, contenido de hasta 600 px y márgenes ajustados en celular; sin sombras decorativas. Archivo tiene
fallback a Helvetica / Arial porque no todos los clientes cargan la fuente.

El botón abre el pase público mediante un token en el fragmento de la URL y no requiere cuenta. La placa mantiene el
blanco para que el QR conserve contraste también en modo oscuro. Alta, recuperación e invitación usan el mismo marco y
una placa de acción; sus plantillas están implementadas, pero el hook de Auth todavía no está configurado. Las capturas
de correo son previews de navegador, no una certificación de todos los clientes de mail.

**Evidencia de esta actualización:** 14 capturas en `.impeccable/review/`: `home`, `catalog`, `links`, `links-stale`,
`checkout`, `ticket-email` y `auth-email`, cada una en `mobile` y `desktop`. El alcance es el rediseño aprobado y los
dos arreglos materiales revisados; no es una auditoría completa del sitio.

