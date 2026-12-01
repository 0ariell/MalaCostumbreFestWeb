> **Histórico.** Este documento es de una etapa anterior y no describe el sistema actual. Lo vigente está en [docs/README.md](../README.md).

# 3 · Plan de arquitectura y estructura

## 3.1 Idea central

**Sitio estático + lógica en la base de datos.** Para 400 personas el desafío no es la escala, sino llegar a tiempo, con control y a costo cero.

```mermaid
flowchart TB
  subgraph Navegador
    W[Web pública · Astro estático]
    P[Panel · islas React]
    N[Puerta / Barra · PWA]
  end
  subgraph Cloudflare["Cloudflare Pages (gratis)"]
    S[HTML/CSS/JS estáticos + _headers + _redirects]
  end
  subgraph Supabase["Supabase (gratis)"]
    A[Auth]
    DB[(Postgres + RLS)]
    RPC[Funciones RPC transaccionales]
    RT[Realtime]
    EF[Edge Functions · secretos]
    CRON[pg_cron]
  end
  MP[Mercado Pago]
  MAIL[Gmail SMTP / Brevo]

  W & P & N -->|descargan| S
  W & P & N -->|login| A
  P & N -->|leen según RLS| DB
  P & N -->|escriben solo vía| RPC
  P -->|en vivo| RT
  W -->|crear pago| EF
  EF -->|preferencia| MP
  MP -->|webhook firmado| EF
  EF -->|confirm_payment| RPC
  EF --> MAIL
  CRON -->|expirar reservas| RPC
```

- **La web se genera como archivos estáticos** (`output: 'static'`). Servir estáticos en Cloudflare es gratis e ilimitado, así que la landing aguanta cualquier pico sin costo.
- **Los paneles son islas React** que hablan directo con Supabase. La seguridad la pone Postgres con **RLS**, no un servidor intermedio.
- **Toda escritura de negocio es una RPC** de Postgres (`security definer`): reservar cupo, venta en efectivo, ingreso, cobro en barra. Son atómicas, validan permisos y no consumen cómputo de servidor.
- **Lo que necesita secretos** (Mercado Pago, mails, firma del QR) corre en **Edge Functions**.

## 3.2 Capas del código

```
UI (Astro + React)  →  src/lib/data (api + useDB)  →  src/lib/domain (reglas puras)
                              │
                 mock/ (prototipo, localStorage)   |   supabase/ (producción)
```

| Capa | Carpeta | Regla |
|---|---|---|
| **Dominio** | `src/lib/domain/` | Funciones puras, sin React ni red: tandas, comisiones, caja, QR, puerta, barra, permisos, reportes. Con tests (`domain.test.ts`). |
| **Datos** | `src/lib/data/` | `api.ts` define el **contrato** (cada método indica qué RPC lo implementa). `mock/` lo implementa en el navegador; `supabase/` lo implementará contra el backend. `PUBLIC_DATA_SOURCE` elige cuál. |
| **UI** | `src/components/`, `src/pages/` | Solo usa `api` (escrituras) y `useDB`/`useSession` (lecturas). Nunca toca `localStorage` ni Supabase directo. |

Pasar del prototipo al sistema real = implementar `src/lib/data/supabase/commands.ts` y los hooks de lectura. **Los componentes no cambian.**

## 3.3 Estructura del repo

```
src/
  pages/            index, checkout, login, registro, mi-cuenta, demo, terminos, privacidad, 404
    r/[slug]        links de públicas
    panel/[...section]   todas las secciones del panel (una isla, navegación por permisos)
    staff/          puerta, barra
  layouts/          BaseLayout (head, fuentes, OG), WebLayout (header/footer)
  components/
    ui/             design system (Button, Card, Badge, Stat, Modal, QR, gráfico…)
    web/            landing, selector de entradas, checkout, auth, mi cuenta
    panel/          PanelApp (shell + guardia), nav.ts, sections/*
    staff/          DoorApp, BarApp, Scanner (cámara), StaffShell
  lib/
    domain/         reglas de negocio + tests
    data/           contrato, mock, adaptador supabase, carrito/atribución
  config/event.ts   contenido editorial (FAQ, line-up, textos)
  styles/global.css tokens de marca
supabase/
  migrations/       esquema, RLS, RPC (0001_init.sql)
  tests/            pruebas de RLS y RPC contra un Postgres real
scripts/test-db.sh  corre esas pruebas
public/             brand/, _headers (seguridad), _redirects, manifest, robots
docs/               estos planes
```

## 3.4 Flujo de compra online

```mermaid
sequenceDiagram
  actor C as Comprador
  participant W as Web (checkout)
  participant DB as Postgres
  participant EF as Edge Function
  participant MP as Mercado Pago
  C->>W: Elige entradas y datos
  W->>DB: rpc create_order (reserva cupo 15 min, FOR UPDATE)
  W->>EF: mp-create-preference(order_id)
  EF->>MP: Crear preferencia (external_reference = order_id)
  EF-->>W: init_point
  W->>MP: Redirige al checkout de MP
  C->>MP: Paga
  MP->>EF: Webhook (x-signature)
  EF->>EF: Valida firma y consulta el pago a la API de MP
  EF->>DB: rpc confirm_payment (idempotente por mp_payment_id)
  DB-->>DB: Emite entradas, billeteras y secretos de QR
  EF->>C: Mail con la entrada (cola con reintentos)
  MP-->>W: Vuelve a /checkout?estado=ok
  W->>DB: Lee "Mis entradas" (RLS: solo las suyas)
```

La entrada **nunca** se emite por la redirección del navegador: solo por el webhook verificado. Si el comprador cierra la pestaña, igual le llega.

## 3.5 Infraestructura 100% gratis

| Pieza | Servicio (plan gratis) | Límite relevante* | Para 400 personas |
|---|---|---|---|
| Hosting | Cloudflare Pages | Estáticos ilimitados; sin prohibición de uso comercial | Sobra |
| DB + Auth + Realtime | Supabase Free | 500 MB, 50.000 MAU, 200 conexiones realtime, pausa tras 7 días sin uso | Sobra (realtime solo staff) |
| Funciones con secretos | Supabase Edge Functions | 500.000 invocaciones/mes | Sobra |
| Tareas programadas | `pg_cron` + GitHub Actions | — | — |
| Mails | Gmail dedicado (~500/día) + Brevo (300/día) | ~800/día | Sobra; la entrada igual está en la web |
| Errores / analytics | Sentry Developer, Cloudflare Web Analytics, PostHog | — | — |
| Backups | GitHub Actions `pg_dump` → Cloudflare R2 (10 GB) cifrado | — | — |
| Pagos | Mercado Pago | Sin costo fijo, solo comisión por venta | — |

\*Fuentes de 2026; se verifican al crear cada cuenta. **Vercel quedó descartado**: su plan gratis prohíbe uso comercial.

Trampas del plan gratis y cómo se cubren: Supabase se pausa tras 7 días sin uso → GitHub Action diaria de keep-alive. Supabase Free no tiene backups descargables → `pg_dump` nocturno propio, con restauración probada. El SMTP incluido en Supabase manda muy pocos mails → SMTP propio. El cambio anunciado por Supabase para la Data API de proyectos free (30/10/2026) se revisa en el setup.

Lo único que conviene pagar (opcional): un **dominio `.com.ar`** (NIC Argentina, barato por año) para confianza, links lindos y mails que no caigan en spam.

## 3.6 Entornos

| Entorno | URL | Datos | Mercado Pago |
|---|---|---|---|
| Prototipo | cualquiera | `mock` en el navegador | Simulado |
| Local | `localhost:4321` | Supabase CLI local | Sandbox |
| Preview | `<rama>.malacostumbre.pages.dev` | Proyecto Supabase *staging* | Sandbox |
| Producción | `malacostumbre.pages.dev` → dominio propio | Proyecto Supabase *prod* | Producción |

Variables en `.env.example`. Las que empiezan con `PUBLIC_` terminan en el navegador; **los secretos van solo en Supabase** (`supabase secrets set`).

## 3.7 Calidad

| Qué | Cómo | Estado |
|---|---|---|
| Tipos | `astro check` (TypeScript estricto) | En CI, 0 errores |
| Reglas de negocio | `npm test` (Vitest, 21 pruebas) | ✅ |
| Base de datos | `npm run test:db`: aplica la migración en Postgres y prueba RLS y RPC (8 escenarios) | ✅ |
| Flujos completos | Playwright: compra → mis entradas → pública vende → organizador recibe → owner concilia → puerta → barra | ✅ (manual; a CI en semana 2) |

## Fuentes

- [Supabase Free: límites 2026 (Automation Atlas)](https://automationatlas.io/answers/supabase-free-tier-limits-2026/) · [JetAdmin](https://www.jetadmin.io/blog/supabase-pricing-2026-guide-to-plans-limits-and-real-world-costs/)
- [Cloudflare Workers: límites](https://developers.cloudflare.com/workers/platform/limits) · [precios](https://developers.cloudflare.com/workers/platform/pricing/)
- [Vercel Hobby: uso no comercial](https://vercel.com/docs/limits/fair-use-guidelines)
- [Resend free tier 2026](https://automationatlas.io/answers/resend-free-tier-explained-2026/) · [Brevo free plan](https://www.sender.net/reviews/brevo/pricing/free-plan)
- [Mercado Pago: notificaciones de Checkout Pro](https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/payment-notifications) · [validación de firma](https://www.mercadopago.com.mx/developers/es/docs/checkout-pro/payment-notifications)
