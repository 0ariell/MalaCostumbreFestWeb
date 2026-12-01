# 001 · Autorización general

- **Fecha:** 26/10/2026, reconfirmada el 30/11/2026 ("tema permisos, tenés permitido todo").
- **Qué:** Claude puede hacer push, abrir y unir PR, publicar, aplicar migraciones y cambiar producción sin pedir OK.
- **Por qué:** el dueño deja el trabajo corriendo solo; una pregunta de OK frena todo.
- **Condiciones:** siguen las reglas duras de `AGENTS.md` (datos del negocio, secretos, protecciones, congelamiento antes
  de una fiesta). Cada cambio en producción se anota en `docs/ai/produccion.md` con riesgo y vuelta atrás. Lo que necesita
  al dueño o webs externas sin acceso se saltea y se le junta al final.
- **Cómo se revierte:** el dueño lo dice y se vuelve a pedir OK antes de push, merge, deploy y migraciones.
