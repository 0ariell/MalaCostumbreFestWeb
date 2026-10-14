# Mala Costumbre · instrucciones para Claude

Ticketera propia de "Mala Costumbre by TTF" (Sucht Castelar, vie 20/11/2026).
Astro estático en Cloudflare Workers + React + Tailwind 4, Supabase y Mercado Pago.
El dueño no es técnico: hablale en castellano rioplatense (voseo), simple y sin jerga.

## Reglas que no se rompen
- Un trabajo visual no cambia reglas de negocio, permisos, cobros, autenticación ni datos reales.
- SQL: migraciones en `supabase/pendientes/`, probar con `scripts/test-db.sh`, aplicar y mover a `supabase/migrations/`. Nada de DROP/DELETE/TRUNCATE.
- Nunca pedir que se peguen claves o contraseñas en el chat.
- Sin bibliotecas nuevas si el stack actual lo resuelve.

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
- `frontend-design` (anthropics/skills)
- `impeccable` v4.5.2 (pbakaus/impeccable). Su lanzador `scripts/impeccable` descarga un binario la primera vez: no lo corras sin avisar.
- `ui-ux-pro-max` (nextlevelbuilder/ui-ux-pro-max-skill). Búsqueda local en Python: `scripts/search.py`.
- `web-design-guidelines` (vercel-labs/agent-skills). Las reglas también están guardadas en `guidelines.md`, para usarlas sin red.
