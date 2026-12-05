# 014 · La web sigue con React (no se cambia por una biblioteca más liviana)

- **Fecha:** 05/12/2026 (el dueño lo dejó a criterio del director).
- **Qué:** la meta del plan (F4.4) de portada con menos de 80 KB de JS comprimido no se persigue cambiando React: solo React
  pesa ~65 KB comprimido y lo comparten la web, el panel, la puerta y la barra.
- **Por qué:** la alternativa (Preact con compatibilidad) es una biblioteca nueva que tocaría todas las pantallas; no tiene
  `use()` (lo usa la portada) y el editor de la web y el panel dependen de detalles de React. Riesgo alto para una mejora
  que hoy el visitante casi no nota: la portada ya llega con sus datos en la página (F4.4) y lo que más pesa en la primera
  visita es el logo (F4.6). La meta pasa a medirse por velocidad real (LCP < 2,5 s en celular), no por kilos de JS.
- **Cuándo se revisa:** si con F4.6 hecho la portada sigue arriba de 2,5 s de LCP en `npm run medir`.
