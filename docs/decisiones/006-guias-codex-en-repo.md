# 006 · Configuración de Codex en el repositorio

> **Reemplazada por la [decisión 014](014-solo-claude.md)** (08/12/2026): ya no se usa Codex.

- **Fecha:** 30/11/2026.
- **Qué:** `.codex/hooks.json` y `.agents/skills/` se guardan en el repo para que todas las copias de trabajo tengan las
  mismas skills y avisos. No se guardan los binarios que descarga `impeccable` ni los `__pycache__`.
- **Cómo se revierte:** sacarlos del repo y volver a ignorarlos.
