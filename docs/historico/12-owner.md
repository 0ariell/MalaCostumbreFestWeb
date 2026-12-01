> **Histórico.** Este documento es de una etapa anterior y no describe el sistema actual. Lo vigente está en [docs/README.md](../README.md).

# Permisos del owner

El owner tiene todos los permisos de la interfaz, incluidas entradas propias y gestión de equipos. Su compra no hereda el máximo por producto/compra, el tope por DNI de tandas gratis ni el límite de compras pendientes. Puede probar compras con la venta cerrada y no se le aplica el bloqueo comercial de DNI en el checkout.

La excepción se comprueba en `create_order_for` consultando `event_roles`: tiene que ser owner activo del mismo evento. `crear-pago` obtiene el usuario de una sesión verificada; el navegador no envía ni decide el rol. El RPC sigue restringido a service_role y el rol revocado pierde la excepción inmediatamente.

Se conservan cantidades enteras positivas, inventario, aforo, precios calculados en la base, datos válidos del titular y permisos de los demás usuarios. El owner puede configurar cupos y aforo desde el panel; no se crean reservas por encima del inventario. Las reglas del QR y de ingreso siguen controlándose en puerta.

El constructor de links prepara compras para clientes y conserva los máximos del producto para esos destinatarios. Las excepciones personales del owner no se trasladan mediante una URL.

Verificación: `45_owner_compra.sql` prueba límites, gratis, pendientes, venta cerrada, revocación y metadata sin privilegios; `owner-compra.spec.ts` comprueba tres vouchers en la compra del owner y máximo dos para cliente; `domain.test.ts` verifica todos los permisos y límites de inventario.
