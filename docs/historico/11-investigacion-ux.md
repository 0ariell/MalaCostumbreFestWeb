> **Histórico.** Este documento es de una etapa anterior y no describe el sistema actual. Lo vigente está en [docs/README.md](../README.md).

# 11 · Investigación UX/UI: qué dicen los estudios y cómo lo aplicamos

> Complementa [09 · Sistema de diseño v4](09-diseno-v4.md). Acá no hay gustos: cada regla sale de un estudio publicado (universidades, revistas científicas, normas) o de investigación aplicada con muestras grandes (Nielsen Norman Group, Baymard). Al lado de cada hallazgo está **la regla que adoptamos** y **dónde se aplica**.
>
> Cómo leerlo: si alguien del equipo propone un cambio de diseño, primero se fija si contradice alguna de estas reglas. Si la contradice, necesita un motivo mejor que "me gusta más".

## 1. Primera impresión y confianza

| Estudio | Qué encontró | Regla nuestra | Dónde |
|---|---|---|---|
| Lindgaard, Fernandes, Dudek y Brown (2006), *Behaviour & Information Technology* 25(2), Carleton University | Las personas juzgan el atractivo de una web en ~50 ms y ese juicio coincide con el que hacen mirando más tiempo. | La primera pantalla del celular tiene que decir **qué, cuándo, dónde y cómo entro** sin hacer scroll. Nada de pantallas de carga ni banners de error arriba de todo. | Hero de la web: logo, "Vie 20.11 / Sucht", un solo botón. Se sacó el banner "Todavía no hay un evento publicado" que aparecía en todas las páginas. |
| Tractinsky, Katz e Ikar (2000), *Interacting with Computers* 13(2), Ben-Gurion University | Lo que se percibe lindo se percibe más fácil de usar, aun después de usarlo (efecto estética-usabilidad). | El cuidado visual no es decoración: baja la ansiedad de pagar. Pero **no tapa errores**: los estados vacíos y los errores también se diseñan. | Estados "venta todavía no abierta", "revisá tu mail", "modo lectura" del panel. |
| Reinecke y Gajos (2014), *CHI '14*, Harvard (2,4 millones de puntajes, ~40.000 personas) | El atractivo cae cuando sube la complejidad visual. El punto ideal de color y complejidad depende del público, y ninguno elige el máximo. | Pocas superficies, un solo color de acción (lila cromo) y los colores de estado solo para estados. Cada pantalla tiene **una** acción principal. | Tokens de `global.css`; botón primario único por pantalla. |

## 2. Carga mental: menos cosas, mejor ordenadas

| Estudio | Qué encontró | Regla nuestra | Dónde |
|---|---|---|---|
| Sweller y Kalyuga, teoría de la carga cognitiva (1998–1999), UNSW | Juntar mentalmente información separada cansa (atención dividida). Repetir lo mismo en dos lugares también suma carga (redundancia). Lo que ayuda a un novato frena a un experto. | La explicación va **pegada** a lo que explica, no en un tutorial aparte. Una sola explicación por pantalla. Las explicaciones se pliegan para quien ya sabe. | Ayuda de una línea bajo cada título del panel; checklist "Puesta en marcha" con el porqué de cada paso al lado. |
| Hick-Hyman (1952–53) | El tiempo de decisión crece con la cantidad de opciones. | La barra inferior del celular tiene 3 accesos + "Más". La primera pantalla de cada rol muestra solo lo que ese rol hace. | `nav.ts` → `tabsFor()`. |
| Nielsen Norman Group, *Progressive disclosure* | Mostrar primero lo frecuente y dejar lo avanzado a un toque reduce errores y aprendizaje. | Cupón, código de pública, desgloses y filtros están plegados. | Checkout, Ventas, Inicio del owner. |

## 3. Formularios: donde más se pierde gente

| Estudio | Qué encontró | Regla nuestra | Dónde |
|---|---|---|---|
| Penzo (2006), seguimiento ocular, UXmatters | Las etiquetas **arriba** del campo son las más rápidas de leer. Las etiquetas en negrita frenan. | Etiqueta arriba, en peso medio (no negrita). | `Field` en `primitives.tsx`. |
| Wroblewski y Etre (2009), A List Apart, 22 personas | Validar en línea (al salir del campo) dio un 22 % más de formularios completos, un 22 % menos de errores, un 42 % menos de tiempo y un 31 % más de satisfacción. Validar **mientras se escribe** fue más lento. | Se valida **al salir del campo** (blur), nunca letra por letra. Los mensajes dicen cómo arreglarlo. | Registro, ingreso y restablecer contraseña. |
| NN/g, *Error-message guidelines*; WCAG 2.2 3.3.1 y 3.3.3 | El error tiene que estar al lado del campo, en texto (no solo color) y decir cómo seguir. | Mensaje bajo el campo + `aria-invalid` + `aria-describedby`. Los errores del servidor se traducen al castellano y se explican ("El mail o la contraseña no coinciden"). | `AuthForm`, `auth.ts` → `humanAuthError()`. |
| Baymard Institute, fechas memorables | Para fechas que la persona sabe de memoria (cumpleaños), el calendario desplegable es lento y propenso a errores. | Fecha de nacimiento como texto `DD/MM/AAAA` con teclado numérico y barras automáticas. | Registro. |
| NIST SP 800-63B (rev. 4, 2025), gobierno de EE.UU. | Lo que protege es el **largo**, no obligar a mezclar símbolos. Hay que dejar ver la contraseña. | Mínimo 12 caracteres, sin reglas de símbolos, contador visible "8 de 12" y botón Mostrar. | Registro y restablecer contraseña. |
| NN/g, *Toasts / indicators* | Los avisos que desaparecen solos no sirven para información importante. | Lo importante ("revisá tu mail", "te mandamos el link") es una **pantalla**, no un aviso flotante. | Registro y "olvidé mi contraseña". |

## 4. Celular y dedos

| Estudio | Qué encontró | Regla nuestra | Dónde |
|---|---|---|---|
| Hoober (2013), 1.333 observaciones en la calle, UXmatters | El 49 % usa el celular con una sola mano y la mayoría toca con el pulgar. El centro y la parte de abajo de la pantalla son lo más cómodo. | Acciones principales abajo (barra de compra fija, barra inferior del panel). Lo destructivo lejos del pulgar. | `TicketSelector`, `PanelApp`. |
| WCAG 2.2, 2.5.8 (mínimo 24 px); Apple HIG 44 pt; Material 48 dp | Los blancos táctiles chicos generan toques errados. | Controles de 44–52 px, inputs de 48 px con letra de 16 px (evita el zoom de iOS). | `Button`, `.input`. |

## 5. Números, tableros y gráficos

| Estudio | Qué encontró | Regla nuestra | Dónde |
|---|---|---|---|
| Cleveland y McGill (1984), *JASA* 79(387); replicado por Heer y Bostock (2010) | Leemos mejor la **posición en una escala común** y el **largo** que los ángulos o las áreas (tortas). | Nada de tortas. Barras y la grilla de aforo de 400. Una cifra grande por tarjeta. | `BarChart`, `CapacityGrid`, `Stat`. |
| Stephen Few, *Information Dashboard Design* (2006) | Un tablero sirve si se entiende de un vistazo: pocas cifras, con contexto ("de 400"), sin adornos. | Cada cifra va con su referencia ("312 de 400", "faltan rendir $…"). | Inicio del owner. |
| Kivetz, Urminsky y Zheng (2006), *Journal of Marketing Research*, Columbia | Efecto gradiente de meta: la gente acelera cuando ve cuánto le falta para terminar. | La preparación de la fiesta es una **lista con progreso** ("6 de 10 listos"), no un texto. | `/panel/estado` y el inicio del owner mientras el evento está en borrador. |

## 6. Claro u oscuro

| Estudio | Qué encontró | Regla nuestra | Dónde |
|---|---|---|---|
| Piepenbrock, Mayr y Buchner (2013–2014), *Ergonomics* y *Human Factors*, Universidad de Düsseldorf | Leer texto oscuro sobre fondo claro (polaridad positiva) es más preciso, en jóvenes y en adultos mayores. | **Panel claro** por defecto para leer números y listas de día (decisión de la PR #7 que mantenemos), con opción oscura. | `/panel/*`. |
| Adaptación a la oscuridad (fisiología visual) | En lugares oscuros, una pantalla muy clara encandila y tarda en dejar ver. | **Puerta y barra en oscuro** siempre: se usan dentro del boliche. La web de la fiesta también es oscura, por identidad. | `/staff/*`, web pública. |
| WCAG 2.2, 1.4.3 y 1.4.11 | Contraste mínimo de 4,5:1 para texto y 3:1 para controles. | Los colores de estado y el texto sobre el botón primario son **tokens que cambian con el tema**. Antes estaban fijos y el botón del panel claro quedaba con texto negro sobre violeta. | `--color-on-chrome`, `--color-ok-ink`, `--color-bad-ink`, `--color-warn-ink`. |

## 7. Estados vacíos (hoy la base está vacía: esto es lo que más se ve)

| Estudio | Qué encontró | Regla nuestra | Dónde |
|---|---|---|---|
| NN/g, *Designing Empty States in Complex Applications* | Un estado vacío tiene que (1) decir qué pasa, (2) enseñar qué va ahí y (3) dar el camino directo para completarlo. Una pantalla vacía sin explicación genera dudas sobre si el sistema funciona. | Cada vacío tiene: qué pasa + por qué + **un botón** al siguiente paso. | "La venta abre pronto" en la web, "Puesta en marcha" del owner, panel en modo lectura. |

## 8. Marco legal que impacta el diseño (Argentina)

| Norma | Qué exige | Cómo lo resolvemos |
|---|---|---|
| Disposición 954/2025 (Secretaría de Industria y Comercio, B.O. 04/09/2025), que deroga la Res. 424/2020 | Venta online de entradas: **botón de arrepentimiento** visible desde la pantalla inicial y sin pedir registro. Plazo de 10 días corridos desde que se recibe la entrada o el comprobante, avisando al menos 24 h antes del evento. Código de trámite dentro de las 24 h. | Link fijo "Botón de arrepentimiento" en el pie de todas las páginas y página `/arrepentimiento`. **Validar con abogado antes de abrir la venta** (ver [12 · Plan maestro](12-plan-maestro.md), etapa 5). |
| Ley 24.240 de Defensa del Consumidor | Precio final visible antes de pagar, con todos los cargos. | El precio de cada tanda y el cargo de servicio se muestran antes de "Continuar". |
| Ley 25.326 de Protección de Datos Personales | Informar qué datos se piden y para qué. Derecho de acceso y supresión. | `/privacidad` enlazada desde el registro y el checkout. |

## Fuentes

- Lindgaard et al. 2006 · [Nature News](https://www.nature.com/news/2006/060109/full/news060109-13.html)
- Tractinsky et al. 2000 · [Interacting with Computers](https://academic.oup.com/iwc/article/13/2/127/898608)
- Reinecke y Gajos 2014 · [Harvard SEAS](https://iis.seas.harvard.edu/papers/reinecke14visual.pdf)
- Kalyuga, Chandler y Sweller 1999 · [PDF](https://tecfa.unige.ch/tecfa/teaching/methodo/Kalyuga99.pdf)
- Penzo 2006 · [UXmatters, resumen en Effortmark](https://www.effortmark.co.uk/label-placement-forms-whats-best/)
- Wroblewski 2009 · [A List Apart](https://alistapart.com/article/inline-validation-in-web-forms/)
- NIST SP 800-63B-4 · [resumen](https://www.enzoic.com/blog/nist-sp-800-63b-rev4/)
- Hoober 2013 · [UXmatters](https://www.uxmatters.com/mt/archives/2013/02/how-do-users-really-hold-mobile-devices.php)
- Cleveland y McGill 1984 · [Cornell, apuntes](https://info3312.infosci.cornell.edu/slides/04-graphical-perception.html)
- NN/g, estados vacíos · [nngroup.com](https://www.nngroup.com/articles/empty-state-interface-design/)
- Disposición 954/2025 · [Boletín Oficial](https://www.boletinoficial.gob.ar/detalleAviso/primera/330827/20250904) · [iProfesional](https://www.iprofesional.com/legales/436661-entradas-y-servicios-empresas-deben-implementar-el-boton-de-arrepentimiento-y-de-baja)
