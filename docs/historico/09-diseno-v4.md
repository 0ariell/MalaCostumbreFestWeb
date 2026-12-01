> **Histórico.** Este documento es de una etapa anterior y no describe el sistema actual. Lo vigente está en [docs/README.md](../README.md).

# 9 · Sistema de diseño v4: claro, amable y fácil en el celular

> v3 ordenó la navegación. v4 cambia **cómo se ve y se lee** todo: tamaños, aire, superficies y patrones de interacción, con el celular como pantalla principal.

## 9.1 Diagnóstico de v3 (prueba de entrecerrar los ojos)

- **Todo pesa lo mismo.** Texto chico (13–15 px), líneas finas y el mismo gris en todo: en el celular no se distingue qué es lo principal.
- **Densidad de escritorio en una pantalla de 390 px.** El inicio del owner apila 7 bloques con el mismo peso; la grilla de 400 queda de casillas de 6 px.
- **Acciones chicas.** Botones de 32 px y links de texto, cuando el mínimo recomendado es 44–48 px ([Apple 44 pt / Material 48 dp](https://www.designsystemscollective.com/a-designers-field-guide-to-wcag-ios-and-android-rules-31ba5d01d46a)).
- **Compra en dos pasos poco claros.** Elegir con − / + sin un "Agregar" visible, la barra de compra aparece recién al elegir, y el checkout no dice en qué paso estás.

## 9.2 Lo que dice la investigación (y cómo lo aplicamos)

| Fuente | Qué dice | Cómo lo aplicamos |
|---|---|---|
| [Baymard, checkout](https://baymard.com/research-articles/current-state-of-checkout-ux) | Mejorar solo el diseño del checkout puede subir hasta 35% la conversión; la mayoría de los checkouts mobile son mediocres | Checkout de una columna, con pasos visibles, resumen arriba y sin sorpresas de precio |
| [Baymard, mobile](https://baymard.com/research-articles/mobile-ux-ecommerce) y la [guía mobile de Salesforce](https://resources.docs.salesforce.com/rel1/doc/en-us/static/pdf/Mobile_Design_Best_Practice_Guide.pdf) | Compra sin cuenta, una columna, etiquetas arriba del campo, resumen plegable | La cuenta se crea sola con el mail; etiquetas arriba; "Ver detalle" plegable |
| Guías de dashboards mobile ([Toptal](https://www.toptal.com/designers/dashboard-design/mobile-dashboard-ui), [Fuselab](https://fuselabcreative.com/how-to-design-a-mobile-dashboard/), [Querio](https://querio.ai/articles/how-to-design-dashboards-for-mobile-users)) | Responder "¿cómo venimos?" de un vistazo: 2–3 cifras clave, un gráfico, el resto un toque más adentro | Número héroe + pendientes + 4 tarjetas tocables; el detalle, en su sección |
| [impeccable: layout y adapt](https://github.com/pbakaus/impeccable) | Agrupar por significado, ritmo de espacios, acciones al alcance del pulgar, divulgación progresiva | Escala de espacios de 4, controles abajo, contenido secundario plegado |
| Apple HIG / Material 3 | Barra inferior de 3–5 destinos; objetivos táctiles de 44–48 | Ya está la barra (v3); ahora todos los controles miden 44–48 |

## 9.3 Tokens nuevos

| Token | v3 | v4 | Por qué |
|---|---|---|---|
| Texto base | 15–16 | **16**, etiquetas 14, mínimo 13 | Legible en la calle y de noche |
| Título de página | 22–28 | **28 celular / 32 compu** | Jerarquía clara |
| Número héroe | 26 | **48–56** | Lo primero que se ve |
| Radio | 4 / 6 | **10 controles · 16 tarjetas** | Más amable; sigue siendo marca (no pastilla) |
| Altura de controles | 32–40 | **44 (sm 36) · inputs 48** | Tocables con el pulgar; 16 px evita el zoom de iOS |
| Superficie | `#0F0A16` | **`#120C1C` + borde 8%** | Las tarjetas se separan del fondo sin sombras |
| Estados | punto + texto | **chip con fondo suave** | Se escanea más rápido |
| Espacios | 4–32 sueltos | **escala 4 · 8 · 12 · 16 · 24 · 32 · 48** | Ritmo: juntos dentro de un grupo, aire entre grupos |

## 9.4 Patrones

- **Tarjeta tocable** (`ActionCard`): ícono + título + detalle + flecha; toda la fila es el botón. Para pendientes y accesos.
- **Tarjeta de cifra** (`StatCard`): etiqueta, número grande y una línea de contexto; en el celular van de a 2 por fila.
- **Número héroe**: la cifra que responde "¿cómo venimos?" (vendidas / aforo), con una barra gruesa.
- **Barra de compra fija**: siempre visible abajo en la web de venta, con el total y "Continuar".
- **Pasos del checkout**: 1 Datos · 2 Pago · 3 Listo.
- **Chips de estado**: Válida, Usada, Debe, Agotado, cada uno con su color y fondo suave.

## 9.5 Pantallas que cambian

1. **Entradas (web)**: una tarjeta por entrada, con qué incluye, precio grande, tanda actual y botón **Agregar** que se convierte en − n +. Barra de compra fija abajo.
2. **Checkout**: pasos, resumen arriba (plegable en el celular), campos grandes con el teclado correcto (numérico para el DNI), botón de Mercado Pago claro y la nota "Pago seguro · la entrada llega al instante".
3. **Mis entradas**: la entrada como ticket, con el QR grande arriba, los datos debajo y las acciones al final.
4. **Inicio del owner**: saludo → número héroe → para hacer → 4 tarjetas de cifras → ventas de los últimos 14 días → tandas → top públicas.
5. **Inicio de la pública**: compartir link → "tu progreso" (vendidas + cuánto falta para el próximo escalón) → efectivo → ranking.
6. **Resto del panel**: hereda los tokens nuevos (tamaños, radios, chips, controles).
