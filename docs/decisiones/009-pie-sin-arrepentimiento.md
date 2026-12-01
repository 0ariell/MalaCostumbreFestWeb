# 009 · Pie de la web sin "Botón de arrepentimiento"

- **Fecha:** 20/11/2026, reconfirmada el 30/11/2026.
- **Qué:** el link no va en el pie. La página `/arrepentimiento` y Panel → Compradores siguen andando.
- **Riesgo avisado:** la Disposición 954/2025 pide el botón visible.
- **Cómo se revierte:** reponer `<a href="/arrepentimiento">` en el pie de `src/layouts/WebLayout.astro`.
  No volver a proponerlo salvo que el dueño lo pida.
