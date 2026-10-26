# 18 · Auditoría del sistema de públicas (RRPP) · 26/10/2026

Qué se revisó, qué se arregló y qué queda para decidir. Detalle técnico completo (archivo:línea y reproducciones)
en los informes de trabajo; acá va lo que importa para el negocio.

## Cómo se hizo
- Servidor (base de datos, permisos, pagos): auditoría de Codex, revisión independiente de Claude Opus.
- Navegador (link de la pública, checkout, panel, ranking, liquidación): auditoría de Claude Sonnet.
- Cada hallazgo se confirmó leyendo el código antes de arreglarlo. Las falsas alarmas se descartaron.
- Pruebas: 173 archivos de pruebas de base de datos (PostgreSQL 18 local), 247 unitarias y pruebas de punta a punta.

## Arreglado

### Base de datos (aplicado en producción, migración `20261026175708_rrpp_arreglos`)
| # | Problema | Ahora |
|---|---|---|
| B1 | Dos pagos simultáneos a la misma pública podían superar lo que se le debía. | El segundo espera al primero y relee el saldo. |
| B3 | Con un cupón, la comisión de mesas se calculaba sobre el precio lleno. | Se calcula sobre lo efectivamente cobrado. |
| B4 | Una pública desactivada seguía viendo DNI, mail y montos de sus compradores. | Deja de verlos; sus compras propias las sigue viendo. |
| B6 | Un código inexistente se ignoraba sin avisar; una pública revocada que seguía con otro rol (cliente, puerta) seguía sumando ventas. | Solo atribuye una pública u organizador activo. El código inválido se avisa y se puede seguir sin código. Un link de seña se cobra siempre. |
| B7 | Una pública podía ver los premios especiales de otras. | Cada una ve los generales y los suyos; el dueño ve todos. |
| B14 | En modo "escalón más alto" se pagaba el premio de más plata, no el del escalón más alto alcanzado. | Se paga el escalón más alto alcanzado. |
| B15 | Una pública desactivada podía cargar invitados. | Necesita estar activa. Pausar sus ventas no le cierra la lista. |
| — | Nueva función `promoter_public` para mostrar "Te atiende Juana". | Devuelve solo el nombre de pila y si puede vender. |

Antes de aplicar se verificó que no cambiaba ninguna liquidación existente (no había pagos a públicas ni ventas de
mesas con cupón atribuidas). Para volver atrás: `supabase/volver-atras/20261026175708_rrpp_arreglos.sql` (probado).

### Navegador
| # | Problema | Ahora |
|---|---|---|
| F1 | "Te atiende Juana" / "De parte de Juana" nunca aparecía para los compradores. | Aparece con el nombre de pila. |
| F2 | Un código mal escrito se aceptaba y la venta quedaba sin atribuir. | Se avisa antes de pagar y se puede seguir sin código. |
| F3 | Un comprador podía quedar 7 días trabado con un código viejo. | Puede quitarlo (link discreto al lado del código). |
| F4 | `/r/juani/` (con barra final) perdía la atribución. | Funciona igual que `/r/juani`. |
| F6 | Con "cuentan las que ingresaron", Públicas mostraba el avance con las vendidas y el ranking con las ingresadas. | Las dos pantallas cuentan igual. |
| F7 | La ventana de pago se podía cerrar mientras guardaba; tras un error quedaban datos viejos. | No se cierra mientras guarda y recarga el saldo antes de reintentar. |
| F8 | Cambiar la regla de objetivos se guardaba al instante. | Pide confirmación explicando que cambia lo que se le debe a todas. |
| F9 | Algunos errores de carga no se mostraban (un premio canjeado podía volver a decir "Canjear"). | Se muestran con opción de reintentar. |
| F12 | Un dueño sin código propio generaba links para la primera pública sin ver para cuál. | Siempre elige la pública. |

## Decisiones pendientes del dueño (no se tocaron)
Recomendación entre paréntesis.
1. **Cambiar el % de comisión** hoy recalcula también las ventas viejas. (Guardar el % al momento de vender.)
2. **Devoluciones parciales y contracargos con consumo** no descuentan comisión ni objetivos. (Descontar.)
3. **Premio canjeado** y después se devuelven las ventas que lo ganaron: el premio queda. (Consolidar premios al cierre.)
4. **Seña vencida**: la pública pierde la comisión aunque la plata quedó retenida. (Definir.)
5. **Organizador con código** vende pero nunca aparece para cobrar. (Definir si cobra.)
6. **Pública que compra con su propio código** cobra comisión de su compra. (Definir si se permite.)
7. **Reportes**: algunos resúmenes no suman el saldo de una seña pagado después. (Arreglar en otra tanda.)
8. **Error al preparar el pago** (Mercado Pago caído) deja el cupo retenido hasta que vence. (Arreglar en otra tanda.)

## Lo que se revisó y está bien
Precios y stock salen del servidor; el comprador no puede elegir precio ni inventar una pública. Los links de venta
tienen vencimiento, un solo uso y bloqueo al consumirse. Los webhooks repetidos de Mercado Pago no duplican ventas
ni comisiones. Una devolución total después de liquidar deja saldo a favor del evento y no se puede volver a pagar.
El canje de premios no se puede duplicar. El ranking no muestra plata ni compradores de otras públicas.
