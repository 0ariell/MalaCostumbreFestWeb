# Glosario

Las palabras del negocio, como se usan en el panel, en el código y en estas guías.

| Palabra | Qué es |
|---|---|
| **Marca** | Mala Costumbre by TTF. Existe todo el año; tiene su web, su identidad y su equipo. |
| **Fecha / fiesta / noche** | Una fiesta concreta: día, lugar, catálogo, equipo habilitado y venta (`events`). "El día de la noche": antes de las 8 de la mañana cuenta como la noche anterior (sáb 01:15 → "Vie 27/11", link `/fecha/27-11`; también `/e/<nombre>`). |
| **Fecha principal** | La que se abre cuando nadie eligió otra (ni el link, ni el celular, ni la prueba). La decide la base con `principal_event()`: la próxima a la venta en la web; si no hay, la próxima que no terminó; si no, la última que pasó. Nunca la de prueba ni una borrada. No está fija en el código (plan F6.2). |
| **Lugar** | Dónde es la fiesta (Sucht Castelar, Vinicius). Tiene plano de mesas si vende mesas. |
| **Lugar guardado** | Un lugar con su dirección, aforo, entradas (tandas, precios, cupos) y plano, guardado desde una fecha para crear la próxima fecha ahí sin cargar todo de nuevo. Solo dueños. No confundir con el de abajo. |
| **Lugar guardado para un premio o regalo** | Cupo de una tanda apartado para un premio ganado o un link de regalo: no está a la venta (`batches.held`, [decisión 024](decisiones/024-lugares-guardados.md)). |
| **Plano del lugar** | Imagen del lugar con las mesas encima (número, lugar, tamaño, forma y la entrada que la vende). Se arma en Datos del evento; en la web se tocan las mesas libres para reservarlas. |
| **Entrada / tipo de entrada** | Lo que se vende: general, mesa, voucher VIP, QR gratis (`ticket_types`). Nunca "ítem". |
| **Tanda** | Un tramo de precio y cupo de una entrada (`batches`). Cuando una se agota o vence, se pasa sola a la siguiente. |
| **Sector** | Sala común o VIP; cada uno con su tope de lugares. Los adicionales son un sector aparte, sin lugar en la fiesta. |
| **Adicional** | Lo que se compra con la entrada y no es una entrada: bus, estacionamiento o algo para retirar (vaso, remera). QR propio; no pasa la puerta, no ocupa aforo y no suma premios ([decisión 023](decisiones/023-adicionales.md)). |
| **Adicionales que lleva** | Lo que hay que elegir sí o sí al comprar una entrada, incluido o cobrado aparte. |
| **Mesa** | Entrada VIP única con nombre, varios ingresos y consumo incluido; un QR por grupo y saldo compartido. |
| **Voucher** | Entrada VIP con ingresos y consumo, sin mesa asignada. |
| **QR / pase** | La entrada en el celular. Uno por compra o grupo; vale solo en su fiesta; se puede repartir. |
| **QR firmado / QR nuevo** | El QR que arma el sistema con una firma que no se puede inventar (`MC2…`, F7.2); la puerta lo comprueba sin señal. "QR de antes" = el de siempre (`MC1…`). Cada fecha elige si acepta los dos. |
| **Ingresos** | Cuántas personas entran con un QR. "Adentro" = QR usados en la puerta. |
| **Saldo / consumo** | Plata cargada en un QR para gastar en la barra (`wallets`). |
| **Seña** | Pago parcial de una mesa que la admite; el resto se paga antes de un horario o en la puerta. |
| **Pública (RRPP)** | Persona que vende con su link (`/r/<codigo>`) y gana por objetivos y % de mesas y vouchers. |
| **Organizador** | Equipo con acceso amplio a una fecha, sin ser dueño. |
| **Invitado** | Persona de afuera que solo mira lo que un dueño le habilita de una fecha. |
| **Beneficio / regalo / premio** | Algo que se regala por link (entrada, saldo, producto, descuento). Premio = beneficio por objetivo de pública. |
| **Venta por fuera** | Una mesa vendida en mano o por WhatsApp: se marca para que nadie la compre y su cobro se registra aparte. |
| **Reserva** | El cupo que retiene una compra mientras se paga (vence a los pocos minutos). |
| **Intento de compra** | Cada vez que alguien aprieta pagar; tiene su clave para no duplicar la orden. |
| **Conciliado** | El pago apareció en Mercado Pago y coincide con la compra. *Verificado* = el sistema lo registró. |
| **Webhook** | Aviso que manda Mercado Pago cuando se aprueba un pago (función `mp-webhook`). |
| **Caja** | El turno de un barman: se abre con un fondo y se cierra contando la plata a ciegas. |
| **Encargado** | Quien recorre las barras, retira plata y resuelve anulaciones. |
| **Archivar / Borrar / Anular / Quitar acceso** | Sacar de la vista y recuperable / para siempre y solo sin historial / dejar sin efecto algo con plata / desactivar a una persona. Ver [DESIGN.md](../DESIGN.md). |
| **Modo prueba / entorno de pruebas** | Una fiesta de prueba aparte, copia de la real, con franja amarilla. Nada de ahí es real. |
| **Congelamiento** | Las 72 h antes de una fiesta: solo se publican arreglos urgentes. |
| **Director** | Claude, que planifica, delega en ayudantes de Claude y verifica. |
| **Ayudante** | Otra instancia de Claude con una tarea cerrada (subagente o `claude -p`), que devuelve un resumen. |
