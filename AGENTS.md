# Mala Costumbre · reglas para trabajar en el proyecto

Ticketera propia de **Mala Costumbre by TTF**: varias fiestas al año, cada una con su fecha, su lugar y su venta.
Astro estático en Cloudflare Workers + React + Tailwind 4, Supabase (Postgres, RLS, Edge Functions) y Mercado Pago.
Lo leen Claude (lo importa desde `CLAUDE.md`), Codex y cualquier persona que trabaje acá.

**Al arrancar:** [docs/ai/ESTADO.md](docs/ai/ESTADO.md) (en qué estamos) → este archivo → lo que pida la tarea:
[PRODUCT.md](PRODUCT.md), [DESIGN.md](DESIGN.md), [docs/glosario.md](docs/glosario.md), [docs/README.md](docs/README.md).
Lo que está en `docs/historico/` no describe el sistema actual: no lo uses como fuente.

## Reglas que no se rompen
1. **Datos reales.** Nunca borrar ni modificar en masa datos del negocio (ventas, pagos, entradas, personas) por cuenta
   propia: nada de `DROP`/`DELETE`/`TRUNCATE` sobre esas tablas en migraciones, scripts ni consultas. Los registros
   técnicos (historial de tareas programadas, conciliaciones, analítica detallada) sí se pueden purgar con retención
   ([decisión 007](docs/decisiones/007-limpieza-registros-tecnicos.md)).
2. **Borrar es una acción del dueño** desde el panel, por una función del servidor que exige dueño, pide escribir el nombre
   en lo importante, queda auditada y **se niega si hay ventas, cobros o historial de plata** (ofrece archivar).
   Excepción: una fecha **terminada** con ventas se puede "borrar" (se oculta para todos, sus registros quedan y se puede
   restaurar), confirmando que ya se devolvió todo ([decisión 013](docs/decisiones/013-borrar-fecha-con-ventas.md)).
   Una venta nunca se borra: se **anula** y queda en el historial.
   Borrar una cuenta borra su login y datos personales; sus compras quedan anónimas
   ([decisión 003](docs/decisiones/003-borrar-como-accion.md)).
3. **Secretos.** Nunca pedir que se peguen claves en el chat, ni leer o mostrar `.env` ni secretos.
4. **Protecciones.** No desactivar sandbox, RLS, permisos de funciones ni confirmaciones para destrabar una tarea.
5. **Lo visual no cambia reglas.** Un trabajo de pantalla no toca reglas de negocio, permisos, cobros ni autenticación.
6. **Sin bibliotecas nuevas** si el stack actual lo resuelve; si hace falta una, se anota como decisión del dueño.
7. **Producción.** El dueño autoriza de antemano push, merge, deploy, migraciones y cambios en producción
   ([decisión 001](docs/decisiones/001-autorizacion.md)). Cada cambio en producción se anota en
   [docs/ai/produccion.md](docs/ai/produccion.md) con qué cambió, el riesgo y cómo se vuelve atrás.
8. **Congelamiento.** Desde 72 h antes de una fiesta solo se publican arreglos urgentes (fechas en `ESTADO.md`).
9. **Lo que está publicado está en `main`.** Nada se aplica en Supabase ni se publica sin estar en una rama que llega a `main`.
10. **Modelos.** Nunca `gpt-6-astra` ([decisión 002](docs/decisiones/002-nunca-astra.md)).

## Cómo se trabaja
- **Seguir el plan al pie de la letra** (pedido del dueño, 02/12/2026). Las fases y tareas del plan vigente se hacen
  en su orden. Si una tarea queda trabada por algo que depende del dueño (que él haga clic, entre a una web externa como
  GitHub, Cloudflare, Mercado Pago o Sentry, cree una cuenta, copie una clave o tome una decisión), se para: se le dice
  exactamente qué tiene que hacer y dónde, y se espera. No se adelantan tareas de otras fases ni se hace nada fuera del
  plan sin su OK explícito; si aparece algo útil o urgente fuera del plan, se propone y se espera la respuesta.
- **Una tarea, una rama y una copia de trabajo** (`git worktree`). No se edita la carpeta principal si otra sesión la usa;
  no se cambia de rama ni se hace `stash` en una carpeta compartida. Commits solo de los archivos propios.
- **Base de datos:** cada cambio es una migración nueva en `supabase/migrations/` (después de la línea base
  `00000000000000_baseline.sql`; las viejas están en `supabase/archivo/`) con su prueba en `supabase/tests/`;
  se corre `npm run test:db`; se aplica en Supabase y se registra en `schema_migrations` con el mismo nombre de archivo.
  Una función redefinida lleva arriba de la migración cómo volver a la versión anterior. Cómo volver atrás cada tipo de
  cambio (función, disparador, tarea, web, Edge Function): [docs/operacion/volver-atras.md](docs/operacion/volver-atras.md).
- **Edge Functions:** el código vive en `supabase/functions/`; se publica desde lo que está en la rama.
- **Pantallas:** antes de tocar una, leé `PRODUCT.md` y `DESIGN.md` y seguí el flujo de abajo.
- **Diagnóstico antes de cambios grandes**, y evidencia antes de decir "listo" (ver "Definición de listo").

### Flujo para cualquier trabajo de pantalla (UX/UI)
1. **Analizar:** quién la usa, en qué momento (¿de noche, apurado, con una mano?) y cuál es LA acción principal.
2. **Diseñar** con las skills `impeccable` (shape/critique) y `frontend-design`; `ui-ux-pro-max` para patrones puntuales.
3. **Implementar** con los tokens y primitivas de `src/styles/global.css` y `src/components/ui/`. Nada de colores sueltos.
4. **Verificar visualmente:** `npm run build` y `TOUR=1 OUT=<carpeta> npx playwright test e2e/tour` (390×844 y 1440×900);
   mirar todas las capturas; probar teclado, tema claro/oscuro del panel y estados vacío, cargando, error y sin señal.
5. **Criticar y corregir** con `impeccable` (audit, polish) y `web-design-guidelines` hasta que no queden problemas.

No digas que revisaste una pantalla si no la viste renderizada. No digas que usaste una skill si no la cargaste.

### Definición de "listo" (cada PR)
- [ ] `npm run verificar` (pruebas, guías y build) y `npm run e2e` en verde; si tocó SQL, `npm run test:db` o en Windows
      `powershell -File scripts/test-db-local.ps1 -Repo .`. No hay CI en GitHub ([decisión 013](docs/decisiones/013-sin-github-actions.md)):
      las corre quien une el cambio, y Cloudflare vuelve a correr pruebas y guías antes de publicar.
- [ ] Si es visual: capturas del recorrido mirado en celular y compu.
- [ ] La guía que corresponda actualizada si cambió una regla, una función o una pantalla.
- [ ] Si toca plata, permisos o SQL de producción: revisión independiente de solo lectura (ver "Quién hace qué").
- [ ] Si llega a producción: anotado en `docs/ai/produccion.md` con riesgo y vuelta atrás; `ESTADO.md` al día.

## Quién hace qué
**Dueño** (decisiones de negocio) → **Claude, director** (planifica, delega, verifica, mantiene `ESTADO.md`) →
**Codex** (implementa). Sin Orca ([decisión 004](docs/decisiones/004-sin-orca.md)): el director lanza Codex directo con
sandbox en su propia copia de trabajo (procedimiento en [docs/operacion/codex.md](docs/operacion/codex.md)) o hace la
tarea él mismo si es chica. Cada tarea delegada usa la plantilla [spec-tarea](docs/ai/plantillas/spec-tarea.md)
(objetivo, archivos, permitido/prohibido, resultado, pruebas, criterios, cuándo frenar) y vuelve con evidencia.

| Tipo de tarea | Quién | Codex (`-m <modelo> -c model_reasoning_effort=<nivel>`) | Revisión independiente |
|---|---|---|---|
| Trivial (una línea, pocos comandos) | quien la detecta | — | — |
| Simple (1–2 archivos, sin ambigüedad) | director o Codex | `gpt-6-luna` · `low` | `sonnet` · `low` |
| Mediana (varios archivos, pruebas) | Codex | `gpt-6.1-sol` · `medium` | `sonnet` · `medium` |
| Compleja (diseño, refactor amplio) | Codex | `gpt-6.1-sol` · `high` | `opus` · `high` |
| Crítica (pagos, auth, RLS/SQL, arquitectura) | Codex + revisión obligatoria | `gpt-6.1-sol` · `high` (`xhigh` con evidencia) | `opus` · `high` |

- La revisión independiente es Claude sin interfaz y solo lectura:
  `claude -p "<pedido>" --model <m> --effort <e> --tools Read,Grep,Glob --permission-mode default --output-format json`.
- Subí de nivel solo ante evidencia (pruebas que fallan, error repetido). Mismo bloqueo tras 2 intentos: otro enfoque o al dueño.
- Si un CLI avisa poco cupo: bajá el modelo o pausá y avisá. `service_tier=default` (el modo "fast" gasta el doble).

## Skills del proyecto
En `.claude/skills/` (Claude) y `.agents/skills/` (Codex), copiadas de sus repos oficiales: `frontend-design`,
`impeccable`, `ui-ux-pro-max`, `web-design-guidelines`, `emil-design-eng`, `improve-animations`, `review-animations`,
`design-motion-principles`, `ui-animation`, `ui-design` y las de Remotion (videos, fuera de `src/`).
El lanzador de `impeccable` descarga un binario la primera vez: no lo corras sin avisar. Origen y licencias en
[docs/operacion/skills.md](docs/operacion/skills.md).
