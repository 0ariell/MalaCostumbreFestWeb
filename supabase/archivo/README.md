# Migraciones archivadas

Las 150 migraciones del 13/10 al 02/12/2026, ya aplicadas en producción. Desde el 02/12/2026 (plan de escalado F2.7)
las reemplaza, para las pruebas y para armar una base nueva, la línea base
[`../migrations/00000000000000_baseline.sql`](../migrations/00000000000000_baseline.sql), que deja la base idéntica
(lo comprueba `scripts/baseline.sh`).

- **No se borran:** son la historia de cada cambio y tienen arriba cómo volver atrás cada función.
- **No se vuelven a aplicar** ni se editan. Un cambio nuevo es una migración nueva en `supabase/migrations/`.
- En producción siguen registradas en `supabase_migrations.schema_migrations` con su nombre; la línea base también
  figura como aplicada (solo el registro) para que ninguna herramienta intente correrla.
- Para regenerar la línea base (por ejemplo, para juntar más migraciones): moverlas acá y correr
  `scripts/baseline.sh supabase/archivo`.
