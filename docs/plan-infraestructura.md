# Plan de infraestructura y rendimiento (28/12/2026)

Pedido del dueño: "metele mucho trabajo a todo lo que es rendimiento, back, cosas que no se ven", con un plan grande y ejecutado sin
consultar ([decisión 029](decisiones/029-infraestructura.md)). Todo se publica antes del congelamiento del 13/01/2027 22:00.

## 1. Lo que se midió (28/12/2026)
Producción, solo lectura (`pg_stat_statements` desde el 13/10, logs de 24 h) y la web en un celular simulado (4G lenta, procesador ×4).

| Qué | Medida | Qué significa |
|---|---|---|
| Portada | la página espera 3 consultas a la base en 2 tandas (372 ms + 147 ms de promedio) | cada visita paga medio segundo antes del primer byte |
| Portada, visitas | 1.494 consultas de portada por día con unas 5 personas por hora: algo abre la web una vez por minuto | la base contesta lo mismo una y otra vez |
| Pago (`/checkout`) | tapado hasta contestar 1 o 2 consultas ("Comprobando acceso…"): aparece a los 4,8 s | es la página donde se paga |
| Links de públicas (`/?r=`) | la portada espera a validar el código (406 ms más la consulta previa del navegador) antes de bajar su código | es por donde llega la gente |
| Código de la web | el navegador descubre los archivos en 3 saltos | cada salto son ~150 ms en 4G |
| Conciliación (`recon_ingest`) | 452.485 reescrituras de 427 pagos; 738 s de base, la llamada externa más cara | reescribe pagos iguales y avisa "cambió" a los paneles |
| Alarmas (`health_check`) | la tarea más cara: 2.711 s | lee entero el historial de tareas (75 millones de filas leídas) |
| Reservas (`expire_reservations`) | recorre todas las compras cada minuto (63 millones de filas leídas) | con 10 veces más ventas, 10 veces más lento |
| Mails | 288 llamadas por día a la función sin nada para mandar (5 consultas cada una) | trabajo vacío |
| `crear-pago`, `devolver-pago` | consultas sin tiempo máximo; un corte sale como "No hay conexión" | el comprador no sabe qué pasó |
| Errores de la web en Cloudflare | se tapan y no quedan anotados | nadie se entera |
| Herramientas | 11 avisos de seguridad (1 crítico, solo del servidor de desarrollo) | no llegan al público, pero hay que cerrarlos |
| Base | 52 MB, 100 % desde memoria, 0 tareas fallidas en 6 días | está sana: no hace falta plan más caro |

## 2. Tareas
Prioridad: A = se nota al comprar · B = aguanta y avisa · C = orden.

### Web
- [x] **I1 (A)** Una sola consulta para la portada: `public_boot` reúne portada, catálogo y lo publicado.
- [x] **I2 (A)** El Worker recuerda esa respuesta: 10 s tal cual; hasta 30 s la usa y la renueva por detrás; si la base falla, hasta 60 s.
  Criterio: con visitas seguidas, el primer byte no espera a la base, y nunca se muestra algo de más de 60 s.
- [x] **I3 (A)** F4.1: si ninguna fecha está en espera, el Worker entrega `/checkout`, `/premios`, `/beneficio` y `/cornudos` sin
  "Comprobando acceso…". Si alguna lo está, o si no se sabe, sigue el control de siempre en el navegador.
- [x] **I4 (A)** El HTML anuncia todos los archivos de código de cada página (`scripts/preload.mjs`): un salto en vez de tres.
- [x] **I5 (A)** Links de públicas: validar el código mientras baja la portada, y sin la consulta previa del navegador.
- [x] **I6 (B)** `/salud`: dirección para monitores. 200 si la web y la base andan, 503 si no.
- [x] **I7 (B)** Registro de fallas del Worker en Cloudflare (`observability`).

### Base
- [x] **I8 (B)** `recon_ingest` escribe solo los pagos que cambiaron.
- [x] **I9 (B)** Índices para lo que corre cada minuto: reservas por vencer y señas por vencer.
- [x] **I10 (B)** Alarmas: leer solo lo último del historial, y tres nuevas: funciones del servidor que fallan, la tarea de cada minuto
  parada y la base cerca del límite del plan.
- [x] **I11 (B)** El catálogo calcula las tandas una vez, no una vez por tipo de entrada.
- [x] **I12 (B)** Tope de visitas anotadas por minuto y por fecha: un ataque no puede llenar la base.
- [x] **I13 (C)** Mails: el control sin nada en cola pasa de cada 5 a cada 30 minutos. Un mail nuevo sale igual que antes.

### Servidor (Edge Functions)
- [x] **I14 (A)** `crear-pago`: tiempo máximo en cada consulta, un reintento a Mercado Pago (misma clave: no duplica), y ante un corte un
  mensaje claro. Guardar la preferencia no demora la respuesta.
- [x] **I15 (B)** `devolver-pago`, `conciliar-mp`, `borrar-cuenta` y `entorno-prueba`: tiempo máximo en las consultas que no lo tenían.
- [x] **I16 (B)** `conciliar-auto` baja los pagos de Mercado Pago una vez por corrida, no una vez por fecha.

### Herramientas
- [ ] **I17 (C)** Versiones menores que cierran los avisos de `npm audit` (sin bibliotecas nuevas).
- [x] **I18 (C)** `npm run peso` anda en la nube y sus techos quedan al día.
- [x] **I19 (B)** Prueba de carga de la compra en una base local: muchas compras a la vez, sin vender de más ni trabarse.

## 3. Lo que se miró y no se toca
- **Los 2 segundos de la pantalla de entrada** en la primera visita: los pidió el dueño. Son hoy la mayor parte de la espera de alguien nuevo.
- **17 claves sin índice y 31 índices sin uso** que marca Supabase: son tablas de 2 a 200 filas; agregar o sacar no cambia nada medible y
  varios se usan solo la noche de la fiesta.
- **`sync_markers`**: casi no se llama desde el canal en vivo; acelerarla saltando los permisos mostraría de más.
- **Reglas de compra y cobro**: ninguna cambia.
- **Código viejo** (`access.ts`, `mp-reporte`): después de la fiesta, como estaba decidido.

## 4. Orden y vuelta atrás
1. Base (`20261228200000_rendimiento`): sola no cambia pantallas. Vuelta atrás en el encabezado de la migración.
2. Edge Functions, desde la rama. Vuelta atrás: publicar la versión anterior del repositorio.
3. Web (Worker y páginas), al unir a `main`. Si `public_boot` falta o falla, el Worker usa la consulta de antes. Vuelta atrás: revertir.

## 5. Resultado (28/12/2026)
**Publicado el 28/12:** la base (I8 a I13) y las seis Edge Functions (I14 a I16). **Hecho y esperando la unión del PR 241:** la web (I1 a I7).

Web, celular simulado con 4G lenta, mediana de 5 (local, con el Worker de la rama; falta repetirlo en la web real después de unir):

| Página | Antes | Después |
|---|---|---|
| Portada: primer byte | 530 ms | 158 ms con visitas seguidas (unos 380 ms la primera) |
| Portada: contenido principal / lista para usar | 3,68 s / 3,36 s | 3,14 s / 2,73 s |
| Link de pública (`/?r=`): principal / lista | 4,55 s / 4,07 s | 3,63 s / 3,21 s |
| Pago (`/checkout`): principal / lista | 2,96 s / 4,74 s | 2,49 s / 2,61 s |
| Ingreso y Términos | 3,68 s y 0,64 s | sin cambios (3,66 s y 0,62 s) |

Base y servidor, medido en producción:

| Qué | Resultado |
|---|---|
| Conciliación (2 fechas, 2 pagos) | una sola escritura y 0 pagos reescritos (antes se reescribían todos, en cada fecha) |
| Lectura del historial y alarmas nuevas | 46 ms en total, sin problemas detectados |
| `public_boot` | contesta lo mismo que las consultas de antes; 33 ms en la base |
| Las seis funciones | arrancan y rechazan un pedido sin sesión; `conciliar-auto` corrió completa (200) |

Prueba de carga local (I19): 40 compradores a la vez, 387 intentos por segundo, 103 ms de promedio, sin fallas ni ventas de más.

**No probado en producción:** una compra y una devolución reales con las funciones nuevas (necesitan una sesión y plata de verdad).
**Queda abierto (I17):** Astro 7.5.3 cerró el aviso crítico (de 11 avisos a 9: 2 altos y 7 medios, en herramientas de armado y desarrollo). El
resto pide versiones mayores: después de la fiesta y con OK del dueño.
