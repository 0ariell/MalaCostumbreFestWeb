> **Histórico.** Tarea de la misión RRPP (octubre 2026, con Orca). No describe el sistema actual. Lo vigente está en [docs/README.md](../../README.md).

# Tarea: arreglos de servidor del sistema RRPP (migración pendiente + pruebas SQL)

Asignada a: Codex (sandbox, `gpt-6.1-sol` · `high`) en el worktree `rrpp-sql`. Coordinador: director. 2026-10-26.
Clasificada crítica (plata y permisos): después la revisa Claude Opus de forma independiente.

## Contexto mínimo
La auditoría (`C:/Users/arlmp/AppData/Local/Temp/mc-rrpp/informe-B.md`) encontró hallazgos confirmados por el director.
Leé del informe solo las filas B1, B3, B4, B6, B7, B14 y B15 y la convención de "última definición vigente".
Hay ventas reales: todo cambio es aditivo y conserva el comportamiento correcto que ya existe.

## Qué arreglar
- **B1** `owner_pay_promoter`: serializar pagos por evento+pública (por ejemplo `pg_advisory_xact_lock` antes de leer
  el saldo) para que dos pagos simultáneos no superen lo que se debe.
- **B3** `promoter_board`: la comisión VIP se calcula sobre lo efectivamente cobrado después del descuento de cupón
  (repartir el descuento de la orden en proporción a cada línea). Sin descuento, el resultado no cambia.
- **B4** `private.visible_promoters`: el propio UID solo cuenta si tiene un rol `rrpp` u `organizador` activo en el
  evento. Una pública desactivada deja de ver órdenes y listas atribuidas; como compradora sigue viendo las suyas.
- **B6** atribución en `create_order_for`: el código solo vale si la pública tiene rol `rrpp` u `organizador` activo
  (no cualquier rol). Un código no vacío que no existe o no es válido NO se ignora: se rechaza con un mensaje que
  contenga exactamente "Podés continuar sin código." (el navegador ya reconoce esa frase y suelta el código).
- **B7** privacidad: `promoter_board` no devuelve `next_reward` de otras públicas (solo la propia, o todas para owner);
  `goals_read` solo deja ver objetivos generales (`promoter_id is null`) o los propios; el owner ve todos.
- **B14** modo "mayor": el premio es el del escalón con mayor `min_count` alcanzado (desempate por mayor premio),
  no el `max(reward)`.
- **B15** `add_guest`: exige rol `rrpp` u `organizador` activo y `can_sell` para cargar en la propia lista (owner igual que hoy).
- **Nuevo, para el navegador:** `public.promoter_public(p_event uuid, p_code text) returns jsonb`, security definer,
  `grant execute` a `anon, authenticated`. Busca por slug o code (sin mayúsculas, con trim) y devuelve
  `{"name": <nombre visible>, "can_sell": <bool>}` solo si la pública tiene rol comercial activo; si no, `null`.
  No devuelve ningún otro dato (ni ids, ni plata, ni mail).

## Archivos
- Escribir: `supabase/pendientes/20261026_rrpp_arreglos.sql` (una sola migración) y
  `supabase/tests/99s_rrpp_arreglos.sql` (pruebas nuevas, mismo estilo que `supabase/tests/41_publicas.sql`).
- Ajustar pruebas existentes solo si una dependía del comportamiento que se corrige, y explicalo.
- Patrón: las funciones se parchean en producción con `pg_get_functiondef` + `replace` (ver
  `20261016175753_checkout_promoter_sales_gate.sql`). Si usás ese patrón, abortá con `raise exception` cuando el texto
  esperado no esté (como hacen las migraciones existentes). Si redefinís completo, partí de la última definición vigente.

## Permitido / prohibido
- Permitido: editar solo los dos archivos de arriba (y pruebas existentes si hace falta, justificando).
- Prohibido: tocar `supabase/migrations/`, el front, edge functions, DROP/DELETE/TRUNCATE de datos, conectarse a
  Supabase o servicios, instalar cosas, leer `.env`.

## Pruebas
- No hay PostgreSQL en la máquina: no podés correr `scripts/test-db.sh`. Escribí las pruebas igual, revisá a mano
  que el SQL sea válido para PostgreSQL 15+ y que el orden de `scripts/test-db.sh` (migraciones → 10 → pendientes →
  tests 2-9) las ejecute. Decilo explícitamente en el informe: "SQL no ejecutado".
- Cada hallazgo tiene al menos una prueba que fallaría sin el arreglo (usá las reproducciones del informe).
- `git diff --stat` debe mostrar solo los archivos permitidos.

## Aceptación
Los 7 arreglos + `promoter_public` en una migración pendiente idempotente y aditiva; pruebas por hallazgo; nada fuera
de los archivos permitidos; informe con qué se hizo, archivos, y riesgos.

## Informe
`C:/Users/arlmp/AppData/Local/Temp/mc-rrpp/informe-arreglos-servidor.md`, pasado con `--report-path`.
Bloqueo o duda de negocio: `orca orchestration ask`. Mensajes a Orca entre comillas simples y en texto plano.
