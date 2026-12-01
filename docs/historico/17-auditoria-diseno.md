> **Histórico.** Este documento es de una etapa anterior y no describe el sistema actual. Lo vigente está en [docs/README.md](../README.md).

# 17 · Auditoría UX/UI y tres direcciones visuales

Método:
- Revisé capturas reales del build (`astro build` + Playwright con el Supabase simulado de `e2e/mock.ts`) de 14 pantallas, en 412×915 y 1440×900: web, checkout, mi cuenta, cornudos, panel (inicio, ventas, entradas, públicas, beneficios, barra, evento) y staff (puerta, escáner, barra).
- Los datos que se ven son los del simulador, no los reales.

## Lo que está bien
- La web pública tiene identidad: el logo cromado, el humo y Archivo expandido. Se reconoce como la fiesta.
- Los textos están en lenguaje de la gente ("Tocá lo que se lleva", "Cerrar venta").
- La venta abierta/cerrada está arriba de todo en el inicio del panel, con el estado y la acción juntos.
- El tamaño de toque es correcto en general, y el contraste del texto tenue ya fue corregido a AA.

## Problemas (por gravedad)

### Altos
1. **El panel es un dashboard SaaS genérico.**
   - Hay una tarjeta para cada cosa, con un borde, 4 KPI iguales en fila y la misma jerarquía visual para "Recaudado" que para "Transferencias por confirmar".
   - Lo urgente (transferencias por confirmar, tandas que se agotan) no se distingue de lo informativo.
   - En la compu, la grilla de 400 cuadraditos ocupa media pantalla para decir "2 vendidas".
2. **La barra no prioriza la acción.**
   - La cabecera (señal, pantalla completa, cambiar barra, panel, nombre, salir) ocupa unos 340 px antes del primer producto.
   - "Consumición o beneficio" es una tarjeta del mismo peso que el pedido.
   - Los botones Efectivo y Transferencia deshabilitados son de un violeta lavado que parece activo.
   - Los emojis (💵 📲 🎟️) funcionan de ícono.
3. **Títulos duplicados en el panel celular:** "Precios y entradas" aparece en la cabecera y otra vez en el h1, más un párrafo de 4 líneas antes del formulario.

### Medios
4. **Formularios largos sin agrupar** (Entradas):
   - los campos van en 2 columnas en el celular, con etiquetas de 2 líneas;
   - las reglas ("No se cambia con ventas hechas") quedan debajo del campo, lejos de la acción.
5. **Checkout vacío:** una tarjeta chica y un vacío negro enorme. Sería mejor llevar directo a elegir entradas o mostrarlas ahí mismo.
6. **Panel e inicio repiten patrones con iconos decorativos idénticos:** el ícono de recibo aparece en cada "Para hacer".
7. **La barra lateral de la compu termina a mitad de pantalla:** el fondo blanco se corta en ~910 px y debajo es gris.
8. **El tema del panel** (claro con violeta) no se parece en nada a la marca. Parece otro producto.

### Bajos
9. La cabecera de la web repite "MALA COSTUMBRE" tres veces antes del logo (marca, esquina y logo).
10. El gráfico de 14 días en la compu tiene una barra gruesa sola y un eje con poco sentido cuando hay pocos datos.

## Tres direcciones

### A · "Backstage" (recomendada)
- **Idea:** la web sigue siendo la fiesta. Panel y staff pasan a ser herramientas de producción de un show: oscuras por defecto, sobrias y tipográficas, con el cromo lila solo para la acción.
- **Referencias:** consolas de luces y sonido, tableros de despachantes, Linear en modo oscuro y apps de POS como Square, pero en negro.
- **Panel:**
  - Arriba, una franja de estado: venta abierta, vendidas/capacidad y plata, en números grandes en Archivo condensado.
  - Debajo, una sola lista de "Para resolver" ordenada por urgencia, con color de estado solo cuando es urgente.
  - Datos en tablas y listas, sin tarjetas. El modo claro queda como opción.
- **Staff:**
  - Cabecera de una línea (barra, señal, menú). La grilla de productos ocupa la pantalla.
  - Cobro fijo abajo con botones de 72 px, y deshabilitado bien distinto (contorno, sin relleno).
  - El QR del cliente pasa a ser un botón chico en la barra de cobro.
- **Por qué:** una sola familia visual para toda la marca, legible a oscuras en la noche, y saca todo lo genérico sin agregar ruido. Es la de menor riesgo y la que más mejora la operación.

### B · "Flyer"
- **Idea:** llevar la voz de la fiesta a todo. Tipografía condensada gigante, números como titulares de afiche, bloques de color plano lila y negro, y diagramación de flyer.
- **Referencias:** flyers de clubes (Berghain, Dekmantel), Resident Advisor y la gráfica brutalista de festivales.
- **Panel:** cada pantalla tiene un número protagonista ("$1.240.000") y debajo una lista cruda. Un acento por pantalla.
- **Staff:** igual que A pero con más carácter: el resultado del escáner en tipografía de afiche a pantalla completa.
- **Riesgo:** la densidad de información baja, y los formularios largos (Entradas, Evento) chocan con el estilo afiche. Requiere más disciplina.

### C · "Sala de control clara"
- **Idea:** mantener el panel claro pero rehacerlo con criterio de herramienta financiera: papel cálido, tinta negra, un solo acento y tablas densas tipo planilla, sin tarjetas.
- **Referencias:** Stripe Dashboard, Mercury y planillas bien diseñadas.
- **Staff:** sigue oscuro, pero con la misma estructura que en A.
- **Por qué no la recomiendo:** es la más "profesional" en abstracto, pero separa el panel de la marca (problema 8) y de día y de noche se usa el mismo celular. Conviene si los dueños trabajan mucho en la compu de día.

## Recomendación
**A · Backstage.**
- Resuelve los problemas 1, 2, 3, 6, 7 y 8 sin tocar la lógica.
- Reutiliza los tokens actuales: el oscuro ya existe, y el claro queda como alternativa.
- Prioriza la noche, que es cuando un error cuesta plata.

**Orden de implementación sugerido:**
1. Barra.
2. Escáner y puerta.
3. Inicio del panel.
4. Entradas y Evento.
5. El resto del panel.
6. Retoques en la web.

En cada módulo: captura antes y después en celular y compu, más una revisión con `impeccable` audit/polish y con `web-design-guidelines`.
