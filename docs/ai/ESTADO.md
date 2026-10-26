# Estado del trabajo con IA

Actualizado: 2026-10-26 · rama `0ariell/director-claude` · lo mantiene el director (Claude).

## Autorización general del dueño (2026-10-26)
"Te autorizo a todo": push, PR, merge, deploy, migraciones y producción sin frenar a preguntar (el dueño no está).
Siguen las reglas duras de `AGENTS.md` (nada de DROP/DELETE/TRUNCATE, secretos ni protecciones) y nunca `gpt-6-astra`.
Todo lo que toque producción se anota abajo en "Cambios en producción" con riesgo y cómo volver atrás.

## Misión vigente (2026-10-26): auditar, arreglar y mejorar el sistema de RRPP
Pedido del dueño: "Audita, soluciona problemas, y mejora el sistema de RRPP de Mala Costumbre".
Referencia de negocio: `docs/14-plan-negocio.md` §4, `docs/11`, `docs/15`, `docs/05-seguridad.md`.
Cadena: planificar (Claude Sonnet) → auditar → filtrar (director/Opus) → arreglar (Codex) → probar → revisar → integrar.
- [ ] R1. Plan de agentes y modelos propuesto por Sonnet y aprobado por el director.
- [ ] R2. Auditoría servidor (`docs/ai/tareas/auditoria-rrpp-backend.md`) y navegador, con evidencia archivo:línea.
- [ ] R3. Hallazgos filtrados: confirmados contra el código, falsos positivos descartados, prioridades.
- [ ] R4. Arreglos de severidad media o mayor implementados, con pruebas (`npm test`, `scripts/test-db`, `astro check`).
- [ ] R5. Revisión independiente de lo que toca plata o permisos; informe `docs/18-auditoria-rrpp.md`.
- [ ] R6. Integración (PR, merge, migraciones y deploy) con registro de cambios en producción.

- [x] R1 hecho: plan de Sonnet (1 USD, 7 turnos) aprobado: A auditoría servidor (Codex sol high) ∥ B auditoría
  navegador (Sonnet medium) → C filtro (director) → D arreglos (Codex sol high crítico / luna low UI) → E revisión
  (Opus high, solo plata/permisos). Al spec de servidor se sumaron áreas 8 (consistencia SQL↔front) y 9 (devoluciones).

### En curso
- Worktree `C:/Users/arlmp/orca/workspaces/MalaCostumbreFestWeb/rrpp`, rama `0ariell/rrpp` (desde main `265ef1a`),
  `npm ci` hecho, `npm test` 245/245.
- Run `run_7ab92816596f`. A: tarea `task_342d09be9156`, dispatch `ctx_e7b508edad07`, terminal
  `term_1af366bd-92b7-4095-ab30-9e1facffe36f` → informe `C:/Users/arlmp/AppData/Local/Temp/mc-rrpp/informe-B.md`.
- B: `claude -p` sonnet en segundo plano → `informe-F` en el scratchpad del director.

### Bloqueos de esta misión
- **No hay PostgreSQL local** y bajarlo fue denegado por el clasificador de permisos de Claude Code. GitHub Actions
  falla al iniciar (`startup_failure`, desde antes) → `scripts/test-db` no corre en ningún lado. Consecuencia: las
  migraciones de arreglo quedan en `supabase/pendientes/` sin aplicar a producción. Para destrabar: instalar
  PostgreSQL 15+ (dueño) o arreglar Actions (Settings → Billing) y pasar `PGBIN`.
- **Cloudflare Workers Builds falla en main y en todos los PR** (desde antes de esta misión): `main` no se publica
  sola. Revisar el log en el panel de Cloudflare antes de dar por publicado algo.

### Próximo paso
Esperar A (`check --wait`) y B; filtrar hallazgos (C) contra el código.

## Pendiente del dueño (no frena nada)
Ajustes de Orca → Agentes → Codex → Argumentos: cambiar `--dangerously-bypass-approvals-and-sandbox` por
`--sandbox workspace-write --ask-for-approval never` (habilita que Codex cree ayudantes con sandbox). Mientras tanto
el director lanza cada Codex con su propia terminal con sandbox. Historia de la configuración: `HISTORIAL.md`, misión 4.

## Cambios en producción
- (ninguno todavía)

## Cambios en la máquina del dueño
- 2026-10-26: `~/.codex/config.toml` `service_tier` pasó de `"priority"` (modo fast, doble de cupo) a `"default"`
  al apagar `/fast` en una terminal de Codex. Volver atrás: poner `service_tier = "priority"`.

## Orca
- "Nested worker depth" = 2. Workers activos: ninguno (todo liberado y terminales cerradas).
- Codex se lanza con sandbox por terminal propia + `worker-start --terminal` (procedimiento en `AGENTS.md`).
- Los argumentos por defecto de Orca para agentes solo se cambian en sus Ajustes (no hay comando).
  Hoy: Codex `--dangerously-bypass-approvals-and-sandbox`, Claude `--dangerously-skip-permissions`.

## Modelos (relevado 2026-10-23)
- **Codex CLI 0.163.0**: por defecto `gpt-6.1-sol` · `medium`. Visibles: `gpt-6.1-sol` (actual), `gpt-6-astra`
  (máxima capacidad, **prohibido por el dueño: gasta demasiado cupo**), `gpt-6-luna` (económico), `gpt-6-sol`, `gpt-5.6-sol`, `gpt-5.6-terra`, `gpt-5.6-luna`.
  Esfuerzos `low`…`max` (y `ultra` en sol/astra). Con sandbox se eligen con `-m` y `-c model_reasoning_effort=`.
- **Claude Code 2.1.302**: `--model` `fable`/`opus`/`sonnet` o nombre completo; `--effort` `low`…`max`.
- **Confirmados funcionando:** Codex `gpt-6.1-sol` · `medium`, Codex `gpt-6-luna` · `low` (por Orca y con `-c`),
  Claude `sonnet` → `claude-sonnet-5-5` (`claude -p`). Los demás están en el catálogo, sin lanzar todavía.

## Decisiones
- 2026-10-23: reglas compartidas en `AGENTS.md`; `CLAUDE.md` las importa con `@AGENTS.md` (una sola copia).
- 2026-10-23: los workers de Orca son Codex con sandbox; la revisión con Claude va por `claude -p` de solo lectura.
- 2026-10-23: quitados de `.claude/settings.json` los permisos automáticos de SQL, migraciones, deploy y secretos.
- 2026-10-23: especialistas suspendidos hasta que Orca lance Codex con sandbox (si no, nacerían sin protección).
- 2026-10-26: nunca `gpt-6-astra` (cupo). Techo de Codex: `gpt-6.1-sol` · `high`/`xhigh`.

## Bloqueos y decisiones pendientes del dueño
- **Especialistas con sandbox:** cambiar en Ajustes de Orca → Agentes → Codex → Argumentos
  `--dangerously-bypass-approvals-and-sandbox` por `--sandbox workspace-write --ask-for-approval never`.
  Efecto: todo Codex que abra Orca (también fuera de este proyecto) queda con sandbox y sin aprobaciones manuales.
- **Claude en Orca** seguirá con `--dangerously-skip-permissions` salvo que se cambie también; no se usa como worker.
- `.codex/` y `.agents/` existen solo en el checkout principal (sin versionar): los worktrees no los tienen.
- El aviso de actualización de Codex (0.164.0) se salteó; vuelve con la próxima versión.
- Integración: commit local hecho; push/PR esperan autorización.
