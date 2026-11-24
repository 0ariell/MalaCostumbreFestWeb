# Mala Costumbre · instrucciones para agentes

Ticketera propia de "Mala Costumbre by TTF" (Sucht Castelar, vie 20/11/2026).
Astro estático en Cloudflare Workers + React + Tailwind 4, Supabase y Mercado Pago.
Lo leen Codex, sus especialistas y Claude (que lo importa desde `CLAUDE.md`).
El estado de la misión vigente está en `docs/ai/ESTADO.md`.

## Reglas que no se rompen
- Un trabajo visual no cambia reglas de negocio, permisos, cobros, autenticación ni datos reales.
- SQL: migraciones en `supabase/pendientes/`, probar con `scripts/test-db.sh`, aplicar y mover a `supabase/migrations/`. Un agente nunca borra datos
  por su cuenta: nada de DROP/DELETE/TRUNCATE sobre datos reales en migraciones, scripts ni consultas.
- Borrar como acción del negocio (decisión del dueño, 23/11/2026): CRUD completo y "archivar" como función aparte. Un dueño
  puede borrar desde el panel mediante una función del servidor (con `DELETE` adentro) que: exige dueño, pide confirmar
  escribiendo el nombre en lo importante, queda auditada y **se niega si hay ventas, cobros o historial de plata**
  (en ese caso ofrece archivar). Borrar un usuario borra su login y datos personales; sus compras quedan anónimas.

- Nunca pedir que se peguen claves o contraseñas en el chat. No leer ni mostrar `.env` ni secretos.
- Sin bibliotecas nuevas si el stack actual lo resuelve.
- Sin autorización explícita del dueño: nada de push, merge, deploy, migraciones o cambios en producción
  (Supabase remoto, Mercado Pago, Cloudflare), operaciones destructivas, ni cambios de secretos o permisos.
- No desactivar protecciones de seguridad (sandbox, aprobaciones, RLS) para destrabar una tarea.

## Flujo obligatorio para cualquier tarea de UX/UI
Antes de tocar una pantalla, leé `PRODUCT.md` (qué necesita el negocio) y `DESIGN.md` (cómo se ve y se comporta).
1. **Analizar**: quién la usa, en qué momento (¿de noche, apurado, con una mano?), cuál es LA acción principal.
2. **Diseñar**: skills `impeccable` (shape/critique) y `frontend-design`. Consultá `ui-ux-pro-max` para patrones puntuales. Justificá jerarquía y composición en 3–5 líneas.
3. **Implementar** con los tokens y primitivas de `src/styles/global.css` y `src/components/ui/`. No inventes colores ni tamaños sueltos.
4. **Verificar visualmente**:
   - `npm run build` y el recorrido de capturas: `TOUR=1 OUT=/carpeta npx playwright test e2e/tour` (todas las pantallas públicas en 390×844 y 1440×900, con el catálogo de `e2e/fixtures/catalog.ts`). Mirarlas todas.
   - También probar teclado, el tema claro/oscuro del panel y los estados: vacío, cargando, error y sin señal.
5. **Criticar y corregir**:
   - `impeccable` (audit, polish) y `web-design-guidelines` (las reglas están en su `guidelines.md`).
   - Iterar hasta que no queden problemas de jerarquía, contraste, desborde ni foco.
6. Cerrar con `npm test`, `npm run e2e` y `astro check`.

No digas que revisaste una pantalla si no la viste renderizada. No digas que usaste una skill si no la cargaste.

## Skills del proyecto (`.claude/skills/`, copiadas de sus repos oficiales)
Codex: si tu CLI no las carga como skills, leé su `SKILL.md` como archivo.
- `frontend-design` (anthropics/skills)
- `impeccable` v4.5.2 (pbakaus/impeccable). Su lanzador `scripts/impeccable` descarga un binario la primera vez: no lo corras sin avisar.
- `ui-ux-pro-max` (nextlevelbuilder/ui-ux-pro-max-skill). Búsqueda local en Python: `scripts/search.py`.
- `web-design-guidelines` (vercel-labs/agent-skills). Las reglas también están guardadas en `guidelines.md`, para usarlas sin red.
- Sumadas el 16/11/2026 (pedido del dueño, MIT, sin carpetas `evals/` ni `scripts/`):
  - de emilkowalski/skills: `emil-design-eng`, `improve-animations` y `review-animations`;
  - `design-motion-principles` (kylezantos/design-motion-principles);
  - de mblode/agent-skills: `ui-animation` y `ui-design`. En `ui-animation` no está la parte que mide animaciones desde un video, porque usa scripts que no se copiaron.
- Sumadas el 24/11/2026 (pedido del dueño, para visuales en video): las skills oficiales de Remotion (`remotion-dev/skills`,
  instaladas con `npx skills add remotion-dev/skills`): `remotion-best-practices` (entrada), `remotion-create`, `remotion-markup`,
  `remotion-render`, `remotion-studio`, etc. Solo texto y ejemplos. Los proyectos de video van aparte de la web (no en `src/`).

## Jerarquía y orquestación
Dueño (decisiones críticas) → **Claude**, director (planifica, delega, audita) → **Codex**, líder técnico
(implementa, revisa, subdelega) → **especialistas** temporales.
- Toda delegación pasa por Orca: Runs, Tasks, Dispatches, mensajes y `worker_done` reales. Nada de agentes simulados.
  Antes de coordinar, cargá la guía de la versión instalada: `orca skills get orchestration`.
- Profundidad máxima 2 (ajuste de Orca "Nested worker depth"): los especialistas no crean sub-workers.
- Máximo 2 especialistas simultáneos. Ninguno para trabajos chicos: no crees agentes para justificar la jerarquía.
- Codex trabaja con sandbox (sección "Codex con sandbox"). Mientras Orca abra Codex sin sandbox por defecto,
  `worker-start` y `dispatch` están bloqueados para Codex: el líder no crea especialistas (ver `docs/ai/ESTADO.md`).
- Un worker reporta solo a quien lo creó, una sola vez, con `--outcome succeeded|failed`.
  Informe largo: `--report-path` a un archivo fuera del repo (carpeta temporal).
- Cambios de código: en el worktree que indique la tarea. Si dos workers editan en paralelo, cada uno en su worktree.

## Si sos el líder técnico (Codex)
1. Leé la tarea completa y, si te lo pide, `docs/ai/ESTADO.md`.
2. Decidí: hacerlo vos (lo normal) o dividir en partes independientes para especialistas.
   Delegá solo si ahorra tiempo real o aporta una revisión independiente, y solo si `worker-start` está habilitado.
   Si hace falta un especialista y está bloqueado, pedíselo al director con `orca orchestration ask`.
3. Para delegar: creá tu Run hijo (`run-create`), un spec por especialista con el contrato de abajo y
   `worker-start --model/--effort` según la política. Esperá con `check --wait`, verificá cada resultado
   con evidencia (archivos, pruebas), liberá el worker (`worker-release`) y acusá recibo (`check --ack`).
4. Corré las pruebas que pida la tarea y reportá al director con evidencia, no con promesas.

## Codex con sandbox
Codex corre con `--sandbox workspace-write --ask-for-approval never`: escribe solo en su worktree y en la carpeta
temporal, sin red, sin pedir aprobaciones. La regla `~/.codex/rules/orca-orquestacion.rules` (copia en
`docs/ai/codex/`) deja salir del sandbox solo `orca orchestration ...`, `orca status` y `orca skills`.
- **Mensajes a Orca:** `--subject` y `--body` entre comillas simples, con texto plano (letras, números, espacios,
  puntos, comas). Con `$`, `%`, comillas dobles, guiones largos, `|` o saltos de línea, Codex no reconoce el
  comando, queda en sandbox y falla con "Orca is not running". El detalle va en un archivo de la carpeta
  temporal, con `--report-path`.
- **Scripts de npm:** usá `npm.cmd` y `npx.cmd`; dentro del sandbox PowerShell bloquea `npm.ps1` y `npx.ps1`.
- **Si algo necesita red o escribir fuera del worktree** (instalar dependencias, por ejemplo): no busques
  rodeos, reportalo como bloqueo.
- **Cómo lo lanza el director** (Orca todavía no permite cambiar los argumentos en `worker-start`):
  1. `orca orchestration task-create --spec '<spec>' --json`
  2. `orca terminal create --worktree <wt> --title <t> --command "codex --sandbox workspace-write --ask-for-approval never -m <modelo> -c model_reasoning_effort=<nivel> -c service_tier=default" --json`
     (`service_tier=default`: el modo "fast"/"priority" gasta el doble de cupo. La barra de Codex no debe decir "fast".)
  3. `orca terminal wait --terminal <h> --for tui-idle --timeout-ms 60000 --json`
  4. `orca orchestration worker-start --task <id> --terminal <h> --worktree <wt> --json`
  5. Al terminar: `worker-release` (queda `retained external_terminal`) y después `orca terminal close --terminal <h>`.

## Contrato de cada tarea delegada
Todo spec, del director o del líder, incluye:
1. **Objetivo** concreto y **contexto mínimo** (qué hay que saber y nada más).
2. **Archivos/áreas** relevantes.
3. **Permitido / prohibido** (qué se puede editar; qué no se toca).
4. **Resultado esperado.**
5. **Pruebas requeridas** (comandos exactos).
6. **Criterios de aceptación verificables.**
7. **Cuándo reportar bloqueo**: falta de permiso o información, decisión de negocio, o el mismo error tras 2 intentos razonables.
   Preguntá con `orca orchestration ask`; si el bloqueo es definitivo, `worker_done --outcome failed` con el error exacto.

El informe (`worker_done`) dice: qué se hizo, evidencia (comando → resultado), archivos tocados y qué queda pendiente.

## Política de modelos y esfuerzo
Catálogo verificado en `docs/ai/ESTADO.md` (sección Modelos). Usá solo IDs de esa lista. Tras lanzar,
confirmá el modelo efectivo con `projection.provider.model` (en `worker-list` o `worker-show`) y el esfuerzo en la
barra de estado de Codex o en su registro (`~/.codex/sessions`, campo `effort`).

| Tipo de tarea | Quién | Codex (`-m <modelo> -c model_reasoning_effort=<nivel>`) | Revisión Claude (`claude -p`, solo lectura) |
|---|---|---|---|
| Trivial (pocos comandos, una línea) | quien la detecta, sin agente | — | — |
| Simple (1–2 archivos, sin ambigüedad) | un worker o el líder | `gpt-6-luna` · `low` | `sonnet` · `low` |
| Mediana (varios archivos, pruebas) | líder | `gpt-6.1-sol` · `medium` | `sonnet` · `medium` |
| Compleja (diseño, refactor amplio) | líder | `gpt-6.1-sol` · `high` | `opus` · `high` |
| Crítica (pagos, auth, RLS/SQL, arquitectura) | líder + verificación independiente | `gpt-6.1-sol` · `high` (`xhigh` solo si se justifica) | revisor `opus` · `high` |

- **Nunca `gpt-6-astra`** (decisión del dueño, 2026-10-26): gasta demasiado cupo y frena el trabajo. Si `gpt-6.1-sol`
  no alcanza, se divide la tarea o se escala al director; no se sube a astra.

- Los workers de Orca son Codex. Claude no se lanza como worker de Orca: Orca lo abre con
  `--dangerously-skip-permissions` y ese aviso no se acepta. Una revisión independiente con Claude va sin interfaz:
  `claude -p "<pedido>" --model <m> --effort <e> --tools Read,Grep,Glob --permission-mode default --output-format json`
  (el modelo efectivo sale en `modelUsage`).
- Subí de nivel solo ante evidencia (pruebas que fallan, error repetido), no por las dudas.
- La cuota de las suscripciones no equivale a precios de API: si un CLI avisa poco cupo, reducí el modelo o pausá y avisá.

## Problemas conocidos (Orca 1.4.238, Codex 0.163.0)
- Codex puede trabarse al iniciar con el aviso "Update available": elegí "Skip", nunca actualices sin autorización.
- Si `worker-start` devuelve `turn_start_unobserved`, leé la pantalla. Si la tarea quedó pegada sin enviar,
  mandá solo Enter (`orca terminal send --terminal <h> --enter`); no la reenvíes.
- Dentro del sandbox de Codex, `orca` puede dar `runtime_access_denied`: reintentá con permiso ampliado, sin `orca open`.
- `worker-release` puede devolver `retained` por `user_takeover`: la terminal queda abierta, no es un error.
- En Windows PowerShell 5.1, un `--spec` con comillas dobles adentro se parte y Orca lo rechaza sin crear nada:
  escribí los specs sin comillas dobles (o mandá los detalles en un archivo y el spec solo lo nombra).
- Desde Git Bash, `orca terminal send --text "/algo"` llega como una ruta (`C:/Program Files/Git/algo`): anteponé
  `MSYS_NO_PATHCONV=1`.
- `worker-start --agent codex` abre Codex con los argumentos por defecto de Orca, que hoy son
  `--dangerously-bypass-approvals-and-sandbox`. No uses esa vía: lanzá Codex como dice "Codex con sandbox".
- Una regla "permitir siempre" amplia en `~/.codex/rules/` anula el sandbox. Ya se quitaron
  `powershell.exe -Command` y `curl.exe -L --fail`. Nunca apruebes "siempre" un prefijo genérico.
