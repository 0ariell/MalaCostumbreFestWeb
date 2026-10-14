# Correo de autenticación — preparado, pendiente de activar

Resend conectado. Se creó `malacostumbrefest.com.ar` para Mala Costumbre; está pendiente de verificar los DNS y activar el envío. Los registros reales y el procedimiento están en [15-dominio.md](15-dominio.md). El dominio `stcenere.com.ar` pertenece a otra configuración y no se usa para este proyecto. No se creó una clave API ni se envió ningún correo.

## Ya preparado

La Edge Function `send-auth-email` está desplegada en Supabase. Incluye correos en español para confirmar registro, recuperar contraseña y aceptar invitaciones. El envío requiere firma Standard Webhooks del servidor Auth; no acepta solicitudes del navegador. Usa idempotencia y rechaza errores del proveedor sin declarar el correo enviado.

Está inactiva por defecto y responde HTTP 503 mientras falte configuración. **No activar el Send Email Hook todavía**: si Auth apunta a esta función sin secretos/remitente, bloqueará sus correos.

## Activación cuando exista un remitente verificado

1. En [Resend Domains](https://resend.com/domains), verificar un dominio propio que se quiera usar para Mala Costumbre. El dominio de prueba resend.dev no habilita correo real a todos los clientes.
2. Crear una [clave Resend](https://resend.com/api-keys) de sending_access limitada a ese dominio.
3. En [Supabase Auth Hooks](https://supabase.com/dashboard/project/tdjcdjnonufvieicazxz/auth/hooks), preparar un Send Email Hook HTTPS con URL `https://tdjcdjnonufvieicazxz.supabase.co/functions/v1/send-auth-email` y generar su secreto.
4. Cargar en [Edge Function Secrets](https://supabase.com/dashboard/project/tdjcdjnonufvieicazxz/functions/secrets): `RESEND_API_KEY`, `SEND_EMAIL_HOOK_SECRET`, `MAIL_FROM`, `MAIL_REPLY_TO`, `AUTH_SITE_URL` y `AUTH_EMAIL_ENABLED=true`. Ningún secreto va en Git ni en variables PUBLIC_.
5. Remitente Auth: `Mala Costumbre <cuentas@malacostumbrefest.com.ar>`; respuestas: `malacostumbrefest@gmail.com`; URL del sitio: `https://malacostumbrefest.com.ar`. El remitente de entradas es `Mala Costumbre <entradas@malacostumbrefest.com.ar>` y requiere su integración transaccional de compras.
6. Configurar [Auth URLs](https://supabase.com/dashboard/project/tdjcdjnonufvieicazxz/auth/url-configuration): Site URL real y redirecciones exactas `/login` y `/restablecer`.
7. Activar el hook solo después de completar los pasos previos. Probar confirmación, recuperación y enlace vencido con una cuenta propia autorizada.

La integración actual no expone escritura de secretos ni ajustes Auth. Esos pasos requieren el panel o una conexión administrativa que permita dichas acciones.

## Alcance y límites

- No configura SMTP: este enfoque usa el Send Email Hook con API Resend.
- Acciones soportadas: signup, recovery e invite. Cambio de correo, magic link y reautenticación están pendientes; el hook devuelve error para esas acciones.
- El plan Free de Resend limita a 100 correos diarios y 3.000 mensuales; no prometer 500 registros el mismo día con confirmación por correo.
- No se generó cuenta owner ni se implementó asignación automática de rol.
- La función está desplegada; el flujo de Auth NO está conectado a ella hasta que se active el hook.
