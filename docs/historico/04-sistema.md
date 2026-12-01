> **Histórico.** Este documento es de una etapa anterior y no describe el sistema actual. Lo vigente está en [docs/README.md](../README.md).

# 4 · Plan del sistema: datos y reglas de negocio

Cada regla de este documento está implementada dos veces, a propósito: en `src/lib/domain/` (TypeScript, la usa el prototipo y la interfaz) y en `supabase/migrations/0001_init.sql` (Postgres, la fuente de verdad en producción). Ambas tienen pruebas.

## 4.1 Modelo de datos

```mermaid
erDiagram
  events ||--o{ ticket_types : tiene
  ticket_types ||--o{ batches : "tandas"
  events ||--o{ event_roles : "staff"
  profiles ||--o{ event_roles : ""
  event_roles }o--o| profiles : "parent (organizador)"
  profiles ||--o| promoters : "código, slug, cupos"
  orders ||--|{ order_items : ""
  order_items }o--|| batches : ""
  orders ||--|{ tickets : emite
  tickets ||--|| ticket_secrets : "firma QR"
  tickets }o--o| wallets : "saldo barra"
  wallets ||--o{ wallet_txns : ""
  bar_sales }o--o| wallets : ""
  promoters ||--o{ guest_list : ""
  tickets ||--o{ checkins : ""
  guest_list ||--o{ checkins : ""
  promoters ||--o{ cash_ledger : ""
  events ||--o{ commission_rules : ""
  events ||--o{ blacklist : ""
  events ||--o{ audit_log : ""
```

Montos en **pesos enteros**. Todo cuelga de `event_id`: el sistema sirve para varias ediciones.

## 4.2 Tandas y cupos

- Un tipo de entrada tiene tandas ordenadas. **Activa** = la primera con lugar y dentro de sus fechas (`opens_at`, `closes_at`).
- `disponible = cupo − vendidas − reservadas`. La base tiene un `CHECK (sold + reserved <= quota)`: **es imposible sobrevender**, aunque haya dos compras en el mismo milisegundo (`SELECT … FOR UPDATE`).
- Al crear la orden se **reserva** el cupo por 15 minutos (configurable). Si no se paga, `pg_cron` la expira y libera el lugar.
- El cupo no puede bajarse por debajo de lo ya vendido. Cambiar el precio afecta solo a compras nuevas.
- Personas por unidad: una Mesa x6 es **1 unidad, 6 entradas**.

## 4.3 Atribución a públicas

- Link `/r/<slug>` → se guarda `{slug, fecha}` en el navegador por **30 días**. **Gana el último link** usado.
- El código también se puede escribir en el checkout (y gana sobre el link).
- La venta en efectivo se atribuye siempre a quien la registra.
- Sin pública = venta **directa** (no comisiona).

## 4.4 Comisiones (motor genérico)

Una regla define: **para quién** (públicas u organizadores), **alcance** (todo, un tipo de entrada, una tanda o una pública), **cálculo** (% o monto fijo por entrada), **escalones** por cantidad vendida, **canal** (online, efectivo o ambos) y si exige que la entrada **haya ingresado**.

1. Para cada ítem vendido se elige la regla activa **más específica**: pública > tanda > tipo > evento.
2. El escalón alcanzado (por personas vendidas) se aplica a **todas** las ventas de esa persona, no solo a las que superan el umbral.
3. Organizador: su regla se aplica sobre lo que vende su equipo (incluido él).
4. Se recalcula en vivo hasta que se liquida (fase 2: al liquidar se congela en `payouts`).

Ejemplo cargado en la demo: públicas 8% / 10% desde 30 / 12% desde 60, mesas $15.000 fijo, organizadores 3%.

## 4.5 Caja de efectivo

```mermaid
flowchart LR
  A[Pública vende en efectivo] -->|"+venta (deuda)"| B[Pública debe]
  B -->|"rendición: el organizador registra lo que recibe"| C[Organizador tiene]
  C -->|"conciliación: el owner confirma"| D[Caja del owner]
```

- Cada movimiento es un asiento en `cash_ledger` (venta, rendición, ajuste). Nada se borra; una anulación es un ajuste negativo.
- **Deuda de la pública** = ventas + ajustes − rendiciones.
- **Tope de deuda** por pública (ej. $150.000): si una venta lo supera, se rechaza hasta que rinda.
- El organizador solo puede registrar rendiciones de **su** equipo. Solo el owner concilia.

## 4.6 Entradas, QR y transferencias

- Cada entrada es **nominal** (nombre + DNI) y pertenece a una cuenta.
- **QR dinámico**: `MC1.<id>.<ventana de 30 s>.<firma HMAC>`. Se acepta la ventana actual y la anterior, así que una captura vence en menos de un minuto. **QR fijo** (`ventana = S`) para el mail, como respaldo.
- **Transferencia**: hasta 24 h antes (configurable), a nombre + DNI + mail. Cambia el titular y **regenera el secreto**: el QR viejo deja de valer.
- **Reembolso** (online, por Mercado Pago) o **anulación** (efectivo): anula todas las entradas de la orden, libera el cupo, deja el saldo de barra en 0 y, si fue en efectivo, descuenta de la caja de la pública. No se puede si alguna entrada ya ingresó.

## 4.7 Puerta

Orden de validación: formato → existe → firma → no vencido → no anulada → no usada → DNI no bloqueado → **PASA** (se marca `usada` y se registra el check-in).

- Pantalla con **nombre y DNI grandes** para cotejar con el documento físico.
- **Listas free**: se busca por DNI/nombre; cada invitado vale hasta su hora (ej. 01:30) cruzando la medianoche correctamente.
- **Sin señal**: antes de abrir, la app descarga la lista de válidos (`door_offline_list`). Sin conexión sigue validando y marca los ingresos como pendientes; al volver la señal los sincroniza. Si una entrada se usó en dos puertas sin señal, gana el primer horario y queda registrado.
- **Aforo** = ingresos − egresos.

## 4.8 Barra

- La billetera puede ser **individual** (Entrada + Barra, VIP) o **compartida** (mesa: todos los QR de la mesa descuentan de la misma).
- Cobro: primero se descuenta del saldo, la diferencia se cobra en efectivo o QR. El saldo **nunca queda negativo** (`CHECK balance >= 0` y bloqueo de fila).
- El saldo vale solo durante la fiesta y no se reintegra (términos). El **crédito sin usar** se reporta.
- Fase 2: combos prepagos con canje, stock.

## 4.9 Auditoría

Toda acción sensible queda registrada con quién, cuándo y qué: pagos, ventas en efectivo, rendiciones, conciliaciones, cambios de precio y cupo, reglas de comisión, roles, blacklist, reembolsos, transferencias e ingresos. En la base, `audit_log` **no admite update ni delete**, y hay triggers que guardan el antes/después de los cambios de configuración.
