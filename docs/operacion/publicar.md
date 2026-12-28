# Cómo se publica

Regla de oro: **lo que está en producción está en `main`** ([AGENTS.md](../../AGENTS.md), regla 9). Nada se aplica ni se
publica desde una copia local que no llegue a `main`. Desde 72 h antes de una fiesta solo se publican arreglos urgentes.

## Las tres piezas
| Pieza | Dónde vive | Cómo se publica hoy | Cómo se comprueba |
|---|---|---|---|
| **Web** (páginas, panel, staff, Worker) | `src/`, `public/`, `worker/` | Cloudflare Workers Builds publica solo cada push a `main`; antes corre pruebas, guías y build (`wrangler.jsonc`): si algo falla, no publica | Panel de Cloudflare → Workers → `malacostumbrefestweb` → Deployments; la web muestra el cambio |
| **Base** (tablas, funciones, permisos, tareas) | `supabase/migrations/` | Se aplica cada migración nueva en Supabase (conector de Supabase o SQL Editor) con el mismo nombre de archivo | `select version, name from supabase_migrations.schema_migrations order by version desc limit 5` |
| **Edge Functions** (pagos, mails, avisos) | `supabase/functions/` | Se publican desde el archivo de la rama (conector de Supabase `deploy_edge_function` o CLI) | La versión sube en `list_edge_functions` y el código publicado coincide con el archivo |

## Orden para un cambio que toca varias piezas
1. PR con todo (migración + prueba SQL + función + web), pruebas en verde (ver "Definición de listo" en `AGENTS.md`).
2. **Base primero:** aplicar las migraciones (nunca rompen la web vieja: se agrega antes de sacar).
3. **Funciones después.**
4. **Web al final:** unir el PR a `main` y esperar el build de Cloudflare.
5. Anotar en [docs/ai/produccion.md](../ai/produccion.md) qué se publicó, el riesgo y cómo volver atrás.

## Pruebas antes de publicar
- `npm run listo`: pruebas, guías, build, base si cambió, pantallas de las zonas tocadas y revisión si toca plata o
  permisos ([delegar.md](delegar.md#pantallas-según-el-cambio)). Antes de cada fiesta, `npm run listo -- --completo`.
- Compra con mucha gente a la vez: `scripts/carga.sh` (base local descartable, nunca producción).
- A mano, por partes: `npm run verificar` (pruebas, guías y build), `npm run e2e` (todas las pantallas) y la base con
  `npm run test:db` (Linux) o `powershell -File scripts/test-db-local.ps1 -Repo .` (Windows, Postgres portátil).

## Sin CI en GitHub
Desde el 08/12/2026 no se usa GitHub Actions ([decisión 013](../decisiones/013-sin-github-actions.md)). Las pruebas las
corre quien une el cambio (`npm run verificar`, `npm run e2e` y las de base) y Cloudflare repite pruebas y guías antes
de publicar. Las vistas previas de los PR en Cloudflare fallan (configuración pendiente del dueño): después de unir,
mirar que el despliegue de `main` haya salido bien.
