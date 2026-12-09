# 017 · Borrar una fecha terminada aunque tenga ventas

- **Fecha:** 05/12/2026 (pedido del 24/11; el dueño delegó el diseño: "tomá la decisión que vos quieras"). Cambia la regla 2
  de `AGENTS.md` y completa la [003](003-borrar-como-accion.md).
- **Qué:** un dueño puede borrar desde ¿Qué fecha? una fecha **que ya terminó** aunque tenga ventas. La fecha desaparece
  del panel para todo el equipo y de la web. Las compras, pagos, entradas y la barra **quedan guardados** (hay obligación de
  conservar los registros de cobros) y la fecha **se puede restaurar** desde "Fechas borradas".
- **Cómo se confirma:** escribiendo el nombre y tildando "Ya devolví todo lo que había que devolver de esta fecha".
- **Se niega si queda plata en el aire:** compras pendientes (reservas vigentes o transferencias avisadas), pedidos de
  arrepentimiento sin resolver, pagos de Mercado Pago sin unir a una compra o cajas de barra abiertas. Dice cuál.
  Tampoco la de prueba ni la única que queda. (Desde el 09/12 la fecha principal la decide la base y pasa sola a otra: ya no frena el borrado.)
- **Por dentro:** `owner_retire_event` apaga los roles del equipo en esa fecha, revoca las invitaciones pendientes, la pasa a
  terminada y la oculta de la web (todo guardado en `private.retired_events`); sin rol nadie la abre y deja de contar como
  fecha abierta. `owner_restore_event` repone todo (también permisos de invitados); solo puede un dueño de esa fecha que
  siga siendo dueño hoy. Las alarmas y el respaldo diario la siguen cubriendo. Todo queda auditado. Los compradores
  siguen viendo sus compras en Mi cuenta (son sus comprobantes). Una fecha **sin** ventas se sigue borrando de verdad.
- **Por qué así y no borrar las ventas:** borrar compras y pagos rompería la conciliación con Mercado Pago, los
  comprobantes de los compradores y la obligación legal de guardar los cobros. Para el dueño el efecto es el mismo (no la ve
  más) y se puede deshacer.
- **Cómo se revierte:** encabezado de `supabase/migrations/20261205100000_borrar_fecha_con_ventas.sql`.
