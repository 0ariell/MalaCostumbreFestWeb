# 015 · Botón "Comprar" en el celular: se elige en cada fecha

- **Fecha:** 05/12/2026 (respuesta del dueño: "Lo elijo en cada fecha").
- **Qué:** en el celular, la portada sigue mostrando el botón de compra **debajo del logo**, como hasta ahora. Para una
  fecha con anuncios en Instagram (cuya vista previa muestra solo unos 360 px de arriba), el dueño elige "Arriba del
  logo" en Panel → Entradas y web → Editar la web → "Botón de compra en celular".
- **Por qué:** el dueño prefiere decidirlo fecha por fecha, según si paga anuncios.
- **Prueba:** `e2e/anuncio.spec.ts` comprueba que, con "Arriba del logo", fecha, precio y "Comprar" entran en 360 px.
- **Cómo se revierte:** cambiar el valor por defecto de `mobileOrder` (hoy "Debajo del logo") con su OK.
