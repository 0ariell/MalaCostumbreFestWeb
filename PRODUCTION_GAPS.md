## Actualización: conexión del proyecto Supabase

- Conexión pública verificada: Auth HTTP 200, correo habilitado y confirmación requerida. API events devuelve PGRST205: esquema pendiente.
- Configuración pública incluida en src/config/supabase.ts; variables de build pueden sobrescribirla.
- useDB ahora carga tablas de Supabase respetando RLS, con paginación de 500 registros, deduplicación de cargas y limpieza al cambiar de usuario. No utiliza datos mock.
- Sin Realtime por comprador; refresco del staff visible una vez por minuto. Los reportes grandes todavía requieren agregación y paginación por pantalla.
- Migración 0002 preparada para sincronizar perfiles, sin otorgar roles desde metadatos.
- Clave publishable enviada solo como apikey. Tokens de usuario enviados como Bearer.
- No se emiten QR con secretos vacíos. Se eliminaron slugs demo del build.
- Migraciones NO aplicadas remotamente. Cuenta administradora NO creada. Pagos y comandos comerciales continúan bloqueados.
- No se probó carga concurrente ni flujo de correos real. No se ejecutó SQL local porque PostgreSQL no está instalado.

El informe histórico siguiente conserva pendientes de negocio; las referencias a lecturas mock y proyecto sin identificar quedan superadas por esta actualización.

# Estado de producción — auditoría de autenticación y operaciones

**Estado: NO APTO PARA PRODUCCIÓN.** Esta rama retira la interfaz de demostración y agrega autenticación contra Supabase Auth (correo/contraseña, registro, recuperación, cierre de sesión), pero no convierte por sí sola el sistema completo en una ticketera real. No fusionar hasta resolver los bloqueantes.

## Bloqueantes (P0)

1. **Provisionar Supabase**: crear proyecto, configurar `PUBLIC_SUPABASE_URL` y `PUBLIC_SUPABASE_ANON_KEY` en el entorno de build de Cloudflare; aplicar y probar `supabase/migrations/0001_init.sql`, permisos RLS y políticas de RPC. Las claves `service_role` no deben publicarse en el frontend.
2. **Provisionar cuentas y roles con autorización del servidor**: `auth.users`, `profiles` y `event_roles` deben sincronizarse mediante trigger seguro o función backend. El registro público solo puede crear rol de cliente; otorgar rol owner exclusivamente de manera administrativa. **No hay cuenta owner creada en esta rama.**
3. **Reemplazar `useDB()` y la capa mock**: `src/lib/data/index.ts` aún lee `src/lib/data/mock/store.ts`, que inicializa datos ficticios por navegador. Hay que sustituirlo con consultas Supabase con RLS, estado de carga/errores y actualización de datos. No usar estos números para tomar decisiones.
4. **Completar comandos reales**: `src/lib/data/supabase/commands.ts` bloquea intencionalmente compras, transferencias, caja, staff, barra y edición hasta tener RPC y Edge Functions seguras. Evita que los usuarios crean operaciones falsas.
5. **Integrar Mercado Pago**: preferencia de pago, webhook autenticado y validado, verificación de importe/moneda/estado por API, idempotencia, conciliación, reservas y reembolsos. Nunca confirmar pago desde el navegador.
6. **Validación de acceso**: `check_in` acepta un identificador de ticket; se necesita validar criptográficamente el token QR y su vigencia dentro de un flujo seguro antes del check-in atómico. Resolver también doble escaneo entre dispositivos y modo sin conexión.
7. **Corregir integridad financiera y cupos**: validaciones estrictas en `bar_charge` (cantidades positivas y todos los productos válidos); vencimiento de reservas; aforo total incluyendo entradas, mesas y listas. El seed demo tiene 401 lugares configurados frente a 400 de aforo.
8. **Bloquear venta real hasta finalizar integraciones**: no comunicar compras y envíos de emails simulados como operaciones completas. Ocultar acciones que aún no estén activadas, mostrar estados de mantenimiento claros.

## Autenticación pendiente de cierre (P0/P1)

- Configurar SMTP fiable y plantillas de registro, confirmación y recuperación.
- Probar enlaces de recuperación y redirecciones permitidas (`/restablecer`) en el proyecto Supabase.
- Probar sesión expirada, renovación de tokens, cierre de sesión, múltiples pestañas y dispositivos; migrar idealmente a cliente oficial supabase-js y gestión robusta de refresh.
- Añadir políticas de contraseñas, rate limiting, captcha y protección de intentos; MFA obligatorio para owner y organizadores.
- Verificar DNI/edad del lado del servidor, no únicamente en formularios.
- No aceptar que `user_metadata` determine permisos; roles solo vía `event_roles` protegido por RLS.
- Separar los perfiles privados y no guardar datos personales en registros o analíticas innecesarias.
- Revisar privacidad, condiciones, borrado/retención y consentimiento según Ley 25.326.

## Calidad, operaciones y seguridad (P1)

- Ejecutar `npm ci && npm run build && npm test && npm run test:db` sobre un checkout de la rama.
- Agregar pruebas E2E con usuarios reales de prueba y accesos por rol: compra, reembolso, caja, QR, barra.
- Auditar todas las funciones `SECURITY DEFINER` en PostgreSQL y sus privilegios EXECUTE/GRANT/REVOKE; revisar políticas de UPDATE/INSERT de tablas expuestas.
- Verificar headers/CSP directamente en el dominio de Cloudflare Workers; la documentación todavía menciona Pages.
- Verificar copias de seguridad y restauración; alertas, monitoreo, runbook para la noche y contingencia offline.
- Confirmar costos/limitaciones vigentes de Cloudflare/Supabase/servicios de correo y condiciones comerciales de las plataformas.
- Pruebas de usabilidad, accesibilidad y contraste en móvil/escritorio, modo claro y oscuro.

## Cambios hechos en esta rama

- Se quitó el botón flotante para cambiar de rol, el selector de cuentas demo del login y la ruta `/demo`.
- Se puso Supabase como única fuente de operaciones API, sin fallback automático al mock.
- Se agregó transporte de Supabase Auth para correo y contraseña, registro, recuperación y cierre de sesión.
- Los permisos para panel se solicitan a `event_roles` con JWT. Sin roles autorizados, el panel no se habilita.
- **Advertencia**: la fuente de lectura del resto de la aplicación aún es mock; las funciones comerciales están bloqueadas. No es un despliegue completo.

## Provisionamiento de owner (pendiente)

Registrar la cuenta en Supabase Auth con una contraseña nueva y segura, confirmar su correo, asegurar la fila en `profiles` y otorgar `owner` desde un entorno administrativo autorizado. Nunca insertar contraseña ni hashes manualmente en GitHub. La contraseña recibida en el chat no se añadió al repositorio y no debe reutilizarse.
