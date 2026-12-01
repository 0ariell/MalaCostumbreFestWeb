# Skills del proyecto: origen y licencias

Copias de los repos oficiales, en `.claude/skills/` (las carga Claude) y `.agents/skills/` (las carga Codex; si su CLI no
las carga como skills, leé su `SKILL.md` como archivo). Se actualizan copiando de nuevo desde el repo de origen.

| Skill | Origen | Para qué |
|---|---|---|
| `frontend-design` | anthropics/skills | Dirección visual al construir o rehacer una pantalla |
| `impeccable` v4.5.2 | pbakaus/impeccable | Diseñar, criticar, auditar y pulir interfaces. Su lanzador `scripts/impeccable` descarga un binario la primera vez: no correrlo sin avisar. El binario no va al repo |
| `ui-ux-pro-max` | nextlevelbuilder/ui-ux-pro-max-skill | Patrones puntuales; búsqueda local en Python (`.claude/skills/ui-ux-pro-max/scripts/search.py`) |
| `web-design-guidelines` | vercel-labs/agent-skills | Reglas de interfaz; también guardadas en `guidelines.md` para usarlas sin red |
| `emil-design-eng`, `improve-animations`, `review-animations` | emilkowalski/skills (MIT) | Pulido y movimiento (sumadas el 16/11/2026, sin `evals/` ni `scripts/`) |
| `design-motion-principles` | kylezantos/design-motion-principles (MIT) | Movimiento con criterio |
| `ui-animation`, `ui-design` | mblode/agent-skills (MIT) | Animación y diseño de interfaz; sin la parte que mide animaciones desde un video |
| `remotion-*` | remotion-dev/skills (`npx skills add remotion-dev/skills`, 24/11/2026) | Videos de la marca; los proyectos van en `visuales/`, fuera de `src/` |

Solo en `.agents/skills/` (Codex): `banner-design`, `brand`, `design`, `design-system`, `slides`, `ui-styling`.
