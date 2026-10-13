# 2 · Plan de diseño

## 2.1 Concepto

Noche, cromo violeta y brillo, tomado del board de marca (`public/brand/mala-costumbre-ttf-board.jpg`). *"La fiesta que no se explica."* Un solo tema, oscuro, a propósito: la identidad de la fiesta es nocturna, y en una puerta o una barra con poca luz una pantalla oscura encandila menos.

Hay **tres superficies** con el mismo ADN visual pero distinto tratamiento:

| Superficie | Prioridad | Tratamiento |
|---|---|---|
| **Web pública** (`/`, checkout, mi cuenta) | Emocionar y vender | Logo grande, glow violeta, tipografía display, una sola llamada a la acción por pantalla |
| **Panel** (`/panel`) | Leer rápido y operar | Sobrio: tarjetas, tablas, números en monoespaciada, colores solo para estados |
| **La noche** (`/staff/*`) | Decidir en 1 segundo | Botones grandes, pantalla verde/rojo a todo color, DNI grande, sin decoración |

## 2.2 Tokens

Definidos una sola vez en `src/styles/global.css` (bloque `@theme` de Tailwind 4). Ningún componente usa colores sueltos.

| Token | Valor | Uso |
|---|---|---|
| `bg` | `#07040D` | Fondo (negro violáceo) |
| `surface` / `surface-2` / `surface-3` | `#110A1D` / `#1A1030` / `#24173F` | Tarjetas, inputs, hover |
| `line` / `line-strong` | lila al 14% / 28% | Bordes y divisores |
| `violet` / `violet-hi` / `lilac` | `#8B5CF6` / `#C4B5FD` / `#A78BFA` | Marca, acciones, eyebrows |
| `ink` / `muted` / `faint` | `#EDE9FE` / `#A39BB8` / `#6E6585` | Texto principal, secundario, terciario |
| `ok` / `bad` / `warn` | verde / rojo / ámbar | **Solo estados**: pasa/no pasa, deudas, agotado |

**Tipografía** (Google Fonts, con fallbacks):
- **Michroma** (display): títulos y la fecha. Ancha y técnica como el "COSTUMBRE" del logo. Uso medido.
- **Albert Sans** (texto): todo lo demás.
- **JetBrains Mono** (datos): precios, cantidades, DNIs, códigos. Siempre con `tabular-nums` para que las columnas alineen.
- Etiquetas chicas en mayúsculas con mucho tracking (`.eyebrow`), como las esquinas del board.

**Recursos gráficos**: el destello ✦ como separador e ícono; glow violeta suave en los CTA; el logo con `mix-blend-mode: screen` para que su fondo negro desaparezca sobre el fondo de la web.

## 2.3 Componentes

En `src/components/ui/`: `Button` (primary, secondary, ghost, danger), `Card`, `Badge` (tonos por estado), `Field`, `Stat` y `StatGrid` (KPIs), `Progress`, `Segmented`, `Modal` (con `<dialog>` nativo), `TableWrap`, `ListRow`, `Toaster`, `TicketQR` y `SalesChart` (SVG propio, sin librerías).

Reglas:
- **Un botón primario por pantalla.** El resto, secundario o ghost.
- **Los estados se codifican con forma y color** (pill verde "Válida", ámbar "Debe rendir", rojo "Agotado"), no solo con números.
- **Números siempre en monoespaciada**, alineados a la derecha en tablas.
- **Las acciones dicen lo que hacen**: "Registrar y emitir entrada", "Recibí la plata", "Confirmar reembolso". Los mensajes de error explican qué pasó y qué hacer ("Superarías tu tope de $150.000 en efectivo. Rendile a tu organizador primero.").
- **Voseo argentino**, frases cortas.

## 2.4 Mapa de pantallas

```mermaid
flowchart LR
  subgraph Web pública
    L["/ landing + entradas"] --> C["/checkout"] --> MP[Mercado Pago] --> OK["/checkout · listo"] --> MC["/mi-cuenta"]
    R["/r/:slug"] --> L
    LG["/login · /registro"] --> MC
  end
  subgraph Panel
    P["/panel resumen por rol"] --- V[vender] & VT[ventas] & LS[listas] & EQ[equipo] & PU[públicas] & CO[compradores] & CA[caja] & CM[comisiones] & EN[entradas] & BA[barra] & EV[evento] & US[usuarios] & BL[blacklist] & AU[auditoría]
  end
  subgraph La noche
    PT["/staff/puerta"]
    BR["/staff/barra"]
  end
  LG --> P & PT & BR
```

La navegación del panel se arma sola según los permisos (`src/components/panel/nav.ts`): cada rol ve solo sus secciones.

## 2.5 Responsive y accesibilidad

- Todo funciona a 390 px de ancho (celular). El panel pasa de barra lateral a navegación horizontal deslizable. Las tablas scrollean dentro de su tarjeta, nunca la página.
- Contraste AA sobre el fondo oscuro; foco visible en todo lo interactivo; `aria-live` en el resultado de puerta y en los toasts; `prefers-reduced-motion` desactiva animaciones.
- Puerta y barra: objetivos táctiles de 44 px o más, vibración distinta para "pasa" y "no pasa".

## 2.6 Pendiente de marca

- Logos **Mala Costumbre** y **TTF** por separado en **PNG transparente o SVG** (hoy están recortados del board, con fondo negro).
- Imagen para compartir (Open Graph 1200×630) y fotos/video de ediciones anteriores para la landing.
