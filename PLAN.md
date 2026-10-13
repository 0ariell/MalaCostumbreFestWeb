# MalaCostumbreFest — Plan del sistema

> Fiesta: **20 de noviembre de 2026** en Sach.
> Plan armado el 13/10/2026, así que quedan **~5 semanas**. El plan está pensado para que el día de la fiesta funcione todo lo crítico (venta, QR, públicas, puerta) y lo demás se sume después.

---

## 1. Qué aprendimos de las ticketeras grandes

Revisamos cómo trabajan las plataformas que usan fiestas y boliches en Argentina y en Europa. **Las comisiones no son públicas y se negocian por evento**, así que la tabla compara funcionalidades, no precios.

| Plataforma | Dónde | En qué es fuerte | Qué tomamos |
|---|---|---|---|
| **Passline** | AR + LatAm (19 países) | Autogestión de eventos, cortesías, **preventa de consumiciones**, reportes en tiempo real | Panel del productor en vivo, cortesías, prepago de barra |
| **Venti** | AR | Fiestas electrónicas, app con QR, públicas con link propio | Link y código por pública, entradas en la cuenta del usuario |
| **Ticketek / Allaccess / Entradauno** | AR | Recitales y estadios, alta escala | Tandas con cupo y cierre automático, control de reventa |
| **DICE** (grupo Fever) | Europa / UK | **Entradas no transferibles fuera de la app**, QR que aparece cerca del evento, lista de espera con reventa al precio original | QR que se muestra recién el día del evento, transferencia controlada, waitlist |
| **Fever** | Global | Tandas, preventas con reglas de acceso, QR verificados, analítica en tiempo real | Reglas de acceso por tanda, analítica |
| **Xceed** | España / Europa (nightlife) | Guest lists, públicas, mesas VIP, ventas en tiempo real (app Xceed Pro) | Listas por pública, mesas VIP |
| **Shotgun** | Francia / Europa | Comunidad y descubrimiento de fiestas electrónicas | Perfil del usuario, "seguir" la fiesta para próximas ediciones |

**Conclusión:** lo que distingue a las mejores no es la venta (eso lo resuelve Mercado Pago), sino cuatro cosas:
1. **Entradas nominales en la cuenta del usuario**, con QR anti-captura y transferencia controlada, para frenar la reventa y el fraude.
2. **Seguimiento por pública**: link y código propio, ranking, comisiones y listas.
3. **Control en tiempo real**: ventas, ingresos por puerta y aforo en vivo.
4. **Escaneo en puerta rápido y offline**: Wi‑Fi y 4G fallan en los boliches.

Eso es lo que construimos.

---

## 2. Qué hace el sistema

### 2.1 Web pública (promo + venta)
- Landing de la fiesta: line-up, horarios, ubicación (mapa), FAQ, edad mínima (18+), política de ingreso, galería/video y contador regresivo.
- **Tandas**: Preventa 1 → Preventa 2 → General → Puerta. Cada una tiene cupo y fecha de cierre y pasa a la siguiente sola.
- Tipos de entrada: General, VIP y **mesas/boxes**, con cupo de personas y precio por mesa.
- Compra con **Mercado Pago** (tarjeta, dinero en cuenta y cuotas si las activamos).
- Links de pública: `malacostumbre.com/?r=JUANI` o `malacostumbre.com/r/juani`. La atribución se guarda 30 días (cookie + cuenta) y **gana el último link usado**.
- Cupones de descuento: por pública, por cantidad o por tanda.
- SEO + Open Graph para que el link se vea bien en WhatsApp e Instagram. Pixel de Meta y analytics para medir las campañas.

### 2.2 Cuenta del asistente
- Registro y login con **email + contraseña**, **Google** y **magic link** (link al mail, sin contraseña). El magic link baja el abandono en el checkout.
- Datos obligatorios: nombre, apellido, **DNI** y fecha de nacimiento (validamos 18+), más celular.
- "Mis entradas": QR de cada entrada, estado (válida, usada o transferida) e info del evento.
- **QR anti-screenshot**: el QR cambia cada 30 s (TOTP firmado), como DICE. El mail trae un QR estático de respaldo, y el día de la fiesta la web muestra el dinámico.
- **Transferir entrada** a otro usuario por email/DNI. Queda registrada, el QR viejo se invalida y podemos poner fecha límite o límite de transferencias.
- Agregar a Apple/Google Wallet *(fase 2)*.
- PWA instalable, para que funcione como app sin pasar por las tiendas.

### 2.3 Dashboard de públicas (RRPP)
- Su link, su código y su QR para compartir. Material de promo descargable (flyers, historias).
- Ventas en tiempo real: cantidad, monto, por tanda y por día.
- **Ranking** entre públicas y metas: "te faltan 8 para el premio".
- Comisión acumulada según las reglas del productor: % o monto fijo por entrada, con escalas por volumen.
- **Lista free / cortesías**: cada pública tiene un cupo de nombres free o con descuento (hasta cierta hora) que carga con nombre y DNI.
- **Venta en efectivo registrada** *(opcional, a definir)*: la pública carga una venta cash, se emite la entrada y le queda una **deuda de caja** que el admin concilia. Así no se pierde control del efectivo.
- Ingresos de su gente: cuántos de sus vendidos efectivamente entraron. Es la métrica real de calidad.

### 2.4 Jerarquía de públicas
`Jefe de públicas → Públicas → (Sub-públicas opcionales)`
- El jefe ve y gestiona a su equipo: alta y baja, cupos de lista, metas, y ventas y comisiones de su equipo.
- La comisión puede tener un **override** para el jefe: un % sobre lo que vende su equipo.

### 2.5 Panel del productor (admin)
- **Dashboard en vivo**: vendidos, recaudado (bruto, comisión MP y neto), por tanda, por tipo, por pública y por hora. Proyección de venta.
- Gestión de evento, tandas, precios, cupos y cupones.
- Gestión de usuarios y **roles** (ver §3), con invitación por mail.
- Liquidación de públicas: comisiones calculadas, marcar como pagado y exportar a CSV/Excel.
- Caja de efectivo: deudas de públicas y conciliación.
- Compradores: buscar por nombre, DNI o mail; reenviar entrada; reembolsar (vía API de MP); anular.
- **Blacklist** por DNI: bloquea la compra y alerta en puerta.
- Mails masivos a compradores ("abren puertas a las 00", cambios, after).
- **Log de auditoría**: quién hizo qué y cuándo (anulaciones, cortesías, reembolsos, cambios de precio).

### 2.6 Puerta (control de acceso)
- **App de escaneo** (PWA en el celular del personal), que lee el QR con la cámara.
- Pantalla grande **verde/rojo** con nombre, DNI, tipo de entrada y pública. Si está en blacklist, alerta.
- **Modo offline**: antes de abrir puertas descarga la lista de entradas válidas (hash del token), escanea sin conexión y sincroniza cuando vuelve la señal. Si una entrada se usa dos veces, gana el primer escaneo.
- Varias puertas o filas al mismo tiempo, con **aforo en vivo** (adentro = ingresos − egresos si controlamos reingreso).
- Búsqueda manual por DNI o nombre para quien no tiene el QR, y check-in de lista free.
- Venta en puerta: cobro con QR de MP o efectivo registrado, con la entrada emitida en el acto.

### 2.7 Barra / consumiciones *(fase 2 — a confirmar)*
- Venta anticipada de **combos/consumiciones** junto con la entrada (como Passline), que se canjean con el mismo QR en la barra.
- Más adelante, cashless con pulsera/QR. Es mucho para 5 semanas, así que **no va en el MVP**, salvo el prepago simple de combos.

---

## 3. Roles y permisos

| Rol | Puede |
|---|---|
| `owner` | Todo, incluido borrar el evento, ver finanzas y cambiar roles de admins |
| `admin` (productor) | Gestionar evento, tandas, precios, usuarios, liquidaciones y reembolsos |
| `finanzas` | Ver recaudación, conciliar caja, exportar y liquidar comisiones (sin editar el evento) |
| `jefe_rrpp` | Gestionar su equipo de públicas, ver sus ventas, asignar cupos de lista |
| `rrpp` | Ver sus ventas y comisión, cargar su lista, registrar venta cash (si está habilitado) |
| `puerta` | Escanear, buscar por DNI, check-in de listas (sin ver montos) |
| `barra` | Canjear consumiciones *(fase 2)* |
| `soporte` | Buscar compradores, reenviar entradas, transferir (sin reembolsar) |
| `cliente` | Comprar, ver y transferir sus entradas |

Los permisos se aplican **en la base de datos** (Row Level Security de Postgres), no solo en el frontend. Una pública no puede ver los datos de otra aunque manipule la web.

---

## 4. Stack técnico

Criterio: **la menor cantidad de piezas que podamos operar con 5 semanas y sin equipo de devops**, y que aguante el pico del día que se abre una tanda.

| Capa | Elección | Por qué |
|---|---|---|
| Frontend | **Astro 5** (SSR) + islas **React** para dashboards y scanner | Astro hace la landing ultra rápida (SEO, WhatsApp previews). React solo donde hay interactividad |
| Estilos / UI | **Tailwind CSS** + **shadcn/ui** | Rápido de construir, consistente |
| Backend | **Endpoints de API de Astro** (mismo repo) + **Supabase** | Un solo deploy. Supabase trae Postgres, Auth, RLS, Storage y Realtime, así que no hay que escribir ni hostear un backend aparte |
| Base de datos | **Supabase Postgres** + migraciones SQL versionadas | Transacciones para no sobrevender cupos. RLS para los roles |
| Auth | **Supabase Auth** (email/contraseña, magic link, Google) | Ya resuelto y seguro. Roles en tabla propia |
| Tiempo real | **Supabase Realtime** | Dashboard en vivo, aforo y ranking sin recargar |
| Pagos | **Mercado Pago Checkout Pro** + **webhooks** con validación de firma (`x-signature`) | Es lo que usa todo el mundo en AR. Cuotas, dinero en cuenta, reembolsos por API |
| Mails | **Resend** + **React Email** | Mails transaccionales lindos (entrada con QR, transferencias, recordatorios). Dominio propio con SPF/DKIM para no caer en spam |
| QR | Token firmado (HMAC) + TOTP rotativo. Escaneo con `@zxing/browser` | Sin depender de terceros. Funciona offline |
| Hosting | **Vercel** (o Cloudflare Pages como alternativa) | Deploy con cada push, previews por rama, escala solo |
| Monitoreo | **Sentry** (errores) + **PostHog** o Vercel Analytics (embudo de compra) | Ver dónde se cae la gente en el checkout |
| Rate limit / colas | **Upstash Redis** (opcional) | Si esperamos picos fuertes al abrir tandas |
| WhatsApp *(opcional)* | API de WhatsApp Business (vía Twilio o Meta) | Mandar la entrada por WhatsApp. Es caro y lento de aprobar, así que va en **fase 2** |

**Alternativas que descartamos y por qué:**
- *Backend propio (NestJS/Express + servidor)*: más control, pero más cosas para mantener y no suma nada para este alcance.
- *Firebase*: es NoSQL, peor para reportes financieros y cupos transaccionales.
- *Next.js*: sirve, pero pediste Astro y para una web mayormente de contenido + algunos paneles Astro es más liviano.
- *Usar Passline/Venti y nada más*: es lo más rápido, pero pagás comisión por entrada, perdés los datos de tus clientes y no tenés el panel de públicas a tu medida. **Igual conviene tenerlo como plan B** (ver §7).

---

## 5. Modelo de datos (resumen)

```
profiles          (id = auth.users.id, nombre, apellido, dni, nacimiento, celular, blacklisted)
user_roles        (user_id, event_id, role, parent_id → jefe de públicas)
events            (id, nombre, fecha, venue, aforo, estado)
ticket_types      (id, event_id, nombre [General/VIP/Mesa], personas_por_unidad)
batches (tandas)  (id, ticket_type_id, nombre, precio, cupo, vendidos, abre_en, cierra_en, orden)
promoters         (user_id, event_id, codigo, slug, comision_regla, cupo_lista)
coupons           (id, codigo, tipo, valor, usos_max, promoter_id?)
orders            (id, user_id, promoter_id?, coupon_id?, total, estado, mp_preference_id, mp_payment_id)
tickets           (id, order_id, owner_id, batch_id, token_secret, estado [valida/usada/anulada/transferida])
transfers         (ticket_id, from_user, to_user, fecha)
guest_list        (id, event_id, promoter_id, nombre, dni, tipo [free/desc], valido_hasta, checked_in_at)
checkins          (ticket_id | guest_id, gate, device_id, scanned_by, at, offline)
cash_sales        (id, promoter_id, order_id, monto, conciliado, conciliado_por)
payouts           (promoter_id, monto, periodo, pagado_at)
audit_log         (actor_id, accion, entidad, datos, at)
```

**Reglas clave:**
- Reservar un cupo es **atómico**: una función SQL con bloqueo de fila (`SELECT … FOR UPDATE`) evita sobrevender.
- La orden queda `pendiente` y reserva el cupo por 15 min. Si el pago no se aprueba, el cupo se libera.
- **Las entradas se emiten solo desde el webhook de MP**, después de consultar el pago a la API. Nunca desde la redirección del navegador.
- El webhook es **idempotente**: si llega dos veces, no se emiten entradas duplicadas.

---

## 6. Plan de trabajo (5 semanas)

| Semana | Fechas | Entregable |
|---|---|---|
| **1** | 13–19 oct | Setup (Astro, Supabase, Vercel, dominio). Esquema de BD + RLS. **Landing de promo online** para empezar a difundir. Registro/login |
| **2** | 20–26 oct | Tandas y tipos. **Checkout con Mercado Pago** + webhook. Emisión de entradas + QR. Mail con la entrada. "Mis entradas". **Abre la Preventa 1** |
| **3** | 27 oct–2 nov | **Links y códigos de públicas**, atribución, dashboard de públicas, ranking, comisiones. Jerarquía de jefes. Cupones |
| **4** | 3–9 nov | Panel del productor (dashboard en vivo, compradores, reembolsos, exportes, blacklist, auditoría). Listas free. Transferencias. Venta cash registrada |
| **5** | 10–16 nov | **App de puerta** (escaneo, offline, aforo, búsqueda por DNI). QR rotativo. Prueba de carga. **Simulacro de puerta** con el equipo |
| **Fiesta** | 17–20 nov | Congelar código (solo arreglos). Mails recordatorio. Descarga offline en los celulares de puerta. Soporte en vivo la noche del evento |

**Prioridad si el tiempo aprieta** (en este orden): venta + QR + mail → links de públicas → puerta → panel admin → listas → transferencias → venta cash → combos.

---

## 7. Riesgos y cómo los cubrimos

| Riesgo | Mitigación |
|---|---|
| No llegamos con todo para el 20/11 | Entregas semanales en producción. La venta funciona desde la semana 2 |
| Falla de MP o del sitio en un pico | Reserva de cupo con TTL, reintentos de webhook, monitoreo con Sentry. **Plan B: tener una cuenta en Passline/Venti armada** para activar si algo grave falla |
| Sin señal en la puerta | Modo offline del scanner + lista impresa por DNI como último respaldo |
| Reventa / capturas de QR | Entradas nominales con DNI, QR rotativo el día del evento, transferencia solo desde la cuenta |
| Públicas que no rinden el efectivo | Venta cash registrada con deuda de caja y conciliación |
| Menores de edad | Validación de edad al registrarse + control de DNI en puerta (el sistema muestra el DNI de la entrada) |
| Fraude / contracargos | Entradas solo desde webhook verificado, blacklist, auditoría |
| Mails a spam | Dominio propio con SPF, DKIM y DMARC configurados desde la semana 1 |

---

## 8. Legal / administrativo (a validar con contador/abogado)
- **Facturación**: definir si MP factura o si emitimos comprobante vía ARCA (ex AFIP). Se puede automatizar en fase 2.
- **Defensa del consumidor**: términos y condiciones claros (política de reembolso, derecho de admisión, edad). Revisar si aplica el "botón de arrepentimiento".
- **Datos personales** (Ley 25.326): política de privacidad, consentimiento para mails de marketing.
- Habilitación y aforo del venue (lo maneja Sach / la producción).

---

## 9. Lo que necesito que me definas para arrancar

1. **Aforo** de Sach y cuántas entradas queremos vender.
2. **Tandas y precios**: cuántas, cupos y precios. ¿Hay VIP y mesas?
3. **Públicas**: cuántas son, si hay jefes de públicas y **cómo se comisiona** (% o fijo, escalas).
4. ¿Las públicas **venden en efectivo**? ¿Hay **lista free** o con descuento hasta cierta hora?
5. ¿Queremos **vender combos/consumiciones** anticipados?
6. **Dominio** (¿`malacostumbre.com.ar`?) y quién tiene acceso al DNS.
7. **Cuenta de Mercado Pago** del productor (necesito credenciales de prueba primero y después las de producción).
8. Contenido: logo, flyers, line-up, textos, fotos/videos de ediciones anteriores.
9. ¿Hay **reingreso** permitido? ¿Política de **reembolsos**?

---

### Fuentes
- [Passline: plataforma de autogestión de eventos (InfoNegocios)](https://infonegocios.com.py/amp/y-ademas/passline-la-plataforma-de-autogestion-de-eventos-busca-expandirse-a-nuevos-rubros)
- [Fever — ticketing para conciertos y festivales](https://business.feverup.com/industries/concerts-festivals-ticketing-software/)
- [Xceed Pro (App Store)](https://apps.apple.com/bb/app/xceed-pro/id6736614975)
- [Alternativas a DICE para promotores (Sway, fuente comercial)](https://www.sway.events/blog/best-dice-alternatives-promoters)
- [Mercado Pago — Notificaciones de Checkout Pro (AR)](https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/payment-notifications)
- [Mercado Pago — Validación de firma de webhooks](https://www.mercadopago.com.mx/developers/es/docs/checkout-pro/payment-notifications)
