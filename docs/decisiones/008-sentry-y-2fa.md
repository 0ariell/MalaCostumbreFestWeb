# 008 · Sentry y doble verificación

- **Fecha:** 30/11/2026.
- **Qué:** (1) avisos de error con Sentry, plan gratis, en la web, el panel y las Edge Functions; (2) doble verificación
  (2FA) obligatoria para dueños.
- **Por qué:** hoy los errores solo los ve quien los sufre, y los dueños son quienes ven y mueven la plata.
- **Hecho (08/12):** Sentry conectado en la web (proyecto `web`), sin la librería de Sentry: 0 KB extra en la portada
  (el dueño eligió esto frente a la librería básica, que suma unos 25–30 KB). Falta: 2FA para dueños (F9.1).
