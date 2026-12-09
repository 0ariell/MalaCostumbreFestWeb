# 003 · Borrar es una acción del dueño

- **Fecha:** 23/11/2026 (CRUD completo y archivar como función aparte).
- **Qué:** un dueño puede borrar desde el panel una fecha, una entrada, una tanda, un producto, un beneficio, un objetivo
  o una cuenta, con funciones del servidor (`owner_delete_*`, `borrar-cuenta`) que exigen dueño, piden escribir el
  nombre en lo importante, quedan auditadas y **se niegan si hay ventas, cobros o historial de plata** (ofrecen archivar).
  Borrar una cuenta borra su login y datos personales; sus compras quedan a nombre de "Cuenta eliminada".
- **Una venta nunca se borra:** se anula (queda en el historial, con su plata explicada).
- **Un agente nunca borra datos del negocio por su cuenta.** Los registros técnicos sí ([007](007-limpieza-registros-tecnicos.md)).
- **Fecha terminada con ventas:** se resolvió el 05/12 en la [017](017-borrar-fecha-con-ventas.md) (se oculta y se puede restaurar).
- **Cómo se revierte:** lo borrado no vuelve; las funciones se pueden apagar revocando su permiso.
