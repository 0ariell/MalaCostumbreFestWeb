# Ventas visibles solo dentro del alcance autorizado

Pedido explícito del dueño: una pública solo puede ver sus propias ventas. Confirmó además quitar los contadores públicos de cornudos/infieles.

La RPC `promoter_board` omitía el dinero ajeno, pero devolvía nombres y cantidades de todas las públicas. El inicio mostraba además ranking, posición y diferencias con otras personas. Ahora el servidor filtra las filas antes de devolverlas: propia para pública, propia/equipo asignado para organizador, todas para dueño. No cambian los cálculos de objetivos, comisiones, premios o pagos. El front elimina ranking y comparaciones de la actividad personal y elige la fila por la identidad de la sesión, incluso ante una respuesta vieja con varias filas. Mis ventas, búsqueda y CSV conservan el filtro propio; las rutas generales siguen bloqueadas por permisos.

También `batches` permitía leer los contadores reales de inventario desde REST. El catálogo nuevo solo devuelve precios, reglas, estado, pocos lugares como booleano y disponibilidad limitada al máximo de una compra. No devuelve `quota`, `sold` ni `reserved`. Los dueños conservan las filas reales. Los números no se eliminan ni modifican: checkout, pagos y stock siguen usando las funciones y tablas internas. `has_sales` conserva el precio mostrado de una tanda agotada; no publica cantidades.

Se conserva la elección cornudo/infiel al comprar, pero el contador se retira de la página pública y su RPC queda limitada al dueño. Se retiran también los números agregados de mesas disponibles y los avisos numéricos de stock en la portada. Las mesas mantienen disponibilidad y precio en el mapa, necesarios para comprarlas.

## Publicación gradual

1. `20261116213942_privacidad_publicas_catalogo` agrega las RPC seguras y restringe el tablero. Catálogo público real comprobado por HTTP, sin contadores privados.
2. `20261116214145_compatibilidad_catalogo_antes_cierre` adapta el bootstrap durante la publicación. Para el JS anterior usa únicamente `available_units` ya público como máximo comprable, con vendidos/reservados constantes cero; nunca devuelve los contadores reales. El primer bootstrap sin esos campos resultó incompatible con el JS anterior: se corrigió con esta adaptación. La revisión automática rechazó restaurar el bootstrap anterior porque habría vuelto a exponer datos; esa restauración no se ejecutó.
3. Publicar el front que consume `ticket_catalog` y `catalog_batches`. Invalida la caché anterior, conserva disponibilidad sin contadores y usa sesión al pedir los totales privados del dueño.
4. Aplicar `privacidad_publicas_2.sql` después de verificar el front publicado: cerrar la RLS de batches al dueño, retirar el permiso anónimo de vibe_counts y dejar my_bootstrap sin los campos de compatibilidad. La sincronización consulta el catálogo seguro para detectar cambios de disponibilidad.

## Verificación y vuelta atrás

Pruebas SQL con dos públicas, organizador y dueño: aislamiento de filas, ventas/comisiones propias idénticas al cálculo anterior, inventario oculto por REST y bootstrap, catálogo comprable, RPC generales denegadas, marcadores bajo RLS y contador anónimo bloqueado. Navegador: ambos temas y tamaños, CSV propio, filtros manipulados, rutas generales, carga, vacío, error/sin señal y reintento. La compra usa también un catálogo de prueba que omite los tres contadores.

Para corregir una regresión, mantener la RLS y las restricciones del tablero y publicar un cliente corregido sobre las RPC seguras. No restaurar acceso general ni devolver los contadores originales. No se borran ventas, perfiles ni historial. Los cambios no alteran stock, importes, pagos, QR ni permisos de cobro.
