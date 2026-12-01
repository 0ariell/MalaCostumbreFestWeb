> **Histórico.** Este documento es de una etapa anterior y no describe el sistema actual. Lo vigente está en [docs/README.md](../README.md).

# 8 · Plan de mejora UX/UI (v3): más simple, más intuitivo, mobile primero

> Auditoría hecha el 13/10 sobre el sitio publicado, a 390 px (celular) y 1280 px (compu), entrando con cada rol.

## 8.1 Lo que encontramos

| # | Pantalla | Problema | Gravedad |
|---|---|---|---|
| 1 | Panel de pública (celular) | **La página se desborda hacia el costado**: el link largo empuja todo y hay que hacer zoom | Alta |
| 2 | Panel (celular) | Arriba hay **tres filas de cosas**: logo + datos del evento, una tira de 15 secciones que se desliza y otra fila con usuario, Puerta, Barra y Salir. Antes de ver un dato ya scrolleaste media pantalla | Alta |
| 3 | Ventas (celular) | **Una tabla de 150 filas**, con columnas cortadas | Alta |
| 4 | Barra (celular) | El cliente y el pedido quedan **abajo de toda la carta**: para cobrar hay que scrollear todo | Alta |
| 5 | Puerta (celular) | Lo que más se usa, buscar por DNI, quedó abajo; los botones de prueba están en el medio de la pantalla | Media |
| 6 | Resumen del owner | Muchos números juntos, pero **no dice qué hay que hacer**: rendiciones sin conciliar o públicas por llegar al tope quedan escondidas | Media |
| 7 | Resumen de la pública | Lo más importante para ella es **compartir su link**, y está en el medio | Media |
| 8 | Tablas (celular) | Tablas anchas que se cortan ("Debe rer…") | Media |
| 9 | Web (celular) | Hay texto en las 4 esquinas del hero, la escalera de tandas ocupa 2 líneas por entrada y el line-up deja mucho espacio vacío | Baja |
| 10 | Todo | El botón "Demo · cambiar usuario" tapa contenido en el celular | Baja |

## 8.2 Principios del update

1. **Una pantalla, una tarea.** Arriba de todo, lo que esa persona vino a hacer: comprar, vender, escanear, cobrar, controlar.
2. **Primero lo que hay que hacer, después los números.** El inicio de cada rol arranca con "Para hacer" (pendientes con un botón que lleva a resolverlos), y si no hay nada, dice que está todo al día.
3. **Mostrar menos y desplegar el resto.** El detalle (desglose del neto, simulaciones de prueba, filtros) va plegado y se abre cuando se necesita.
4. **El pulgar manda en el celular.** La navegación del panel va en una **barra inferior** con 4 accesos por rol, y la acción principal (cobrar, continuar compra) queda **fija abajo**.
5. **Listas en vez de tablas en el celular.** Cada fila muestra lo importante en dos líneas; la tabla completa queda para la compu.
6. **Nada se desborda.** Probado automáticamente en todas las rutas a 390 px.

## 8.3 Qué cambia, pantalla por pantalla

### Panel (todos los roles)
- **Celular**: barra superior mínima (marca + título de la sección + menú) y **barra inferior con 4 accesos** según el rol. "Más" abre una hoja con el resto de las secciones, los accesos a puerta y barra y salir.
  - Owner: Inicio · Ventas · Caja · Más
  - Organizador: Inicio · Equipo · Vender · Más
  - Pública: Inicio · Vender · Lista · Más
- **Compu**: se mantiene la barra lateral, más limpia: secciones principales arriba y las de configuración abajo.

### Inicio del owner
1. **Para hacer**: rendiciones por conciliar, públicas cerca del tope de efectivo, tandas por agotarse. Cada una con su botón.
2. **Aforo** (la grilla de 400).
3. **4 cifras**: recaudado, neto, efectivo sin rendir, saldo de barra.
4. Ventas por día; el **desglose del neto queda plegado**.
5. Tandas y top de públicas como **listas** (no tablas) y los últimos 5 movimientos.

### Inicio de la pública
1. **Compartir tu link**: botón "Compartir" que abre WhatsApp, Instagram, etc. desde el celular (y "Copiar" en la compu), con el QR al lado.
2. Tres cifras: vendidas, comisión y ranking.
3. Efectivo y escalón de comisión.
4. Ranking: top 5 más ella.

### Ventas
- Buscador arriba y **filtros plegados** en "Filtros".
- En el celular, **lista de compras de a 30** con "Ver más".

### Puerta (celular)
Resultado grande → **Escanear** → **Buscar por DNI** → aforo compacto → últimos escaneos → *Probar sin otro celular* (plegado).

### Barra (celular)
Cliente arriba (escanear) → carta → **barra fija abajo con el pedido y el botón Cobrar**, que abre el detalle del cobro.

### Web pública
- Hero: solo las marcas de esquina de arriba; abajo, nada.
- Entradas: en el celular, nombre + precio + cantidad en una fila y la tanda en una línea corta ("Preventa 2 · después $13.000").
- Line-up más compacto.
- Botón de demo chico, que no tapa contenido.

## 8.4 Cómo medimos que mejoró

| Métrica | Antes | Objetivo |
|---|---|---|
| Rutas con desborde horizontal a 390 px | 1+ | 0 (prueba automática) |
| Scroll hasta el primer dato útil en el panel (celular) | ~½ pantalla | Visible al abrir |
| Toques para cobrar en barra con el cliente escaneado | Scroll largo + 1 | 1 (siempre visible) |
| Toques para compartir el link (pública) | Copiar + abrir WhatsApp + pegar | 1 |

## 8.5 Después de este update (siguiente ronda)

- Onboarding de 3 pasos para públicas nuevas (qué es su link, cómo vender en efectivo, cómo rendir).
- Modo "noche" en puerta: pantalla siempre encendida (wake lock) y sonido distinto para pasa/no pasa.
- Atajos: buscar compradores desde cualquier sección.
- Pruebas con 3 públicas reales y el equipo de puerta en el simulacro de la semana 5.
