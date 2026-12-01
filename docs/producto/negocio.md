# 14 · Plan de negocio de la noche: públicas, tandas, mesas, barra, premios y escáner

> Las **reglas** de este documento siguen vigentes (cómo se paga, públicas, beneficios, QR por grupo, barra). Los
> **números** (cupos, precios, mesas, carta) son los de la fiesta de Sucht del 20/11/2026: cada fecha carga los suyos en el panel.

> Estado: **aprobado** (14/10/2026). Se aplica por fases (§10). Regla general: **todo lo que define el negocio (cantidades, precios, consumos, cupos, objetivos, horarios, beneficios) se edita desde el panel**; lo cargado de base es solo el punto de partida.
> Fiesta: Mala Costumbre · viernes 20/11 · Sucht Castelar · aforo 400.
> Se apoya en lo que ya existe: link de pública (`/r/slug`), reglas de comisión, saldos de consumición, puerta sin señal, barra con cobro idempotente y planes 12 y 13.

---

## 0. Resumen en una página

| # | Bloque | Qué cambia | Para cuándo |
|---|---|---|---|
| 1 | **Catálogo real** | 50 QR gratis (válidos hasta 02:30), 135 entrada + consumición, 100 solo entrada, 7 mesas con nombre propio y vouchers. Cargado de base, editable desde el panel. | Antes de abrir la venta |
| 2 | **Cómo se paga** | Entradas, mesas y vouchers: **solo Mercado Pago o transferencia** (con confirmación en el panel). Efectivo **solo en la barra**. | Antes de abrir la venta |
| 3 | **Un QR por grupo** | Si comprás 5, recibís **un solo QR a tu nombre que hace entrar a 5 personas**. Opción de repartirlo. | Antes de abrir la venta |
| 4 | **Públicas** | Link personal → llega directo a las entradas con su código puesto. 10% de mesas y vouchers. **Objetivos por cantidad** configurables. **Ranking** en vivo entre públicas. Liquidación. | Antes de abrir la venta |
| 5 | **¿Cornudo o infiel?** | Una pregunta al comprar, contador en el panel y **contador público** en la web (easter egg), con imagen lista para historias. | Antes de abrir la venta |
| 6 | **Beneficios** | Regalar por link QR de cualquier tipo (entradas, VIP, saldo, productos, descuentos en barra). Reemplaza las listas de invitados. | Antes de los sorteos |
| 7 | **Escáner solo** | Pantalla que es solo cámara + resultado gigante, pantalla completa, sin nada que distraiga. Funciona sin señal. | Semana del evento |
| 8 | **Barra simple** | Tocar producto(s) → Efectivo o Transferencia → Listo. Solo para contabilizar. Carta de Sucht cargada. Sin señal también. | Semana del evento |
| 9 | **Modo "app"** | Instalar puerta y barra como app (sin barra del navegador), pantalla siempre prendida, bloqueo de pantalla del celular. | Semana del evento |

Al final están las **decisiones que necesito de ustedes** (§11). Cada una trae mi recomendación: si están de acuerdo, alcanza con "ok a todo".

---

## 1. Catálogo real del evento

### 1.1 Entradas por tandas (se pasa sola a la siguiente cuando se agota)

| Orden | Producto | Precio | Consumición incluida | Cupo | Reglas |
|---|---|---|---|---|---|
| 1 | **QR gratis** | $0 | — | 50 | **Válido para entrar hasta las 02:30.** Después de esa hora la puerta lo rechaza con el cartel "QR gratis vencido". Uno por persona (por DNI y por cuenta). Requiere cuenta. No pasa por Mercado Pago. |
| 2 | **Entrada + consumición** | $10.000 | $10.000 | 135 | Se abre sola cuando se agotan los gratis. |
| 3 | **Entrada** (sin consumición) | $10.000 (mismo precio, sin consumo) | — | 100 | Se abre sola cuando se agota la tanda 2. |
| — | **QR de premios** | $0 | — | 15 | No se venden: se regalan por link (§6). |

- Hoy la base no acepta precio $0 (lo bloquea a propósito). Se habilita **solo** para tandas marcadas "gratis", que salen sin Mercado Pago y con tope de 1 por DNI.
- **Cambio importante en la puerta:** cada tanda puede tener un **horario límite de ingreso** (`valid_until`). La tanda gratis lo usa en 02:30; el resto queda sin límite. El control funciona con y sin señal, porque usa la hora del celular.
- Se borran las tandas de prueba actuales ("Preventa 1/2/3", "Prueba (borrar)" y "Mesa VIP" de 6 personas).

### 1.2 Mesas (VIP): cada una es única y tiene nombre

| Mesa | Precio | Consumo incluido | Ingresos VIP | Detalle |
|---|---|---|---|---|
| **Corral** | $500.000 | $450.000 *(supuesto: confirmar)* | 25 | 2 mesas y lugar privado |
| **Mesa 4** | $200.000 | $180.000 | 10 | Sillón |
| **Mesa 5** | $200.000 | $180.000 | 10 | Sillón |
| **Mesa 6** | $200.000 | $180.000 | 10 | Sillón |
| **Mesa 7** | $200.000 | $180.000 | 10 | Sillón |
| **Mesa Roja A** | $160.000 | $140.000 | 5 | — |
| **Mesa Roja B** | $160.000 | $140.000 | 5 | — |

- En la web el comprador **elige la mesa puntual** (lista con "Disponible / Vendida"). Más adelante se puede sumar un mapito del lugar.
- Cada mesa tiene **un QR grupal** (ver §3) con todos sus ingresos y **un saldo compartido** de consumo.
- Todo queda cargado de base y editable en Panel → Precios y entradas: precio, consumo, ingresos, nombre, detalle, activar y desactivar, y agregar mesas nuevas.

### 1.3 Vouchers (VIP)

| Producto | Precio | Consumo incluido | Ingresos VIP | Cupo |
|---|---|---|---|---|
| **Voucher** | $100.000 | $80.000 | 5 | **5 vouchers** (25 personas) |

Un voucher es un mini-grupo: un QR para 5 personas, con acceso VIP y $80.000 de saldo compartido.

### 1.4 Aforo por sector (400 = 300 sala común + 100 VIP)

| Sector | Qué entra | Personas |
|---|---|---|
| **Sala común (300)** | 50 QR gratis + 135 entrada con consumición + 100 entrada + 15 QR de premios | **300** |
| **VIP (100)** | Corral 25 + Mesas 4 a 7 (4 × 10) + Mesas Rojas (2 × 5) + 5 vouchers (5 × 5) | 75 + 25 = **100** |

- El sistema controla **dos topes separados**: no se puede vender más de 300 en la sala común ni más de 100 en el VIP, aunque se agreguen productos desde el panel.
- Si se cambia una mesa o se agregan vouchers, el panel muestra cuántos lugares VIP quedan libres antes de guardar.

### 1.5 Acceso VIP en la puerta

Cada producto lleva la marca **VIP sí/no**. Al escanear, la puerta muestra un sello grande **"VIP"** para que seguridad sepa a qué sector pasa.

---

## 2. Cómo se paga

| Qué | Mercado Pago | Transferencia | Efectivo |
|---|---|---|---|
| Entradas, mesas, vouchers | ✅ | ✅ (con confirmación) | ❌ |
| Barra | — | ✅ | ✅ |

### 2.1 Pago por transferencia (entradas, mesas y vouchers)

1. En el checkout el comprador elige **"Transferencia"**.
2. Ve el **alias**, el **monto exacto** y un **código de compra corto** (por ejemplo `MC-4821`), y le pedimos poner el código en el concepto.
3. La compra queda **reservada un tiempo** (recomiendo 2 horas; §11-D5) y el lugar queda apartado.
4. Opcional, recomendado: el comprador **sube el comprobante** (foto o PDF).
5. Un dueño ve la compra en **Panel → Ventas → "Transferencias por confirmar"**, revisa el banco y toca **Confirmar**. En ese momento se emiten los QR y le llega el mail.
6. Si nadie confirma antes del vencimiento, la reserva se libera sola y el lugar vuelve a la venta.

> Por qué así: la transferencia no avisa sola como Mercado Pago, así que alguien tiene que mirar el banco. Con el código en el concepto, cada pago se identifica en segundos.

### 2.2 Lo que se saca

- La pantalla **"Registrar venta en efectivo"** del panel y el **control de efectivo de públicas** (hoy existen). Los públicas ya no cobran: mandan el link.
- Ventas en la puerta: si alguien quiere comprar en la puerta, la compra se hace **desde el celular** con el mismo checkout (Mercado Pago o transferencia). No hay efectivo.

---

## 3. Un QR por grupo

**Idea:** si comprás 5 entradas, recibís **un solo QR**: "Pase de Lucía Fernández · 5 personas". Lucía puede llevar a quien quiera.

### 3.1 Cómo funciona

- Cada compra genera un **pase** por producto, con un QR y N ingresos. Las mesas y los vouchers son siempre un pase grupal.
- Por dentro se siguen guardando N entradas, así los reportes, el aforo y las comisiones siguen contando personas.
- **En la puerta:** al escanear el pase aparece **"Pase de Lucía · 5 ingresos · ya entraron 2"** y botones grandes **"Entra 1 / 2 / 3"**, con la cantidad restante marcada por defecto. Si llegan de a uno, se escanea de nuevo y se descuenta.
- **El grupo llega separado:** desde "Mis entradas", Lucía puede **repartir** su pase en QR individuales. Por ejemplo, separar 2 para que entren solos. Nadie compra de nuevo y no hace falta transferir. Repartir y transferir cierran juntos, **24 horas antes de la fiesta** (el mismo ajuste del panel): después la puerta trabaja con la lista ya bajada, y un QR nuevo no estaría en ella. Pasado el límite, el grupo entra con el QR del titular (o el fijo del mail) y en la puerta dicen cuántos son.
- **Saldo de consumición:** si el producto incluye consumo (entrada + consumición, mesa o voucher), el saldo es **del pase entero** (5 × $10.000 = $50.000 compartidos). Así funcionan hoy las mesas.

### 3.2 Seguridad (cosas a tener presentes)

- El QR sigue firmado y cambia cada 30 segundos: una captura de pantalla vieja no sirve.
- Solo el titular está identificado con DNI. Los acompañantes no, así que **la lista negra solo se puede controlar sobre el titular**. Mayoría de edad y lista negra de acompañantes los controla seguridad con el DNI en mano, como en cualquier boliche.
- **Sin señal con dos puertas a la vez:** un pase podría usarse de más si se escanea en dos celulares desconectados al mismo tiempo. La puerta ya avisa esos casos como "Duplicados para revisar" (C.3). Con una sola puerta no puede pasar.

---

## 4. Públicas

### 4.1 Link personal

- Cada pública tiene su link: `…/r/juana`. **Ya existe.**
- Al abrirlo, la web baja directo a la **sección de entradas** con el cartel **"Te atiende Juana"**. En el checkout el código ya viene puesto y **no se puede cambiar**, así no se pierde la venta.
- **La venta queda atribuida aunque el cliente compre después:** el código se guarda en ese celular **7 días** (§11-D6). Si el cliente entra después por el link de otra pública, gana el último link que abrió. Es la regla estándar del rubro.
- Si alguien entra sin link, el checkout muestra un campo opcional **"¿Te pasó el link un pública? Código"**.
- Desde el panel cada pública tiene **"Copiar mi link"** y **"Compartir"** (WhatsApp o Instagram), y un **QR de su link** para mostrar en persona.

### 4.2 Cuánto gana cada pública

| Venta | Cómo se paga | Configurable |
|---|---|---|
| **Mesas** | **10%** del precio de la mesa | % por producto |
| **Vouchers** | **10%** del precio | % por producto |
| **Entradas** (entrada sola + entrada con consumición) | **Objetivos por cantidad**: por ejemplo, 10 entradas → $20.000 | Todo desde el panel |
| QR gratis | No cuentan para nada | — |

**Objetivos, todo editable en Panel → Públicas (objetivos) y Precios y entradas (% de mesas y vouchers):**
- Escalones con cantidad y premio. Por ejemplo: 10 → $20.000 · 25 → $60.000 · 50 → $150.000.
- **Modo de pago (§11-D7):**
  - **"Se paga el escalón más alto"**: vendiste 27 y te llevás $60.000.
  - **"Se acumulan"**: vendiste 27 y te llevás $20.000 + $60.000.
- **Qué cuenta (§11-D8):** las entradas **pagadas y no devueltas**. Opcional: solo las que **ingresaron** a la fiesta, para que comprar y devolver no infle el ranking.
- Un pase de 5 personas cuenta como **5 entradas**.
- Objetivos **iguales para todos**, con la opción de un objetivo especial para una persona.

### 4.3 Ranking en vivo

Una tabla que ven **todos los públicas** (Panel → Inicio de cada pública) y los dueños:

| # | Pública | Entradas | Próximo objetivo | Falta | Mesas | Vouchers |
|---|---|---|---|---|---|---|
| 🥇 1 | Juana | 23 | 25 → $60.000 | **2** | 1 | 2 |
| 🥈 2 | Tomi | 18 | 25 → $60.000 | 7 | 0 | 1 |
| 🥉 3 | Ana | 9 | 10 → $20.000 | **1** | 0 | 0 |

- Se ordena por entradas vendidas, con barra de progreso hacia el próximo escalón.
- Se resalta **"le falta 1"**, para generar competencia sana.
- **Privacidad:** el resto de los públicas ve **cantidades, no plata ni datos de compradores**. Cada uno ve su propia plata a ganar. Los dueños ven todo.
- Se actualiza sola, sin recargar.

### 4.4 Liquidación (para los dueños)

- En Panel → Públicas, cada pública muestra cuánto se le debe (comisiones de mesas y vouchers más objetivos alcanzados), con el detalle de cada venta.
- Botón **"Marcar pagado"**, con monto y fecha, que queda en el historial.
- **Descargar planilla** (CSV/Excel) de todas las liquidaciones.

---

## 5. ¿Cornudo o infiel? (contador)

- **En el checkout**, antes de pagar, una tarjeta graciosa y bien visible: **"De onda: ¿sos…? 🦌 Cornudo/a · 😈 Infiel"**. Es **opcional**: se puede pagar sin tocarla, pero está a la vista para que casi todos la toquen.
- **Contador en el panel:** cornudos vs. infieles en total, por día y por tipo de entrada, en Panel → Inicio.
- **Contador público (easter egg)** en la web:
  - un bloque chico en la portada, "La previa va: 🦌 128 cornudos · 😈 97 infieles", que se actualiza solo;
  - y una página escondida `/cornudos` con el contador en grande, para mandar en historias.
- **Imagen para Instagram:** botón en el panel que genera una imagen **1080×1920** con el contador y la estética de la fiesta, lista para subir a historias.
- Cuenta **una respuesta por compra** (por comprador, no por entrada). Si la compra se devuelve, se descuenta.
- **Privacidad:** el contador público solo muestra totales, nunca quién respondió qué. En los datos de cada compra queda guardado solo para los dueños.

---

## 6. Beneficios (premios, regalos y canjes)

Sección del panel **Beneficios**, solo para dueños, para **regalar QR de cualquier tipo** por link. Reemplaza a las listas de invitados: **no hay listas, se da un QR**.

### 6.1 Tipos de beneficio

| Tipo | Qué recibe la persona | Dónde se usa |
|---|---|---|
| **Entrada** | Una entrada de cualquier tipo cargado: común, con consumición, **VIP**. Puede ser para N personas (pase grupal). | Puerta |
| **Saldo** | $X de saldo para la barra, por esa noche | Barra (escanea el QR) |
| **Producto** | N unidades de un producto de la carta (una botella, 2 tragos…) | Barra (escanea y entrega) |
| **Descuento** | % o $ de descuento en la barra (en todo, o en una categoría como Botellas), una o varias veces | Barra (escanea y se aplica) |
| **Combo** | Varias de las anteriores juntas (entrada VIP + $20.000 de saldo) | Puerta y barra |

### 6.2 Cómo se da

1. **Panel → Beneficios → Nuevo**: tipo, qué incluye, cuántos links, hasta cuándo se reclaman y una nota ("Sorteo historia 25/10").
2. El sistema genera **un link por persona**, de un solo uso. Se copian todos juntos o de a uno, para mandar por Instagram o WhatsApp.
3. La persona abre el link:
   - **con cuenta**, aparece en **Mi cuenta → Mis beneficios**;
   - **sin cuenta**, se registra y aparece solo.
4. **Canjear:**
   - las entradas se convierten en su QR en **Mis entradas**;
   - saldo, productos y descuentos quedan en **el mismo QR de su cuenta**, y la barra los ve al escanear.
5. El panel muestra qué se reclamó y qué se usó, y permite **anular** un link.

### 6.3 Reglas

- Las entradas regaladas usan el cupo **"QR de premios" (15)** del sector que corresponda: común o VIP. Es editable.
- No suman comisión a ningún pública.
- Todo lo de la barra (saldo, productos, descuentos) **vale solo esa noche**.

## 7. Escáner solo (puerta)

Una pantalla nueva, **`/staff/escaner`**, pensada para quien está en la fila:

- **Toda la pantalla es la cámara.** Arriba, una tira mínima: puerta, señal y "Adentro: 213".
- **Resultado gigante** encima de la cámara, 1,5 segundos:
  - verde **PASA** + nombre + "VIP" + "Pase de 5: entran…";
  - rojo **NO PASA** + motivo ("Ya ingresó 01:12", "QR gratis vencido", "Anulada").
- Vibración y sonido distintos para "pasa" y "no pasa".
- **Escaneo continuo:** no hay que tocar nada entre persona y persona.
- Abajo, un botón chico **"Buscar por DNI"** para cuando no se lee el QR (pide confirmar, para no tocarlo sin querer).
- **Pantalla completa** con un toque, y **pantalla siempre prendida** (no se apaga mientras escanea).
- **Salir** solo manteniendo apretado 2 segundos, para que no se salga por error.
- **Funciona sin señal** con la lista bajada; ya está probado.

---

## 8. Barra simple (solo contabilizar)

### 8.1 Pantalla del barman

1. Grilla de productos grandes, por categoría como la carta: Vodka · Gin · Ron · Aperitivos · Espumantes y vinos · Cervezas y sin alcohol · Promos · **Botellas**.
2. Toca lo que se llevó (un toque suma 1, el botón "−" resta).
3. Abajo: **Total $X** y dos botones gigantes: **💵 Efectivo** · **📲 Transferencia**.
4. Toca uno y queda registrado. Aparece **"✓ Registrado"** y la pantalla vuelve a cero.
5. Botón **"Deshacer último"**, por 60 segundos, por si se equivocó.

- **Sin escanear QR y sin cobrar desde la web.** El alias de transferencia está en un cartel físico en la barra.
- El alias también se muestra en la pantalla, grande, por si el cliente pregunta.
- **Sin señal:** registra igual y sube solo cuando vuelve. Ya tiene protección contra registros dobles.

### 8.2 Consumición incluida (mesas, vouchers y entrada con consumición)

El consumo incluido funciona como **saldo de esa noche** en la cuenta: un **descuento** para usar en la barra (decisión D1).

1. El cliente pide y el barman toca los productos, igual que siempre.
2. Toca **"🎟️ Usar saldo"** y **escanea el QR** del cliente. Ve nombre y saldo disponible.
3. El sistema descuenta solo:
   - **si el saldo alcanza**, queda pagado ("Saldo: −$10.000 · le quedan $0");
   - **si no alcanza**, el saldo se usa como descuento y aparece **"Falta cobrar $X"** con **Efectivo / Transferencia**. Por ejemplo, una botella de $150.000 con $80.000 de saldo: paga $70.000.
4. El saldo **solo vale esa noche**. Lo que no se usa se pierde, y se avisa en la compra.

Es el único caso donde la barra escanea. Las ventas comunes siguen siendo dos toques.

### 8.3 Lo que ven los dueños

- **Resumen de la barra:** total vendido, efectivo vs. transferencia vs. consumición, por barra, por hora y por producto (ranking de lo más vendido).
- **Cierre de caja por barra:** "el sistema dice $X en efectivo", se carga cuánto se contó y se ve la **diferencia**.
- Todo se suma al resumen general del evento: entradas + mesas + vouchers + barra.

### 8.4 Carta cargada de base (editable en Panel → Precios de la barra)

| Categoría | Productos |
|---|---|
| Vodka | Smirnoff Saborizado $11.000 · Sex on the Beach $10.000 · Vodka c/ speed $10.000 · Destornillador $10.000 |
| Gin | Gin Tonic $10.000 |
| Ron | Cuba Libre $10.000 |
| Aperitivos | Fernet Branca · Campari · Gancia · Aperol, $10.000 cada uno |
| Espumantes y vinos | Cosecha Tardía $45.000 · Federico Alvear $45.000 · Chandon $60.000 · Chandon Magnum 1.5L $140.000 · Nuvo $300.000 |
| Cervezas y sin alcohol | Lata cerveza 473 ml $10.000 · Porrón Corona $10.000 · Agua 500 ml $5.000 · Speed / Tónica $5.000 · Vaso Coca / Sprite $4.000 · Jugo de naranja 1L $10.000 |
| Promos | 2 Tragos a elección $15.000 · 2 Federico Alvear $70.000 |
| Botellas | Absolut + 4 Speed $150.000 · Absolut + 1 Jugo 1L $140.000 · Smirnoff + 4 Speed $80.000 · Smirnoff + 1 Jugo 1L $70.000 · Red Label + 4 Speed $150.000 · Malibu + 1 Jugo $130.000 · Beefeater + 4 Speed $150.000 · Grey Goose + 6 Speed $300.000 |
| Botellas x2 | 2 Absolut + 8 Speed $280.000 · 2 Absolut + 2 Jugo 1L $260.000 · 2 Smirnoff + 8 Speed $150.000 · 2 Smirnoff + 2 Jugo 1L $130.000 · 2 Red Label + 8 Speed $280.000 · 2 Malibu + 2 Jugo $250.000 · 2 Beefeater + 8 Speed $280.000 |

La carta tiene **3 páginas** y me mandaron 2: falta la página 3 (§11-D10). Las categorías pasan a ser **editables**; hoy son fijas.

---

## 9. Modo "app" y sin señal

El navegador no deja bloquear del todo un celular, pero combinando estas cuatro cosas queda **como una app**:

| Pieza | Qué logra | Dónde funciona |
|---|---|---|
| **Instalar como app** ("Agregar a pantalla de inicio") | Se abre **sin barra de direcciones**, con ícono propio, como una app | Android e iPhone |
| **Botón pantalla completa** | Oculta todo lo del navegador | Android (en iPhone se usa la app instalada) |
| **Pantalla siempre prendida** | No se bloquea mientras se usa | Android y iPhone recientes |
| **Fijar pantalla** (Android) / **Acceso guiado** (iPhone) | El celular **no puede salir** de la app sin PIN | Configuración del celular: dejamos una guía de 1 minuto con capturas |

**Sin señal:**
- **Puerta y escáner:** funcionan sin señal con la lista bajada (ya está). Se suma el control de hora límite y de pases grupales.
- **Barra:** registra sin señal y sube después (se suma).
- **Consumición incluida sin señal:** se descuenta con el saldo guardado en el celular, y si dos barras descuentan lo mismo sin señal, se avisa como duplicado. Recomiendo bajar la lista de saldos antes de abrir.
- **Comprar entradas** necesita internet (Mercado Pago o la confirmación de transferencia): no se puede sin señal.
- Un **cartel de estado** siempre visible: "Con señal" / "Sin señal · 12 por subir".

---

## 10. Orden de trabajo, pruebas y riesgos

### 10.1 Fases

| Fase | Contenido | Por qué en este orden |
|---|---|---|
| ✅ **N1 · Para abrir la venta** (14/10) | **Botón "Abrir venta / Cerrar venta"** en el Inicio del panel (§11-D15) · §1 catálogo (tandas, gratis con hora límite, mesas con nombre, vouchers, VIP) · §2 Mercado Pago + transferencia y se saca el efectivo · §3 QR grupal y repartir · §4.1 link de pública mejorado · §5 pregunta en el checkout y contadores | Es lo que el comprador ve y lo que define cómo se guarda cada compra: tiene que estar **antes** de la primera venta |
| ✅ **N2 · Públicas a full** (14/10) | §4.2 objetivos y comisiones · §4.3 ranking · §4.4 liquidación · §5 imagen para Instagram | Se puede terminar con la venta abierta: las ventas ya quedan atribuidas desde N1 |
| ✅ **N3 · Beneficios** (14/10) | §6 | Antes del primer sorteo |
| ✅ **N4 · La noche** (14/10) | §7 escáner · §8 barra simple + carta + consumición · §9 modo app y guía de bloqueo | Se prueba en un **simulacro** la semana del evento |

### 10.2 Cómo se prueba (igual que hasta ahora)

- Cada cambio de base con su prueba (`supabase/tests/`), incluida la prueba "como visitante" que agregamos después del incidente del 14/10.
- Pruebas de punta a punta en celular simulado:
  - comprar con link de pública;
  - pagar por transferencia y que el dueño confirme;
  - pase de 5 que entra de a 2 + 3;
  - QR gratis rechazado a las 02:31;
  - premio con registro nuevo;
  - barra sin señal;
  - el ranking se ordena bien.
- **Simulacro de la noche** (recomendado, unos días antes): 2 celulares en puerta, 2 en barra, modo avión a la mitad, y revisar que los números del panel cierren.

### 10.3 Riesgos y cómo se cubren

| Riesgo | Cobertura |
|---|---|
| Alguien acapara QR gratis | Uno por DNI y por cuenta. Requiere cuenta verificada por mail. |
| Transferencias que nadie confirma | Aviso en el panel con contador. La reserva vence sola y libera el lugar. |
| Comprador "trucho" para inflar el ranking de una pública | Cuenta solo lo pagado y no devuelto. Opción "solo si ingresó". |
| Pase grupal usado de más sin señal | Con una puerta no pasa. Con dos, queda marcado como duplicado. |
| Barman se equivoca | "Deshacer último" por 60 s y cierre de caja con diferencia. |
| Celular de puerta sin batería | Plan B impreso (ya existe) + segundo celular con la lista bajada. |

---

## 11. Decisiones (respondidas el 14/10)

| # | Pregunta | Decisión |
|---|---|---|
| **D1** | Consumición incluida en la barra | ✅ **Saldo de esa noche, con escaneo del QR en la barra, que funciona como descuento**; si no alcanza, se paga la diferencia (§8.2). |
| **D2** | Precio de la tanda 3 (sin consumición) | ✅ **Mismo precio que la tanda 2 ($10.000), sin consumo**, 100 unidades. |
| **D3** | Consumo del Corral | ✅ **$450.000**. |
| **D4** | Cantidad de vouchers | ✅ **5 vouchers**: VIP 100 = mesas 75 + vouchers 25 (§1.4). |
| **D5** | Transferencia | Recomendación aplicada: **2 horas** de reserva y **mismo precio**. |
| **D6** | Atribución del link | Recomendación aplicada: **7 días, gana el último link**. |
| **D7** | Objetivos | ✅ **No es competencia: se le paga a todo el que llegue al objetivo.** Con varios escalones, por defecto se paga el más alto alcanzado (se cambia a "se acumulan" desde el panel). |
| **D8** | Qué cuenta para objetivos | Recomendación aplicada: ranking con **pagadas no devueltas**, liquidación con **ingresadas**. |
| **D9** | Cornudo o infiel | ✅ **Opcional pero bien visible**, un toque, dos opciones. |
| **D10** | Página 3 de la carta | ✅ **No existe**: la carta son las 2 páginas cargadas en §8.4. |
| **D11** | "Sábado" en la lista de mesas | ✅ **Ignorar**: los precios valen para el viernes 20/11. |
| **D12** | Listas de invitados | ✅ **No hay listas: se regala un QR** desde Beneficios (§6). Las pantallas de listas se ocultan. |
| **D13** | Acceso VIP | ✅ Mesas, Corral y vouchers (sector VIP de 100). |
| **D14** | Comisión de Mercado Pago | ✅ **Ustedes eligen por tanda**: precio final (la absorben) o **costo de servicio** aparte que paga el cliente. Las dos opciones se editan en el panel. |
| **D15** | Apertura de la venta | ✅ **La deciden ustedes desde el panel**: botón grande **"Abrir venta" / "Cerrar venta"** en el Inicio, con confirmación. Opcional: programar la apertura para un día y hora. Mientras está cerrada, la web muestra "La venta abre pronto" y deja crear la cuenta antes. |
