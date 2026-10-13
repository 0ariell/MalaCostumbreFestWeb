# Mala Costumbre · web, entradas y panel

Sistema completo de la fiesta **Mala Costumbre by TTF** (20/11/2026, Sucht): web de promoción y venta, entradas con QR en la cuenta del comprador, panel para públicas, organizadores y owners, y apps de puerta y barra para la noche.

Estado: **prototipo completo con datos de ejemplo**. Ver el plan en [`PLAN.md`](PLAN.md).

## Correrlo

Requiere Node 20+.

```bash
npm install
npm run dev        # http://localhost:4321
```

Abrí **`/demo`** para una guía paso a paso, o usá el botón **Demo** (abajo a la derecha) para cambiar de usuario. Los datos viven en tu navegador; "Reiniciar datos de ejemplo" los vuelve al inicio.

| Cuenta de prueba | Qué ve |
|---|---|
| Owner | `/panel`: todo |
| Organizador (Tomás Rivero) | `/panel`: su equipo, caja |
| Pública (Juani Cabrera) | `/panel`: su link, ventas, efectivo, lista |
| Puerta | `/staff/puerta` |
| Barra | `/staff/barra` |
| Cliente (Martina López) | `/mi-cuenta` |

Para probar la puerta con la cámara: abrí `/mi-cuenta` como Martina en un celular y `/staff/puerta` en otro. Los datos de ejemplo son los mismos en cualquier navegador, así que el QR de Martina se valida.

## Publicarlo gratis (Cloudflare Pages)

1. Crear una cuenta gratis en [Cloudflare](https://dash.cloudflare.com/sign-up).
2. **Workers & Pages → Create → Pages → Connect to Git** y elegir este repositorio.
3. Configuración: *Framework preset* **Astro**, *Build command* `npm run build`, *Build output* `dist`, variable `NODE_VERSION` = `22`.
4. **Save and Deploy.** Queda en `https://<nombre>.pages.dev` y se vuelve a publicar solo con cada cambio. Cada rama tiene su propio link de prueba.

## Scripts

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Chequeo de tipos + build estático en `dist/` |
| `npm test` | Pruebas de reglas de negocio (Vitest) |
| `npm run test:db` | Aplica la migración en un Postgres local y prueba permisos (RLS) y funciones |

## Estructura

```
src/lib/domain/     reglas de negocio puras (tandas, comisiones, caja, QR, puerta, barra, permisos)
src/lib/data/       contrato de datos (api.ts) + implementación mock + adaptador Supabase
src/components/     ui/ (design system) · web/ · panel/ · staff/
src/pages/          rutas: /, /checkout, /mi-cuenta, /panel/*, /staff/*, /r/:slug, /demo
supabase/           migraciones (esquema + RLS + RPC) y sus pruebas
docs/               planes: producto, diseño, arquitectura, sistema, seguridad, organización, roadmap
```

Detalle en [docs/03-arquitectura.md](docs/03-arquitectura.md).

## Qué está simulado en el prototipo

Mercado Pago (pantalla de pago simulada), mails, login con Google y magic link. Todo lo demás (cupos, tandas, comisiones, caja, QR rotativo, transferencias, puerta, barra, permisos, auditoría) funciona con las mismas reglas que va a tener el sistema real.
