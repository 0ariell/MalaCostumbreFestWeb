# Estado verificado de Mala Costumbre

> **Los pendientes y el orden de trabajo ahora están en [docs/12-plan-maestro.md](docs/12-plan-maestro.md).** Este archivo queda como registro de lo que se verificó en Supabase.

## Implementado y aplicado

- Proyecto Supabase `tdjcdjnonufvieicazxz` activo, organización en plan Free.
- Migraciones init_ticketing_schema, auth_profiles y optimize_rls_and_foreign_keys aplicadas; archivos alineados con versiones remotas.
- 21 tablas públicas con RLS. API REST de events responde HTTP 200.
- Usuarios Auth sincronizados con profiles. El registro público no asigna roles de staff.
- Prueba SQL transaccional: un cliente ve únicamente su perfil; poner role=owner en metadata no otorga permisos. Los datos de prueba se revirtieron.
- Funciones internas de autorización/auditoría en schema private; secretos QR sin lectura por clientes.
- RPC comerciales sin EXECUTE para anon/authenticated. Confirmación de pagos no es accesible desde navegador.
- Índices añadidos a 30 relaciones sin cobertura. Políticas optimizadas para evaluar auth.uid una vez por consulta; políticas duplicadas eliminadas.
- Advisor de seguridad: solo aviso informativo de ticket_secrets sin políticas, intencional. Advisor de rendimiento: solo índices aún sin uso en una base nueva.
- Evento Mala Costumbre creado como borrador, tomando fecha/venue y aforo 400 del repositorio; no se publicó ni cargó un catálogo de precios ficticios. Capacidad, dirección y hora requieren confirmación.

## Pendientes reales

1. Cuenta administradora: todavía no existe un usuario real. No se implementó asignación automática de owner: la revisión automática rechazó esa regla persistente por falta de autorización específica.
2. Correos Auth: Resend conectado y Edge Function send-auth-email preparada y desplegada, pero inactiva hasta contar con remitente, secretos y hook configurados. Ver docs/10-correo.md. SMTP y redirecciones de Supabase Auth: esta conexión no expone actualización de la configuración Auth/SMTP. No se desactivó confirmación de correo. Validar registro, confirmación y recuperación reales antes de abrir cuentas públicas.
3. Publicación Cloudflare: no hay conexión administrativa para inspeccionar builds o cambiar variables. La conexión pública está en el código; un merge no prueba un despliegue exitoso.
4. Confirmar evento, catálogo, aforo real y precios. El evento está en borrador y por ello no es visible al público.
5. Integrar comandos reales del adaptador frontend; las funciones comerciales siguen cerradas. Auditar cantidad/precios/cupones/aforo y reservas antes de habilitar RPC.
6. Mercado Pago, webhook, reembolsos, correo de entradas, emisión/validación QR y contingencia de puerta/barra pendientes. No se venden entradas reales.
7. Optimización del frontend: el snapshot carga tablas paginadas, pero reportes grandes necesitan agregación y paginación por pantalla. No se probó carga simultánea de 500 usuarios.
8. E2E por rol, recuperación de sesión entre pestañas, observabilidad y backup/restore pendientes.

## Validación

Build frontend y 23 pruebas unitarias pasaron en la revisión de conexión anterior. Esta revisión aplica y comprueba SQL sobre Supabase real; no ejecutó todas las pruebas RPC comerciales (están bloqueadas deliberadamente). El script de tests usa un Postgres local descartable y grants de laboratorio que no deben aplicarse en producción.

No se crearon servicios pagos ni ramas de Supabase.

## Continuación: sesiones, datos y retiro del demo restante

- Web publicada HTTP 200 en /login/; bundle de la versión anterior con URL y clave pública del proyecto verificado. No equivale a registro o envío real.
- Renovaciones y respuestas de roles atrasadas se descartan al salir/cambiar de cuenta. Fallos transitorios de red preservan el refresh token.
- Bootstrap verifica usuario con Auth. Callback de confirmación carga sesión verificada y limpia tokens de la URL.
- Permisos y datos limitados mediante PUBLIC_EVENT_ID; se limpian datos cuando cambia usuario o roles.
- Compradores no consultan auditoría, caja, comisiones, blacklist ni ventas de barra. Filtros de propiedad y relaciones; paginación ordenada.
- Pantallas esperan verificación de acceso. Login redirige según rol.
- Checkout, puerta y barra ya no muestran simulaciones de clientes, QR, hora, pagos ni offline. Muestran operación todavía no habilitada.
- Build y 32 pruebas pasaron: carreras logout/refresh/roles, callback verificado, permisos por evento, filtros de compradores y 501 filas paginadas. Bundle sin store demo ni controles de simulación.
- Correo, cuenta administradora, ventas y aforo definitivo siguen pendientes. Sin prueba de carga de 500 usuarios.
