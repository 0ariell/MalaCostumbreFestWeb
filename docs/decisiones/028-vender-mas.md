# 028 · Comprar sin contraseña y otras mejoras para vender más

- **Fecha:** 28/12/2026. Después del análisis de código y negocio, el dueño contestó "Todo" a las mejoras propuestas para
  antes de la fiesta del 16/01.
- **Comprar con un código:** quien no tiene cuenta completa sus datos en la misma pantalla del pago y confirma su mail con un
  código. La cuenta queda creada (sin contraseña) y la compra sigue sola si el total no cambió. También se puede ingresar
  con código. Sigue siendo obligatorio el mail confirmado: no hay compra anónima.
- **Novedades:** una casilla opcional, sin marcar, al comprar o registrarse. Se cambia en Mi cuenta → Datos y queda la fecha
  en que la aceptó. Panel → Personas copia solo mails que aceptaron **y** están confirmados.
- **Recordatorio:** desde el mediodía anterior a la noche, un mail con sus QR a cada titular con mail. Hasta 60 por día
  (`private.mail_state.reminder_daily_max`; 0 lo apaga), porque el plan gratis de Resend manda 100 por día.
- **Públicas:** el dueño ve visitas, compras y última entrada de cada una; ellas tienen una imagen con su QR y mensajes listos.
- **Invitar amigos** después de pagar. Si la compra vino por una pública, el link la sigue nombrando.
- **Seguridad:** si alguien había registrado antes ese mail sin confirmarlo, al entrar con el código su contraseña deja de
  servir; por eso el mail que pide la compra trae solo el código, sin link. El segundo paso de los dueños (F9.1) no cambia, y el
  botón del código no aparece cuando se entra desde el panel.
- **Textos:** la pregunta del QR gratis sale solo si la fecha tiene; la de reembolsos apunta a la página correcta; se quitó "Texto en
  revisión legal" de Arrepentimiento; los dos segundos de la portada quedan solo para la primera vez en cada navegador.
- **Quedó afuera:** avisarle por mail a la pública cuando alguien compra con su link, para no gastar el cupo de mails.
- **Cómo se revierte:** encabezado de `20261228120000_mejoras_de_venta.sql` y revertir el PR.
