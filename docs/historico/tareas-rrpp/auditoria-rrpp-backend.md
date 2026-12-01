> **Histórico.** Tarea de la misión RRPP (octubre 2026, con Orca). No describe el sistema actual. Lo vigente está en [docs/README.md](../../README.md).

# Tarea: auditoría del sistema RRPP · base de datos y funciones (solo lectura)

Asignada a: Codex (sandbox, `gpt-6.1-sol` · `high`) en el worktree `rrpp`. Coordinador: director (Claude). 2026-10-26.

## Objetivo
Encontrar errores, huecos de seguridad y diferencias con las reglas de negocio en la parte de servidor del
sistema de públicas (RRPP). No arreglar nada: solo informar con evidencia.

## Reglas de negocio de referencia
`docs/14-plan-negocio.md` §4 (link, comisiones, objetivos, ranking, privacidad, liquidación),
`docs/11-links-de-venta.md`, `docs/15-senas-y-premios.md`, `docs/05-seguridad.md`.

## Archivos
- `supabase/migrations/*.sql` (en orden). Una función o política puede redefinirse varias veces:
  auditá SIEMPRE la última definición y citá esa (archivo:línea).
- `supabase/pendientes/*.sql` (todavía no aplicadas: marcalo así).
- `supabase/functions/crear-pago/`, `mp-webhook/`, `devolver-pago/` (atribución y estados de orden).
- `supabase/tests/*.sql` (qué cubren y qué no).

## Qué revisar
1. **Atribución:** cómo se guarda la pública en la orden. ¿El comprador puede forzar o falsificar el código?
   ¿Se valida que la pública exista, esté activa y tenga ventas habilitadas? ¿Una pública puede atribuirse ventas propias o ajenas?
2. **Comisiones:** % de mesas y vouchers (por producto y por defecto), VIP gratuita, QR gratis sin comisión;
   devoluciones, anulaciones, efectivo y webhooks repetidos no deben duplicar ni dejar comisiones viejas.
3. **Objetivos:** modos escalón más alto / acumulados; cuenta solo pagadas y no devueltas (u opcionalmente
   ingresadas); un pase de N personas cuenta N; objetivo especial por persona; canje de premio sin doble cobro.
4. **Liquidación:** marcar pagado con monto y fecha, tope, historial, sin pagar de más ni dos veces; quién puede.
5. **Privacidad (RLS y funciones):** una pública ve solo su plata y sus compradores; el ranking muestra cantidades,
   no plata ni datos de compradores ajenos. Revisá `promoter_board`, vistas y funciones `security definer`.
6. **Links de venta, reservas y señas:** creación, reserva, seña → saldo, vencimiento y liberación de cupos.
7. **Permisos:** quién puede ejecutar cada RPC del sistema y si la verificación de rol está dentro de la función.
8. **Consistencia entre capas:** cómo calculan comisiones, objetivos y ranking el SQL y `src/lib/domain/reports.ts`
   e `insights.ts`. Si difieren, el panel muestra un monto distinto del que se liquida.
9. **Devoluciones:** en `mp-webhook` y `devolver-pago`, ¿una devolución total o parcial descuenta comisión y conteo de
   objetivos? ¿Qué pasa si se devuelve después de marcar pagado (saldo negativo, saldo a favor del evento)?

## Permitido / prohibido
- Permitido: leer archivos, `git log`/`git show`, `rg`. Escribir solo tu informe en tu carpeta temporal.
- Prohibido: editar el repo, instalar, build, conectarse a Supabase o a cualquier servicio, leer `.env`.

## Resultado esperado
Informe en un archivo de tu carpeta temporal (lo pasás con `--report-path`) con:
- Una fila por hallazgo: id (B1, B2…), severidad (crítica/alta/media/baja), área (1–9), archivo:línea de la
  definición vigente, escenario concreto (quién hace qué y qué pasa), regla de negocio afectada y recomendación.
- Columna "reproducible": el SQL o los pasos mínimos para un test que falle por el hallazgo.
- Tabla "función o política → última definición (archivo:línea) → quién puede ejecutarla".
- Lo que verificaste y está bien (breve), para no re-auditarlo.
- Huecos de pruebas en `supabase/tests`.

## Aceptación
Las 9 áreas revisadas; cada hallazgo con evidencia citable y escenario; sin cambios en el repo (`git status --short` vacío).

## Bloqueos
Si algo depende de datos reales o de correr la base, marcalo como "a confirmar" con el motivo y seguí.
Pregunta bloqueante: `orca orchestration ask`. Mensajes a Orca: texto plano entre comillas simples.
