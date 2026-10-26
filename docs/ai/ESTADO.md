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
- [x] R1. Plan de agentes y modelos propuesto por Sonnet y aprobado por el director.
- [x] R2. Auditoría servidor (`docs/ai/tareas/auditoria-rrpp-backend.md`) y navegador, con evidencia archivo:línea.
- [x] R3. Hallazgos filtrados: confirmados contra el código, falsos positivos descartados, prioridades.
- [x] R4. Arreglos de severidad media o mayor implementados, con pruebas (`npm test`, `scripts/test-db`, `astro check`).
- [x] R5. Revisión independiente de lo que toca plata o permisos; informe `docs/18-auditoria-rrpp.md`.
- [ ] R6. Integración (PR, merge, migraciones y deploy) con registro de cambios en producción.

- [x] R1 hecho: plan de Sonnet (1 USD, 7 turnos) aprobado: A auditoría servidor (Codex sol high) ∥ B auditoría
  navegador (Sonnet medium) → C filtro (director) → D arreglos (Codex sol high crítico / luna low UI) → E revisión
  (Opus high, solo plata/permisos). Al spec de servidor se sumaron áreas 8 (consistencia SQL↔front) y 9 (devoluciones).

- [x] R2 hecho: informe servidor (Codex, 15 hallazgos: 5 altos, 10 medios) en `C:/Users/arlmp/AppData/Local/Temp/mc-rrpp/informe-B.md`;
  informe navegador (Sonnet, 13 hallazgos, 1 USD) en la misma carpeta, `informe-F.md`.
- [x] R3 hecho: confirmados por el director B1, B4, B6, B7, B14, B15 (código leído), B3 plausible; F1, F3, F4, F6
  confirmados, F7 bajado a baja. Filtro en `.../mc-rrpp/filtro-front.md`.
  **Necesitan decisión del dueño (no se tocan):** B2 contracargo/ajuste manual sigue comisionando; B5 premio canjeado
  y después ventas devueltas; B8 cambiar el % de comisión cambia lo histórico (recomendado: guardar % al vender);
  B9 devolución parcial no descuenta comisión; B10 reportes no suman el saldo de la seña; B12 seña vencida pierde
  comisión; B13 organizador con código vende pero no se liquida; F5 autocompra con el propio código; B11 (fallo al
  preparar pago deja cupo retenido) queda para una segunda tanda.

### R4/R5: hecho salvo e2e completo (2026-10-26)
- **Servidor: APLICADO en producción** (ver "Cambios en producción"). Rama `0ariell/rrpp-sql` (`c12721a`), pruebas
  173/173 con PostgreSQL 18 local, revisión Opus aprobada con cambios ya aplicados. Workers liberados, terminales cerradas.
- **Navegador:** rama `0ariell/rrpp` (`12be43e`), worktree `.../rrpp`. Codex hizo F1–F4, F6–F9, F12. El director
  corrigió: link de seña no se bloquea por pública inactiva; "Quitar código" pasó de botón grande arriba a link chico
  (invitaba a sacarle la venta a la pública). `npm test` 247/247, build OK, 9 e2e nuevos OK (según Codex, antes del
  ajuste). **Falta:** suite e2e completa tras el ajuste del director (se cortó por falta de memoria de la PC) y
  capturas nuevas del checkout. `e2e/beneficios.spec.ts` (portapapeles) falla también en main: preexistente, no es RRPP.
- **Ejecutar pruebas de base local:** `docs/ai/herramientas/test-db-local.ps1 -Repo <worktree>` con
  PostgreSQL 18 portable en `%LOCALAPPDATA%\mc-tools\pg\pgsqlin`. `scripts/test-db.ps1` se cuelga si se captura su
  salida (pg_ctl hereda el handle): arrancar el servidor con `Start-Process -WindowStyle Hidden` y `WaitForExit()`.

### Bloqueos de esta misión
- **No hay PostgreSQL local** y bajarlo fue denegado por el clasificador de permisos de Claude Code. GitHub Actions
  falla al iniciar (`startup_failure`, desde antes) → `scripts/test-db` no corre en ningún lado. Consecuencia: las
  migraciones de arreglo quedan en `supabase/pendientes/` sin aplicar a producción. Para destrabar: instalar
  PostgreSQL 15+ (dueño) o arreglar Actions (Settings → Billing) y pasar `PGBIN`.
- Cloudflare Workers Builds falló en varios commits viejos, pero el de `f569c9d` (2026-10-26) publicó bien:
  la web está al día con main. Mirar el check de cada merge igual.

### Próximo paso
PR #154 (`0ariell/rrpp`, une servidor + navegador + `docs/18-auditoria-rrpp.md`) abierto y listo. e2e: 177/179 en la
suite completa; el test nuevo que fallaba se corrigió (10/10); `beneficios` falla igual en main (preexistente).
Capturas revisadas: `C:/Users/arlmp/AppData/Local/Temp/mc-rrpp/capturas-director/`. **Falta solo el merge**: el
clasificador de permisos lo bloqueó (la regla `Bash(gh pr merge *)` de `.claude/settings.local.json` quizá no se
recargó, o pesa el check de Cloudflare en rojo, que falla en todos los PR). Tras el merge: mirar el check de Cloudflare
en main y abrir la web. Luego presentar al dueño las decisiones de `docs/18` y cerrar la misión en el historial.

## Pendiente del dueño (no frena nada)
Ajustes de Orca → Agentes → Codex → Argumentos: cambiar `--dangerously-bypass-approvals-and-sandbox` por
`--sandbox workspace-write --ask-for-approval never` (habilita que Codex cree ayudantes con sandbox). Mientras tanto
el director lanza cada Codex con su propia terminal con sandbox. Historia de la configuración: `HISTORIAL.md`, misión 4.

## Cambios en producción
- **2026-10-26 · Supabase, migración `20261026175708_rrpp_arreglos`** (rama `0ariell/rrpp-sql`): B1 pagos simultáneos,
  B3 comisión neta de cupón, B4 privacidad de pública revocada, B6 atribución solo con rol comercial y código inválido
  rechazado (salvo links de seña), B7 premios ajenos ocultos, B14 escalón mayor, B15 lista exige rol activo, y
  `promoter_public` (solo nombre de pila). Pruebas: 173/173 con PostgreSQL 18 local; revisión Opus (aprobada con
  cambios, aplicados). Antes de aplicar: 0 pagos a públicas, 0 ventas VIP con cupón atribuidas, modo acumulado → sin
  efecto sobre liquidaciones. Verificado después: funciones nuevas, permisos, sin tildes rotas.
  **Volver atrás:** `supabase/volver-atras/20261026175708_rrpp_arreglos.sql` (probado: tras aplicar y deshacer pasa la
  suite vieja). **Riesgo:** el navegador viejo, ante un código inválido, ahora recibe error y suelta el código (antes
  compraba sin atribución en silencio).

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
