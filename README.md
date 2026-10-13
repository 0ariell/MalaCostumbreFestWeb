# Mala Costumbre · web, entradas y panel

Web Astro/React desplegada en Cloudflare Workers. La autenticación usa Supabase Auth; la rama ya no ofrece acceso demo.

## Estado actual

El código de login, registro, recuperación y cambio de contraseña está integrado. Sin configurar Supabase, el acceso muestra un error explícito. El panel todavía lee datos locales de ejemplo y las operaciones de negocio están bloqueadas: no está listo para vender entradas reales.

## Activar autenticación con lo existente

1. Reutilizar un proyecto Supabase Free si ya existe; si no, crear uno Free.
2. Aplicar y probar `supabase/migrations/0001_init.sql`. Falta sincronizar los usuarios de Auth con `profiles`; los roles administrativos se otorgan desde servidor, nunca desde el registro público.
3. Configurar `PUBLIC_SUPABASE_URL` y `PUBLIC_SUPABASE_ANON_KEY` en el entorno de compilación de Cloudflare Workers y reconstruir. Son variables públicas; nunca usar una clave service_role.
4. Configurar Site URL con el dominio real de Cloudflare y permitir la redirección a `/restablecer`.
5. Conectar SMTP propio para confirmación y recuperación de correo. El SMTP predeterminado de Supabase no permite enviar a cualquier cliente. Reutilizar un proveedor existente compatible con SMTP dentro de su cuota gratuita.
6. Crear y confirmar la cuenta administradora en Supabase y otorgarle el rol owner del evento desde un entorno administrativo.
7. Probar registro, confirmación, login, recuperación, vencimiento de sesión y permisos antes de habilitar usuarios.

No se verificó la existencia de un proyecto remoto Supabase ni las variables privadas de Cloudflare desde GitHub. GitHub no aprovisiona estos servicios por agregar una migración.

## Desarrollo

```bash
npm ci
npm run dev
npm run build
npm test
npm run test:db
```

Ver [PRODUCTION_GAPS.md](PRODUCTION_GAPS.md) para los pendientes de datos, pagos, QR, caja y seguridad.

## Hosting existente

https://malacostumbrefestweb.arlmp135.workers.dev

Según la configuración del proyecto, los cambios en main se publican automáticamente. Un merge no confirma que el despliegue haya terminado.
