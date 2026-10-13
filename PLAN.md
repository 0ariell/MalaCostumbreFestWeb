# MalaCostumbreFest — Plan del sistema (v2)

> Fiesta: **20 de noviembre de 2026** en Sach · **~400 personas**
> Plan actualizado el 13/10/2026. Quedan **~5 semanas**.
> Principio rector: **todo configurable desde el panel** (precios, tandas, comisiones, combos, cupos). Nada hardcodeado, así cambiar una regla no requiere tocar código y el sistema sirve para las próximas ediciones.

---

## 0. Decisiones tomadas

| Tema | Decisión |
|---|---|
| Escala | ~400 asistentes. Un evento por ahora, pero el sistema es **multi‑evento** desde el día 1 |
| Tandas | 3 tandas (ej.: Preventa 1 → Preventa 2 → General), más venta en puerta |
| Tipos de entrada | General, VIP, Mesas (y lo que se agregue desde el panel) |
| Roles activos | Owner, Organizador de públicas, Pública, Barra, Puerta (+ cliente) |
| Comisiones | **Motor genérico configurable**. El esquema se define después |
| Efectivo | **Sí**, las públicas venden en efectivo y queda registrado con control de caja |
| Frees | **Sí**, con cupo por pública |
| Consumiciones | **Sí**. Entradas con **crédito de barra incluido** (ej.: entrada $10.000 = $10.000 en consumición) y combos prepagos |
| Pagos | Mercado Pago en **modo prueba** (sandbox) hasta tener credenciales |
| Dominio | Provisorio: `malacostumbre.vercel.app`. Se cambia por variable de entorno cuando esté el definitivo |
| Contenido | Logo, flyers, etc. en el próximo mensaje |

---

## 1. Qué aprendimos de las ticketeras grandes

**Las comisiones no son públicas y se negocian por evento**, así que comparamos funcionalidades.

| Plataforma | Dónde | En qué es fuerte | Qué tomamos |
|---|---|---|---|
| **Passline** | AR + LatAm | Autogestión, cortesías, **preventa de consumiciones**, reportes en vivo | Crédito de barra con la entrada, cortesías, panel en vivo |
| **Venti** | AR | Fiestas electrónicas, QR en app, públicas con link | Link y código por pública, entradas en la cuenta |
| **Ticketek / Allaccess / Entradauno** | AR | Escala grande | Tandas con cupo y cierre automático |
| **DICE** (grupo Fever) | Europa | Entradas atadas a la cuenta, QR que aparece cerca del evento, waitlist con reventa a precio original | QR rotativo, transferencia controlada, lista de espera |
| **Fever** | Global | Preventas con reglas de acceso, QR verificado, analítica | Reglas por tanda, embudo de compra |
| **Xceed** | España | Guest lists, públicas, **mesas VIP** | Mesas con titular e invitados |
| **Shotgun** | Francia | Comunidad, seguir organizadores | "Seguir" la fiesta para próximas ediciones |

**Las 5 cosas que hacen a un sistema de primera** (y que construimos):
1. Entradas **nominales** con QR anti-captura.
2. **Atribución por pública**, con comisiones y caja de efectivo.
3. **Tablero en vivo**: ventas, plata, aforo, barra.
4. **Puerta offline** y rápida.
5. **Barra integrada**: el mismo QR sirve de entrada y de billetera de consumición.

---

## 2. Funcionalidades

### 2.1 Web pública (promo + venta)
- Landing: line-up, horarios, mapa, FAQ, edad 18+, política de ingreso, galería/video y contador regresivo.
- **3 tandas** por tipo de entrada, cada una con cupo y fecha de cierre. Al agotarse o vencer pasa sola a la siguiente, y se muestra "Agotada", "Últimas X" o "Próxima tanda en…".
- Tipos: **General**, **VIP** y **Mesas** (ver 2.5). Cada uno puede incluir **crédito de barra** y/o **combos**.
- Checkout con **Mercado Pago** Checkout Pro.
- Links de pública: `/r/juani` o `?r=JUANI`. La atribución se guarda 30 días y gana el último link. El código también se puede cargar a mano en el checkout.
- Cupones (%, monto o 2x1) asignables a una pública.
- SEO + Open Graph para WhatsApp/IG, y Meta Pixel + analytics para medir campañas.
- **Lista de espera** cuando se agota: avisa por mail si se liberan lugares.

### 2.2 Cuenta del asistente
- Login con email+contraseña, **magic link** o Google.
- Perfil: nombre, apellido, **DNI**, fecha de nacimiento (valida 18+) y celular.
- **Mis entradas**: QR, estado y **saldo de consumición** restante.
- **QR rotativo** (cambia cada 30 s) el día del evento. El mail trae un QR estático de respaldo.
- **Transferencia** a otro usuario (mail/DNI), con fecha límite configurable. El saldo de barra viaja con la entrada.
- PWA instalable. Apple/Google Wallet en *fase 2*.

### 2.3 Públicas (RRPP)
- Su link, código y QR para compartir, más material de promo descargable.
- **Vender en efectivo**: carga nombre, DNI y mail del comprador → se emite la entrada al instante (llega por mail) → se le suma a su **deuda de caja**.
  - **Tope de deuda** configurable por pública: si lo supera, no puede vender más cash hasta rendir.
- **Frees**: cupo propio, con nombre + DNI. Configurable por tipo: *free hasta HH:MM*, *descuento*, *free con consumición*. El invitado recibe un link para ver su QR (o entra por DNI en puerta).
- Métricas en vivo: vendidas (online / cash), frees cargados vs. ingresados, comisión estimada, **ranking** y metas.
- **Tasa de ingreso**: cuánto de lo vendido realmente entró.

### 2.4 Organizador de públicas
- Da de alta y de baja a sus públicas por invitación.
- Asigna cupos de frees, topes de deuda y metas.
- Ve ventas, frees y caja de cada pública de su equipo.
- **Recibe rendiciones de efectivo**: marca "recibí $X de Juani", queda registrado y el owner lo concilia.
- Puede tener comisión sobre las ventas de su equipo (override).

### 2.5 Mesas / VIP
- Mesa = producto con **capacidad** (ej. 8 personas), precio y **consumición mínima / crédito incluido**.
- Mapa simple de mesas del venue (opcional): disponible / reservada / ocupada.
- El **titular** compra la mesa y reparte los lugares cargando invitados (nombre + DNI/mail), y cada invitado recibe su QR.
- El crédito de la mesa queda en una **billetera compartida de la mesa**, que se usa desde la barra escaneando el QR del titular o de cualquier invitado.
- Seña / pago total configurable.

### 2.6 Barra / consumiciones
- **Billetera por entrada**: cada entrada puede traer crédito (ej. $10.000), y una mesa trae billetera compartida.
- **Combos prepagos** (ej. "2 fernets") vendidos con la entrada o sueltos. Se canjean en la barra.
- **App de barra** (PWA, rol `barra`):
  - Escanea el QR → muestra nombre, saldo y combos disponibles.
  - Elige productos de la carta → descuenta del saldo. Si no alcanza, cobra la diferencia (efectivo o QR de MP) y queda registrado.
  - Canje de combos con un toque.
- **Carta configurable** desde el panel: productos, precios y categorías.
- Reportes: crédito vendido vs. consumido, **crédito no usado** (es ganancia, conviene saberlo), top productos y ventas por barra/hora.
- **Fuera del MVP**: control de stock y pulseras cashless.

### 2.7 Puerta (control de acceso)
- PWA de escaneo: pantalla grande **verde/rojo** con nombre, DNI, tipo, pública y alertas (blacklist, free vencido por horario).
- **Offline**: antes de abrir descarga la lista de válidos (hashes), escanea sin señal y sincroniza después. Ante doble uso gana el primer escaneo.
- Búsqueda por DNI/nombre y check-in de frees.
- **Venta en puerta**: QR de MP o efectivo, emisión en el acto.
- **Aforo en vivo** (con egresos si hay reingreso).

### 2.8 Panel del Owner
- **Tablero en vivo**: entradas por tipo, tanda y pública; recaudación online / cash / barra; neto estimado (descontando MP y comisiones); proyección; ingresos por hora; aforo.
- **Configuración de todo**: evento, tipos, tandas, precios, crédito incluido, combos, carta de barra, cupos, reglas de comisión, cupones, horarios de free y tope de deuda.
- Usuarios y roles: invitación por mail, alta y baja.
- **Caja**: deudas por pública → rendiciones al organizador → conciliación del owner. Cierre de caja por barra.
- **Liquidación de comisiones**: cálculo automático según reglas, ajuste manual, marcar pagado, export a CSV/Excel.
- Compradores: búsqueda, reenviar, transferir, **reembolsar** (API de MP) y anular.
- **Blacklist** por DNI, mails masivos y **log de auditoría** completo.

---

## 3. Roles y permisos

| Rol | Puede | Activo |
|---|---|---|
| `owner` | Todo. Finanzas, configuración, roles, reembolsos | ✅ |
| `organizador_rrpp` | Gestionar su equipo, cupos, topes, recibir rendiciones, ver métricas de su equipo | ✅ |
| `rrpp` | Su link/código, vender cash, cargar frees, ver sus métricas y comisión | ✅ |
| `barra` | Escanear, cobrar y canjear consumiciones, ver su caja de barra | ✅ |
| `puerta` | Escanear, buscar por DNI, check-in de frees, vender en puerta (sin ver totales) | ✅ |
| `cliente` | Comprar, ver, transferir, consultar saldo | ✅ |
| `admin`, `finanzas`, `soporte` | Subconjuntos del owner, para delegar | Previsto, sin activar |

Los permisos son **por evento** y se aplican en la base de datos (**RLS de Postgres**), no solo en la interfaz.

---

## 4. Motor de comisiones (genérico)

Cada regla define:

```
alcance:     evento | tipo de entrada | tanda | pública específica
beneficiario: rrpp | organizador_rrpp (override sobre su equipo)
cálculo:     porcentaje | monto fijo por entrada
escalones:   [{desde: 0, valor: 5%}, {desde: 30, valor: 8%}, {desde: 60, valor: 10%}]
aplica a:    online | cash | ambas
cuenta si:   vendida | vendida e INGRESADA (opcional)
```

- Prioridad: la regla más específica gana (pública > tanda > tipo > evento).
- Los frees no comisionan, salvo que se configure lo contrario.
- La comisión se **calcula al vuelo** a partir de las ventas, así que cambiar la regla recalcula todo hasta que se liquida. Al liquidar, se congela.

---

## 5. Stack técnico

Para 400 personas el reto no es la escala, sino **velocidad de desarrollo, confiabilidad y control**.

| Capa | Elección | Por qué |
|---|---|---|
| Frontend | **Astro 5** (SSR) + islas **React** | Landing rapidísima. React solo en paneles, scanner y barra |
| UI | **Tailwind CSS** + **shadcn/ui** | Rápido y consistente |
| Backend | **Endpoints API de Astro** + **Supabase** | Un solo repo y un solo deploy. Supabase trae Postgres, Auth, RLS, Realtime y Storage |
| Validación | **Zod** | Mismos esquemas en frontend y API |
| DB | Postgres (Supabase) + migraciones SQL versionadas + tipos TS generados | Transacciones para cupos y saldos |
| Auth | Supabase Auth | Email/clave, magic link, Google |
| Tiempo real | Supabase Realtime | Tablero, aforo, ranking |
| Pagos | **Mercado Pago Checkout Pro** + webhooks con firma `x-signature` | Estándar AR, con reembolsos por API |
| Mails | **Resend** + **React Email** | Entrada con QR, transferencias, recordatorios |
| QR | Token firmado HMAC + TOTP rotativo, escaneo con `@zxing/browser` | Propio y funciona offline |
| Offline | Service Worker + IndexedDB (scanner y barra) | Puerta y barra sin señal |
| Hosting | **Vercel** | Deploy por push, previews por rama |
| Calidad | **Vitest** (lógica), **Playwright** (flujo de compra end-to-end en sandbox) | No romper la venta |
| Monitoreo | **Sentry** + Vercel Analytics / PostHog | Errores y embudo de compra |

**Costos estimados de infraestructura** (verificar al contratar): Supabase **Pro** (~US$25/mes, porque el gratuito se pausa por inactividad y no queremos eso en la fiesta), Vercel **Pro** (~US$20/mes, porque el plan Hobby no permite uso comercial), Resend gratis hasta cierto volumen de mails. El costo grande es **la comisión de Mercado Pago**, que depende del plazo de acreditación elegido.

---

## 6. Modelo de datos

```
events            id, nombre, fecha, venue, aforo, estado, config(jsonb)
profiles          id(=auth), nombre, apellido, dni, nacimiento, celular
event_roles       user_id, event_id, rol, organizador_id (si es rrpp), activo
blacklist         dni, motivo, creado_por

ticket_types      id, event_id, nombre, kind[general|vip|mesa], capacidad_por_unidad,
                  credito_incluido, combos_incluidos(jsonb)
batches           id, ticket_type_id, nombre, orden, precio, cupo, vendidos, abre_en, cierra_en
tables_layout     id, event_id, ticket_type_id, numero, zona, estado         (mesas físicas)

promoters         user_id, event_id, codigo, slug, cupo_frees, tope_deuda_cash
commission_rules  id, event_id, alcance(jsonb), beneficiario, calculo, escalones(jsonb), aplica_a, condicion
coupons           id, event_id, codigo, tipo, valor, usos_max, usados, promoter_id?

orders            id, event_id, buyer_id, promoter_id?, coupon_id?, canal[online|cash|puerta],
                  total, estado[pendiente|pagada|expirada|reembolsada|anulada],
                  mp_preference_id, mp_payment_id, reservado_hasta, creado_por
order_items       order_id, batch_id, cantidad, precio_unit
tickets           id, order_id, owner_id, batch_id, table_id?, token_secret,
                  estado[valida|usada|anulada|transferida]
transfers         ticket_id, from_user, to_user, at
guest_list        id, event_id, promoter_id, nombre, dni, email?, tipo, valido_hasta, checked_in_at

wallets           id, ticket_id? | table_id?, saldo                          (billetera de barra)
wallet_txns       wallet_id, monto(+/-), motivo[credito_inicial|consumo|ajuste], bar_sale_id?
products          id, event_id, nombre, categoria, precio, activo           (carta)
combos            id, event_id, nombre, items(jsonb), precio
ticket_combos     ticket_id, combo_id, canjeado_at, canjeado_por
bar_sales         id, event_id, barra_user, wallet_id?, total, pagado_wallet, pagado_cash, pagado_mp
bar_sale_items    bar_sale_id, product_id, cantidad, precio_unit

checkins          ticket_id | guest_id, tipo[in|out], gate, device_id, scanned_by, at, offline
cash_ledger       id, event_id, user_id, tipo[venta|rendicion|ajuste], monto, ref, confirmado_por
payouts           promoter_id, event_id, monto, detalle(jsonb), pagado_at
audit_log         actor_id, event_id, accion, entidad, entidad_id, datos(jsonb), at
```

**Reglas de integridad:**
- Reserva de cupo y descuento de saldo **atómicos** (función SQL con `FOR UPDATE`). Imposible sobrevender o dejar saldo negativo.
- Orden online `pendiente` con reserva de 15 min. Si no se paga, expira y libera el cupo.
- **Entradas online solo desde el webhook de MP**, consultando el pago a la API. Webhook **idempotente**.
- Toda venta cash o de barra genera un movimiento en `cash_ledger`, para que la plata sea trazable de punta a punta.
- `audit_log` por trigger en tablas sensibles (precios, roles, anulaciones, reembolsos, ajustes de saldo).

---

## 7. Entornos y configuración

| Entorno | Dominio | Mercado Pago | Uso |
|---|---|---|---|
| Local | `localhost` | Sandbox | Desarrollo |
| Preview | `*.vercel.app` por rama | Sandbox | Revisar cambios antes de publicar |
| Producción | `malacostumbre.vercel.app` → dominio final | Sandbox → **Producción** cuando estén las credenciales | La web real |

Variables de entorno (`.env.example` en el repo):
`PUBLIC_SITE_URL`, `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `MP_ACCESS_TOKEN`, `MP_PUBLIC_KEY`, `MP_WEBHOOK_SECRET`, `RESEND_API_KEY`, `MAIL_FROM`, `QR_SIGNING_SECRET`, `SENTRY_DSN`.

Pasar a producción = cambiar variables, **sin tocar código**. Hay un checklist de go-live en el §10.

---

## 8. Estructura del repo

```
/src
  /pages            landing, /r/[slug], /checkout, /mis-entradas, /login
    /panel          owner (tablero, config, caja, liquidaciones, compradores)
    /rrpp           pública y organizador
    /puerta         scanner
    /barra          app de barra
    /api            mp/webhook, checkout, cash-sale, scan, bar, ...
  /components       UI (shadcn) + islas React
  /lib              supabase, mp, mail, qr, commissions, money
  /emails           templates React Email
/supabase
  /migrations       SQL versionado (tablas, RLS, funciones)
  seed.sql          evento de prueba, tandas, carta, usuarios por rol
/tests              vitest + playwright
PLAN.md
```

---

## 9. Plan de trabajo

| Semana | Fechas | Entregable | Hecho cuando… |
|---|---|---|---|
| **1** | 13–19 oct | Setup Astro + Supabase + Vercel. Esquema + RLS + seed. **Landing de promo online** con contenido real. Login y perfil | La landing está publicada y se puede crear cuenta |
| **2** | 20–26 oct | Tipos, tandas, checkout MP (sandbox), webhook, emisión, QR, mail, "Mis entradas", links de pública | Una compra de prueba llega por mail con QR y queda atribuida a la pública. **Lista para abrir Preventa 1** |
| **3** | 27 oct–2 nov | Panel RRPP y organizador: venta cash, tope de deuda, frees, ranking, rendiciones. Motor de comisiones. Cupones | Una pública vende cash y carga frees, y el organizador ve y recibe la plata |
| **4** | 3–9 nov | Panel owner: tablero en vivo, configuración, caja, liquidaciones, compradores, reembolsos, blacklist, auditoría. Mesas. Transferencias | El owner puede operar todo sin tocar la base de datos |
| **5** | 10–16 nov | **Puerta** (offline, aforo, DNI) y **barra** (billetera, carta, combos). QR rotativo. Tests E2E. **Simulacro** con el equipo y celulares reales | Simulacro de 50 ingresos y 50 consumos sin errores, con y sin señal |
| **Evento** | 17–20 nov | Code freeze, recordatorios, precarga offline, guardia técnica la noche del evento | — |

**Si el tiempo aprieta**, se mantiene este orden de prioridad: venta+QR+mail → links de pública → cash+frees → puerta → billetera de barra → panel completo → mesas con mapa → transferencias → waitlist.

---

## 10. Checklists

**Go‑live (antes de abrir Preventa 1):**
- [ ] Credenciales MP de producción y webhook apuntando al dominio final
- [ ] Dominio final + SPF/DKIM/DMARC para Resend
- [ ] Compra real de $ mínimo + reembolso, de punta a punta
- [ ] Términos, privacidad y política de reembolsos publicados
- [ ] Sentry recibiendo errores
- [ ] Backups de Supabase activos

**Noche del evento:**
- [ ] Celulares de puerta y barra cargados, con la PWA instalada y la lista offline descargada
- [ ] Usuarios de puerta/barra creados y probados
- [ ] Batería externa, lista impresa por DNI de respaldo
- [ ] Owner con el tablero abierto y responsable técnico de guardia
- [ ] Cierre: rendición de cajas de públicas y barras desde el panel

---

## 11. Riesgos

| Riesgo | Mitigación |
|---|---|
| No llegar a todo | Entregas semanales en producción. La venta sale en la semana 2. Prioridades definidas |
| Falla de MP / sitio | Reservas con TTL, webhook idempotente, Sentry. **Plan B: cuenta en Passline/Venti lista** |
| Sin señal en puerta o barra | Modo offline + lista impresa |
| Reventa / captura de QR | Nominal + QR rotativo + transferencia controlada |
| Efectivo que no se rinde | Tope de deuda por pública + `cash_ledger` + conciliación en 2 pasos |
| Saldo de barra duplicado | Descuento atómico en servidor. En barra offline, solo combos prepagos (saldo requiere señal) |
| Menores | Validación 18+ y DNI visible en puerta |
| Mails en spam | Dominio con SPF/DKIM/DMARC desde temprano |

---

## 12. Legal / administrativo (validar con contador/abogado)
- Facturación (MP vs. ARCA). Se puede automatizar en fase 2.
- Términos y condiciones: reembolsos, derecho de admisión, edad, **crédito de barra no reembolsable / vence al cierre del evento**.
- Ley 25.326 (datos personales): privacidad + opt-in de marketing.
- Habilitación y aforo del venue (producción / Sach).

---

## 13. Pendientes de definir (no bloquean el arranque)
- Precios y cupos exactos de cada tanda y tipo (arrancamos con valores de ejemplo).
- Esquema de comisiones (el motor ya los soporta).
- Cantidad y capacidad de mesas, consumición mínima.
- Carta de barra y combos.
- ¿Reingreso permitido? ¿Hasta qué hora valen los frees?
- Dominio final y credenciales de MP de producción.

---

### Fuentes
- [Passline (InfoNegocios)](https://infonegocios.com.py/amp/y-ademas/passline-la-plataforma-de-autogestion-de-eventos-busca-expandirse-a-nuevos-rubros)
- [Fever — ticketing para festivales](https://business.feverup.com/industries/concerts-festivals-ticketing-software/)
- [Xceed Pro (App Store)](https://apps.apple.com/bb/app/xceed-pro/id6736614975)
- [Alternativas a DICE (Sway, fuente comercial)](https://www.sway.events/blog/best-dice-alternatives-promoters)
- [Mercado Pago — Notificaciones Checkout Pro (AR)](https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/payment-notifications)
- [Mercado Pago — Validación de firma de webhooks](https://www.mercadopago.com.mx/developers/es/docs/checkout-pro/payment-notifications)
