# 023 · Adicionales: el bus es uno más, y una entrada puede pedir que se elija

- **Fecha:** 23/12/2026 (el dueño: "que lo que hoy es un bus, mañana sea un vaso, o un estacionamiento, o un
  merchandising… y que tengamos addons mandatorios: si agarrás esta entrada tenés que elegir entre remera o pantalón").
  Amplía la [022](022-bus.md): lo que valía para el bus vale para todos los adicionales.
- **Qué es un adicional:** algo que se compra con la entrada y **no es una entrada**. Tiene precio, stock y QR propio; no
  ocupa aforo, no suma para premios de públicas y no pasa la puerta. Su plata sí entra en ventas.
- **Tres clases, según dónde se controla su QR:** Bus ("SUBE"), Estacionamiento ("PASA") y Para retirar ("ENTREGAR": vaso,
  remera, merchandising, comida). Se usa una sola vez. Con talles o modelos se crea uno por cada uno, con su stock.
- **Dos formas de venderlo:** suelto (cualquiera lo suma) o solo junto con una entrada. Oculto no se ofrece de ninguna forma.
- **Lo que lleva una entrada** (hasta 5 reglas): entre qué se elige, cuántos, por compra o por persona del grupo, y si va
  incluido o se cobra aparte. Si hay una sola opción, se pone sola. Si no queda stock de nada para elegir, esa entrada no
  se puede vender: así nadie paga algo que no hay.
- **Precio a la vista:** si es obligatorio y se cobra, la web lo dice antes de agregar ("Desde $X más") y nunca viene elegido.
- **Límites:** una entrada con adicionales obligatorios que se cobran no va en links de reserva o seña (sí en links comunes).
  Las que piden elegir no se regalan ni van de premio; las demás entregan todo lo que llevan
  ([decisión 024](024-lugares-guardados.md)). No cambia lo ya vendido.
- **Devolver:** igual que antes: con algo ya usado, la compra no se anula desde el panel.
- **Límite de nombres:** "Bus", "Estacionamiento" y "Retiro" son nombres de puesto reservados en Puerta.
- **Cómo se revierte:** sacar las reglas en la entrada y apagar "Se vende" en el adicional (lo vendido sigue valiendo). El
  código: encabezado de `20261223030000_adicionales.sql`.
