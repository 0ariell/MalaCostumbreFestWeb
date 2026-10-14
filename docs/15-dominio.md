# Dominio: malacostumbrefest.com.ar

URL principal: **https://malacostumbrefest.com.ar**. Hosting: Worker existente `malacostumbrefestweb`. Base y Auth: proyecto Supabase existente `tdjcdjnonufvieicazxz`. Correo automático: Resend, región São Paulo.

## Estado comprobado (14 de octubre de 2026)

- Cloudflare marca la zona **active** desde `2026-10-14T04:10:17Z`. El DNS público confirma `denver.ns.cloudflare.com` y `mallory.ns.cloudflare.com`. La delegación en NIC.ar ya está publicada; no hay que repetirla.
- Dominio raíz asociado al Worker existente `malacostumbrefestweb`, con `enabled=true`. Se comprobó HTTPS con respuesta HTTP 200 en `https://malacostumbrefest.com.ar`. No se publicó una nueva versión del Worker: sigue sirviendo la versión existente. `www` y su redirección todavía están pendientes.
- Se cargaron y comprobaron los cuatro registros de Resend del apartado 2 y DMARC `v=DMARC1; p=none;`. Se inició la verificación de Resend; última consulta: **pending**. El envío por Resend todavía no está activo.
- Email Routing habilitado por API, resultado `enabled=true`, `status=ready`. MX, SPF y DKIM de recepción cargados con los valores reales de Cloudflare. Los MX de raíz usan route1 prioridad 92, route2 prioridad 88 y route3 prioridad 32; el MX de `send` pertenece a Resend y permanece separado.
- Destino `malacostumbrefest@gmail.com` registrado, con correo de verificación enviado; última consulta: **unverified**. No hay reglas de reenvío creadas: Cloudflare rechazó su creación con código 2054 hasta verificar el destino. La recepción configurada no acredita entrega al Gmail. Pendientes las tres reglas de `entradas@`, `cuentas@` y `hola@`.
- Supabase Auth: Site URL remota cambiada a `https://malacostumbrefest.com.ar`; `/login` y `/restablecer` autorizados, conservando las redirecciones anteriores. Se guardaron `SITE_URL=https://malacostumbrefest.com.ar` y `EXTRA_ORIGINS=https://malacostumbrefestweb.arlmp135.workers.dev` para CORS y retornos de nuevas preferencias de pago.
- `send-auth-email` desplegado en versión 3, con soporte de Reply-To. Guardados `MAIL_FROM`, `MAIL_REPLY_TO`, `TICKET_MAIL_FROM` y `AUTH_SITE_URL`; `AUTH_EMAIL_ENABLED=false` y hook deshabilitado hasta verificar Resend y completar secretos. No se generó clave Resend ni se enviaron correos.
- Ambos parches aplicados sobre la última versión de main; build y 73 pruebas de lógica correctos. Canonical y Open Graph compilados con el dominio propio. Las tres funciones de pagos del parche no se desplegaron. La versión remota de `crear-pago` contiene soporte adicional de entradas gratis y transferencias que todavía no está en esta base local; hay que integrarlo antes de desplegar esa función. El cambio del parche se limita a la URL por defecto.
- `TICKET_MAIL_FROM` reserva el remitente solicitado, pero todavía no hay disparador ni función que envíe entradas después de una compra. Ese desarrollo, la activación y una prueba de entrega siguen pendientes.

Próximo paso del usuario: confirmar el enlace del correo de Cloudflare en el Gmail del proyecto. Después crear las tres reglas, confirmar Resend verified, completar la activación de correo y probar entrega. Los permisos de DNS, reglas, destinos y configuración de zona ya funcionan.

## 1. DNS y web

1. Agregar el dominio a la **misma cuenta Cloudflare que tiene el Worker**. Antes de reemplazar la delegación, copiar cualquier registro existente de web o correo. Elegir el plan gratuito si alcanza para la configuración deseada.
2. Cloudflare muestra dos nameservers asignados a esa zona. En NIC.ar → Ingreso → Trámites a Distancia → Lista de dominios → Delegar, ingresar **esos dos nombres exactos**. No usar servidores inventados, autodelegación ni una dirección IP del Worker. Esperar a que Cloudflare indique zona activa.
3. En Workers & Pages → `malacostumbrefestweb` → Settings → Domains & Routes, agregar Custom Domain `malacostumbrefest.com.ar`. Cloudflare genera el registro DNS y certificado. `wrangler.jsonc` también declara esta asociación: un despliegue con ese archivo requiere la zona activa. No crear un CNAME manual en el mismo hostname.
4. Configurar la variable de **build** `PUBLIC_SITE_URL=https://malacostumbrefest.com.ar`; reconstruir y publicar el código con el Worker existente. Una variable de ejecución no modifica el HTML estático ya compilado.
5. Para `www`: crear un registro DNS proxied para `www` siguiendo las instrucciones de Redirect Rules de Cloudflare y una regla que redirija el hostname `www.malacostumbrefest.com.ar` a `https://malacostumbrefest.com.ar` con el mismo path y query. Probar inicialmente con 302; pasar a 301 al verificar. No descartar parámetros de Mercado Pago ni fragmentos de Auth.
6. Verificar HTTPS y certificado tanto en raíz como en `www`. Mantener `workers.dev` durante la transición; el código declara el dominio propio en canonical y Open Graph.

## 2. DNS de correo: registros reales de Resend

Dominio creado en Resend: `d8e1d99a-165c-42d7-baaf-51d155a60ca1`. Solo envío habilitado; sin tracking de clics ni aperturas. Agregar los registros en la zona DNS autoritativa. En Cloudflare, nombres relativos y TTL Auto; CNAME de correo en **DNS only**, sin proxy.

| Tipo | Nombre | Valor | Prioridad |
| --- | --- | --- | --- |
| TXT | `resend._domainkey` | `p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQC4lWxd17iFztqao0L9//DdHquyh+bo0WDr/kgF/Tzyz7LLJoMaF0b8mxh0xqtQZJ32OYg0cVhJEOPs0ZCXSAILGfzLA4FfKQUWAzCOlrsL9bfhm626Z80zGWkfosH8WSuvl/nFgWNcvViqxkAe+Nm+q6X3icUOAWUspMhSOj0cNwIDAQAB` | — |
| MX | `send` | `feedback-smtp.sa-east-1.amazonses.com` | 10 |
| TXT | `send` | `v=spf1 include:amazonses.com ~all` | — |
| CNAME | `rsend` | `send.forge.rmta.net` | — |

Estos valores vinieron de Resend para este dominio; la clave DKIM es pública. El MX de `send` procesa rebotes y **no crea una casilla de recepción**. No reemplazar el MX de la raíz con ese valor.

Si aún no existe una política DMARC, agregar TXT `_dmarc` → `v=DMARC1; p=none;`. Luego revisar autenticación y endurecer la política cuando todos los remitentes legítimos estén identificados. Si ya hay DMARC o SPF en un hostname, revisar y modificar el registro existente en vez de duplicarlo. No inventar una dirección de reportes que no reciba correo.

Una vez propagados los registros, verificar el dominio en Resend y confirmar estado verified. No activar el hook antes de eso.

## 3. Supabase Auth y funciones

En [Auth → URL Configuration](https://supabase.com/dashboard/project/tdjcdjnonufvieicazxz/auth/url-configuration):

- Site URL: `https://malacostumbrefest.com.ar`.
- Redirect URLs exactas: `https://malacostumbrefest.com.ar/login` y `https://malacostumbrefest.com.ar/restablecer`.
- Durante la transición conservar los mismos dos paths en `https://malacostumbrefestweb.arlmp135.workers.dev` para enlaces anteriores. El archivo `supabase/config.toml` refleja esta configuración; editarlo **no cambia el proyecto remoto**.

Actualizar en Edge Functions → Secrets:

```dotenv
SITE_URL=https://malacostumbrefest.com.ar
EXTRA_ORIGINS=https://malacostumbrefestweb.arlmp135.workers.dev
AUTH_SITE_URL=https://malacostumbrefest.com.ar
MAIL_FROM=Mala Costumbre <cuentas@malacostumbrefest.com.ar>
MAIL_REPLY_TO=malacostumbrefest@gmail.com
```

`SITE_URL` controla el CORS de crear/devolver/conciliar pagos y el retorno de Mercado Pago. `EXTRA_ORIGINS` permite seguir usando la web antigua durante la transición. Actualizar los secretos antes del cambio público y desplegar las tres funciones modificadas, sin alterar las demás claves de pagos. Retirar el origen antiguo después de comprobar el cambio.

La URL de la base/API **sigue siendo** `https://tdjcdjnonufvieicazxz.supabase.co`. No hacen falta una base nueva, registros DNS para Postgres ni cambiar claves/RLS por el dominio de la web.

## 4. Activar correos automáticos

Seguir [10-correo.md](10-correo.md) con el dominio propio:

1. Verificar Resend y crear una API key `sending_access` restringida a este dominio.
2. Preparar Auth → Hooks → Send Email HTTPS con URL `https://tdjcdjnonufvieicazxz.supabase.co/functions/v1/send-auth-email` y obtener la firma del hook. Mantener el hook desactivado mientras se cargan secretos.
3. Guardar `RESEND_API_KEY`, `SEND_EMAIL_HOOK_SECRET` y las variables del apartado anterior en Supabase Edge Functions Secrets. Finalmente configurar `AUTH_EMAIL_ENABLED=true`.
4. Activar el hook únicamente cuando la función y todas las variables estén listas. Probar registro, confirmación, recuperación e invitación con una cuenta de prueba autorizada. Verificar entrega, SPF/DKIM/DMARC y que cada enlace vuelva al dominio propio.

No guardar claves en Git, variables `PUBLIC_*` ni capturas. El hook actual cubre **registro, recuperación e invitación**. No envía entradas, comprobantes de compra ni transferencias: esos correos son una integración adicional, aunque la FAQ los mencione. Antes de prometer esa entrega hay que implementar sus disparadores, idempotencia y plantillas.

## 5. Recibir correo y mostrar contacto

Decisión del usuario: reenviar a `malacostumbrefest@gmail.com` mediante Cloudflare Email Routing. Verificar esa dirección destino con el enlace que envíe Cloudflare, revisar los MX de raíz existentes antes de activar Routing y usar únicamente los registros que entregue la API para esta zona.

Direcciones a crear: `entradas@malacostumbrefest.com.ar`, `cuentas@malacostumbrefest.com.ar` y `hola@malacostumbrefest.com.ar`, todas con reenvío al Gmail del proyecto. El usuario eligió `Mala Costumbre <entradas@malacostumbrefest.com.ar>` para enviar entradas; reservar `TICKET_MAIL_FROM` para el futuro envío transaccional de compras. Auth sigue usando `cuentas@` y admite `MAIL_REPLY_TO` para dirigir respuestas al Gmail. Crear y comprobar recepción antes de configurar `PUBLIC_CONTACT_EMAIL=hola@malacostumbrefest.com.ar` en el build. El contacto queda vacío hasta entonces; configurar la variable publica el enlace en los lugares que ya usan `EVENT_CONTENT.contactEmail`.

## 6. Otras vinculaciones y comprobaciones

| Servicio | Ajuste / comprobación |
| --- | --- |
| Mercado Pago | Nuevas preferencias retornan a `/checkout` en el dominio propio. Webhook permanece en `https://tdjcdjnonufvieicazxz.supabase.co/functions/v1/mp-webhook`; no cambiarlo al hosting estático. Preferencias creadas antes pueden conservar el retorno antiguo. Probar aprobado, rechazado y pendiente en modo de prueba. |
| Turnstile | Si se activa, agregar el dominio propio a la lista de hostnames del widget y guardar `PUBLIC_TURNSTILE_SITE_KEY` en el build y el secreto en Supabase Auth. No reutilizar el secreto como clave pública. |
| Enlaces de promotores y registro | Usan `location.origin`; generar y compartir enlaces desde el dominio nuevo. Los ya compartidos siguen dependiendo del hosting antiguo. |
| QR y staff PWA | Los tokens QR no contienen el dominio. Verificar un QR desde el sitio nuevo y reinstalar la PWA del staff: service worker y almacenamiento son por origen. |
| Sesiones | El navegador no comparte localStorage entre `workers.dev` y el dominio nuevo; los usuarios deberán ingresar nuevamente. No migrar tokens por query strings. |
| CORS y CSP | Los secretos de Edge Functions deben permitir el origen nuevo. La CSP usa `self` para la web y mantiene Supabase/Mercado Pago; no ampliar a `*`. |
| Sentry / métricas | Si existen proyectos activos, agregar el dominio a sus orígenes permitidos y comprobar un evento. No crear servicios adicionales sin necesidad. |
| Google / redes | Si se usa Search Console, verificar propiedad por TXT con el valor que entregue Google. Actualizar el enlace de Instagram, anuncios y materiales/QR impresos. Canonical y Open Graph se construyen con el nuevo `PUBLIC_SITE_URL`. |
| DNSSEC / renovación | Si había DNSSEC, coordinar DS con el nuevo DNS antes de delegar. Activarlo con valores reales de Cloudflare después. Revisar vencimiento del dominio en NIC.ar. |

Cierre: HTTPS raíz y www, navegación, registro y recuperación, mails enviados y recibidos, compra de prueba, retorno de pago, roles del panel, QR/staff y recepción del formulario de arrepentimiento. Mantener el hosting anterior disponible hasta verificar todo. Si falla el envío, desactivar el hook para volver al proveedor anterior y revisar límites/configuración; no dejar un hook habilitado que responde 503.

Referencias: [Cloudflare Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/), [delegación NIC.ar](https://nic.ar/es/ayuda/instructivos/delegacion-de-dominios), [redirects Supabase](https://supabase.com/docs/guides/auth/redirect-urls), [Cloudflare Email Routing](https://developers.cloudflare.com/email-service/get-started/route-emails/).
