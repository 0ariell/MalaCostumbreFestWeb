# Correo de entradas y autenticación

Comprobado el 14/10/2026: `malacostumbrefest.com.ar` está verificado en Resend, con envío habilitado y sin seguimiento de clics/aperturas. Remitente elegido por el dueño: `Mala Costumbre <entradas@malacostumbrefest.com.ar>`. No hace falta crear una casilla para enviar desde el dominio verificado ([Resend](https://resend.com/docs/dashboard/domains/introduction)). La recepción de respuestas requiere una casilla aparte.

## Entradas: implementado y desplegado en Supabase

Migraciones `20261014174504_mails_entradas.sql`, `20261014175312_proteger_aviso_mails.sql` y `20261014175518_firmar_aviso_mails.sql` aplicadas y Edge Function `enviar-mails` desplegada. La base tiene configurado el remitente, URL del sitio y destino de la función. El cron `enviar-mails` está activo cada minuto. La clave `RESEND_API_KEY` ya está cargada y la función informa **configured=true**, sin último error. El dueño pidió la prueba desde el panel y confirmó que llegó. Los botones y `/qr` están implementados en el repositorio y se publican automáticamente en Cloudflare al incorporar los cambios a `main`.

1. Compra pagada, QR gratis y beneficio de entrada: un registro transaccional en `mail_outbox`. También cubre pagos por transferencia confirmados y ventas en efectivo con mail válido.
2. Transferir y repartir: un correo al nuevo titular, sin requerir cuenta. El disparador diferido consulta el estado final de la transacción, incluida la firma nueva, y evita duplicados por los distintos UPDATE de una transferencia.
3. `pg_net` despierta el trabajador después del commit; el cron respalda la notificación. La llamada lleva una firma HMAC que vence en 60 segundos y un nonce aleatorio, validada por un RPC que solo puede ejecutar `service_role`. La clave permanente nunca se pone en la cola de pg_net, cuyos permisos administra Supabase.
4. El trabajador reserva un correo por vez con `FOR UPDATE SKIP LOCKED` y lease de 10 minutos. Recalcula titular, grupo, saldo y QR inmediatamente antes de enviarlo; los correos que ya no corresponden se marcan omitidos. El secreto del ticket no sale de la base.
5. El mail lleva QR PNG inline y adjunto, texto alternativo y enlace `/qr#MC1…` (o `/qr#MC2…`, el QR firmado de F7.2: `enviar-mails` firma lo pendiente antes de armar los mails), sin login. El token en fragmento no llega al servidor del sitio. La página permite descargar el QR antes de salir.
6. Resend recibe una clave de idempotencia estable por correo y versión de contenido. Los reintentos esperan 1, 2, 4, 8… hasta 60 minutos, considerando Retry-After. Si se pierde la confirmación en la base, el lease se recupera; una confirmación de un trabajador viejo se ignora.
7. Máximo 24 intentos o 23 horas desde el primer intento, para no superar la ventana de idempotencia del proveedor ([Resend](https://resend.com/docs/dashboard/emails/idempotency-keys)). Al agotarse, queda en error y se puede solicitar un nuevo envío desde el panel. Sin clave/configuración, la cola no se reserva ni consume intentos.
8. “Enviado” significa aceptado por el proveedor, no entrega comprobada en la bandeja del destinatario. No se implementó webhook de rebotes/entrega. Si una transferencia ocurre después de preparar el mail o después de entregarlo al proveedor, el QR viejo deja de valer en puerta; un mail ya aceptado no se puede retirar. Un cambio de contenido genera una nueva versión y puede producir otro mail al mismo destinatario.

## Configuración y prueba de los envíos de entradas

Los pasos de clave y remitente ya están completados. Esta guía sirve para reconfigurar o comprobar el envío.

1. Entrar a [Resend API Keys](https://resend.com/api-keys), Create API Key. Nombre sugerido: `Mala Costumbre entradas`. Permiso **Sending access** y dominio **malacostumbrefest.com.ar**.
2. Copiar la clave directamente a [Supabase Edge Function Secrets](https://supabase.com/dashboard/project/tdjcdjnonufvieicazxz/functions/secrets), con nombre exacto **RESEND_API_KEY**, y guardar. No pasarla por chat, Git ni variables `PUBLIC_`.
3. La configuración no secreta ya está en `private.mail_state`: `enabled=true`, remitente elegido y sitio `https://malacostumbrefest.com.ar`. `TICKET_EMAIL_ENABLED=false` en secretos sirve como apagado de emergencia; si se usa, quitarlo o poner `true` para volver a enviar. No requiere el hook de Auth.
4. Para probar tras publicar la web: Panel → Puesta en marcha → Mails de entradas → Actualizar estado → Mandarme un mail de prueba. Se manda solo al mail de la cuenta del dueño. Comprobar también Spam. Si no hay pendientes, la revisión de configuración se hace cada cinco minutos; con pendientes se revisa cada minuto.
5. Incorporar los cambios a `main` y verificar la publicación automática en `https://malacostumbrefest.com.ar/qr`. Para publicación manual con una cuenta de Cloudflare autorizada: `npx wrangler login`, seguido de `npx wrangler deploy` desde la raíz del proyecto. No usar publicación temporal: el enlace del mail apunta al sitio real.

## Pruebas

`npm test` prueba plantilla, escape HTML, URL del QR, idempotencia, timeout, configuración ausente y fallo al guardar confirmación. `supabase/tests/44_mails.sql` prueba compra transaccional, rollback, reparto sin cuenta, secreto rotado, omisión por cambio de titular, reenvío autorizado y limitado, leases recuperados y permisos. `e2e/mails.spec.ts` prueba QR sin sesión, descarga, enlace incompleto, reenvío y estado del panel.

Linux: `scripts/test-db.sh`. Windows: `powershell -File scripts/test-db.ps1 -PgBin C:\ruta\pgsql\bin`. Ambos usan PostgreSQL descartable en el puerto 5499, nunca producción.

La revisión de seguridad confirmó que los RPC del trabajador no son ejecutables por `anon` ni `authenticated`, y la bandeja no es legible por esos roles. RLS sin políticas es intencional en las tablas internas. El asesor informa [pg_net en public](https://supabase.com/docs/guides/database/database-linter?lint=0014_extension_in_public): la extensión instalada no es reubicable. Su cola es administrada por Supabase; por eso el aviso firmado de corta duración evita incluir allí claves permanentes.

## Correo de autenticación

### Ya preparado

La Edge Function `send-auth-email` está desplegada en Supabase. Incluye correos en español para confirmar registro, recuperar contraseña, aceptar invitaciones, ingresar por magic link, cambiar el mail, reautenticar y recibir avisos de seguridad. El envío requiere firma Standard Webhooks del servidor Auth; no acepta solicitudes del navegador. Usa idempotencia, admite dos secretos durante una rotación y rechaza errores del proveedor sin declarar el correo enviado.

El hook de Auth está creado y apunta a la función. La función reutiliza el remitente, sitio y casilla de respuestas ya configurados para entradas, y responde HTTP 503 mientras falte la clave de Resend o el secreto del hook. **`SEND_EMAIL_HOOK_SECRET` es el secreto generado en Supabase Auth Hooks y es distinto de `RESEND_WEBHOOK_SECRET`, que solo sirve para recibir mails entrantes.**

### Activación con el dominio verificado

1. El dominio `malacostumbrefest.com.ar` ya está verificado. El dominio de prueba resend.dev no habilita correo real a todos los clientes.
2. La clave `RESEND_API_KEY` ya está cargada para los mails de entradas; Auth puede compartirla. Si se rota, usar una clave Resend de sending_access limitada a ese dominio.
3. En [Supabase Auth Hooks](https://supabase.com/dashboard/project/tdjcdjnonufvieicazxz/auth/hooks), verificar que el Send Email Hook HTTPS apunte a `https://tdjcdjnonufvieicazxz.supabase.co/functions/v1/send-auth-email`. Copiar su secreto de firma; no usar el secreto del webhook de Resend.
4. Cargar solo ese secreto como `SEND_EMAIL_HOOK_SECRET` en [Edge Function Secrets](https://supabase.com/dashboard/project/tdjcdjnonufvieicazxz/functions/secrets). Para rotarlo sin corte, aceptar temporalmente `nuevo|anterior`. Ningún secreto va en Git ni en variables PUBLIC_.
5. Remitente y sitio salen de `private.mail_state`: `Mala Costumbre <entradas@malacostumbrefest.com.ar>` y `https://malacostumbrefest.com.ar`. `MAIL_FROM`, `MAIL_REPLY_TO` y `AUTH_SITE_URL` solo sirven como overrides. `AUTH_EMAIL_ENABLED=false` es el apagado de emergencia.
6. Configurar [Auth URLs](https://supabase.com/dashboard/project/tdjcdjnonufvieicazxz/auth/url-configuration): Site URL real y redirecciones exactas `/login` y `/restablecer`.
7. Con el secreto cargado, probar confirmación, recuperación, invitación y enlace vencido con una cuenta propia autorizada. Un POST sin firma a la función debe responder 401; un 503 indica secreto faltante.

La integración actual no expone escritura de secretos ni ajustes Auth. Esos pasos requieren el panel o una conexión administrativa que permita dichas acciones.

### Alcance y límites

- No configura SMTP: este enfoque usa el Send Email Hook con API Resend.
- Acciones soportadas: signup, recovery, invite, magiclink, email, email_change, reauthentication y las notificaciones de seguridad de Auth.
- Revisar el límite contratado en Resend antes de abrir la venta: entradas y autenticación comparten cuota del proveedor.
- No se generó cuenta owner ni se implementó asignación automática de rol.
- La función está desplegada y el hook apunta a ella; el único paso externo pendiente es cargar/verificar `SEND_EMAIL_HOOK_SECRET` en Edge Function Secrets.

## Diseño de los correos

Compra, entrada recibida, reenvío y prueba usan negro, cromo lila, Archivo con tipografías de respaldo y el logo real. Cada pase tiene una placa blanca con titular, tipo, lugares, QR PNG inline, consumo y horario cuando corresponde. El botón abre el QR sin cuenta y el PNG queda adjunto. Los datos se preparan al enviar, nunca desde una copia vieja de la compra.

Confirmación, recuperación e invitación comparten esa identidad mediante `_shared/mail-design.ts`. Sus plantillas están preparadas y desplegadas; la activación del hook Auth sigue siendo independiente. `MAIL_REPLY_TO`, si está configurado, se conserva. Los correos incluyen texto plano, HTML escapado y tablas con estilos inline para clientes de correo sin fuentes web.

Al 14/10/2026 el envío de entradas está activo con la clave cargada; el usuario confirmó la recepción de la prueba. No hace falta crear una casilla de entrada para usar el dominio verificado como remitente.
