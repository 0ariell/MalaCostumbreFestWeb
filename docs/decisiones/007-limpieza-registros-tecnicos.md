# 007 · Limpieza de registros técnicos

- **Fecha:** 30/11/2026 ("borrá lo que quieras").
- **Qué:** se pueden purgar con retención automática los registros técnicos que no son del negocio: historial de tareas
  programadas (`cron.job_run_details`), corridas de conciliación (`recon_runs`), analítica detallada de la web
  (`page_events`, resumida por día antes de borrar) y respuestas HTTP de `pg_net`.
- **No incluye** ventas, pagos, entradas, personas, auditoría ni cajas.
- **Por qué:** ocupan la mitad de la base.
- **Cómo se revierte:** se apaga la purga (`cron.unschedule`); lo purgado no vuelve.
