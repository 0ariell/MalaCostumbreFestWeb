# Producto · Mala Costumbre

## Qué es
La ticketera y la operación propias de **Mala Costumbre by TTF**, una marca de fiestas de reggaeton y perreo que hace varias
noches al año, cada una en una fecha y un lugar (Sucht Castelar el 20/11/2026, cancelada; Vinicius el 27/11/2026).
Cubre todo el ciclo de una fiesta: publicarla, venderla (web, públicas, mesas, regalos), cobrar (Mercado Pago y
transferencia), hacer entrar a la gente (puerta con QR, también sin señal), cobrar en la barra y cerrar las cuentas.
Es plata real y gente real en una noche que no se repite: lo que falla esa noche no se arregla al día siguiente.

La marca existe todo el año; cada fiesta tiene su inicio, su fin, su visibilidad y su contenido publicado. La portada
muestra siempre la próxima fiesta vigente. Lo de una fiesta (ventas, QR, cajas, historial) queda en esa fiesta.

## Quiénes la usan y cuándo
| Persona | Dónde | Contexto | Lo que importa |
|---|---|---|---|
| Comprador | Web (`/`, `/fecha/dd-mm`, `/checkout`, `/mi-cuenta`) | Celular, desde Instagram o un link de pública, impulso | Que la fiesta seduzca, que comprar sea corto, que el QR aparezca fácil en la puerta |
| Dueño | Panel (`/panel/*`) | Compu o celular, semanas antes y durante la noche | Ver la plata y las ventas de un vistazo, cambiar todo sin miedo a romper |
| Organizador | Panel, lo que le toca | Celular, semanas antes | Vender y seguir lo suyo sin ver lo que no le corresponde |
| Pública (RRPP) | Su link, su panel, el ranking | Celular | Saber cuánto vendió, cuánto gana y cuánto le falta |
| Invitado | Panel → "Lo que podés ver" | Dueño del lugar, socio o sponsor | Mirar solo lo que le habilitaron, entendiendo cada número |
| Puerta | `/staff/puerta`, `/staff/escaner` | Noche, oscuro, fila, poca señal | Verde o rojo gigante en menos de un segundo |
| Barra | `/staff/barra` | Noche, ruido, una mano, apuro | Tocar producto y cobrar sin pensar; que su caja cierre |
| Encargado de barra | `/staff/barra` → "Cajas y pedidos" | Noche, de pie, recorriendo barras | Ver cuánto debería tener cada caja, retirar plata y resolver pedidos |

## Qué hace hoy (resumen)
- **Fechas:** varias a la vez; cada una con su lugar, catálogo, equipo habilitado, web y venta.
- **Venta:** tandas que se pasan solas, sectores sala común y VIP, mesas con nombre, vouchers, QR gratis con horario,
  un QR por grupo, seña en mesas que la admiten, cupones, links de públicas y links preparados.
- **Cobro:** Mercado Pago (tarjeta, dinero en cuenta) y transferencia con confirmación; conciliación automática;
  devoluciones desde el panel; ventas por fuera registradas aparte.
- **Regalos:** beneficios por link (entradas, saldo, productos, descuentos); premios de públicas por objetivos.
- **La noche:** puerta y escáner sin señal, barra con cajas por persona y cierre a ciegas, inventario, control en vivo.
- **Panel:** inicio con lo recaudado, ventas, transacciones, compradores, escaneos, equipo, invitados, historial,
  editor de la web, entorno de pruebas y avisos al celular.

El detalle por área está en [docs/producto/funciones.md](docs/producto/funciones.md); las reglas del negocio (cómo se paga,
públicas, beneficios, QR por grupo, barra), en [docs/producto/negocio.md](docs/producto/negocio.md).

## Principios
1. **La fiesta tiene personalidad; las herramientas tienen prisa.** La web vende; el panel y el staff operan.
2. **Una acción principal por pantalla.**
3. **La plata siempre visible y explicada:** cada total dice qué incluye y qué descuenta.
4. **Errores en palabras de la noche** ("QR vencido: pedile que abra Mis entradas"), nunca técnicos.
5. **La base es la autoridad.** La pantalla muestra; precio, cupo, permisos y cobros los decide el servidor.
6. **Todo lo del negocio se edita desde el panel** (cantidades, precios, cupos, horarios, objetivos, beneficios): nada de
   eso pide programar. Lo que todavía lo pide (planos de mesas, la fecha principal) está en el plan para dejar de pedirlo.
7. **Una cosa, un lugar:** cada dato se edita en un solo lugar; en los demás, se muestra o se enlaza.
8. **Nada se pierde:** se archiva en vez de borrar; lo que tiene plata o historial no se borra.
9. **Funciona sin señal** donde la noche lo necesita (puerta y barra).

## Lo que no hacemos
- Efectivo para entradas, mesas o vouchers (solo en la barra).
- Listas de invitados en papel o "free" sin QR: los regalos salen por beneficios.
- Pagos "pendientes" que retengan cupo días (Mercado Pago en modo aprobado/rechazado; sin Rapipago ni cajero).
- Venta para otras productoras (por ahora; decisión del dueño, ver el plan).
- Pantallas que muestran a alguien lo que no puede usar.

## Hacia dónde va
La hoja de ruta es [docs/plan-escalado.md](docs/plan-escalado.md): primero guías y control (que lo publicado sea `main`,
pruebas y alarmas), después base y pagos sólidos, web y panel rápidos, fechas y lugares como datos (crear una fiesta en
un lugar nuevo con mesas sin programar), puerta y barra a prueba de noche, y seguridad (doble verificación para dueños).
