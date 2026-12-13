# 019 · Política de datos

- **Fecha:** 13/12/2026 (el dueño aprobó las 4 recomendaciones de la [política de datos](../producto/politica-datos.md)).
- **Qué:**
  - **A.** Compras, pagos, devoluciones y cajas: 10 años (registros de cobros); después se borran nombre, DNI y mail del
    comprador y quedan montos y fechas.
  - **B.** Cuentas sin compras ni ingresos en 3 años: mail de aviso 30 días antes y, si no hace nada, se borran sus
    datos como al borrar la cuenta (sus compras quedan anónimas).
  - **C.** Mails recibidos en la casilla: el texto se borra al año (en producción desde el 13/12).
  - **D.** La página `/privacidad` dice los plazos y nombra a todos los proveedores, Sentry incluido (13/12).
- **Pendiente de construir:** A y B (purgas automáticas). El primer caso posible es octubre de 2036 (A) y octubre de
  2029 (B): se construyen antes, con su prueba. La página `/privacidad` ya los anuncia: hasta esas fechas no hay datos
  que pasen esos plazos. Recordatorio en `docs/ai/ESTADO.md` (Bloqueos).
- **Por qué:** la Ley 25.326 pide guardar los datos solo mientras hagan falta; los cobros se guardan por ley.
- **Cómo se revierte:** C se apaga volviendo a crear `private.purge_technical_logs` sin el bloque de mails (lo borrado no
  vuelve); la página se edita.
