# 016 · Solo Claude

- **Fecha:** 08/12/2026 ("no uso más Codex... uso solo Claude").
- **Qué:** todo el trabajo lo hacen Claude y sus ayudantes (subagentes o `claude -p`), con el modelo más barato que alcance:
  Haiku para lo simple, Sonnet para lo mediano, Opus para lo complejo y para revisar plata o permisos. Se dejan de usar
  Codex y Orca; se sacan del repo `.codex/` y `.agents/` (quedan en la historia de git).
- **Cómo se trabaja:** las 8 láminas de la guía de agentes de Anthropic, aplicadas en [AGENTS.md](../../AGENTS.md) y
  [docs/operacion/delegar.md](../operacion/delegar.md): un solo agente primero, cadena fija de controles (`npm run listo`),
  modelo según dificultad, ayudantes en paralelo con resumen, revisión con veredicto y límite de rondas, trabas automáticas,
  y medición con registro (`npm run eval:guias`, `docs/ai/evals/registro.md`, resumen semanal al dueño).
- **Reemplaza:** la parte de Codex de las decisiones [002](002-nunca-astra.md), [004](004-sin-orca.md) y [006](006-guias-codex-en-repo.md).
- **Cómo se revierte:** recuperar `.codex/`, `.agents/` y la guía de Codex (`docs/operacion/delegar.md` antes del 08/12) de la historia de git.
