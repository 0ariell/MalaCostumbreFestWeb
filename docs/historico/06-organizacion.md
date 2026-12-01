> **Histórico.** Este documento es de una etapa anterior y no describe el sistema actual. Lo vigente está en [docs/README.md](../README.md).

# 6 · Plan de organización y operación

El sistema solo sirve si la gente sabe qué hacer con él. Este plan cubre quién hace qué, cómo trabajamos el código y qué pasa la noche de la fiesta.

## 6.1 Equipo y responsabilidades

| Rol humano | Responsable de | Cuenta en el sistema |
|---|---|---|
| **Owners** (vos y tu socio) | Precios, tandas, comisiones, caja final, reembolsos, staff | Owner (con 2FA) |
| **Organizadores de públicas** | Reclutar y coordinar públicas, recibir el efectivo, entregarlo al owner | Organizador (con 2FA) |
| **Públicas** | Difundir su link, vender, cargar su lista free | Pública |
| **Encargado de puerta** | Celulares de puerta, filas, casos raros (DNI no coincide, blacklist) | Puerta |
| **Encargado de barra** | Celulares de barra, cierre de caja por barra | Barra |
| **Responsable técnico** | Deploys, monitoreo, guardia la noche del evento | Owner técnico |

Regla: **una cuenta por persona**. Nunca se comparten usuarios: la auditoría tiene que poder decir quién hizo cada cosa.

## 6.2 Cómo trabajamos el código

- **Ramas**: `main` = producción. Cada cambio en su rama → Pull Request → checks en verde (`astro check`, `npm test`, `npm run test:db`) → merge.
- **Deploys**: Cloudflare Pages publica `main` sola, y cada rama tiene su URL de preview para revisar antes.
- **Migraciones**: un archivo nuevo por cambio en `supabase/migrations/` (nunca se edita uno ya aplicado), probado con `npm run test:db`.
- **Congelamiento**: desde el 17/11 solo se mergean arreglos.
- **Documentación**: si cambia una regla de negocio, se actualiza `docs/04-sistema.md` en el mismo PR.

## 6.3 Circuito del efectivo (para explicarle al equipo)

1. La pública cobra y **registra la venta en el panel en el momento** (al comprador le llega la entrada al mail).
2. Cada tanto (sugerido: cada 2–3 días y obligatorio si llega al tope) le entrega la plata a su organizador, que toca **"Recibir efectivo"** con el monto contado.
3. El organizador le entrega al owner, que toca **"Recibí la plata"** en Caja.
4. El último día: todas las deudas en cero antes de abrir puertas (lo que no se rindió, se descuenta de la comisión).

## 6.4 Runbook: la noche del evento

**Antes (día anterior)**
- [ ] Cuentas de puerta y barra creadas y probadas, una por persona.
- [ ] Celulares cargados, con la PWA instalada, brillo al máximo, cámara con permiso.
- [ ] Lista de validación descargada (modo sin señal) en cada celular de puerta.
- [ ] Lista impresa por DNI como último respaldo (exportada del panel).
- [ ] Baterías externas. Wi-Fi del lugar probado.
- [ ] Mail recordatorio a compradores: "abrí tu entrada desde la web, la captura no sirve".

**Durante**
- Puerta: escanear → mirar la pantalla → cotejar DNI físico con el de la pantalla. Rojo = no pasa: el encargado resuelve aparte, la fila sigue.
- Listas free: búsqueda por DNI. Después de la hora del free, entran pagando en puerta.
- Barra: escanear siempre antes de cobrar, para descontar del saldo.
- Owner: tablero abierto (vendidas, adentro, aforo, barra).
- Técnico: guardia con Sentry y el panel de Supabase abiertos.

**Si algo falla**

| Pasa esto | Hacer esto |
|---|---|
| Se cae internet en la puerta | Activar "Sin señal". Se sigue escaneando; al volver la señal se sincroniza |
| Alguien no tiene batería / no tiene la entrada | Buscar por DNI y dar ingreso manual (queda auditado) |
| El QR da "vencido" | Pedir que abra la entrada en la web (es una captura) |
| "Ya ingresó" y la persona insiste | Ver hora y puerta del primer ingreso en el panel; decide el encargado |
| Se cae el sistema entero | Lista impresa por DNI + planilla manual; se carga después |
| Se cae Mercado Pago | Venta en puerta en efectivo registrada por el staff |

**Después**
- Cierre de caja de cada barra y de cada pública.
- Desactivar cuentas de puerta y barra.
- Exportar ventas, liquidación de comisiones y auditoría.
- Reunión de cierre: qué anduvo, qué no, qué cambiamos para la próxima.

## 6.5 Comunicación

- Un grupo de WhatsApp de staff por equipo (puerta, barra, públicas) + uno de owners.
- Cambios de precio o tanda: se anuncian en el grupo de públicas **antes** de aplicarlos en el panel.
- Incidentes técnicos: al responsable técnico, nunca "arreglar en vivo" la base.
