# Estado del trabajo con IA

Actualizado: 2026-10-23 · rama `0ariell/director-claude` · lo mantiene el director (Claude).

## Misión vigente (2026-10-23, autorizada por el dueño)
**Cerrar la configuración de forma segura.** Autorizado: commit LOCAL solo de archivos de configuración de IA
(sin push/merge/PR); quitar permisos peligrosos de Supabase en `.claude/settings.json`; investigar y probar
sandbox + permisos limitados para Codex que sigan permitiendo Orca (sin bypass). Prohibido: tocar tests o la app.
- [x] S1. `.claude/settings.json` sin `execute_sql`, `apply_migration`, `deploy_edge_function`, `create_edge_function_secret`.
- [x] S2. Codex con sandbox probado con un worker real de Orca (nivel 1). Nivel 2 bloqueado: decisión del dueño.
- [x] S3. Cambios revisados, estado actualizado, commit local.
- [ ] S4. El dueño decide: argumentos de Codex en Orca (habilita especialistas con sandbox) e integración (push/PR).

### Qué se cambió fuera del repo (máquina del dueño)
- `~/.codex/rules/default.rules`: quitadas 2 reglas "permitir siempre" que anulaban el sandbox:
  `powershell.exe -Command` (cualquier comando) y `curl.exe -L --fail` (cualquier descarga).
  Respaldo: `~/.codex/rules/default.rules.bak-20261023`.
- `~/.codex/rules/orca-orquestacion.rules` (nuevo, copia en `docs/ai/codex/`): fuera del sandbox solo
  `orca orchestration`, `orca status`, `orca skills`. Prohibidos `orchestration reset`, `dispatch`, `worker-start`.

### Pruebas (Run `run_1754a5af2a38`)
- Worker 1 `task_f1b2ed89e24d` / `ctx_b8530bd14caf` (sandbox, `gpt-6-luna` · `low`): escribió fuera del worktree
  y salió a internet → **sandbox anulado**. Causa: la regla `powershell.exe -Command` de `default.rules`.
- Controles directos: `codex sandbox` y `codex exec` bloquean escritura fuera y red → el sandbox de Windows funciona.
- Worker 2 `task_2e18551df945` / `ctx_0062ea015033`, tras quitar las reglas: Orca OK; escritura fuera **denegada**;
  dentro del worktree OK; `reset` bloqueado; repo limpio. Su `worker_done` falló 2 veces (texto con símbolos,
  después sin comillas) y salió al tercer intento con comillas simples y texto plano → regla anotada en `AGENTS.md`.
- `npm.cmd`/`npx.cmd` corren dentro del sandbox; `npx.ps1` no (política de ejecución de PowerShell).
- `codex execpolicy check` confirma la decisión de cada comando.

### Próximo paso
Esperar decisiones del dueño (S4). Si autoriza los argumentos de Orca: él los cambia en Ajustes de Orca, el director
quita el bloqueo de `worker-start` en la regla y repite la prueba anidada con sandbox (líder + 1 especialista, solo lectura).
Después, objetivo propuesto: sumar `/premios`, `/qr` y `/staff/escaner` al recorrido de capturas (necesita aprobación).

## Orca
- "Nested worker depth" = 2. Workers activos: ninguno (todo liberado y terminales cerradas).
- Codex se lanza con sandbox por terminal propia + `worker-start --terminal` (procedimiento en `AGENTS.md`).
- Los argumentos por defecto de Orca para agentes solo se cambian en sus Ajustes (no hay comando).
  Hoy: Codex `--dangerously-bypass-approvals-and-sandbox`, Claude `--dangerously-skip-permissions`.

## Modelos (relevado 2026-10-23)
- **Codex CLI 0.163.0**: por defecto `gpt-6.1-sol` · `medium`. Visibles: `gpt-6.1-sol` (actual), `gpt-6-astra`
  (máxima capacidad), `gpt-6-luna` (económico), `gpt-6-sol`, `gpt-5.6-sol`, `gpt-5.6-terra`, `gpt-5.6-luna`.
  Esfuerzos `low`…`max` (y `ultra` en sol/astra). Con sandbox se eligen con `-m` y `-c model_reasoning_effort=`.
- **Claude Code 2.1.302**: `--model` `fable`/`opus`/`sonnet` o nombre completo; `--effort` `low`…`max`.
- **Confirmados funcionando:** Codex `gpt-6.1-sol` · `medium`, Codex `gpt-6-luna` · `low` (por Orca y con `-c`),
  Claude `sonnet` → `claude-sonnet-5-5` (`claude -p`). Los demás están en el catálogo, sin lanzar todavía.

## Decisiones
- 2026-10-23: reglas compartidas en `AGENTS.md`; `CLAUDE.md` las importa con `@AGENTS.md` (una sola copia).
- 2026-10-23: los workers de Orca son Codex con sandbox; la revisión con Claude va por `claude -p` de solo lectura.
- 2026-10-23: quitados de `.claude/settings.json` los permisos automáticos de SQL, migraciones, deploy y secretos.
- 2026-10-23: especialistas suspendidos hasta que Orca lance Codex con sandbox (si no, nacerían sin protección).

## Bloqueos y decisiones pendientes del dueño
- **Especialistas con sandbox:** cambiar en Ajustes de Orca → Agentes → Codex → Argumentos
  `--dangerously-bypass-approvals-and-sandbox` por `--sandbox workspace-write --ask-for-approval never`.
  Efecto: todo Codex que abra Orca (también fuera de este proyecto) queda con sandbox y sin aprobaciones manuales.
- **Claude en Orca** seguirá con `--dangerously-skip-permissions` salvo que se cambie también; no se usa como worker.
- `.codex/` y `.agents/` existen solo en el checkout principal (sin versionar): los worktrees no los tienen.
- El aviso de actualización de Codex (0.164.0) se salteó; vuelve con la próxima versión.
- Integración: commit local hecho; push/PR esperan autorización.
