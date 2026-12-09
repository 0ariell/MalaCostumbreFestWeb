# Cómo trabaja Claude con ayudantes

Desde el 08/12/2026 todo lo hace Claude ([decisión 016](../decisiones/016-solo-claude.md)). Esta guía aplica las 8 láminas
de la guía de agentes de Anthropic al proyecto. La tabla de quién hace qué y con qué modelo está en
[AGENTS.md](../../AGENTS.md#quién-hace-qué).

## Las 8 láminas, aplicadas
| # | Lámina | Cómo se aplica acá |
|---|---|---|
| 1 | Un solo agente primero | Lo chico lo hace el director directo. Se suman ayudantes solo si la tarea no entra en una sesión o tiene partes independientes. |
| 2 | Cadena fija con compuertas | `npm run listo`: pruebas → guías → tipos y build → base → pantallas → revisión. Frena en el primer paso que falla. Ver "Pantallas según el cambio". |
| 3 | Modelo según dificultad | Haiku para lo simple (búsquedas, resúmenes, pruebas de guías), Sonnet para lo mediano, Opus para lo complejo y para revisar plata o permisos. |
| 4 | En paralelo | Partes independientes van a ayudantes a la vez, cada uno en su copia de trabajo. La revisión corre tres revisores a la vez. |
| 5 | Coordinador y ayudantes | El director planifica, reparte y junta. Cada ayudante devuelve **un resumen corto**, no todo lo que leyó. |
| 6 | Escribe y otro corrige | `npm run revisar` termina con `VEREDICTO: OK` o `BLOQUEA`. Se corrige y se repite, como mucho 3 rondas; después, al dueño. |
| 7 | El entorno ("harness") | Guías cortas que se leen bajo demanda, pocas herramientas y trabas automáticas (abajo). |
| 8 | Medir | `npm run eval:guias` (12/12), registro de cada corrida con modelo y costo en [registro.md](../ai/evals/registro.md), y resumen semanal al celular del dueño. |


## Pantallas según el cambio
`npm run listo` no corre siempre todas las pruebas de pantallas. Sigue los `import` del código desde cada archivo
cambiado hasta las páginas que lo usan (`scripts/lib/impacto.mjs`) y corre las pruebas de esas **zonas**: web pública
(portada, compra, mi cuenta, login…), panel, o puerta y barra (`/staff`). Va por zona y no por página porque las pruebas
pasan de una página a otra con clics (portada → compra); si una prueba menciona `/panel` o `/staff` en cualquier parte
(un clic que lleva ahí), también cuenta para esa zona. Se arma solo: una página o prueba nueva entra sin tocar listas;
el motivo y la cantidad se imprimen al correr.

- **Red de seguridad (corre todas):** lo que llega a las tres zonas (estilos y botones compartidos), lo que usa el Worker,
  y lo que no se puede seguir hasta una página: configuración, `public/`, datos de prueba de `e2e/fixtures`, un archivo
  que nadie importa o un `import` que no se puede resolver. Una prueba que navega a direcciones armadas en el momento
  (`goto(variable)`) corre siempre.
- **Sin pantallas:** guías, migraciones y pruebas de la base, scripts y pruebas de código. Las pantallas corren con la
  base simulada: un cambio en lo que devuelve la base lo atrapan las pruebas de la base, no estas. El código de
  `supabase/functions` que la web usa (el mail con QR) sí se sigue como el resto.
- **Todas, siempre:** `npm run listo -- --completo` antes del congelamiento de cada fiesta (72 h antes) y una vez por
  semana, para atrapar lo que un cambio pudiera romper lejos de donde se tocó. `--todo` hace lo mismo y además corre aunque no
  haya cambios.
- **Límites conocidos:** las funciones del servidor que la web llama por dirección (`crear-pago`, `conciliar-mp`…) no se
  ejecutan en estas pruebas (Supabase simulado, `e2e/mock.ts`): las cubren sus pruebas propias y la revisión de plata.
  Una prueba que navegue desde un archivo auxiliar (no desde el `.spec.ts`) no se ve: hoy no hay ninguna. Una prueba que
  entra al panel o a `/staff` y pasa a la web con un clic cuenta solo para su zona: hoy no hay ninguna así.
  Si cambia `impacto.mjs`, `listo.mjs` o `playwright.config.ts`, corren todas.
  `src/lib/impacto.test.ts` usa archivos reales: si se renombra uno citado ahí, se actualiza el nombre en la prueba.

## Delegar una tarea
1. **Escribirla** con [la plantilla](../ai/plantillas/spec-tarea.md): objetivo, archivos, permitido/prohibido, pruebas,
   criterios y cuándo frenar. Tiene que alcanzar sola: el ayudante no puede preguntar a mitad de camino.
2. **Elegir el modelo** con la tabla de `AGENTS.md`. Empezar por el más barato que alcance.
3. **Lanzarla:**
   - Dentro de la sesión: un subagente de Claude Code, con la tarea y el modelo. Si va a editar, en su propia copia de
     trabajo (`git worktree add -b 0ariell/<tarea> D:/MalaCostumbre/wt-<tarea> origin/main`).
   - Sin interfaz y de solo lectura (revisiones, preguntas):
     `MC_AYUDANTE=1 claude -p "<tarea>" --model <haiku|sonnet|opus> --effort <low|medium|high> --tools Read,Grep,Glob --strict-mcp-config --permission-mode default --output-format json`
     (en PowerShell: `$env:MC_AYUDANTE='1'` antes). Es lo mismo que hace `scripts/lib/claude.mjs`.
     El modelo usado y el costo salen en `modelUsage` y `total_cost_usd`; `scripts/lib/claude.mjs` los anota en el registro.
4. **Verificar** con evidencia propia: leer el diff y correr `npm run listo`. El resumen del ayudante no alcanza.
5. **Cerrar:** PR, unir, `ESTADO.md` (y `produccion.md` si llega a producción) y borrar la copia (`git worktree remove`).

## Trabas automáticas
Están en `.claude/settings.json` y corren solas en cada sesión de Claude dentro del proyecto:
| Cuándo | Qué hace | Script |
|---|---|---|
| Antes de cada herramienta | Bloquea leer, editar o mostrar archivos de claves (`.env`, `.dev.vars`, `*.pem`, credenciales) y comandos que las imprimen | `scripts/hooks/secretos.mjs` (reglas en `regla-secretos.mjs`, probadas en `src/lib/hooks.test.ts`) |
| Después de cada edición | Revisa al instante el archivo tocado: que el código se pueda leer (esbuild) o que las guías estén en orden | `scripts/hooks/despues-de-editar.mjs` |
| Al terminar un turno | Si quedó código cambiado, corre `astro check`; con errores, el turno no se cierra | `scripts/hooks/al-terminar.mjs` |

Además, `permissions.deny` bloquea leer y editar `.env` aunque el script fallara. Las pruebas automáticas cubren la traba de
claves, la revisión después de editar y los atajos de "al terminar"; que "al terminar" frene con errores de tipos se
comprobó a mano el 08/12 (frenó un error real), porque probarlo exige correr `astro check` sobre un proyecto roto.

Los ayudantes de solo lectura (`npm run revisar`, `npm run eval:guias`) corren sin herramientas externas
(`--strict-mcp-config`) y sin la traba de "al terminar" (`MC_AYUDANTE=1`): solo leen y contestan. Así gastan mucho menos
(la prueba de guías pasó de US$ 0,40 a US$ 0,01) y no se desvían a arreglar cosas.

## Medir
- `npm run eval:guias`: un ayudante nuevo (Haiku) contesta las [12 preguntas](../ai/plantillas/preguntas-guias.md) leyendo
  solo las guías; la nota sale sola. Verde = 12/12. Correrla después de cambiar las guías y cada mes.
- [docs/ai/evals/registro.md](../ai/evals/registro.md): cada revisión y cada prueba de guías, con resultado, modelo y costo.
- Resumen semanal: los lunes a las 9 llega al celular de los dueños la semana en números (ventas, alarmas, mails con
  error, pagos para revisar). Función `private.send_weekly_summary()`, tarea `resumen-semanal`.

## Herramientas externas
No hacen falta. Claude Code ya es el "harness" que describen las láminas: subagentes, trabas (hooks), skills, guías y
modelos a elección. Sumar otro programa agregaría piezas sin ganar nada de las 8 láminas.
