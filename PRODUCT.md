# Producto · Mala Costumbre

## Qué es
La ticketera y operación completa de una fiesta (Sucht Castelar, 20/11/2026): venta online, públicas, VIP, puerta y barra. Es un solo evento, con plata real y gente real esa noche.

## Quiénes la usan y cuándo
| Persona | Dónde | Contexto | Lo que importa |
|---|---|---|---|
| Comprador | Web pública (`/`, `/checkout`, `/mi-cuenta`) | Celular, desde Instagram, impulso | Que la fiesta seduzca, que comprar sea corto, que el QR aparezca fácil en la puerta |
| Dueños | Panel (`/panel/*`) | Compu o celular, semanas antes | Ver la plata y las ventas de un vistazo, cambiar todo sin miedo a romper |
| Públicas | Su link, el ranking | Celular | Saber cuánto vendieron y cuánto les falta |
| Puerta | `/staff/puerta`, `/staff/escaner` | Noche, oscuro, fila, poca señal | Verde o rojo gigante en menos de un segundo |
| Barra | `/staff/barra` | Noche, ruido, una mano, apuro | Tocar producto y cobrar sin pensar; que no se pierda una venta; que la plata de su caja cierre |
| Encargado de barra | `/staff/barra` (menú "Cajas y pedidos") | Noche, de pie, recorriendo las barras | Ver cuánta plata debería tener cada caja, retirar plata y resolver pedidos con un toque |

## Lo que existe hoy (no inventar más)
- **Venta:** abrir y cerrar la venta, sectores sala común y VIP, tandas, mesas, vouchers, QR gratis hasta las 02:30, QR grupal, pago por MP o transferencia, cornudo/infiel.
- **Orden de las entradas:** Panel → Precios y entradas → Ordenar. Se suben y bajan con flechas, por sector (Sala común y VIP, como en la web); se guarda de una vez. Las tandas no cambian.
- **Públicas** (link de 7 días, comisión, objetivos, ranking), **beneficios** por link, **compradores**, **bloqueados**, **equipo**, **auditoría**.
- **Mapa de Sucht:** en la web, en VIP (para elegir mesa) y en La noche. Cada mesa vendida se apaga; con todas vendidas, el mapa dice "Sold out". Una mesa vendida por fuera de la web (en mano, por WhatsApp) se marca en Panel → Precios y entradas → la mesa → "Marcar como vendida": figura vendida y la base no deja comprarla; se puede volver a poner a la venta. Si necesita sus QR, se regalan por Beneficios.
- **Transacciones** (Panel → Transacciones, dos pestañas: Entradas y Barra): cada cobro dice si está *verificado* (el sistema lo registró) y si está *conciliado* (el pago apareció en Mercado Pago). Cada 10 minutos se concilia solo; también hay "Conciliar ahora". Si no aparece el pago queda "Error en conciliación" y el dueño lo une a mano a un pago, lo da por bueno con una nota o descarta pagos ajenos. Arriba muestra lo que hay que revisar (errores, pagos esperando, pagos sueltos en MP), cuánto entró (cobrado, neto después de la comisión de MP, promedio, devuelto o anulado), las ventas por hora o por día con el pico, y de dónde vino: medio de pago, tipo de entrada y pública (Entradas) o producto, barra y barman (Barra). Período a un toque (la noche de la fiesta, 24 h, 7 y 30 días, todo) y descarga en CSV de lo filtrado.
- **Escaneos de QR** (Panel → Escaneos de QR): cada QR leído en la puerta o la barra queda anotado: si pasó o por qué no (ya había entrado, QR trucho, vencido, bloqueado, fuera de horario), de quién es, tipo, saldo, quién escaneó, en qué puerta y si fue sin señal. Desde un escaneo se ve todo el historial de esa entrada. Arriba: cuánta gente está adentro de cuántas entradas vendidas (y por tipo), cuántos entraron en los últimos 15 minutos, el pico, los rechazos y los ingresos sin señal; los ingresos y rechazos cada 15 minutos, por qué se rechazan (con qué hacer), por puerta y por quién escanea. En Barra: lecturas, personas y saldo promedio. Se actualiza solo cada 15 segundos y se descarga en CSV.
- **Barra:** carta, saldo y beneficios por QR, funciona sin señal. Cada barman cobra desde su propia caja: la abre con el fondo que le dieron y la cierra contando la plata a ciegas (el servidor compara). Deshacer una venta pide motivo y solo se puede en 5 minutos; después lo resuelve un encargado o un dueño. El encargado retira plata de las cajas durante la noche. Los productos que se cuentan (botellas, cervezas) se cuentan al abrir y al cerrar: el sistema compara con lo vendido y muestra cuántas faltan. El dueño ve todo en Panel → Control de barra, con alertas. **En vivo:** una caja puede usar un celular como escáner y una compu como pantalla de cobro, conectados al instante (Supabase Realtime, canal privado por caja): lo que escanea el celular aparece en la caja, el pedido se ve en los dos y al cobrar el celular se entera. Con el mismo usuario se conectan solos; con otro, el celular escanea el código de la caja (menú → Conectar un celular).
- **Entorno de pruebas** (Panel → Entorno de pruebas, solo dueños): una "fiesta de prueba" aparte, copia de la real (entradas, tandas y barra) sin ventas. Se entra desde el panel o desde malacostumbrefest.com.ar/prueba; mientras tanto arriba hay una franja amarilla "MODO PRUEBA" y un marco amarillo. Adentro: crear usuarios ya validados con un botón (cliente, puerta, barra, pública, organizador, dueño), entrar como cada uno y volver a la cuenta propia, Mercado Pago simulado (aprobar o rechazar), "Dar por pagada" cualquier compra pendiente, ver los mails que se hubieran mandado (no salen). Los QR de prueba no pasan en la puerta ni la barra reales y viceversa; nada de la prueba se concilia con Mercado Pago. "Empezar de cero" cierra la prueba anterior (no borra nada) y abre una nueva.

## Principios
1. La fiesta tiene personalidad; las herramientas tienen prisa. La web vende y el panel y el staff operan.
2. Una acción principal por pantalla.
3. La plata siempre visible y explicada.
4. Errores en palabras de la noche ("QR vencido: pedile que abra Mis entradas"), nunca técnicos.
