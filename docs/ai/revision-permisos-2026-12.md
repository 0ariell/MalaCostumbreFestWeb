# Revisión de permisos (F9.5) · 25/12/2026

Qué puede ver y hacer cada rol, revisado sobre la base (políticas, permisos y las funciones que se pueden llamar desde afuera),
las Edge Functions, el Worker y el menú del panel. Incluye lo del 23/12 (adicionales) y 24/12 (lugares guardados).
**Resultado: nada crítico; la fila 3 es grave y queda cerrada al aplicar las migraciones.** Seis cambios en `20261225200000_revision_permisos` y
`20261225210000_datos_internos`, con pruebas en `supabase/tests/99zz_zzzzzz_revision_permisos.sql` y `99zz_zzzzzzz_datos_internos.sql`.

## Cómo se revisó
- Producción solo en lectura: funciones, políticas y permisos comparados con los del repo (iguales, consulta del 25/12).
- Lectura de las funciones abiertas y de las que usan por dentro; pruebas en una base local, rol por rol.
- Cuántas filas de cada tabla ve cada rol en la base de prueba (después de los arreglos): nadie ajeno ve compras, entradas,
  perfiles, pagos ni historial.

## Qué puede cada rol
| Rol | Ve | Hace |
|---|---|---|
| Sin cuenta | Fiestas publicadas, entradas y precios | Entrar a un link, pedir arrepentimiento |
| Cliente | Lo suyo: perfil, compras, entradas, saldo | Comprar, transferir lo suyo |
| Pública | Sus ventas (sin mail del comprador en pantalla) y objetivos | Crear sus links |
| Organizador | Sus ventas y las de su equipo | Manejar su equipo |
| Puerta | La lista de su fecha | Dejar entrar |
| Barra | El QR que escanea, sus ventas y los cierres viejos de caja de la fecha | Cobrar; el encargado, además, controla cajas |
| Invitado | Solo lo que el dueño le prende | Nada |
| Dueño | Todo lo de sus fechas | Todo, con código del celular si lo activó |

## Encontrado y arreglado
| # | Gravedad | Qué pasaba | Arreglo |
|---|---|---|---|
| 1 | Media | Una cuenta cualquiera podía dejar rechazos falsos en "Escaneos de QR" llamando a las funciones de la puerta. No hacía entrar a nadie. En producción no hay ninguna lectura de alguien ajeno al equipo | `log_scan` solo anota si quien llama es puerta, barra o dueño (una cuenta de prueba, solo en la de prueba) |
| 2 | Media | La lista de públicas (código, límites, si puede vender) se podía bajar sin cuenta. Sin nombres ni mails | Cada una ve lo suyo; el organizador, su equipo; el dueño, todas |
| 3 | Alta (la marcó el dueño) | Cualquiera podía leer, en la página o pidiendo la tabla a la API, la comisión de las públicas, el % de Mercado Pago y la forma de pagar objetivos | `ticket_catalog` y `my_bootstrap` ya no los mandan, y los datos pasaron a `ticket_type_private` y `event_private`, que solo leen los dueños |
| 4 | Baja | Un dueño de la fiesta de prueba podía ver el DNI de una transferencia real del mismo monto. Hoy no hay ninguno | `transfer_suggestions` no sugiere nada en la de prueba |
| 5 | Baja | Permisos de escritura de más para quien no tiene cuenta (los frenaban las políticas) | Sacados, también para las tablas que se creen después |
| 6 | Decisión | El organizador veía recaudado, vendidas y adentro de toda la fecha en "Cambiar de fecha" | `my_events` los da solo a dueños ([025](../decisiones/025-organizador-sin-totales.md)) |

## Queda anotado
- El segundo paso obligatorio para dueños sigue apagado hasta que los dos lo activen (F9.1).
- La puerta puede bajar la lista de una fecha terminada mientras conserve el rol: sacar los accesos después de cada fiesta.
