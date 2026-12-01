> **Histórico.** Este documento es de una etapa anterior y no describe el sistema actual. Lo vigente está en [docs/README.md](../README.md).

# 12 · Plan maestro: de hoy a la noche del 20/11

> **Única fuente de verdad del proyecto.** Ordena el [roadmap original](07-roadmap.md) para la versión real.
> Escrito para personas que **no son técnicas pero quieren el control total**. Cada paso dice qué es, por qué importa, quién lo hace y **cómo saber que está terminado**.
>
> Hoy: lunes 13/10/2026. Fiesta: viernes 20/11/2026 en Sucht. Quedan **5 semanas y media**.

---

## 0. Las piezas, en criollo

| Pieza | Qué es | Dónde la manejan | ¿Gratis? |
|---|---|---|---|
| **GitHub** | Donde vive el código. Cada cambio queda registrado y se puede deshacer. | github.com → repo `MalaCostumbreFestWeb` | Sí |
| **Cloudflare** | Donde vive la web. Cada cambio aprobado en GitHub se publica solo en ~1 minuto. | dash.cloudflare.com → Workers → `malacostumbrefestweb` | Sí (100.000 visitas/día) |
| **Supabase** | La base de datos y las cuentas de usuario (quién es quién, qué compró, qué puede ver). | supabase.com → proyecto `tdjcdjnonufvieicazxz` | Sí (500 MB, 50.000 usuarios/mes) |
| **Mercado Pago** | Cobra las entradas online y le avisa al sistema cuando un pago se aprueba. | mercadopago.com.ar → Tus integraciones | Cobra comisión por venta |
| **Resend** | Manda los mails (confirmar cuenta, recuperar contraseña, la entrada). | resend.com | Sí (100 mails/día, 3.000/mes) |
| **El panel** | La parte de la web donde ustedes controlan todo (`/panel`). | La propia web | — |

> ⚠️ Los límites gratis son los publicados por cada servicio a la fecha. **Confirmalos en su página de precios** antes de abrir la venta (etapa 6).

---

## 1. Estado verificado hoy (13/10)

Probado por Claude sobre la web publicada, en celular (390 px) y compu (1280 px), más compilación, 32 pruebas automáticas y las pruebas de base de datos.

| Área | Estado | Detalle |
|---|---|---|
| Web publicada | ✅ Funciona | Todas las páginas cargan, sin errores de consola, sin desbordes en el celular. |
| Cuentas (registro, ingreso, recuperar contraseña) | ✅ Conectadas a Supabase | Faltan los mails propios (hoy usa el envío de prueba de Supabase, muy limitado). |
| Seguridad de la base | ✅ Sólida | Cada persona ve solo lo suyo. Nadie se puede dar permisos solo. Los pagos solo los confirma el servidor. |
| **Dueño (owner)** | ✅ Primer owner (13/10) | Falta sumar al segundo socio. |
| **Configurar desde el panel** | ✅ Listo (13/10) | Corrección aplicada en Supabase y probada en la base real. El panel ya guarda evento, entradas, tandas, carta, comisiones y bloqueados. Precios ocultos al público hasta publicar. |
| Evento | ⚠️ Borrador | Existe, pero está oculto al público y sin entradas ni precios cargados. |
| Venta online | ❌ Cerrada a propósito | El checkout dice "todavía no está habilitada". → **Etapa 3**. |
| Puerta y barra | ❌ Cerradas a propósito | Muestran "todavía no habilitado". → **Etapa 7**. |
| Mails | ⚠️ Preparados, apagados | Falta el dominio. → **Etapa 4**. |
| **Chequeos automáticos de GitHub** | ❌ **Nunca corrieron** | Los 160 intentos dieron `startup_failure`: GitHub Actions no arranca en la cuenta. Hoy cualquier cambio se publica sin control automático. → **Etapa 1, paso 1.4**. |
| Legal | ⚠️ Borradores | Términos y privacidad sin revisar por un abogado. Falta el botón de arrepentimiento (obligatorio). → **Etapa 5**. |

**Lo que se arregló en esta revisión** (ver la PR de esta etapa):
- El cartel de error "Todavía no hay un evento publicado" salía arriba de **todas** las páginas, incluso en Términos y en el login. Ahora la web muestra un estado de "la venta abre pronto" solo donde corresponde.
- Los botones del panel claro tenían texto negro sobre violeta (contraste insuficiente). Ahora el contraste cumple WCAG AA.
- Registro e ingreso: validación al salir de cada campo, errores en castellano y al lado del campo, fecha de nacimiento fácil de cargar y pantalla de "revisá tu mail" en vez de un aviso que se va solo.
- Panel: página **Puesta en marcha** (`/panel/estado`) con la lista de lo que falta y el progreso, y aviso de "modo lectura" mientras no se aplique la etapa 2.
- Pie de página con **Botón de arrepentimiento** y su página.

---

## 2. Reglas para tener el control (aunque no sean técnicos)

1. **Todo cambio entra por una PR (pedido de cambio) en GitHub, con descripción en castellano.** Nada se escribe directo en `main`. Si algo sale mal, se vuelve atrás con un botón (*Revert*).
2. **Nada se aprueba si los chequeos automáticos no están en verde** (cuando funcionen, ver 1.4). Si una PR dice "no se ejecutaron pruebas", no se aprueba.
3. **Una IA por área a la vez.** Si ChatGPT está tocando la base de datos, Claude no la toca, y al revés. Antes de pedirle algo a una, díganle qué hizo la otra (o pídanle que lea este documento).
4. **Este documento se actualiza en cada PR que cambia el estado.** Si no está acá, no está hecho.
5. **Cuentas a nombre del proyecto, con verificación en dos pasos (2FA) y al menos dos socios con acceso** en GitHub, Cloudflare, Supabase, Mercado Pago y Resend. Si una sola persona tiene la llave y pierde el celular, se frena todo.
6. **Inventario de llaves** (etapa 1.3): una planilla privada que dice qué llave existe, en qué servicio vive y quién la puede ver. **Nunca** se pega una llave secreta en un chat, un mail o el código.
7. **Antes de cada etapa, un ensayo.** Cada etapa termina con una prueba hecha por una persona, no solo por la IA.

---

## 3. Calendario propuesto

| Semana | Fechas | Etapas | Resultado |
|---|---|---|---|
| 1 | 13–19/10 | 1 · Tomar el control · 2 · Configurar desde el panel | Owner creado, precios y tandas cargados desde el panel. |
| 2 | 20–26/10 | 3 · Cobro online (modo prueba) · 4 · Dominio y mails | Compra completa con tarjeta de prueba y mail con la entrada. |
| 3 | 27/10–02/11 | 5 · Legal y fiscal · 6 · Ensayo general 1 → **abrir la venta** (propuesta: 01/11) | Venta abierta al público. |
| 4 | 03–09/11 | Venta · públicas · efectivo · 7 · Puerta y barra | Equipo vendiendo. Puerta y barra probadas. |
| 5 | 10–16/11 | 8 · Ensayo general 2 (13/11) · cierre de tandas | Todo probado con 3 celulares y sin señal. |
| — | **20/11** | 9 · La noche | — |
| 6 | 21–27/11 | 10 · Cierre | Caja cerrada, comisiones pagadas, datos resguardados. |

La fecha de apertura de la venta la deciden ustedes. Lo que no se negocia es el orden: **sin etapas 1 a 6 no se abre la venta**.

---

## Etapa 1 · Tomar el control (semana 1)

| # | Paso | Quién | Listo cuando… |
|---|---|---|---|
| 1.1 | Registrarse en la web con el mail del socio que va a ser dueño y confirmar el mail. | Socio | Puede entrar a `/mi-cuenta`. |
| 1.2 | Hacerse owner: apenas el socio confirma su mail, Claude lo hace owner con el conector de Supabase (o el socio corre `supabase/manual/01-hacerme-owner.sql` en el SQL Editor). Repetirlo para el segundo socio. ✅ **13/10: primer owner asignado** (verificado: ve el evento en borrador y puede editarlo). Falta el segundo socio. | Socio se registra → Claude | Al entrar a `/panel` ve **Puesta en marcha** y el menú completo. |
| 1.3 | Inventario de cuentas y llaves: planilla con servicio, mail dueño, quién tiene acceso, si tiene 2FA. Activar 2FA en las cinco cuentas. Sumar al segundo socio en cada una. | Socios | Cinco filas, todas con 2FA y dos personas. |
| 1.4 | **Arreglar GitHub Actions**: en GitHub → Settings → Actions → General, permitir "All actions". Si sigue fallando, revisar Billing (límite de gasto en 0 con repo privado). | Socio con la cuenta de GitHub | Una PR muestra "CI: check ✓ / database ✓". |
| 1.5 | Proteger `main`: Settings → Branches → regla para `main` que exija PR y chequeos en verde. | Socio | No se puede mergear una PR con chequeos en rojo. |
| 1.6 | Activar 2FA para el owner dentro de la web (Supabase lo soporta: TOTP con app autenticadora). Puede quedar para la semana 2. | IA + socio | El owner entra con contraseña + código. |

### 1.7 · Ajustes de cuentas en Supabase (urgente, los hace un socio en 5 minutos)

Revisado por Claude en los registros de Supabase el 13/10. Encontró dos problemas reales:

1. **Los links de los mails mandan a `http://localhost:3000`.** El "Site URL" de Supabase sigue en el valor de fábrica y la web no está en la lista de direcciones permitidas. Por eso, al confirmar la cuenta caían en una página rota (la cuenta igual se confirmaba) y el link de "olvidé mi contraseña" no llevaba a la web.
   → Supabase → **Authentication → URL Configuration**:
   - **Site URL**: `https://malacostumbrefestweb.arlmp135.workers.dev`
   - **Redirect URLs** → Add URL: `https://malacostumbrefestweb.arlmp135.workers.dev/**`
   - Cuando haya dominio propio (etapa 4), sumar también ese dominio.
2. **El envío de mails incluido en Supabase tiene un tope de pocos mails por hora para todo el proyecto.** Con los dos mails de confirmación de los socios se llenó, y el de "olvidé mi contraseña" dio `429 over_email_send_rate_limit`. Para gente real no alcanza: es la etapa 4 (SMTP propio con Resend). La web ya explica este error en castellano.
3. Recomendado: **Authentication → Providers → Email → Minimum password length = 12**, igual que la web (hoy el servidor acepta menos).

| Ajuste | Estado |
|---|---|
| Site URL y Redirect URLs | ❌ Pendiente (socio, en el panel de Supabase; el conector no puede cambiarlo) |
| SMTP propio | ❌ Etapa 4 |
| Largo mínimo de contraseña 12 | ❌ Pendiente |

## Etapa 2 · Configurar todo desde el panel (semana 1)

| # | Paso | Quién | Listo cuando… |
|---|---|---|---|
| 2.1 | ✅ **Hecho 13/10.** Migraciones `20261013135713_owner_configura_desde_panel` y `20261013140814_catalogo_oculto_en_borrador` aplicadas por Claude con el conector de Supabase. Verificado en producción: un usuario sin rol owner no puede crear entradas ni editar el evento. | Claude | ✓ |
| 2.2 | ✅ **Hecho 13/10.** El panel crea y edita entradas y tandas, carta, comisiones, datos del evento y bloqueados. No deja publicar hasta completar la puesta en marcha. Ya se puede probar con la cuenta real del owner. | Claude | Cargar una entrada desde el panel y verla en la web como vista previa. |
| 2.3 | ✅ **Hecho 13/10.** Invitar al equipo desde el panel. El acceso queda anotado por mail y se activa al registrarse, sin depender de que llegue un mail. Las públicas reciben su código y link de venta automáticamente. | Claude | Una pública invitada entra y ve **solo** sus ventas. |
| 2.4 | **Decisiones de ustedes** (ver §11): tipos de entrada, tandas, precios, cupos, cargo de servicio, saldo de barra, comisiones, cupo de invitados por pública, tope de efectivo por pública. | Socios | Todo cargado. La página Puesta en marcha lo marca en verde. |
| 2.5 | Revisión de números: la suma de cupos de todas las tandas no supera el aforo. Hay al menos 5 % de aforo libre para invitados y listas. | Socios + panel | La página Puesta en marcha no muestra alertas. |

### 2.6 · Dos dueños trabajando a la vez ✅ (13/10)

- **Mismo estado para los dos:** la Puesta en marcha y todo el panel salen de la base, no del celular de cada uno. Cada 5 segundos (con la pantalla abierta) el panel pregunta a la base si cambió algo (`data_version`, una consulta mínima) y, si cambió, se actualiza solo. Al volver a la pestaña se chequea en el momento.
- **Edición simultánea:** se guardan solo los campos que tocó cada uno. Si los dos cambian campos distintos, quedan los dos; si cambian el mismo, queda el último que guardó. Si estás editando y el otro guarda, te aparece "Tomás cambió esto" con la opción de ver lo nuevo.
- **Altas simultáneas:** el orden de tipos y tandas lo asigna la base con un bloqueo (probado con 50 altas en paralelo: 1 a 50, sin repetidos). Los nombres son únicos: si los dos crean "General", el segundo recibe "Ya hay una entrada con ese nombre".
- **Quién hizo qué:** cada formulario muestra el último cambio y quién lo hizo; el detalle completo está en Historial de cambios.

### 2.7 · Gastar lo mínimo de Supabase sin perder datos ✅ (13/10)

El plan gratis de Supabase se agota primero por **tráfico de salida** (5 GB/mes), no por cantidad de consultas. Medido con 230 entradas vendidas y la noche simulada (un ingreso cada 5 s):

| Medición | Antes | Ahora |
|---|---|---|
| Abrir el panel | 478 KB | 213 KB |
| Reabrir el panel (caché del dispositivo) | 478 KB | 1,4 KB |
| Cada cambio de otro dispositivo | 240 KB | 0,4 KB |
| Chequeo sin cambios | — | 0,7 KB |

Con 10 celulares del equipo abiertos durante 3 horas de ingreso: **antes ~5 GB (todo el mes en una noche); ahora ~30 MB.**

Cómo:
- **`updated_at` en todas las tablas** y `sync_markers(evento)`: el panel pregunta qué tablas cambiaron y baja solo las filas nuevas o modificadas.
- **Autocontrol:** si a una tabla le faltan o le sobran filas, se recarga solo esa tabla. Cada 15 minutos hay una carga completa de control.
- **Caché en el dispositivo** (solo del equipo): al reabrir se ve lo último al instante. Se borra al salir o al cambiar de cuenta.
- **Consultas adaptativas:** cada 5 s con actividad, cada 15 s tras 2 minutos sin cambios y cada 30 s tras 12 minutos. Con la pantalla apagada no consulta. Tocar la pantalla o volver a la pestaña consulta en el momento.
- **Guardar** baja solo lo que cambió. La sesión se verifica una vez por minuto, no en cada consulta.
- **Historial de cambios compacto:** guarda solo los campos que cambiaron, sin los contadores de ventas de cada tanda. Ahora se lee en castellano ("Cambió la tanda “Preventa 1” de General: precio: $15.000 → $18.000").
- No se borró ni se resumió ningún dato.

**Respaldos ✅ (13/10):**
- Todos los días a las 06:00 se guarda una copia completa del evento dentro de Supabase. Va en un esquema privado, no accesible desde la web, e incluye las claves de los QR para poder restaurar entradas. Quedan las de los últimos 14 días, en carrusel: cada día pisa la de hace 14, sin borrar nada a mano.
- En **Puesta en marcha → Copia de seguridad**, el dueño descarga una copia completa, sin claves de QR, para guardarla fuera del sistema. Conviene hacerlo antes de abrir la venta y la mañana después de la fiesta.

### 2.8 · El dueño puede hacer todo ✅ (13/10)

Probado en la base con los permisos reales del dueño (suite `26_owner_todo.sql`, 22 acciones). En producción están los 23 permisos que hacen falta.

| Puede | Dónde |
|---|---|
| Editar datos del evento y ajustes de venta; abrir la venta cuando la puesta en marcha está completa | Datos del evento |
| Crear, editar y borrar entradas y tandas (solo si no tienen ventas; las que ya vendieron no se pueden borrar) | Precios y entradas |
| Crear, editar y borrar productos de la carta | Precios de la barra |
| Crear, editar y borrar reglas de comisión | Comisiones |
| Bloquear y desbloquear DNIs | Personas bloqueadas |
| **Sumar al equipo por mail:** si ya tiene cuenta entra al instante; si no, el acceso se activa solo cuando se registra con ese mail (no depende de que llegue un mail) | Accesos del equipo |
| Quitar y devolver accesos; nunca puede quedar el evento sin dueño | Accesos del equipo |
| Ajustar cupo de invitados, tope de efectivo y a quién responde cada pública; ver su código y link de venta | Accesos del equipo → Ajustes |
| Descargar copia de seguridad | Puesta en marcha |
| Ver todo el historial de cambios, en castellano | Historial de cambios |

Lo que todavía **no** se puede, a propósito: vender, cobrar en efectivo, anotar invitados, devolver plata y controlar la puerta. Son las etapas 3 y 7: hacen falta Mercado Pago y las funciones seguras de venta.

## Etapa 3 · Cobro online con Mercado Pago (semana 2)

| # | Paso | Quién | Listo cuando… |
|---|---|---|---|
| 3.1 | Cuenta de Mercado Pago **del proyecto** (con el CUIT de quien factura), no personal. Elegir el plazo de acreditación: cuanto antes se cobra, más alta la comisión. | Socios + contador | Cuenta verificada. Saben qué % cobra MP con el plazo elegido. |
| 3.2 | Crear la aplicación (Checkout Pro) y guardar las credenciales **de prueba** en los secretos de Supabase. Nunca en el código. | Socio + IA | La llave figura en el inventario (1.3). |
| 3.3 | Función de servidor `crear-pago` (arma la preferencia con el precio de la base, no el del navegador) y `webhook-mp` (verifica la firma de MP y confirma la orden). | IA | Pruebas: precio adulterado → rechazado. Webhook repetido → no duplica entradas. Firma inválida → rechazado. |
| 3.4 | Reservas: si no paga en 15 minutos, el lugar se libera solo (tarea programada). | IA | Prueba: reserva sin pagar → a los 15 min vuelve al cupo. |
| 3.5 | Prueba completa con **usuarios de prueba** de MP: compra aprobada, rechazada y pendiente (efectivo en Rapipago). | Socio + IA | Las tres terminan en el estado correcto y en el panel. |
| 3.6 | Conciliación: reporte del panel "Ventas online" contra el reporte de Mercado Pago (mismo total, mismo número de pagos). | Socio | Cuadran al peso en la prueba. |
| 3.7 | ✅ **Hecho 13/10 (falta probar con plata real en 3.8).** Panel → **Compradores** → **Reembolsar**: devuelve el total por Mercado Pago, anula las entradas, libera el cupo y anota quién lo hizo. Solo dueños. No deja devolver dos veces ni si alguien ya entró. Arriba aparece **"Hay N pagos para devolver"** cuando entró plata sin entrada (pagó con la reserva vencida y sin cupo, o un monto distinto), con su botón **Devolver**. | IA | Prueba: devolver → MP devuelve, el QR deja de servir. |
| 3.8 | Credenciales **de producción** activadas (13/10). Falta: cargar `MP_ACCESS_TOKEN` (obligatorio) y `MP_WEBHOOK_SECRET` (recomendado: sin ella los avisos igual se verifican consultando el pago a MP) en Supabase → Edge Functions → Secrets; después una compra real de $100 con una entrada oculta "Prueba" y devolverla desde el panel. | Socio + IA | Plata real entra y sale. |

## Etapa 4 · Dominio y mails (semana 2)

| # | Paso | Quién | Listo cuando… |
|---|---|---|---|
| 4.1 | Dominio: o un subdominio gratis del que ya tienen (`malacostumbre.stcenere.com.ar`) o uno propio en NIC.ar. Conectarlo a Cloudflare. | Socio | La web abre en el dominio nuevo con candado. |
| 4.2 | Verificar el dominio en Resend (registros DNS SPF/DKIM) y activar el envío ya preparado (`docs/10-correo.md`). | Socio + IA | Llega un mail de prueba a Gmail **sin ir a spam**. |
| 4.3 | Configurar Supabase Auth para usar ese envío y las direcciones de retorno del dominio nuevo. | IA con acceso | Registro → mail → confirmar → entra. Recuperar contraseña funciona. |
| 4.4 | Mail de la entrada (con link a "Mis entradas" y el QR del mail). | IA | Llega al comprar. |
| 4.5 | **Ojo con el límite**: el plan gratis de Resend manda 100 mails por día. Si el día de apertura compran más de 100 personas, los mails se atrasan (la entrada igual está en la cuenta). Opciones: avisar en la web que la entrada está en "Mis entradas", repartir la apertura en tandas, o pagar un mes del plan Pro solo en las semanas de venta. | Socios deciden | Decisión anotada en §11. |

## Etapa 5 · Legal y fiscal (semana 3, antes de abrir)

> Esto no lo resuelve una IA: **consulten a un abogado y a un contador**. Lo que sigue es la lista de preguntas para llevarles.

| # | Tema | Pregunta concreta |
|---|---|---|
| 5.1 | **Botón de arrepentimiento** (Disposición 954/2025, que reemplazó a la Res. 424/2020) | En venta online de entradas hay 10 días corridos para arrepentirse, desde que se recibe la entrada, avisando al menos 24 h antes del evento. El botón tiene que verse desde la pantalla inicial y sin pedir registro, y hay que dar un código de trámite en 24 h. ¿Qué podemos retener (cargo de servicio, comisión de MP)? ¿Cómo lo devolvemos? El botón ya está en el pie de la web. Falta el mail del proyecto y conectar la devolución (3.7). |
| 5.2 | Términos y condiciones | Validar el borrador de `/terminos`: transferencias, reventa, suspensión, derecho de admisión, objetos prohibidos, menores. |
| 5.3 | Privacidad (Ley 25.326) | Validar `/privacidad`. ¿Hay que inscribir la base en la AAIP? ¿Cuánto tiempo guardamos los DNI y cuándo los borramos? |
| 5.4 | Facturación (ARCA) | ¿Quién emite la factura de cada entrada? ¿Monotributo o responsable inscripto? ¿Cómo se factura el efectivo de las públicas? ¿Y la barra? |
| 5.5 | Comisiones de públicas | ¿Cómo se les paga y con qué comprobante? |
| 5.6 | Con Sucht | Aforo habilitado real (¿son 400?), horario, seguro, derechos de música (SADAIC/AADI-CAPIF), qué maneja el boliche y qué ustedes (¿la barra es de ustedes o del boliche?). |

## Etapa 6 · Ensayo general 1 y apertura de la venta (semana 3)

| # | Paso | Listo cuando… |
|---|---|---|
| 6.1 | Tres personas que no conocen el sistema compran desde su celular sin ayuda. Anotar dónde dudan. | Las tres compran en menos de 3 minutos. |
| 6.2 | Una pública vende en efectivo, el organizador recibe la plata y el owner la concilia. | El panel muestra la plata en cada paso. |
| 6.3 | Transferir una entrada y probar que el QR viejo deja de servir. | El QR viejo da "NO PASA". |
| 6.4 | Prueba de carga: simular 500 personas entrando a la vez el día de apertura. | La web responde en menos de 2 s y no se vende de más. |
| 6.5 | Copia de seguridad: exportar la base y probar que se puede restaurar. Supabase gratis **no** tiene copias automáticas descargables: programar un respaldo diario. | Hay un respaldo de ayer y se probó abrirlo. |
| 6.6 | Supabase gratis **pausa el proyecto tras 7 días sin uso**. Durante la venta no pasa, pero conviene un aviso semanal automático. | Hay un chequeo programado. |
| 6.7 | Checklist **Puesta en marcha** completa → owner toca **Publicar venta**. | La web muestra las entradas. |

## Etapa 7 · Puerta y barra reales (semana 4)

| # | Paso | Listo cuando… |
|---|---|---|
| 7.1 | Escaneo real: el QR cambia cada 30 s y se valida en el servidor. Una captura de pantalla no sirve. | Prueba con captura → "NO PASA". |
| 7.2 | Modo sin señal: cada celular de puerta baja la lista antes de abrir y sincroniza al volver la señal. Una misma entrada no entra dos veces aunque se escanee en dos puertas sin señal. | Prueba en modo avión con dos celulares. |
| 7.3 | Lista de invitados por DNI, con el cupo de cada pública. | Un invitado entra buscando su DNI. |
| 7.4 | Barra: cobrar con el saldo del QR y, si no alcanza, el resto en efectivo o con QR de MP. | Prueba de cobro mixto. |
| 7.5 | **Plan B impreso**: PDF con la lista de nombres y DNI, ordenada por apellido, por si se cae todo. | PDF descargable desde el panel. |

## Etapa 8 · Ensayo general 2 (13/11)

Simulacro completo con el equipo real: 3 celulares de puerta, 2 de barra, 30 entradas de prueba, 10 minutos sin señal y una entrada transferida. **Cualquier falla de este ensayo se arregla antes del 17/11. Después de esa fecha no se cambia nada del sistema** (salvo emergencias).

## Etapa 9 · La noche (20/11)

Ver el runbook de [06 · Organización](06-organizacion.md). Lo mínimo:
- Celulares cargados, con brillo al máximo, la app de puerta abierta y la lista descargada **antes** de abrir.
- Una persona "de sistema" sin otra tarea, con este documento y los accesos.
- El PDF del plan B impreso en la puerta.
- Teléfono de contacto de cada socio a mano.

## Etapa 10 · Cierre (21–27/11)

1. Cerrar la caja: cada pública rinde, el owner concilia todo y el panel queda sin "pendientes".
2. Liquidar comisiones con el reporte del panel (exportable).
3. Conciliar Mercado Pago contra el panel (ventas, devoluciones, contracargos).
4. Exportar todo (ventas, entradas, caja, auditoría) y guardarlo en un lugar seguro.
5. Borrar o anonimizar los datos personales según lo que diga la política de privacidad.
6. Reunión de 30 minutos: qué funcionó, qué no, qué cambiar para la próxima.

---

## 10. Riesgos principales

| Riesgo | Prob. | Impacto | Cómo lo prevenimos |
|---|---|---|---|
| Se vende más que el aforo | Baja | Muy alto | La base reserva el lugar dentro de una transacción. Prueba de carga (6.4). |
| Un pago aprobado no genera la entrada | Media | Alto | Webhook idempotente + reintento + reporte diario de "pagos sin entrada" en el panel. |
| Una pública se queda con efectivo | Media | Alto | Tope de efectivo por pública, rendiciones registradas, panel de "quién debe cuánto". |
| Entradas falsas o capturas | Media | Alto | QR rotativo firmado, validado en el servidor. Una entrada se usa una sola vez. |
| Se cae internet en la puerta | Alta | Alto | Modo sin señal + PDF impreso (7.2, 7.5). |
| Los mails van a spam o no llegan | Media | Medio | Dominio propio verificado. La entrada siempre está en "Mis entradas". |
| Un socio pierde el acceso a una cuenta | Baja | Muy alto | 2FA + dos socios por cuenta + inventario (1.3). |
| Un cambio de último momento rompe algo | Media | Muy alto | Congelamiento desde el 17/11, chequeos automáticos, PRs. |
| Dos IAs se pisan | Media | Medio | Regla 3 de §2 y este documento como fuente de verdad. |
| Reclamo por arrepentimiento o defensa del consumidor | Media | Medio | Etapa 5 con abogado, botón visible, política clara. |

## 11. Decisiones que tienen que tomar ustedes

| Decisión | Opciones / nota | Decidido |
|---|---|---|
| ¿Quiénes son owner? | Recomendado: los dos socios. | — |
| Tipos de entrada y tandas | Hoy el diseño prevé General, Entrada + Barra, VIP y Mesa, con 3 tandas. | — |
| Precios, cupos y cargo de servicio | El cargo de servicio se muestra siempre antes de pagar (ley). | — |
| Comisión de públicas | % o monto fijo por entrada, con escalas (el sistema soporta ambas). | — |
| Cupo de invitados y tope de efectivo por pública | Sugerido: 5 invitados, $150.000 de efectivo sin rendir. | — |
| Política de devoluciones | Mínimo legal + qué pasa si se suspende. | — |
| Dominio | Subdominio gratis o dominio propio. | — |
| Plazo de acreditación de MP | Más rápido = más comisión. | — |
| Fecha de apertura de la venta | Propuesta: 01/11. | — |
| Límite de mails | Gratis (100/día) o un mes de Pro. | — |
| Mail de contacto del proyecto | Se usa para el botón de arrepentimiento y la ayuda. | — |

## 12. Cómo trabajar con dos IAs sin romper nada

- **Claude** (este repo + conector de Supabase desde el 13/10): código, diseño, pruebas y migraciones. Toda migración se prueba primero en Postgres local (`scripts/test-db.sh`) y recién después se aplica.
- **ChatGPT** (con acceso a Resend): si sigue participando, que avise antes de tocar la base, para no aplicar dos cambios a la vez.
- Toda migración nueva pasa primero por `supabase/pendientes/` con su prueba en `supabase/tests/`, y recién después se aplica.
- Pedido tipo para cualquiera de las dos: *"Leé docs/12-plan-maestro.md, hacé el paso X.Y, actualizá la tabla de estado y abrí una PR sin mergear."*
- **Las PRs las mergean ustedes**, después de leer la descripción y ver los chequeos en verde.
