# 026 · Cerrar las listas viejas de la puerta y `order_money`

- **Fecha:** 25/12/2026. El dueño dio el OK a los cuatro arreglos de la auditoría.
- **Qué:** las cuentas ya no pueden llamar a `door_list_v2`, `v3`, `v4` ni `order_money`. Siguen en la base.
- **Excepción:** no se esperaron los 7 días sin llamadas que pide [api.md](../api.md). La v3, la v4 y `order_money` no tienen ninguna
  llamada registrada; la v2 tiene 85 desde octubre, sin fecha de la última. No hay fiesta hasta el 16/01 y `/staff` baja la web
  nueva al abrirse con señal.
- **Límite:** una pestaña de la puerta abierta desde antes del 23/12 tiene que recargar para bajar la lista.
- **Cómo se revierte:** encabezado de `20261225220000_cerrar_viejas.sql`.
