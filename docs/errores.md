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
| `MC401` | `trg_keep_one_owner`, `trg_keep_one_owner_on_delete` (apagar o borrar un rol) | Se quedaría la fecha sin ningún dueño con acceso | El panel muestra "Tiene que quedar al menos un dueño con acceso." (`catalog.ts`) |
| `42501` | `receive_cash`, `reconcile_cash`, editor de la web (`private.web_guard`) | No tiene permiso para esa caja o no es dueño | Muestra el mensaje de la base |

## Cómo llega a la web
- Funciones llamadas directo (`/rest/v1/rpc/...`): el código viene en `code` del cuerpo del error; los helpers lo pasan en
  `Result.code` (`fail(mensaje, código)`, `src/lib/domain/types.ts`).
- El cliente único (`src/lib/data/client.ts`, F5.1) agrega sus propios códigos cuando la base no manda uno: `PGRST301`
  (sesión vencida: 401 o cualquier `PGRST30x`), `42501` (403), `SERVER` (5xx, 408 o 429 sin explicación), `OFFLINE` (sin conexión o sin
  respuesta a tiempo) y `ABORT` (la pantalla canceló el pedido).
- Por Edge Functions: la función reenvía `code` solo si es `MC###` (hoy `crear-pago`).

## Estado (F2.6)
Desde el 05/12 ninguna función avisa "sin permiso" o "solo un dueño" sin código (lo comprueba
`supabase/tests/99zk_codigos_panel.sql`) y la web ya no decide leyendo textos de la base. Lo que queda: errores de
negocio del panel que hoy van con `22023` o sin código; se pasan a `MC4xx` cuando una pantalla necesite distinguirlos.
