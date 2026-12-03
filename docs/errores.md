# Códigos de error de la base

Los errores que la base le devuelve a la web llevan un **código estable**. La web decide qué hacer **por el código**,
nunca por el texto del mensaje: así el mensaje se puede mejorar sin romper nada. El texto (en castellano, para la persona)
se sigue mostrando tal cual.

## Convención
- **Permisos:** `42501` (el código estándar de Postgres). PostgREST lo devuelve como HTTP 403.
- **Errores de negocio:** `MC` + tres dígitos, por área. Se escriben así:
  `raise exception 'Mensaje para la persona.' using errcode = 'MC101';`
- **Datos inválidos genéricos:** `22023` (estándar), cuando la web no necesita distinguir el caso.
- Un código nuevo se agrega a la tabla de abajo **en el mismo cambio** que lo usa, con su prueba en `supabase/tests/`.
- Los códigos no se reutilizan: si un caso desaparece, su código queda marcado como "sin uso".

| Área | Rango |
|---|---|
| Compra (checkout, links de venta, cupones) | MC100–MC199 |
| Puerta y QR | MC200–MC299 |
| Barra | MC300–MC399 |
| Panel y configuración | MC400–MC499 |
| Pagos y devoluciones | MC500–MC599 |

## Códigos en uso
| Código | Dónde | Cuándo | Qué hace la web |
|---|---|---|---|
| `MC101` | `create_order_for` (vía `crear-pago`) | El código de pública no existe, no es de una pública activa o tiene las ventas pausadas | Saca el código y deja seguir la compra sin código (`CheckoutApp.tsx`) |
| `MC301` | `bar_charge`, `bar_charge_v2` | Hay un producto que ya no está en la carta (lo sacaron mientras la venta esperaba señal) | La app de barra saca esa venta de la cola y la deja para revisar, sin reintentar (`bar.ts`) |
| `42501` | Funciones de barra (`bar_*`, `set_bar_lead`, `set_bar_stock_tracking`) | Quien usa la barra no tiene permiso de barra en esa fecha | La app muestra "Tu usuario no tiene permiso de barra." |
| `42501` | `check_in`, `check_in_token`, `pass_check_core`, `pass_enter` | Quien escanea no tiene permiso en la puerta de esa fecha | El escáner lo trata como "sin permiso", no como falla de red (`door.ts`) |

## Cómo llega a la web
- Funciones llamadas directo (`/rest/v1/rpc/...`): el código viene en `code` del cuerpo del error; los helpers lo pasan en
  `Result.code` (`fail(mensaje, código)`, `src/lib/domain/types.ts`).
- Por Edge Functions: la función reenvía `code` solo si es `MC###` (hoy `crear-pago`).

## Pendiente (F2.6, se migra función por función)
Funciones de panel y caja (`cash_*`, `recon_*`, `transactions_*`, `sandbox_*` y otras) todavía usan `raise exception 'Sin permiso'` sin código (HTTP 400) o `22023` para casos que la web
podría querer distinguir. Se pasan a esta convención de a una, empezando por las que la web hoy distingue leyendo el texto.
