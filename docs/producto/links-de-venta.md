# Links de venta

En **Panel → Links de venta**, una pública elige General, mesas o VIP y la cantidad de cada producto. Puede combinar productos, copiar el link, compartirlo por WhatsApp y revisar la compra preparada. También hay un acceso desde su tarjeta de inicio.

Una mesa mantiene la cantidad de personas y el consumo del producto configurado en Precios y entradas. Para ofrecer otra capacidad, un dueño debe crear o ajustar ese producto: el link no cambia su precio ni sus lugares. Se muestra el total con cargo de servicio y el consumo incluido.

El link abre `/checkout?r=<slug>&carrito=<selección>` con productos y cantidades. No contiene precios, nombres, DNI ni datos de pago. El comprador ve el carrito y el código de pública aplicado. Si debe ingresar o registrarse, la selección queda en sessionStorage y vuelve al checkout. La atribución conserva la regla existente: último link válido, siete días.

El catálogo vuelve a comprobar productos, tandas, cantidades y stock. Un producto agotado o una cantidad inválida detiene la compra y pide revisar la selección; no se elimina silenciosamente un producto. El servidor sigue calculando el precio final y reservando cupos al iniciar el pago. Compartir un link no reserva lugares ni congela precios.

Si una entrada lleva adicionales a elección ([decisión 023](../decisiones/023-adicionales.md)), se eligen al abrir el link, antes de pagar. Si esos adicionales se cobran aparte, la entrada no puede ir en un link de reserva o seña (el total dependería de lo elegido): el panel lo avisa y el servidor lo rechaza (`MC112`). En un link común sí.

La pública genera links con su código. Dueños y responsables pueden elegir entre las públicas visibles en su alcance actual. El panel sigue protegido por permisos y RLS; crear un link no amplía acceso a perfiles ni ventas.

Pruebas: `src/lib/data/cart.test.ts` valida formatos, cantidades, duplicados, protección contra claves de prototipo, persistencia y parámetros de pago; `e2e/links.spec.ts` cubre armado de mesa, código aplicado, regreso después de login, disponibilidad y desktop/mobile.
