# Editar la web: patrones tomados de otros editores (23/11/2026)

Panel → Entradas y web → Editar la web. Lo usa el dueño, casi siempre desde el celular y a veces apurado y de noche.
Se miraron el editor de temas de Shopify (Online Store 2.0), Framer, Webflow, Squarespace (Fluid Engine y Site Styles),
Wix Studio y el Brand Kit de Canva. Se tomaron solo los patrones que sirven para una sola página de venta.

| Patrón (de dónde viene) | Por qué sirve acá | Cómo lo aplicamos |
|---|---|---|
| **El panel es el esquema de la página** (Shopify: secciones y bloques en el orden real; Wix Studio: capas) | El dueño piensa en "lo que se ve arriba, después las entradas…", no en grupos de ajustes | La columna muestra las secciones en orden, con ícono, resumen, ojo (mostrar u ocultar) y manija para ordenar (arrastre con pointer events, o flechas con la manija enfocada). Portada y Entradas, fijas, con candado. Tocar una fila entra a sus ajustes, con "← Volver" |
| **Ajustes generales aparte** (Shopify "Theme settings"; Squarespace "Site Styles") | Colores y letra valen para toda la página, no para una sección | Arriba del esquema: "Estilo" y "Datos de la marca" |
| **Selección en los dos sentidos** (Shopify: `section:select` y el inspector; Webflow y Framer: tocar en el lienzo) | Lo más rápido es tocar lo que querés cambiar | Tocar algo en la vista previa abre su sección y enfoca el campo; enfocar un campo lleva la vista previa ahí (cambia de capítulo en el celular) y lo resalta. Protocolo en `src/lib/domain/webContent.ts` |
| **Editar el texto sobre la página** (Webflow Editor y Framer: doble clic) | Cambiar una frase sin buscarla en el panel | Doble clic sobre la frase, títulos y avisos de VIP: se edita ahí mismo. Solo con mouse: en el celular el teclado dentro de una vista achicada es incómodo, así que ahí tocar abre la hoja de ajustes |
| **Vista previa a pantalla completa con hoja de ajustes** (Shopify y Framer en el celular) | En el celular no entran dos columnas | "Ver" pone la web a pantalla completa; tocar algo sube una hoja con sus ajustes y la web se achica arriba para seguir viéndose. Botón flotante "Volver a editar" |
| **Deshacer / rehacer** (todos) | Probar sin miedo a romper | Botones arriba y Ctrl/Cmd+Z, Ctrl+Shift+Z (también con el foco en la vista previa). Tipear seguido en un campo cuenta como un paso |
| **Paleta desde una imagen y desde un color** (Squarespace: paletas desde una foto o un color; Canva Brand Kit) | El flyer ya tiene los colores de la noche | "Sacar colores del flyer": usa la portada de la fecha o una foto (no se sube: se lee en el celular), saca 6 colores y propone 3 combinaciones que se leen bien (chequeadas con `themeWarnings`). "Desde un color" arma fondo y acento que combinan |
| **Pares de fuentes con nombre** (Squarespace font packs) | Elegir por cómo se siente, no por el nombre de la fuente | Cada letra con su vibra ("Perreo pesado", "Club minimal"…) y una muestra real |
| **Temas como miniaturas fieles** (Squarespace, Shopify) | Ver el resultado antes de tocar | Cada tema y cada propuesta es una mini web: cinta, título con la letra, botón y acento |
| **Herencia visible** (Shopify: ajustes del tema vs. de la sección; Canva: Brand Kit) | Saber si un color es "de la marca" o propio de la fecha | En una fecha, cada grupo dice "De la marca" o "Cambiado para esta fecha · Volver al de la marca". Solo se guarda lo que la fecha cambia: si después cambia la marca, lo demás la sigue. Los textos iguales al de siempre dicen "Por defecto" |
| **Revisar antes de publicar** (Webflow: cambios pendientes; Shopify: publicar) | Publicar con confianza | "Publicar" abre "¿Publicar los cambios?" con la lista legible ("Frase de la portada: 'A' → 'B'", "Lineup: +2 artistas"). Tocar un ítem lleva al campo |
| **Buscar ajuste** (Webflow y Framer: buscador de ajustes) | Ir directo a "instagram", "frase", "colores" | Buscador arriba del esquema; si el ajuste es de la marca, cambia de alcance solo |
| **Punto de enfoque de las fotos** (Squarespace y Wix: focal point) | Que el recorte del celular no corte la cara | Fondo y fotos del lineup: se toca el centro sobre la imagen; al lado se ve el recorte. Se guarda `focal: {x, y}` en % y la web lo aplica con `object-position` |
| **Guardado a prueba de cortes** (Framer y Webflow: autosave) | Sin señal en el boliche | El borrador queda en `sessionStorage` hasta que la base lo confirma y se reintenta solo (y al volver la conexión). Si otra persona publicó o cambió el borrador, aviso arriba |

## Lo que no se tomó
- **Grilla libre / mover cualquier bloque a mano** (Fluid Engine, Wix Studio, Framer): la portada es una composición
  cerrada que vende; dar libertad total rompe la compra y el celular.
- **Breakpoints editables por separado** (Webflow, Wix Studio): una sola web responsive alcanza; se muestra "Celular" y
  "Computadora" para revisar.
- **Bloques dentro de secciones con su propio esquema** (Shopify): solo el lineup tiene elementos; se editan dentro de
  su sección.
- **Cambiar de alcance sin recargar en un solo editor (marca + fecha juntas)**: el selector "Qué editás" sigue; el
  buscador y los accesos ("Datos de la marca") cambian de alcance solos.
