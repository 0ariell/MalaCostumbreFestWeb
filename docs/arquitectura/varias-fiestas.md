# Arquitectura para operar varias fiestas

La marca, la venta, la operación de la noche y el historial de compras tienen vidas distintas. La portada puede pasar a la próxima fiesta mientras una caja anterior sincroniza cobros y un comprador consulta cómo terminó su pago.

## Reglas de negocio

| Área | Regla propuesta | Resultado para el equipo |
|---|---|---|
| Marca y publicación | La marca existe todo el año. Cada fiesta tiene un inicio, un fin, una visibilidad y su contenido publicado. El backend ordena las fiestas vigentes por inicio y devuelve la primera. | Al terminar una fiesta, la web muestra la siguiente o «Próximamente». |
| Venta | Una fiesta publicada puede vender, estar anunciada, pausada o agotada. El corte de ventas puede preceder al fin de la noche. La pausa manual y el cierre tienen precedencia sobre la apertura programada. | El panel muestra qué pasa en la web, si todavía vende y cuándo cambia cada cosa. |
| Operación | Puerta y barra trabajan para una fiesta y un dispositivo o caja. La carga sin señal mantiene su identificación original. El cierre operativo administra accesos y el plazo de sincronización. | La próxima portada puede abrir aunque queden movimientos de la noche anterior para revisar. |
| Cuenta | La persona tiene su propio historial. Cada entrada, orden, saldo y devolución identifica la fiesta original. | «Mis entradas» encuentra compras pagadas, pendientes, transferidas y pasadas desde cualquier portada. |
| Producción | Una plantilla reúne opciones reutilizables. Visibilidad, horarios, accesos, flyer e inventario efectivo se confirman por fiesta. | Crear la próxima fecha se parece a preparar una noche nueva con un catálogo conocido. |

## Hallazgos y decisiones técnicas

### Oferta y aforo

La portada elige tandas en el navegador según horarios, cupo y estado. El catálogo de base expone datos de disponibilidad y la compra vuelve a calcular precio, cupos y aforo al reservar. Eso protege la escritura, pero hay espacio para que la pantalla y la reserva discrepen en el mismo minuto. [Tandas en la web](../../src/lib/domain/batches.ts) · [Catálogo](../../supabase/migrations/20261123032633_quedan_reales.sql)

La consulta pública debe devolver la oferta para un instante del servidor. Para cada producto devolvería la tanda actual, cargos, si admite seña, el máximo comprable y el motivo cuando está cerrado. La visibilidad del inventario exacto sigue siendo una decisión del evento. La reserva recalcula contra el estado bloqueado y responde si cambió el precio, se agotó el sector o expiró el horario. Un cambio de precio vuelve al comprador para revisión antes de emitir el pago.

Hay que distinguir personas, unidades y QR. Una mesa de ocho ocupa ocho lugares y puede emitir un pase grupal. Un voucher o un QR gratis puede ocupar un lugar aunque no produzca un cobro. Marcar una mesa como vendida por fuera afecta disponibilidad. Registrar su cobro afecta la caja. El flujo actual contempla esas operaciones. Antes de consolidar, corresponde probar la carrera entre reservar la última mesa y marcarla como externa, incluyendo el orden de bloqueos. [Mesas vendidas por fuera](../../supabase/migrations/20261020230333_mesas_vendidas_por_fuera.sql) · [Reglas del negocio](../../PRODUCT.md)

### La orden y el pago

Mercado Pago recibe una clave de idempotencia basada en la orden. La función crea la orden antes de pedir la preferencia, por lo que un reintento del pedido completo puede empezar una segunda orden. También hay un punto de fallo entre obtener el link y guardar la preferencia. Conviene asignar una clave por intento de compra y asociarla en la base al comprador, la fiesta y la solicitud. El cliente reutiliza esa clave al reintentar el mismo pedido y genera otra al cambiar el carrito. [Crear pago](../../supabase/functions/crear-pago/index.ts)

Distinguiría reserva, intento de pago, acreditación, emisión y devolución. Una reserva vigente retiene cupo. Un pago tardío sigue perteneciendo a su orden y pasa por conciliación con un resultado explícito cuando ya no puede emitirse. Las señas mantienen su saldo y vencimiento originales. El webhook ya ubica la orden por referencia externa y la base registra el historial de pagos y devoluciones. Se puede extender ese circuito con una bandeja de excepciones para los casos que requieren decisión humana. [Webhook](../../supabase/functions/mp-webhook/index.ts) · [Pagos y devoluciones](../../supabase/migrations/20261015050402_reservar_devoluciones_antes_de_mercadopago.sql)

### Crear fechas, compartir y operar

- **Creación.** Especificar qué trae cada plantilla. Por ejemplo, copiar los tipos de entrada y la carta, pedir confirmación del equipo y configurar nuevos horarios y tandas. El historial de ventas, los QR emitidos y los cierres pertenecen a su fiesta original. [Creación de fechas](../../supabase/migrations/20261119151446_revision_general.sql)
- **Públicas.** Resolver enlaces por campaña y fiesta en el servidor. Si existe un enlace personal que acompaña la portada, comprobar que la persona está habilitada para vender esa noche. La comisión aplicada queda asociada a la venta. [Enlaces de venta](../producto/links-de-venta.md) · [Enlace general de públicas](../../src/pages/r/[slug].astro)
- **Planos y contenido.** Guardar los planos por evento con una imagen opcional y zonas asociadas a IDs de productos. La interfaz decide cómo mostrarlos. Los nombres de lugares y mesas son contenido editable. [Portada pública](../../src/components/web/StoryLanding.tsx)
- **Operación sin señal.** El dispositivo conserva su capacidad de respuesta local y sincroniza con los identificadores existentes. El panel tendría que distinguir operaciones recibidas, rechazadas y dispositivos que todavía deben informar su cierre. La última conexión de un dispositivo informa una estimación. Un cierre confirmado permite asegurar que terminó de subir. [Puerta](../../src/lib/door/door.ts) · [Barra](../../src/lib/door/bar.ts)
- **Datos y permisos.** La portada usa una proyección pública. Quedan por revisar los consumidores que todavía leen filas completas de eventos o catalogan por el evento fijo de respaldo. Para cuenta, emitir una proyección por usuario. Para staff, validar evento, permiso y alcance explícitos. [Carga de datos](../../src/lib/data/supabase/store.ts) · [Configuración de contexto](../../src/config/supabase.ts)

## Orden de desarrollo

1. **Ajustes parciales y horarios.** Incorporar el cambio de ajustes bajo bloqueo de fila y probar permisos. Unificar después cómo panel, catálogo y compra leen los cortes de venta y la vigencia pública.
2. **Oferta y reserva.** Definir el contrato del catálogo, consumirlo en la web, probar el último cupo y proteger el reintento de la orden antes de conectar el proveedor de pago.
3. **Cuenta, pagos y atribución.** Abrir la compra por orden, separar historial y portada, dar trazabilidad al pago tardío y migrar los enlaces de públicas.
4. **Producción y operación.** Agregar plantillas y mapas configurables. Hacer visible el cierre pendiente de cada caja o dispositivo.

Para validar cada etapa, probar una fiesta sin venta, dos fechas que se suceden, última mesa con venta web y externa simultáneas, QR gratis con aforo ocupado, reintento de pago con respuesta perdida, seña reconocida después del cambio de portada y dispositivo que sincroniza después del cierre.

## Implementación

Las migraciones de Supabase agregan la vigencia pública, el guardado parcial, los intentos de checkout, las fechas de compras por cuenta, el plano por fiesta, la oferta de venta y el estado reportado de dispositivos. La publicación aplica primero las migraciones, luego activa `crear-pago` y por último la web que llama a las nuevas operaciones. La suite SQL usa una base local descartable.

- La oferta pública informa la primera tanda y el máximo de esa tanda. Los descuentos, límites personales y reservas se validan al crear la orden. Si el total difiere del confirmado en la pantalla, se revierte la reserva.
- Los intentos de compra se guardan por cuenta y clave. Si Mercado Pago no devuelve un enlace a tiempo, la misma solicitud puede recuperar la reserva hasta su vencimiento. Una transferencia recupera el mismo vencimiento y datos bancarios que recibió la primera vez.
- «Mis entradas» lista todas las fiestas de una cuenta y conserva sus pantallas de detalle por fiesta. Los enlaces nuevos de públicas llevan el ID de la fiesta. El enlace personal anterior sigue resolviéndose contra la fiesta que sirve la portada y atribuye crédito si la pública puede vender ahí.
- Las plantillas de copia ofrecen «Solo entradas» y «Operación completa». Ambas usan una fecha de origen y permiten ajustar qué se copia. El plano y la visibilidad se preparan para la nueva fecha. Los mapas históricos se conservan como configuraciones y los nuevos vinculan posiciones con el ID de la mesa.
- Operación muestra lo último que reportó cada dispositivo. Una confirmación registra que el operador declaró su cola al día en ese momento. El servidor solo puede conocer nuevas operaciones del dispositivo cuando vuelve a conectarse.
