# Historial de misiones con IA

Resumen de misiones terminadas. Lo vigente está en `ESTADO.md`.

## 2026-10-23 · Misión 1: verificar la orquestación
Delegación Claude → Codex por Orca con tarea de solo lectura (mapa del repo). Funcionó al segundo intento:
el primero se trabó en el aviso de actualización de Codex.
Run `run_e713bc8c0437`, tarea `task_40c04525a228`, dispatches `ctx_69c5fd746737` (falló) y `ctx_65d69172df0f` (ok).

## 2026-10-23 · Misión 2: verificar la delegación anidada
Claude → Codex líder → Codex especialista (panel RRPP, solo lectura). Orca registró profundidad 2 y
creador = dispatch del líder.
Run padre `run_1f8cfd58f370` (`task_2497cfff8df9` / `ctx_79c69df18eed`); Run hijo `run_fbe4f33ef4d0`
(`task_1c44b7dedccf` / `ctx_2d77727d2c5a`).

## 2026-10-23 · Misión 3: instalar el sistema autónomo
Se crearon `AGENTS.md`, `docs/ai/` y el protocolo del director en `CLAUDE.md`.
Prueba en dos etapas: la Etapa 1 la hizo el director; la Etapa 2 la ejecutó Codex `gpt-6-luna` · `low`
leyéndola de `ESTADO.md` (Run `run_b94729df7613`, `task_d825b8838142` / `ctx_8ec2abb53a0c`).
Hallazgo: el recorrido de capturas no cubre `/premios`, `/qr` ni `/staff/escaner` (sí deberían estar);
`/r/[slug]` y `/prueba*` quedan afuera con motivo. El worker Claude por Orca (`ctx_e4fd65334a81`) se cerró
sin aceptar el modo Bypass.

## 2026-10-23 · Misión 4: configuración segura (S1–S3; S4 pasó a decisiones del dueño)
Quitados de `.claude/settings.json` los permisos automáticos de SQL, migraciones, deploy y secretos. Codex con sandbox
probado con workers reales (Run `run_1754a5af2a38`): el primer worker anuló el sandbox por una regla "permitir
siempre" de `powershell.exe -Command` en `~/.codex/rules/default.rules` (respaldo `.bak-20261023`); quitada esa regla
y la de `curl.exe -L --fail`, el segundo worker quedó bien encerrado. Regla `~/.codex/rules/orca-orquestacion.rules`
(copia en `docs/ai/codex/`). Lección: los mensajes de Codex a Orca van entre comillas simples y en texto plano.
Commit local `4219f19`.
