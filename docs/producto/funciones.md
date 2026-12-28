# Funciones del producto (detalle)

Listado detallado de lo que hace hoy el sistema, por área. El resumen y los principios están en
[PRODUCT.md](../../PRODUCT.md); las palabras del negocio, en el [glosario](../glosario.md).

## Lo que existe hoy
- **Venta:** abrir y cerrar la venta, sectores sala común y VIP, tandas, mesas, vouchers, QR gratis hasta las 02:30, QR
  grupal, pago por MP o transferencia, cornudo/infiel.
- **Precios y entradas:** cada entrada muestra sus tandas a la vista; el precio y el cupo se cambian tocándolos, y lo
  demás en "Editar entrada" o en la flecha de cada tanda. "Nueva entrada" ofrece modelos (general con tandas, mesa,
  voucher VIP, QR gratis) y crea la entrada con todas sus tandas de una vez.
- **Adicionales** ([decisión 023](../decisiones/023-adicionales.md)): "Nueva entrada" → Adicional carga un bus, un
  estacionamiento o algo para retirar (con talles si hace falta). En el menú "⋯" de una entrada, "Adicionales que lleva"
  define qué hay que elegir sí o sí. En la web van aparte y se ofrecen también en el pago; en Escaneos se ve cuántos se usaron.
- **Hora de cierre y lugares guardados** ([decisión 024](../decisiones/024-lugares-guardados.md)): tocando el precio de una tanda o
  adicional se pone "Se vende hasta" (el bus, antes de salir). La fila dice cuántos lugares están guardados para premios y regalos.
- **Mesas:** cada mesa es única (cupo 1, con su nombre). No se avisa "quedan 1": en el panel figura disponible,
  reservada (esperando el pago) o vendida. Para sumar mesas se carga una por una.
- **Orden de las entradas:** Panel → Precios y entradas → menú "⋯" del encabezado → Ordenar. Se suben y bajan con
  flechas, por sector (Sala común y VIP, como en la web); se guarda de una vez. Las tandas no cambian.
- **Invitado** (Panel → Accesos del equipo, rol "Invitado"): alguien que solo mira UNA fecha. El dueño le prende por
  persona y por fecha cuatro interruptores, todos apagados al invitar: Ventas y plata, Ingreso, Barra y Compradores
  (datos personales: pide confirmar). Su inicio es "Lo que podés ver"; no vende, no escanea, no cobra ni edita, y no se
  copia a otras fechas. Cada cambio queda en el historial (`invitado.permisos`).
- **Segundo paso de los dueños (F9.1):** un dueño entra con contraseña y un código de 6 números de una app del celular
  (Google Authenticator, Authy…). La primera vez el panel le pide activarlo (QR o clave a mano); después, el código. La
  base no le da poderes de dueño a una sesión sin ese paso si la cuenta ya lo activó (y a ninguna cuando "estricto" está
  prendido). En la puerta y la barra solo se pide el código si ya está activado y hay señal.
- **Equipo y cuentas:** "Quitar acceso" apaga el acceso (se devuelve con el interruptor); "Quitar del equipo" (Accesos
  del equipo → Ajustes) borra el rol en esa fecha, solo si ahí no tiene ventas, escaneos, cajas, cobros, pagos, premios
  ni lista; "Cancelar invitación" borra una invitación pendiente. "Borrar cuenta" (Usuarios registrados y Ajustes del
  equipo, solo dueños; y "Borrar mi cuenta" al final de Mi cuenta → Datos) borra el login y los datos personales: sus
  compras y entradas quedan a nombre de "Cuenta eliminada". Se confirma escribiendo el mail y no se puede si es dueño,
  tiene caja abierta, saldo, seña o compra pendiente, comisiones o efectivo sin rendir, o entradas para una fecha que no
  pasó. Todo queda en el historial.
- **Públicas** (link de 7 días, comisión, objetivos, ranking), **beneficios** por link, **compradores**, **bloqueados**,
  **equipo**, **auditoría**.
- **Borrar** (solo dueños, queda en la auditoría): una fecha, una entrada, una tanda, un producto de la carta, un
  beneficio o un objetivo se pueden borrar para siempre solo si no tienen ventas, cobros ni historial. Si los tienen, el
  panel lo dice y ofrece archivar, cerrar la venta, apagar o pausar. La fecha y la entrada piden escribir el nombre.
  Una **fecha terminada con ventas** se puede borrar igual desde ¿Qué fecha? → ⋯ (nombre + "Ya devolví todo"): desaparece
  del panel y de la web, sus ventas quedan guardadas y se restaura desde "Fechas borradas". Se niega mientras quede algo
  pendiente (compras, arrepentimientos, pagos sin unir, cajas abiertas) ([decisión 017](../decisiones/017-borrar-fecha-con-ventas.md)).
- **Plano de mesas:** si la fecha tiene plano, en la web sale en VIP (para elegir mesa tocándola) y en La noche. Cada
  mesa vendida se apaga con el número tachado y sigue diciendo el precio que tenía (el de la última tanda que vendió, o
  el de la primera si se vendió por fuera); con todas vendidas, la sección VIP dice "Sold out". Una mesa vendida por fuera de la web (en mano, por WhatsApp) se marca en Panel → Precios y
  entradas → el "⋯" de la mesa → "Marcar como vendida por fuera": figura vendida y la base no deja comprarla; se puede
  volver a poner a la venta. Si necesita sus QR, se regalan por Beneficios.
- **Ventas por fuera:** categoría propia en Transacciones y filtro en Precios y entradas. Muestra las mesas marcadas y
  su capacidad. El dueño registra el importe recibido y el medio (Otro, efectivo o transferencia): ese cobro suma al
  recaudado del inicio una sola vez. La marca sola no inventa un ingreso; cambiar el precio de catálogo no modifica lo
  cobrado. Registrar el cobro no emite QR ni modifica ventas web.
- **Transacciones** (Panel → Transacciones, pestañas Todo, Entradas, Barra, Vendidas por fuera y Transferencias; "Todo"
  junta entradas y barra con el detalle separado, y "Transferencias" muestra las transferencias de las dos con el total
  para comparar con el banco, contando en la barra solo la parte pagada por transferencia): cada cobro dice si está
  *verificado* (el sistema lo registró) y si está *conciliado* (el pago apareció en Mercado Pago). Cada 2 minutos se
  concilia solo; también hay "Conciliar ahora". Si no aparece el pago queda "Error en conciliación" y el dueño lo une a
  mano a un pago, lo da por bueno con una nota o descarta pagos ajenos. Arriba muestra lo que hay que revisar (errores,
  pagos esperando, pagos sueltos en MP), cuánto entró (cobrado, neto después de la comisión de MP, promedio, devuelto o
  anulado), las ventas por hora o por día con el pico, y de dónde vino: medio de pago, tipo de entrada y pública
  (Entradas) o producto, barra y barman (Barra). Período a un toque (la noche de la fiesta, 24 h, 7 y 30 días, todo) y
  descarga en CSV de lo filtrado.
- **Escaneos de QR** (Panel → Escaneos de QR): cada QR leído en la puerta o la barra queda anotado: si pasó o por qué no
  (ya había entrado, QR trucho, vencido, bloqueado, fuera de horario), de quién es, tipo, saldo, quién escaneó, en qué
  puerta y si fue sin señal. Desde un escaneo se ve todo el historial de esa entrada. Arriba: cuánta gente está adentro
  de cuántas entradas vendidas (y por tipo), cuántos QR distintos ya se escanearon (un grupo o mesa es un QR) y cuántas
  lecturas hubo en total, cuántos entraron en los últimos 15 minutos, el pico, los rechazos y los ingresos sin señal;
  los ingresos y rechazos cada 15 minutos, por qué se rechazan (con qué hacer), por puerta y por quién escanea. En
  Barra: lecturas, personas y saldo promedio. Se actualiza solo cada 15 segundos y se descarga en CSV.
- **Barra:** carta en secciones (Tragos, Promos, Combos —botella + speed/jugo y las promos de 2 botellas—, Botellas,
  Cervezas, Sin alcohol), saldo y beneficios por QR, funciona sin señal. En la compu la carta usa todo el ancho y el
  cobro (QR del cliente, pedido, total, Efectivo y Transferencia) flota abajo a la derecha, angosto. Cada barman cobra
  desde su propia caja: la abre con el fondo que le dieron y la cierra contando la plata a ciegas (el servidor compara).
  Deshacer una venta pide motivo y solo se puede en 5 minutos; después lo resuelve un encargado o un dueño. El encargado
  retira plata de las cajas durante la noche. Los productos que se cuentan (botellas, cervezas) se cuentan al abrir y al
  cerrar: el sistema compara con lo vendido y muestra cuántas faltan. El dueño ve todo en Panel → Control de barra, con
  alertas. **Ganancia de bebidas cerradas:** en Barra: carta y ventas se carga "Nos sale" (costo por unidad) en
  botellas, combos y cervezas (los tragos se dejan vacíos; el costo solo lo ven los dueños). Control de barra muestra lo
  cobrado, lo que nos salió y la ganancia, total, por producto y por caja; lo cobrado descuenta los beneficios y no
  cuenta ventas anuladas. Gastar saldo no pide confirmar el DNI: el QR lo tiene la persona y, si se lo pasó a otro, es
  su decisión. **En vivo:** una caja puede usar un celular como escáner y una compu como pantalla de cobro, conectados
  al instante (Supabase Realtime, canal privado por caja): lo que escanea el celular aparece en la caja, el pedido se ve
  en los dos y al cobrar el celular se entera. Con el mismo usuario se conectan solos; con otro, el celular escanea el
  código de la caja (menú → Conectar un celular). Con **Escáner fijo** prendido, la cámara del celular queda abierta y
  lee un cliente tras otro sin tocar nada (se recuerda en ese celular).
- **Entorno de pruebas** (Panel → Entorno de pruebas, solo dueños): una "fiesta de prueba" aparte, copia de la real
  (entradas, tandas y barra) sin ventas. Se entra desde el panel o desde malacostumbrefest.com.ar/prueba; mientras tanto
  arriba hay una franja amarilla "MODO PRUEBA" y un marco amarillo. Adentro: crear usuarios ya validados con un botón
  (cliente, puerta, barra, pública, organizador, dueño), entrar como cada uno y volver a la cuenta propia, Mercado Pago
  simulado (aprobar o rechazar), "Dar por pagada" cualquier compra pendiente, ver los mails que se hubieran mandado (no
  salen). También copia los cupones, las comisiones y objetivos generales de públicas, los regalos (con links nuevos sin
  usar) y los bloqueados, y suma ejemplos: cupones PRUEBA10, PRUEBA50, MENOS5000, AGOTADO y uno al azar, un regalo de
  cada tipo y un DNI bloqueado (11111111); todo se ve en la misma sección. Los QR de prueba no pasan en la puerta ni la
  barra reales y viceversa; nada de la prueba se concilia con Mercado Pago. "QR para escanear" muestra cada QR de la
  prueba en grande, uno por uno (filtros: con saldo, sin saldo, grupo o mesa, ya entraron, bloqueados o anulados) y dice
  qué tendría que pasar al escanearlo. "Empezar de cero" cierra la prueba anterior (no borra nada) y abre una nueva.


## Varias fechas (desde el 18/11/2026; ampliado el 29/11/2026)
- **Fechas:** cada fiesta es una fecha con su lugar, su catálogo, su equipo habilitado y su venta. El panel pregunta
  "¿Qué fecha?" y todo lo que se ve es de esa fecha; "Nueva fecha" copia desde otra ("Solo entradas" u "Operación completa").
- **Web por fecha:** la portada muestra la próxima fiesta vigente (la elige la base, `public_home`), o "Próximamente";
  cada fecha tiene su link (`/fecha/27-11`), su vista previa al compartir y se puede ocultar de la web.
- **Oferta del servidor:** la base dice qué tanda vende ahora, con qué cargos y cuánto se puede comprar (`event_sale_offer`);
  la compra vuelve a calcular todo y, si el total cambió, la reserva se deshace y el comprador revisa.
- **Intentos de compra:** cada intento tiene su clave; si Mercado Pago no responde a tiempo, el mismo intento recupera su
  reserva hasta que vence. Una transferencia recupera el mismo vencimiento y datos bancarios.
- **Comprar sin contraseña ([decisión 028](../decisiones/028-vender-mas.md)):** en `/checkout`, quien no ingresó completa sus
  datos y confirma el mail con un código; la compra sigue sola si no cambiaron las entradas, el total ni el medio de pago, y si
  usó un cupón revisa el descuento antes. En `/login`, "Entrar con un código" (no para el panel).
- **Novedades:** casilla opcional al comprar o registrarse; se cambia en Mi cuenta → Datos.
- **Recordatorio a compradores:** desde el mediodía anterior y hasta 2 horas antes, un mail con sus QR (hasta 60 por día).
- **Después de pagar**, "Invitar a mis amigos" comparte la fecha y conserva la pública de la compra.
- **Públicas:** el dueño ve en Panel → Públicas "Quién está compartiendo"; cada pública tiene en Inicio su imagen para historias y
  mensajes listos.
- **Mis entradas:** lista las compras de todas las fiestas de la cuenta, con el detalle de cada una.
- **Deshacer un ingreso** (Panel → Compradores, solo dueños): si se marcó por error, la entrada vuelve a valer. El ingreso
  original y quién lo deshizo quedan anotados; con la fiesta terminada no se puede ([decisión 027](../decisiones/027-deshacer-ingreso.md)).
- **QR quieto frente a la cámara:** después del verde no se relee hasta que sale de la cámara 2 segundos, y
  a los 6 segundos la pantalla vuelve a "Listo".
- **Arrepentimientos:** el pedido se une a la compra del número que escribió la persona; si hay dudas, queda sin unir para
  buscarla a mano. "Resuelto" solo avisa por mail: la devolución se hace antes.
- **QR por fecha:** un QR solo pasa en la puerta y la barra de su fiesta.
- **Dispositivos:** Operación muestra lo último que reportó cada celular de puerta o barra y si confirmó su cola al día.
- **Editar la web:** la marca y cada fecha tienen su contenido publicado (textos, colores, secciones, portada); se edita en
  Panel → Entradas y web → Editar la web, con vista previa, historial y "Qué cambia" antes de publicar.
- **Plano del lugar:** cada fecha tiene el suyo, como dato (F6.3). Se arma en Panel → Datos del evento → Plano del
  lugar: se sube la imagen, se agregan las mesas (o "Sumar las mesas que faltan"), se arrastran a su lugar (y de la esquina, para
  agrandarlas) y a cada una se le pone número, forma, tamaño y la entrada de mesa que la vende; "Mismo tamaño en todas"
  las iguala. Una mesa sin entrada es solo dibujo.
- **Lugares guardados** (F6.4, solo dueños): en Datos del evento → Lugar guardado se guarda el lugar de la fecha con un
  nombre (dirección, aforo, entradas con tandas, precios y cupos, topes por sector y plano con sus mesas; nada de ventas
  ni personas). Con el mismo nombre se actualiza. En Nueva fecha, "Lugar guardado" completa lugar, dirección y aforo, y la
  fecha nace con esas entradas y el plano apuntando a sus mesas nuevas (reemplaza "Entradas y precios" de la otra fecha).
  Si la fecha no tiene entradas, también se puede cargar un lugar desde Datos del evento. Borrar un lugar no toca las fechas.
