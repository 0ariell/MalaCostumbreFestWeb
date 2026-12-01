> **Histórico.** Este documento es de una etapa anterior y no describe el sistema actual. Lo vigente está en [docs/README.md](../README.md).

# 1 · Plan de producto

> Qué construimos, para quién y por qué. Fiesta: **viernes 20/11/2026 en Sucht**, ~400 personas.

## 1.1 Objetivo

Una sola web que haga todo lo que hoy hacen una ticketera, un Excel de públicas y un cuaderno en la puerta:

1. **Promocionar** la fiesta: la web a la que mandan las públicas.
2. **Vender** entradas online (Mercado Pago) y en efectivo (públicas), con tandas.
3. **Entregar** la entrada en la cuenta del comprador, con QR anti-captura.
4. **Controlar** todo en vivo: ventas, plata, efectivo en la calle, listas, ingreso y barra.

Principio rector: **todo se configura desde el panel**. Cambiar una regla (precio, cupo, comisión, carta) no requiere tocar código, y el sistema sirve para las próximas ediciones (es multi‑evento desde el modelo de datos).

## 1.2 Qué aprendimos de las ticketeras grandes

Las comisiones de las ticketeras no son públicas (se negocian por evento), así que comparamos funcionalidades.

| Plataforma | Dónde | Fuerte en | Qué tomamos |
|---|---|---|---|
| Passline | AR + LatAm | Autogestión, cortesías, preventa de consumiciones | Crédito de barra con la entrada, cortesías, panel en vivo |
| Venti | AR | Fiestas, QR en app, públicas con link | Link y código por pública, entradas en la cuenta |
| Ticketek / Allaccess / Entradauno | AR | Escala | Tandas con cupo y cierre automático |
| DICE (grupo Fever) | Europa | Entrada atada a la cuenta, QR que cambia, reventa controlada | QR rotativo, transferencia controlada |
| Fever | Global | Preventas con reglas, QR verificado, analítica | Reglas por tanda, embudo de compra |
| Xceed | España | Listas, públicas, mesas VIP | Mesas con titular e invitados |
| Shotgun | Francia | Comunidad | "Seguir" la fiesta para próximas ediciones (fase 2) |

Lo que distingue a las mejores (y construimos): **entrada nominal con QR anti-captura**, **atribución por pública con caja de efectivo**, **tablero en vivo**, **puerta que funciona sin señal** y **barra integrada al mismo QR**.

## 1.3 Usuarios y lo que hace cada uno

| Rol | Quién es | Qué hace en el sistema | Pantallas |
|---|---|---|---|
| Cliente | Quien va a la fiesta | Compra, ve su QR, transfiere, consulta su saldo de barra | `/`, `/checkout`, `/mi-cuenta` |
| Pública (RRPP) | Promociona y vende | Comparte su link/código, vende en efectivo, carga su lista free, ve su ranking y comisión | `/panel` (vista pública) |
| Organizador de públicas | Coordina un equipo | Invita públicas, ve las ventas del equipo, recibe el efectivo que le rinden | `/panel/equipo`, `/panel/caja` |
| Owner | Producción (vos y tu socio) | Todo: tablero, configuración, caja, compradores, reembolsos, usuarios, blacklist, auditoría | `/panel/*` |
| Puerta | Seguridad / control | Escanea QR, busca por DNI, da ingreso a listas, ve el aforo | `/staff/puerta` |
| Barra | Bartenders / cajeros | Escanea el QR, descuenta saldo, cobra la diferencia | `/staff/barra` |

La matriz exacta de permisos está en `src/lib/domain/permissions.ts` y se ve dentro del panel en **Usuarios y roles**.

## 1.4 Funcionalidades

### Web pública
- Landing con logo, fecha, cuenta regresiva, géneros, line-up (TBA), info y preguntas frecuentes.
- **Tandas**: cada tipo de entrada tiene 3 (Preventa 1 → Preventa 2 → General), con precio y cupo. Al agotarse, pasa sola a la siguiente. Se muestra "Últimas N".
- Tipos: **General**, **Entrada + Barra** (incluye $10.000 de consumición), **VIP** (incluye $5.000), **Mesa VIP x6** (6 QR y $60.000 compartidos).
- **Links de pública** `/r/juani`: guardan la atribución 30 días (gana el último link). El código también se puede escribir en el checkout.
- **Cupones** (% o monto, con usos máximos).
- **Checkout**: datos nominales (nombre, DNI, mail), reserva del cupo mientras paga, pago con Mercado Pago. La cuenta se crea con el mail.
- **Mis entradas**: QR que cambia cada 30 s, QR fijo de respaldo (el del mail), saldo de barra, historial de compras y transferencia.
- Registro con validación de edad (18+), login por mail/contraseña, magic link y Google (los dos últimos se activan con Supabase).

### Panel
- **Resumen** distinto por rol: el owner ve el evento completo; el organizador, su equipo; la pública, su link, su caja, su escalón de comisión y el ranking.
- **Vender en efectivo**, con tope de deuda por pública.
- **Ventas** con filtros y exportación a CSV (cada uno ve su alcance).
- **Listas free** con cupo por pública y tipos (free hasta 01:30, 50% hasta 02:00, free con consumición).
- **Mi equipo** (organizador): ventas, efectivo a rendir, frees y comisión por pública; invitar públicas.
- **Públicas** (owner): ranking, comisiones, deuda, exportar liquidación.
- **Compradores**: búsqueda, reenviar entrada, reembolsar/anular, bloquear DNI.
- **Caja**: el circuito del efectivo en 3 pasos (pública → organizador → owner) y la caja de barra.
- **Comisiones**: reglas genéricas con escalones, por tipo de entrada o por pública, por canal y con opción "solo si ingresó".
- **Entradas y tandas**, **Barra** (carta y stock), **Evento y ajustes**.
- **Usuarios y roles**, **Blacklist**, **Auditoría** (con exportación).

### La noche
- **Puerta**: cámara del celular, pantalla grande verde/rojo con nombre y DNI, búsqueda por DNI, ingreso de listas con vencimiento por horario, aforo en vivo, modo sin señal con sincronización.
- **Barra**: escaneo del QR, carta por categorías, descuento del saldo (individual o de la mesa), cobro de la diferencia en efectivo o QR, caja por barra.

## 1.5 Alcance

| Entra para el 20/11 (MVP) | Fase 2 (después) |
|---|---|
| Todo lo listado arriba | Apple/Google Wallet |
| Mercado Pago Checkout Pro | Mails masivos con segmentación |
| Mails transaccionales | Lista de espera con reventa al precio original |
| PWA instalable para puerta y barra | Combos prepagos con canje (hoy: crédito en pesos) |
| | Control de stock de barra, pulseras cashless |
| | Facturación automática (ARCA) |
| | Mapa de mesas del venue |

## 1.6 Decisiones tomadas

| Tema | Decisión |
|---|---|
| Escala | ~400 asistentes; sistema multi‑evento |
| Tandas | 3 por tipo, más venta en puerta |
| Roles | Owner, Organizador, Pública, Puerta, Barra (+ Cliente) |
| Comisiones | Motor genérico configurable. Valores de ejemplo: 8/10/12% por escalones (0/30/60 entradas), mesas $15.000 fijo, organizadores 3% |
| Efectivo | Sí, con tope de deuda por pública y conciliación en 2 pasos |
| Frees | Sí, con cupo por pública |
| Consumiciones | Sí, crédito de barra incluido en la entrada (modificable) |
| Infraestructura | US$0 (ver [arquitectura](03-arquitectura.md#35-infraestructura-100-gratis)) |
| Pagos y dominio | Mercado Pago de prueba y `malacostumbre.pages.dev` hasta tener los definitivos |

## 1.7 Pendiente de definir (no bloquea)

Precios y cupos finales · esquema de comisiones real · cantidad y capacidad de mesas · carta y precios de barra · ¿reingreso permitido? · hora de corte de los free · política de reembolsos · dominio propio y credenciales de Mercado Pago · line-up, horarios, dirección, fotos y logos en PNG/SVG.

## Fuentes

- [Passline: plataforma de autogestión de eventos (InfoNegocios)](https://infonegocios.com.py/amp/y-ademas/passline-la-plataforma-de-autogestion-de-eventos-busca-expandirse-a-nuevos-rubros)
- [Fever: ticketing para conciertos y festivales](https://business.feverup.com/industries/concerts-festivals-ticketing-software/)
- [Xceed Pro (App Store)](https://apps.apple.com/bb/app/xceed-pro/id6736614975)
- [Alternativas a DICE para promotores (Sway, fuente comercial)](https://www.sway.events/blog/best-dice-alternatives-promoters)
