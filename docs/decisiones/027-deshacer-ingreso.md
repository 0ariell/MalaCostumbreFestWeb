# 027 · Un dueño puede deshacer un ingreso

- **Fecha:** 25/12/2026. El dueño dio el OK a los 11 arreglos de antes de la fiesta del 16/01.
- **Qué:** Panel → Compradores → "Deshacer ingreso" en una entrada ya usada. La entrada vuelve a valer y su QR pasa de nuevo.
- **Por qué:** un QR leído por error (probando días antes, o tocando a otra persona) dejaba a alguien afuera sin arreglo.
- **Límite:** solo dueños, y no con la fiesta terminada ni si la compra debe un saldo vencido (se cancelaría). No se borra nada: queda el ingreso, la salida y quién lo deshizo. Un celular
  sin señal lo sabe cuando actualiza la lista.
- **Cómo se revierte:** encabezado de `20261225230000_antes_de_la_fiesta.sql`.
