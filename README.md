# Mala Costumbre · web, entradas y panel

Ticketera propia de **Mala Costumbre by TTF**: una marca que hace varias fiestas al año, cada una en una fecha y un lugar.
La web donde la gente compra, las entradas con QR en su cuenta, el panel para dueños, organizadores, públicas e
invitados, y las apps de puerta, escáner y barra para la noche.

Publicada en **https://malacostumbrefest.com.ar** (Cloudflare Workers + archivos estáticos). La base y la lógica viven en
Supabase (Postgres con RLS, funciones y Edge Functions); los pagos, en Mercado Pago; los mails, en Resend.

## Por dónde empezar

| Si vas a… | Leé |
|---|---|
| Trabajar en el proyecto (persona o IA) | [AGENTS.md](AGENTS.md): reglas que no se rompen y cómo se trabaja |
| Saber en qué estamos | [docs/ai/ESTADO.md](docs/ai/ESTADO.md) |
| Entender qué es el producto | [PRODUCT.md](PRODUCT.md) y [docs/glosario.md](docs/glosario.md) |
| Tocar una pantalla | [DESIGN.md](DESIGN.md) |
| Ver la hoja de ruta | [docs/plan-escalado.md](docs/plan-escalado.md) |
| Encontrar cualquier otro documento | [docs/README.md](docs/README.md) |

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
| `npm run e2e` | Pruebas de pantallas con Playwright contra una base simulada (`e2e/mock.ts`); antes, `npm run build` |
| `npm run test:db` | Migraciones, permisos (RLS) y funciones en un Postgres local descartable (requiere Postgres 15+) |
| `npm run check:docs` | Controla las guías: links rotos, largos máximos y menciones vencidas |
| `npm run listo` | Todos los controles en cadena antes de unir un cambio (frena en el primero que falla) |
| `npm run revisar` | Revisión en paralelo con tres ayudantes de Claude (seguridad, lógica, pruebas) |
| `npm run eval:guias` | Prueba las guías con un ayudante nuevo (verde = 12/12) |

Capturas de todas las pantallas: `TOUR=1 OUT=carpeta npx playwright test e2e/tour`.

## Estructura

```
src/pages/          rutas: /, /fecha/:dia, /checkout, /mi-cuenta, /r/:codigo, /beneficio, /panel/*, /staff/*
src/components/     web/ (lo que ve la gente) · panel/ · staff/ (puerta, escáner, barra) · ui/ (piezas comunes)
src/lib/domain/     reglas puras con pruebas: tandas, permisos, QR, reportes, estados
src/lib/data/       conexión con Supabase: sesión, lecturas con caché (store.ts) y acciones
src/lib/door/       puerta y barra sin señal (lista bajada al celular y cola que se sube sola)
worker/             Worker de Cloudflare: vista previa al compartir la portada
supabase/           migrations/ (historia de la base), tests/ (pruebas SQL), functions/ (Edge Functions)
e2e/                pruebas de pantallas y recorrido de capturas
docs/               guías vigentes, operación, decisiones del dueño e histórico (ver docs/README.md)
```
