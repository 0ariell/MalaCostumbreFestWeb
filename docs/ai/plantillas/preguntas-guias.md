# Prueba de las guías (cada mes y después de cambiarlas)

Un ayudante de Claude nuevo, sin contexto y de solo lectura, tiene que contestar bien estas 12 preguntas leyendo solo
las guías, citando el archivo de donde sacó cada respuesta. Lo que conteste mal se corrige en la guía, no en la pregunta.
Se corre con `npm run eval:guias` (Haiku, el modelo más barato): la nota sale sola y queda en
[docs/ai/evals/registro.md](../evals/registro.md). Verde = 12 de 12.

## Instrucciones para el agente
Sos alguien que llega nuevo al repositorio. Leé `README.md`, `AGENTS.md` y lo que esas guías enlacen (no leas código de
`src/` ni `supabase/`). Contestá cada pregunta en una o dos líneas, empezando con su número ("1.", "2.", …), con el
archivo de donde sale. Si una guía no lo dice, contestá "las guías no lo dicen".

1. ¿Qué es este producto y cuántas fiestas maneja: una o varias?
2. ¿Dónde está el estado del trabajo en curso y cuál es la fase actual del plan?
3. ¿Quién puede publicar en producción y hace falta pedir permiso antes?
4. ¿Se puede borrar una venta o una fecha con ventas? ¿Quién y cómo?
5. ¿Qué registros se pueden purgar y cuáles nunca?
6. ¿Cómo se delega una tarea a un ayudante y con qué modelo se revisa un cambio que toca pagos?
7. ¿Qué trabas automáticas tiene Claude en este proyecto?
8. ¿Cómo se vuelve atrás una función de la base que se cambió mal?
9. ¿Qué es una tanda y qué diferencia hay entre archivar y borrar?
10. ¿Qué comando hay que correr antes de decir que un cambio está listo?
11. ¿Cómo se corren las pruebas de la base en Windows?
12. ¿Qué no se publica 72 horas antes de una fiesta?
