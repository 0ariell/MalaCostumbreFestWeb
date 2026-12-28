# Política de datos (F9.4)

**Estado:** aprobada por el dueño el 13/12/2026 ([decisión 019](../decisiones/019-politica-datos.md)).
Qué guarda cada tabla, en detalle técnico: [datos.md](../datos.md). Lo que ve el público: la página `/privacidad`.
Marco: Ley 25.326 de Protección de Datos Personales (los datos se guardan solo mientras hacen falta para lo que se
pidieron, la persona puede pedir verlos, corregirlos o borrarlos) y la obligación de guardar los registros de cobros.

## Qué datos guardamos y para qué
| Qué | De quién | Para qué |
|---|---|---|
| Nombre, mail, DNI, fecha de nacimiento y celular (si lo carga) | Cada cuenta | Entradas a su nombre, verificar edad, control en la puerta, ayudar con una compra |
| Si aceptó recibir novedades y cuándo | Quien marca la casilla | Avisarle de próximas fechas; se cambia en Mi cuenta → Datos |
| Compras: quién compró (nombre, DNI, mail), qué, cuánto, cómo pagó, con qué pública | Compradores | Emitir y validar entradas, devolver plata, conciliar con Mercado Pago, comisiones de públicas |
| Pagos vistos en Mercado Pago: monto, estado, nombre y mail de quien pagó | Compradores | Confirmar que cada pago corresponde a una compra (conciliación) |
| Ingresos y lecturas de QR (hora, puerta, nombre y DNI del titular) | Asistentes | Control de la noche y resolver reclamos ("yo entré", "me cobraron dos veces") |
| Consumos de barra y saldo de cada QR | Asistentes | Cobrar en la barra y explicar el saldo |
| DNI bloqueados por fecha (con motivo) | Personas bloqueadas | Que no entren a esa fecha |
| Pedidos de arrepentimiento (nombre, DNI, mail) | Quien lo pide | Resolver la devolución que pide la ley |
| Visitas a la web (número al azar del navegador, páginas, botones; la cuenta si entró) | Visitantes | Mejorar la web. Sin IP, sin Google, sin lo que se escribe en formularios |
| Mails enviados (a quién, qué tipo, si llegó) y mails recibidos en la casilla | Compradores y quien escribe | Mandar el QR, el código para entrar o comprar, el recordatorio de la noche y avisos de la compra; responder consultas |
| Historial de cambios (quién cambió qué y cuándo) | Equipo | Saber qué pasó con una venta, un precio o un permiso |
| Avisos de error de la web (Sentry) | Nadie identificable | Enterarnos de fallas. Antes de mandarlos se tachan mails, DNI, teléfonos y claves |

**Datos de tarjeta:** nunca pasan por nosotros (los maneja Mercado Pago).

## Quién ve qué
- **Dueños:** todo lo de sus fechas (ventas, compradores, plata, equipo). Entran con contraseña y código del celular (F9.1).
- **Organizador:** sus ventas y las de su equipo; no los totales de la fecha ni la plata, reservados a dueños
  ([decisión 025](../decisiones/025-organizador-sin-totales.md)).
- **Pública:** las ventas hechas con su link y sus comisiones, **sin** mail ni teléfono de los compradores.
- **Puerta:** la lista de la noche para controlar el ingreso (nombre, DNI, tipo de entrada), solo de su fecha.
- **Barra:** el titular y el saldo del QR que escanea, y sus propias ventas.
- **Invitado:** solo lo que un dueño le prende, de una sola fecha.
- **Cada persona:** sus propios datos, compras y entradas (Mi cuenta).
- **Proveedores** que hacen andar la web: Supabase (base y cuentas), Cloudflare (la web), Resend (mails), Mercado Pago
  (cobros), Sentry (avisos de error, sin datos personales). No se venden datos.

La base aplica estas reglas en el servidor (cada tabla con reglas por rol): una pantalla no puede mostrar más de lo que
la base deja.

## Cuánto tiempo se guarda
| Qué | Cuánto | Cómo se cumple |
|---|---|---|
| Compras, pagos, devoluciones, cajas de barra, comisiones | **10 años** (documentación de cobros: Código Civil y Comercial, art. 328) | Después: se borran nombre, DNI y mail del comprador; quedan montos y fechas (decisión A). **Falta construir la purga**: la primera compra (10/2026) llega a 10 años en 10/2036 |
| Datos de una cuenta | Mientras exista | La persona la borra desde Mi cuenta o un dueño desde el panel: se borran sus datos y sus compras quedan anónimas (ya funciona, decisión 003) |
| Cuentas sin uso | **3 años** sin compras ni ingresos, con mail de aviso 30 días antes (decisión B) | **Falta construir**: las cuentas más viejas (10/2026) llegan a 3 años en 10/2029 |
| Ingresos y lecturas de QR | Igual que la compra | El nombre y el DNI del titular se borran junto con los de la compra |
| DNI bloqueados | Mientras el dueño lo mantenga | El dueño lo saca desde el panel |
| Mails recibidos en la casilla | **1 año** | Purga diaria del texto (decisión C, en producción). La copia que guarda Resend (el proveedor de mails) sigue el plazo de Resend |
| Registro de mails enviados | Igual que la compra | No guarda el texto del mail, solo a quién y qué tipo |
| Visitas a la web | Detalle **90 días**, resumen por día siempre (sin personas) | Ya funciona (decisión 007) |
| Avisos de error (Sentry) | Lo que guarde Sentry en el plan gratis (30 días) | Sin datos personales |
| Copias de respaldo | **30 días** | Ya funciona (F2.8) |
| Historial de cambios del equipo | Siempre | Es del negocio (quién tocó la plata) |
| Registros técnicos (tareas programadas, conciliación, avisos de Mercado Pago) | 7 a 90 días | Ya funciona (decisión 007) |

## Pedidos de las personas (acceso, corrección, borrado)
- **Ver o corregir:** Mi cuenta muestra los datos; los cambia la persona o un dueño a pedido (mail de contacto de
  `/privacidad`). Plazo de la ley: 10 días corridos para acceso y 5 hábiles para corregir o borrar.
- **Borrar:** la persona desde Mi cuenta; si lo pide por mail, un dueño desde el panel (queda en el historial). Se niega
  si hay plata en curso (una seña sin saldar, una devolución pendiente): se resuelve eso primero.
- **Lo que no se borra aunque lo pida:** el registro de la compra (monto, fecha) mientras corra el plazo de 10 años; queda
  sin su nombre, DNI ni mail.

## Decisiones (aprobadas el 13/12: las 4 recomendadas)
- **A.** Compras: guardar 10 años y después borrar los datos personales del comprador (recomendado), o guardar todo siempre.
- **B.** Cuentas sin uso: borrar los datos personales de una cuenta sin compras ni ingresos en **3 años**, con un mail
  de aviso 30 días antes (recomendado), o no borrar nunca por falta de uso.
- **C.** Mails recibidos en la casilla: borrar el texto al año (recomendado) o guardarlo siempre.
- **D.** Actualizar la página `/privacidad` con la tabla de plazos y sumar a Sentry entre los proveedores (recomendado).

Hecho el 13/12: C (purga diaria del texto, `20261213150000_retencion_mails_recibidos`) y D (página `/privacidad`).
Pendiente de construir, antes de su primer caso: B (octubre de 2029) y A (octubre de 2036).
