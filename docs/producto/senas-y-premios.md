# Señas y premios de públicas

## Link de reserva

En Links de venta, elegir una mesa o voucher y activar **Cobrar una seña**. El importe es por unidad e incluye el cargo de servicio. Generar el link antes de compartirlo. Cambiar la selección o el importe exige generar otro link.

El servidor guarda y valida el precio completo, el importe inicial y el saldo; el comprador no puede alterarlos desde la URL. El link vence a los siete días y admite una sola compra. Generarlo no ocupa cupo: iniciar la compra reserva según el plazo habitual y confirmar el pago ocupa el inventario. Si cambia el precio, se necesita otro link.

## Completar el saldo

Owner → Todas las ventas → abrir la compra → Registrar saldo. Se registra el saldo completo por efectivo o transferencia, con referencia obligatoria. No cobra automáticamente una segunda operación de Mercado Pago.

El QR y el consumo se habilitan únicamente cuando está pagado el valor completo. Repetir la confirmación no duplica entradas ni saldo de barra. Las comisiones VIP se calculan sobre lo efectivamente cobrado. Los reportes incluyen ambos cobros y distinguen sus medios de pago.

Después de registrar un segundo cobro manual, no se ofrece devolución automática por Mercado Pago: hay que devolver cada cobro por su medio original y registrar la anulación.

## Mesas ocultas y premios

Mostrar u ocultar una entrada solo cambia su exposición en la web. Las entradas ocultas siguen disponibles en links internos, beneficios y objetivos. Archivar sí las retira de estas selecciones.

En Públicas → Objetivos se puede asignar una entrada, voucher o mesa, su cantidad y, opcionalmente, un premio en dinero. La pública con rol explícito puede canjear el producto desde Mi actividad al alcanzar el objetivo. El lugar se guarda al ganarlo, con lo que la entrada incluye ([decisión 024](../decisiones/024-lugares-guardados.md)); si estaba agotado queda pendiente y toma el primero que se libere. El canje solo puede realizarse una vez por objetivo y pública; el QR queda en Mis entradas. El producto no se vuelve visible en la web por ser asignado o canjeado.

Para los premios de entrada, cada entrada individual pagada suma 1 y cada promo de grupo suma 2, sea de 2 o de 5 ([decisión 021](../decisiones/021-premio-por-promo.md)); las VIP, las gratis y los premios canjeados no suman, y los adicionales tampoco ([decisión 023](../decisiones/023-adicionales.md)). Si se cuenta por ingresadas, la promo suma cuando entró al menos una de sus personas. Los objetivos en plata cuentan personas. Para que el premio se repita se cargan varios escalones (2, 4, 6…). Si después se devuelve una compra, el premio ya canjeado sigue válido: revisarlo antes de devolver.

## Pruebas

`supabase/tests/55_senas_y_premios.sql` comprueba importes, permisos, cupo, emisión diferida y canje idempotente dentro de una transacción revertida. `e2e/senas.spec.ts` cubre la selección, el link validado por el servidor, el checkout y los menús animados.
