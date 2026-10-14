# Mala Costumbre · web, entradas y panel

Ticketera propia de **Mala Costumbre by TTF** (viernes 20/11/2026, Sucht Castelar): la web donde la gente compra, las entradas con QR en su cuenta, el panel para dueños, organizadores y públicas, y las apps de puerta, escáner y barra para la noche.

Publicada en **https://malacostumbrefest.com.ar** (Cloudflare Workers). Cada cambio que entra a `main` se publica solo.

## Cómo funciona el negocio (plan 14)

- Las entradas se pagan por **Mercado Pago o transferencia**. El efectivo existe solo en la barra.
- Cada pública vende con **su link** (`/r/su-codigo`) y gana por **objetivos** (cantidad vendida) más un **% de mesas y vouchers**. El ranking y lo que gana cada una lo calcula la base (`promoter_board`).
- Los regalos (entradas, saldo, descuentos) salen por **Beneficios**: un link por persona.
- Un grupo entra con **un solo QR**; la puerta funciona también sin señal.

Detalle en [docs/14-plan-negocio.md](docs/14-plan-negocio.md).

## Correrlo

Requiere Node 20+.

```bash
npm install
npm run dev        # http://localhost:4321 (usa la base real de Supabase)
```

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Chequeo de tipos + build estático en `dist/` |
| `npm test` | Pruebas de reglas (Vitest) |
| `npm run e2e` | Pruebas de pantallas con Playwright contra una base simulada (`e2e/mock.ts`) |
| `npm run test:db` | Prueba migraciones, permisos (RLS) y funciones en un Postgres local |

Capturas de todas las pantallas: `TOUR=1 OUT=carpeta npx playwright test e2e/tour`.

## Estructura

```
src/pages/          rutas: /, /checkout, /mi-cuenta, /r/:codigo, /beneficio, /cornudos, /panel/*, /staff/*
src/components/     web/ (lo que ve la gente) · panel/ · staff/ (puerta, escáner, barra) · ui/ (piezas comunes)
src/lib/domain/     reglas puras: tandas, permisos, QR, reportes, puesta en marcha, historial
src/lib/data/       conexión con Supabase: lecturas con caché (store.ts) y acciones (supabase/commands.ts)
src/lib/door/       puerta y barra sin señal (lista bajada al celular y cola que se sube sola)
supabase/           migraciones, pruebas de la base y funciones (Mercado Pago, correo)
docs/               planes y decisiones (ver PLAN.md)
```

Antes de tocar una pantalla: [PRODUCT.md](PRODUCT.md) (qué necesita el negocio) y [DESIGN.md](DESIGN.md) (cómo se ve). Reglas de trabajo en [CLAUDE.md](CLAUDE.md).

## Correos

Las entradas tienen envío transaccional con QR fijo, reintentos y acceso sin cuenta para quien las recibe. La base y `enviar-mails` están desplegadas y el envío real está configurado y probado. El frontend se publica automáticamente al incorporar los cambios a `main`. La configuración de los correos de autenticación es independiente. Ver [docs/10-correo.md](docs/10-correo.md).

Los links preparados de públicas se arman en **Panel → Links de venta**. Ver [docs/11-links-de-venta.md](docs/11-links-de-venta.md).
