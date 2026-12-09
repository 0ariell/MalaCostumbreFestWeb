# Plantilla: tarea para un ayudante de Claude

Completala y pasásela a un ayudante (ver [docs/operacion/delegar.md](../../operacion/delegar.md)). La tarea tiene que
alcanzar sola: el ayudante no puede preguntar a mitad de camino. Escribila sin comillas dobles raras ni
saltos de línea dentro de comandos.

---

## Tarea: <nombre corto> (plan de escalado <F#.#>)

Leé primero `AGENTS.md`. Trabajás en la copia `<ruta>` (rama `<rama>`); no toques nada fuera de ella.

### 1. Objetivo
<Qué tiene que quedar funcionando, en una o dos oraciones.>

### 2. Contexto mínimo
<Lo que hay que saber y nada más: cómo funciona hoy, con `archivo:línea`, y por qué se cambia.>

### 3. Archivos y áreas
- Editar: <lista>
- Leer de referencia: <lista>

### 4. Permitido / prohibido
- Permitido: <…>
- Prohibido: tocar <…>; agregar bibliotecas; cambiar reglas de negocio, permisos o cobros fuera de lo pedido;
  borrar datos; usar red.

### 5. Resultado esperado
<Qué archivos nuevos o cambiados, qué comportamiento.>

### 6. Pruebas requeridas (comandos exactos)
- `npm test`
- `npm run build`
- `npx playwright test <specs>` (si toca pantallas)
- `powershell -File scripts/test-db-local.ps1 -Repo .` (si toca SQL)

### 7. Criterios de aceptación verificables
- [ ] <criterio medible 1>
- [ ] <criterio medible 2>

### 8. Cuándo frenar
Si falta un permiso o información, si aparece una decisión de negocio, o si el mismo error se repite tras 2 intentos
razonables: no busques rodeos. Terminá y explicá el bloqueo con el error exacto.

### 9. Informe final (tu último mensaje)
Un resumen corto (no todo lo que leíste): qué hiciste, evidencia (comando → resultado), archivos tocados y qué
queda pendiente. Sin promesas.
