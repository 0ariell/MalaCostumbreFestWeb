# Datos: qué guarda cada tabla

Inventario de la base (esquema `public`, 53 tablas, todas con RLS) al 30/11/2026. Para cada tabla: qué guarda, de quién
son los datos y cuánto tiempo se guardan. La autoridad es la base: RLS y las funciones deciden quién ve qué.
Quién puede llamar cada función y desde dónde se usa: [api.md](api.md).

**Retención:** *Siempre* = datos del negocio, nunca los borra un agente ([decisión 003](decisiones/003-borrar-como-accion.md));
la política aprobada ([decisión 019](decisiones/019-politica-datos.md)) fija 10 años para los datos personales de las compras.
*Técnico* = se purga con retención automática ([decisión 007](decisiones/007-limpieza-registros-tecnicos.md)).

## Fechas, catálogo y web
| Tabla | Qué guarda | Retención |
|---|---|---|
| `events` | Cada fiesta: fecha, lugar, estado (borrador, en venta, pausada, agotada, terminada), `settings` (ajustes de venta, web, barra/puerta, plano) | Siempre |
| `ticket_type_private`, `event_private` | Datos internos, solo para dueños: comisión de las públicas por entrada; % de Mercado Pago y cómo se pagan los objetivos. Se guardan escribiendo en `ticket_types` y `events` (un disparador los pasa acá) | Siempre |
| `ticket_types` | Tipos de entrada de una fecha (general, mesa, voucher, gratis), sector, seña, tope por compra. También los adicionales (sector `extra`: bus, estacionamiento, para retirar) y, en cada entrada, cuáles hay que elegir (`choices`) | Siempre |
| `batches` | Tandas de cada tipo: precio, cupo, horario, tope por DNI; `held` es la parte de lo reservado guardada para premios y regalos | Siempre |
| `coupons` | Cupones de descuento | Siempre |
| `web_content`, `web_versions` | Contenido de la web (borrador y publicado por marca o fecha) y su historial | Siempre |

## Compras, pagos y entradas
| Tabla | Qué guarda | Retención |
|---|---|---|
| `orders`, `order_items` | Cada compra (estado, total, medio de pago, pública, comprador) y sus líneas | Siempre |
| `payment_attempts` | Intentos de compra con su clave (recuperar la reserva si Mercado Pago no responde) | Siempre |
| `mp_payments` | Pagos y transferencias vistos en Mercado Pago (detalle, conciliación) | Siempre |
| `order_refund_reservations`, `regret_requests` | Devoluciones en curso y pedidos de arrepentimiento | Siempre |
| `outside_sales` | Cobros de ventas hechas por fuera de la web (mesas en mano) | Siempre |
| `tickets`, `ticket_secrets` | Entradas (QR, ingresos, dueño, fecha) y sus claves de QR (nunca salen al navegador salvo a su dueño) | Siempre |
| `wallets`, `wallet_txns` | Saldo de consumo de cada QR y sus movimientos | Siempre |
| `recon_items` | Diferencias de conciliación para revisar | Siempre |
| `recon_runs` | Corridas de la conciliación que encontraron algo (falla, errores, novedades, pagos recuperados, a mano); la última de cada fecha está en `private.recon_heartbeat` | Técnico: 30 días |

## Personas y equipo
| Tabla | Qué guarda | Retención |
|---|---|---|
| `profiles` | Datos de cada cuenta (nombre, DNI, teléfono) | Mientras exista la cuenta; al borrarla se anonimiza |
| `event_roles`, `event_invitations` | Quién es dueño, organizador, pública, puerta, barra o invitado en cada fecha; invitaciones | Siempre |
| `promoters`, `commission_rules`, `promoter_goals`, `goal_awards`, `promoter_payouts`, `sales_links` | Públicas: código, comisiones, objetivos, premios, pagos y links preparados | Siempre |
| `guest_access` | Qué ve cada invitado en cada fecha | Siempre |
| `blacklist` | DNI bloqueados por fecha | Siempre |
| `benefits`, `benefit_links` | Regalos (entradas, saldo, productos) y sus links | Siempre |
| `private.place_holds` | Lugares guardados de premios ganados y links de regalo ([024](decisiones/024-lugares-guardados.md)) | Hasta que se usan, se anulan o termina la fiesta |
| `sandbox_accounts` | Cuentas del entorno de pruebas | Mientras exista la prueba |

## La noche
| Tabla | Qué guarda | Retención |
|---|---|---|
| `checkins`, `qr_scans`, `guest_list` | Ingresos, cada lectura de QR (pasó o por qué no) y listas | Siempre |
| `bar_products`, `bar_product_costs` | Carta de la barra y costo por unidad (solo dueños) | Siempre |
| `bar_sales`, `bar_shifts`, `bar_closings`, `bar_withdrawals`, `bar_void_requests`, `bar_stock_counts`, `cash_ledger` | Ventas de barra, cajas por persona, cierres a ciegas, retiros, anulaciones, inventario y movimientos de efectivo | Siempre |
| `event_incidents`, `event_reminders` | Incidentes y recordatorios de la operación | Siempre |

## Mensajes y registros
| Tabla | Qué guarda | Retención |
|---|---|---|
| `mail_outbox`, `inbound_emails` | Mails a enviar/enviados (sin el texto) y mails recibidos | Enviados: con la compra; recibidos: el texto 1 año, después remitente `[borrado]` ([019](decisiones/019-politica-datos.md)) |
| `push_subscriptions`, `push_outbox` | Celulares de dueños con avisos y avisos en cola | Suscripción: mientras esté activa; cola: técnico |
| `audit_log` | Historial de cambios hechos por personas (quién, qué, cuándo) | Siempre |
| `page_events` | Analítica propia de la web (visitas, clics, scroll) | Técnico: detalle 90 días, resumen por día siempre. Topes: 5.000 por minuto y fecha, 150 MB |

Fuera de `public`: `private.*` (lógica interna, respaldos diarios en `private.backups`), `cron.job_run_details`
(historial de tareas programadas, técnico: 7 días), `net._http_response` (técnico) y `realtime.messages` (Supabase).
