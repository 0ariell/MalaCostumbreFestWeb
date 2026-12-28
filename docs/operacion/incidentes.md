# Qué hacer si algo falla

Primero frenar el daño, después entender, después arreglar. Todo incidente con plata o gente afectada se anota en
`docs/operacion/incidentes/AAAA-MM-DD-<tema>.md` (qué pasó, a quién afectó, qué se hizo, qué cambia para que no vuelva).
Volver atrás un cambio: [volver-atras.md](volver-atras.md). La noche de la fiesta: [noche.md](noche.md).

## Dónde mirar primero
- **Errores de la web y el panel:** https://sentry.io/organizations/malacostumbre/issues/ (te llega un mail por cada error nuevo).
- **Alarmas:** llegan como aviso al celular de los dueños (compras sin QR, mails trabados, conciliación detenida y, desde el plan de
  infraestructura, funciones del servidor que fallan, la tarea de cada minuto parada y la base llenándose).
- **¿Anda todo?** `https://malacostumbrefest.com.ar/salud`: `{"ok":true}` si la web y la base contestan; si no, error 503. Es la dirección
  para un monitor (no usar la portada).
- **Fallas del Worker:** Cloudflare → Workers → `malacostumbrefestweb` → Observability; buscar `portada:`.

## La web no carga o no vende
1. Abrir `https://malacostumbrefest.com.ar` en el celular con datos (no wifi) y en una ventana privada.
2. Si la página no carga: Cloudflare → Workers → `malacostumbrefestweb` → último despliegue; volver al anterior.
3. Si carga pero no muestra entradas: Panel → Inicio → ¿la venta está abierta? ¿la fecha está visible en la web?
4. Si la base no responde: estado de Supabase (status.supabase.com) y el panel del proyecto.

## La base se llena
A los 350 MB avisa una alarma (el plan gratis de Supabase deja de guardar a los 500 MB; el 28/12/2026 usaba 52 MB). Qué ocupa:
`select relname, pg_size_pretty(pg_total_relation_size(oid)) from pg_class where relkind = 'r' order by pg_total_relation_size(oid) desc limit 10;`
Si son las visitas (`page_events`), avisa otra alarma a los 100 MB y a los 150 MB se
dejan de anotar; las ventas siguen. Para volver a medir: borrar las visitas del ataque (registro técnico, decisión 007) y correr
`vacuum full public.page_events;`. Nunca borrar datos del negocio: decide el dueño.

## Pagos con tarjeta que no se confirman
1. Panel → Transacciones → "Para revisar": pagos esperando o sueltos en Mercado Pago.
2. La conciliación corre sola (cada minuto la noche de la fiesta; cada 2 min si alguien espera su compra o el webhook
   falla; cada 10 min si no; cada 6 h sin movimiento) y recupera pagos sin webhook; "Conciliar ahora" la fuerza. Si
   recupera un pago, avisa al celular "El aviso de Mercado Pago no llegó" (webhook roto). Última corrida:
   `private.recon_heartbeat`.
3. Si el webhook rechaza (`mp_webhook_rechazado` en los logs de la función `mp-webhook`): volver a copiar la clave
   secreta del webhook (`MP_WEBHOOK_SECRET`) en Supabase y probar con "Simular notificación" en Mercado Pago.
   **No borrar el secreto para "destrabar":** dejaría entrar avisos falsos.
   Cada aviso queda guardado en `private.webhook_events` (desde el 05/12) con su firma y resultado:
   `select received_at, signature, status, error from private.webhook_events order by id desc limit 20;`
4. Un pago aprobado sin compra confirmada: unirlo a mano desde Transacciones (queda auditado).

## Transferencias
Se confirman solas si entra una transferencia con el DNI (del CUIL) o el mail del comprador y el mismo monto; si no,
Panel → Ventas → transferencias por confirmar. Nunca confirmar sin ver el dinero en la cuenta.

## Mails que no salen
1. Panel → Bandeja / Historial de mails: ¿están en cola, fallaron o salieron?
2. Tarea `enviar-mails` (cada minuto) y logs de la función `enviar-mails`. Límite del plan de Resend.
3. El QR siempre está en Mi cuenta: la persona puede entrar con su cuenta aunque el mail no llegue.

## Puerta o barra sin señal
Siguen funcionando: validan con la lista bajada y suben la cola al volver la señal (de a 200, seguidas, hasta 10.000 por vez; lo que sobre, a los 20 s).
Lo pendiente se guarda en el almacenamiento grande del navegador (IndexedDB, F7.1; si no abre, en el chico como antes):
no se pierde al recargar. Si el celular avisa "no tiene espacio", liberar espacio sin cerrar la app. Si un celular se quedó sin lista
(nunca la bajó), conectarlo a otra red un minuto. Detalle en [noche.md](noche.md).

## QR que no pasa: "QR viejo" o "QR no válido" (QR firmados, F7.2)
- **"QR viejo":** la fecha está en "Solo nuevos" y la persona mostró el QR de antes (mail viejo o captura). Que abra
  Mis entradas (ahí está el nuevo) o buscarla por DNI. Si pasa con mucha gente: Panel → Datos del evento → QR de las
  entradas → **Nuevos y viejos**, y que las puertas toquen "Actualizar lista".
- **"QR no válido" con un QR nuevo (empieza distinto al de antes):** la entrada se transfirió o se repartió después de
  bajar la lista. "Actualizar lista" con señal; si no hay, buscar por DNI.
- **Los QR nuevos no aparecen** (Mis entradas sigue mostrando el de antes): la firma la hace la función `qr-firmar`;
  mirar sus logs. Mientras tanto todo sigue con el QR de siempre (en "Nuevos y viejos" no cambia nada para la gente).

## La puerta dice que el QR es del bus, del estacionamiento o para retirar
- Mostraron el QR de un adicional: pedir el de la entrada (Mis entradas o el mail). Si no tiene, no compró entrada.
- Si a todos les da "Es una entrada", ese celular quedó controlando adicionales: tocar **Volver a la puerta**.

## Incidentes anteriores
- [2026-11-16 · Pagos](incidentes/2026-11-16-pagos.md) (compras Gasolina y General entregadas a mano; scripts al lado).
