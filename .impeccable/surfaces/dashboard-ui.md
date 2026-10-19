# Dashboard del equipo

Operate. El equipo necesita encontrar ventas, resolver pendientes y preparar la noche desde celular y escritorio. Mantener datos, permisos y confirmaciones de las operaciones actuales. El usuario delegó la dirección visual y pidió tarjetas, menús y movimiento más trabajados.

## Direction contract

THESIS: Un dossier de producción nocturna: cifras que se distinguen por importancia, navegación inmediata y acciones claras. La portada ordena el evento antes de presentar sus herramientas.

OWN-WORLD: Archivo, grafito violeta, superficies berenjena y acento cromo lila; tema claro perla. Tarjetas con borde interior, profundidad contenida y esquinas amplias. Estados conservan sus colores semánticos. Una selección deslizante une los menús.

STORY: Reconocer el evento y su estado, leer recaudación y ocupación, resolver pendientes y entrar a la sección necesaria. La búsqueda local permite saltar a herramientas autorizadas.

FIRST VIEWPORT: Lateral estable con marca, evento y grupos; barra de ubicación y búsqueda; saludo, control de venta y portada asimétrica con recaudación dominante y aforo al lado. Debajo, saldo de barra, pendientes y accesos operativos. En celular todo sigue el mismo orden en una columna con navegación inferior.

FORM: Dirección 6 de siete: dossier editorial de la noche. seed: none (unavailable). La claridad de la notación, la densidad de una biblioteca y la jerarquía de un boleto elevan el sistema sin adoptar su indumentaria. Implementación por código bajo criterio delegado.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance


## Sistema construido · 19/10/2026

Implementado en `src/styles/panel.css`, `PanelApp`, `PanelSearch`, `RoleMenus`, `useSlidingSelection`, `Resumen` y `VentaControl`; las primitivas compartidas solo exponen clases semánticas para limitar esta expresión al panel. Tokens exactos, sombras y estados en `DESIGN.md` y `.impeccable/design.json` (schema 2).

- Oscuro por defecto y claro persistido; hero lila común a ambos temas. Archivo variable, cifras tabulares, títulos de página 28–36 px y recaudación hasta 48 px.
- Cajas 20 px, controles/selección lateral 12 px, portada/navegación 22 px, diálogos 24 px, pestañas móviles 15 px, estadísticas 18 px (16 px móvil), tablas/control de venta 16 px. Sombras suaves y elevación de enlaces de cifras solo con hover.
- Grupos de navegación planos con un rol y plegables con varios, filtrados por permisos. Cada ruta aparece una vez en el menú. Placa de selección única con transform 280 ms y ResizeObserver; la barra inferior conserva su propia selección compartida.
- Búsqueda local por nombre, nombre corto y grupo, sin tildes ni distinción de mayúsculas; Ctrl/Cmd+K, foco inicial, resultados accesibles y estado vacío. Se limita a secciones ya autorizadas; no busca datos de personas ni cobros.
- Campos de 16 px en móvil y 14 px desde 640 px; botón de venta de 44 px móvil y 38 px escritorio. Al navegar desde búsqueda, el contenido recibe foco después del cierre nativo.
- Breakpoints 640/1024/1280/1536 px; lateral 256/272 px, contenido hasta 1280 px. Reduced motion anula animaciones, transiciones y desplazamientos de hover.

## Evidencia y límite de cierre

Capturas: `.impeccable/review/dashboard/` (dark/light, 390/1440, inicio/entradas/ventas/buscar); recorrido adicional en `.impeccable/review/dashboard-tour/`. Revisión inicial de 38 capturas en `.impeccable/review/dashboard-finish-review.md`. Veredicto independiente final: **ship**, cuatro correcciones resueltas en `.impeccable/review/dashboard-finish-verdict.md`: selección compartida real, retirada de la entrada repetida, inputs/acciones móviles y foco después del cierre nativo. El cierre se apoya en recaptura secuencial 5/5 y pruebas específicas 10/10; no es una nueva auditoría de todo el producto. La ronda amplia anterior pasó 138 pruebas funcionales y 62 casos de recorrido visual. Sin raster nuevo en producto; las capturas son evidencia, no assets de interfaz. El alcance no modifica reglas de cobro, datos ni permisos.
