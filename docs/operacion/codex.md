# Cómo trabaja Codex (sin Orca)

Desde el 30/11/2026 no se usa Orca ([decisión 004](../decisiones/004-sin-orca.md)). El director (Claude) lanza Codex
directo, sin interfaz, encerrado en una copia de trabajo propia, y verifica lo que devuelve.

## Lanzar una tarea
1. **Copia de trabajo propia** (nunca la carpeta principal):
   `git worktree add -b 0ariell/<tarea> D:/MalaCostumbre/wt-<tarea> origin/main`
2. **Escribir la tarea** con [la plantilla](../ai/plantillas/spec-tarea.md) en un archivo fuera del repo
   (por ejemplo `%TEMP%/mc-<tarea>/spec.md`). La tarea tiene que alcanzar sola: Codex no puede preguntar a mitad de camino.
3. **Lanzar** (en segundo plano si va a tardar):
   ```
   codex exec -C D:/MalaCostumbre/wt-<tarea> --sandbox workspace-write \
     -m gpt-6.1-sol -c model_reasoning_effort=medium -c service_tier=default \
     -o %TEMP%/mc-<tarea>/informe.md - < %TEMP%/mc-<tarea>/spec.md
   ```
   - Modelo y esfuerzo según la tabla de [AGENTS.md](../../AGENTS.md#quién-hace-qué). Nunca `gpt-6-astra`.
   - `--sandbox workspace-write`: escribe solo en su copia y sin red. Nunca `--dangerously-bypass-approvals-and-sandbox`.
   - `-o` guarda su último mensaje (el informe). `--json` da el registro completo si hace falta auditar.
4. **Verificar** (el informe no alcanza): leer el diff (`git -C <copia> diff`), correr las pruebas que pide la tarea, mirar
   capturas si es visual, y para plata o permisos pedir la revisión independiente de solo lectura (ver `AGENTS.md`).
5. **Cerrar:** commit en la rama, PR, unir, anotar en `ESTADO.md` (y `produccion.md` si llega a producción) y borrar la
   copia (`git worktree remove`).

## Qué puede y qué no dentro del sandbox
- Puede leer todo el repo, editar su copia, correr `npm.cmd test`, `npm.cmd run build`, `npx.cmd playwright test` y
  `powershell -File scripts/test-db-local.ps1 -Repo .` (Postgres portátil en `%LOCALAPPDATA%\mc-tools\pg`).
- En Windows usa `npm.cmd` y `npx.cmd` (el sandbox bloquea `npm.ps1`).
- **No tiene red:** no puede instalar dependencias, consultar Supabase ni publicar. Si lo necesita, lo informa como
  bloqueo y el director lo hace.
- No aprueba "siempre" reglas genéricas: una regla amplia en `~/.codex/rules/` anula el sandbox (ya pasó; ver HISTORIAL).

## Fallas conocidas (Codex 0.163.0)
- Puede trabarse con el aviso "Update available": no actualizar sin hablarlo con el dueño.
- El modo "fast" (`service_tier=priority`) gasta el doble de cupo: siempre `service_tier=default`.
- Si se corta por cupo, el informe queda incompleto: revisar el diff igual y relanzar con una tarea más chica.

## Revisión independiente (Claude, solo lectura)
```
claude -p "<pedido>" --model opus --effort high --tools Read,Grep,Glob --permission-mode default --output-format json
```
El modelo efectivo sale en `modelUsage`. Plantilla del pedido: [revision.md](../ai/plantillas/revision.md).
