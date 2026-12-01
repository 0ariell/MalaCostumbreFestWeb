> **Histórico.** Tarea de la misión RRPP (octubre 2026, con Orca). No describe el sistema actual. Lo vigente está en [docs/README.md](../../README.md).

# Tarea: arreglos de navegador del sistema RRPP

Asignada a: Codex (sandbox, `gpt-6.1-sol` · `medium`) en el worktree `rrpp`. Coordinador: director. 2026-10-26.

## Contexto mínimo
Hallazgos confirmados por el director (detalle en `C:/Users/arlmp/AppData/Local/Temp/mc-rrpp/filtro-front.md` y
filas F1–F12 de `.../informe-F.md`, en la misma carpeta que el informe del servidor). En paralelo, otro worker agrega en la base:
- `rpc promoter_public(p_event uuid, p_code text)` → `{"name": string, "can_sell": boolean}` o `null`, para anon y logueados.
- El checkout rechaza un código inexistente o inactivo con un error que contiene "Podés continuar sin código."

## Qué arreglar
- **F1** "Te atiende X" / "De parte de X": cuando hay código (link o campo), pedir `promoter_public` y mostrar el nombre.
  Si la llamada falla, no se muestra nombre y la compra sigue igual (nunca bloquear la compra por esto).
- **F2** Si `promoter_public` devuelve `null` o `can_sell=false`, avisar antes de pagar ("Ese código no existe o no está
  activo") y ofrecer seguir sin código. Si no hay señal, no bloquear: el servidor decide.
- **F3** En modo código bloqueado (llegó por link), botón "Quitar código" visible y con teclado.
- **F4** `captureRefFromUrl` (`src/lib/data/cart.ts`): recortar barras finales del slug (`/r/juani/` funciona).
- **F6** `Publicas.tsx`: el avance de objetivos usa `checkedIn` cuando `board.basis === 'ingresadas'` (como `Ranking.tsx`).
- **F7** Modal de pago: no se puede cerrar mientras guarda; tras error o timeout, recargar el tablero antes de reintentar.
- **F8** Cambiar modo o base de objetivos pide confirmación (explicando que cambia lo que se le debe a todas).
- **F9** Errores de carga en Ranking, GoalRewards y Publicas: estado de error visible con reintento; un premio cuya carga
  falló no muestra "Canjear".
- **F12** `LinksVenta.tsx`: si el usuario no es una de las públicas, mostrar siempre el selector de pública.

## Flujo obligatorio de UX (AGENTS.md)
Leé `PRODUCT.md`, `DESIGN.md` y las skills `impeccable` y `web-design-guidelines` como archivos (`.claude/skills/`).
Usá tokens y primitivas existentes (`src/styles/global.css`, `src/components/ui/`). Cambios mínimos: no rediseñes pantallas.

## Permitido / prohibido
- Permitido: `src/**`, `e2e/**` y tests unitarios.
- Prohibido: `supabase/**`, edge functions, reglas de negocio de cobro, bibliotecas nuevas, `.env`, red.

## Pruebas (con `npm.cmd` / `npx.cmd`)
- `npm.cmd test` y `npx.cmd astro check` en verde.
- Tests nuevos: unitario de F4 (barra final) y F6; e2e para F1/F2/F3 con mocks de `promoter_public` en
  `e2e/fixtures` (anónimo, código inexistente, quitar código) y F7/F8 si es razonable.
- `npm.cmd run build` y `npx.cmd playwright test` (e2e). Si Playwright no puede abrir el navegador dentro del sandbox,
  reportalo como bloqueo con el error exacto (el director lo corre afuera); no inventes evidencia.

## Aceptación
F1–F4, F6–F9 y F12 hechos con pruebas; unitarias y `astro check` en verde; informe con capturas o el bloqueo exacto.

## Informe
`C:/Users/arlmp/AppData/Local/Temp/mc-rrpp/informe-arreglos-navegador.md`, con `--report-path`.
Mensajes a Orca entre comillas simples y en texto plano. Dudas: `orca orchestration ask`.
