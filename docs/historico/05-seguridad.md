> **Histórico.** Este documento es de una etapa anterior y no describe el sistema actual. Lo vigente está en [docs/README.md](../README.md).

# 5 · Plan de seguridad

Hay plata, alcohol, menores de edad que van a intentar entrar, reventa y mucha gente con acceso al sistema. El plan parte de una pregunta: **¿qué puede salir mal y qué lo frena?**

## 5.1 Amenazas y controles

| # | Riesgo | Control | Dónde |
|---|---|---|---|
| 1 | Alguien entra con la **captura** de una entrada ajena | QR que cambia cada 30 s, firmado con HMAC; la puerta rechaza ventanas viejas | `domain/qr.ts`, Edge `check-in` |
| 2 | **Doble ingreso** con la misma entrada (dos puertas) | `check_in` bloquea la fila y marca `usada` en una transacción; sin señal gana el primer horario | RPC `check_in` |
| 3 | **Reventa** / entradas falsas | Entradas nominales (nombre + DNI), control de DNI en puerta, transferencia solo desde la cuenta (regenera el secreto) | `transfer_ticket` |
| 4 | Una pública **ve datos de otras** o de compradores | RLS: cada rol solo lee su alcance. La interfaz nunca es la barrera | Políticas en `0001_init.sql` |
| 5 | Una pública **se queda con el efectivo** | Tope de deuda, libro de caja inmutable, conciliación en 2 pasos | `cash_sale`, `cash_ledger` |
| 6 | Alguien **marca como pagada** una orden sin pagar | Solo `service_role` puede ejecutar `confirm_payment`, después de validar la firma del webhook y consultar el pago a la API de MP | Edge `mp-webhook` |
| 7 | **Webhook repetido** emite entradas dobles | Idempotente: si la orden ya está pagada no hace nada; `mp_payment_id` es único | `confirm_payment` |
| 8 | **Sobreventa** en un pico | `CHECK (sold + reserved <= quota)` + `FOR UPDATE` | tabla `batches` |
| 9 | **Saldo de barra negativo** o descontado dos veces | `CHECK (balance >= 0)` + bloqueo de fila en `bar_charge` | RPC `bar_charge` |
| 10 | Un **menor** compra | Validación de edad al registrarse + DNI físico en puerta (la pantalla muestra el DNI de la entrada) | Registro, puerta |
| 11 | Persona **conflictiva** vuelve | Blacklist por DNI: bloquea compra, transferencia, listas e ingreso | `blacklist` |
| 12 | Alguien del staff **borra el rastro** | `audit_log` sin update/delete, triggers de antes/después | Auditoría |
| 13 | **Roban la sesión** de un owner | Contraseñas fuertes + 2FA (Supabase Auth MFA) obligatorio para owner y organizadores; sesiones cortas en el panel | Supabase Auth |
| 14 | Se **filtran secretos** | Secretos solo en Supabase (`supabase secrets`), nunca en el repo ni en el front; `.env` en `.gitignore` | Repo |
| 15 | **Bots / fuerza bruta** en login o checkout | Rate limit de Supabase Auth, CAPTCHA (Cloudflare Turnstile, gratis) en registro y checkout, límite por compra | Auth, checkout |
| 16 | **XSS / clickjacking** | React escapa todo; CSP estricta, `X-Frame-Options: DENY`, HSTS | `public/_headers` |
| 17 | Se **cae** Supabase o Mercado Pago | Modo sin señal en puerta, lista impresa de respaldo, plan B con una ticketera | Operación |
| 18 | **Pérdida de datos** | Backup nocturno cifrado (GPG) a R2 + restauración probada | GitHub Actions |

## 5.2 Autenticación y cuentas

- **Clientes**: mail + contraseña (mínimo 8), magic link o Google. Verificación de mail antes de poder transferir.
- **Staff**: solo por invitación del owner (u organizador para su equipo). Nadie se auto-asigna un rol.
- **2FA obligatorio** para owner y organizadores. Cuentas de puerta y barra: una por persona (no compartidas), así la auditoría dice quién escaneó o cobró.
- Quitar acceso = desactivar el rol (queda el historial). Después del evento, se desactivan los roles de puerta y barra.

## 5.3 Autorización: RLS + RPC

1. **RLS activado en todas las tablas.** Sin política, nadie lee nada.
2. **Lecturas** por política: comprador → lo suyo; pública → lo suyo; organizador → su equipo; owner → todo el evento. Puerta y barra **no leen tablas**: usan RPC que devuelven solo lo necesario.
3. **Escrituras** de negocio solo por RPC `security definer` con `search_path` fijo, que vuelven a chequear el rol adentro.
4. El secreto del QR vive en `ticket_secrets`, **sin políticas**: no lo lee nadie por la API, ni el dueño. El QR del dueño se genera con una Edge Function autenticada (`qr-token`).
5. La matriz de permisos de la interfaz (`permissions.ts`) es solo para mostrar u ocultar. **La que manda es la base.**

Probado en `supabase/tests/10_rls_and_rpc.sql` (`npm run test:db`): cada rol ve solo lo suyo, la pública no cambia precios, el navegador no puede confirmar pagos, la auditoría no se borra, el secreto del QR no se lee, no hay sobreventa ni saldo negativo.

## 5.4 Pagos (Mercado Pago)

- Checkout Pro: los datos de tarjeta **nunca** pasan por nuestros servidores.
- Webhook: se valida `x-signature` + `x-request-id` con la clave secreta, y **siempre** se consulta el pago a la API de MP antes de confirmar (el payload del webhook no se cree).
- `external_reference` = id de la orden; se verifica que el monto pagado coincida con el total.
- Reembolsos solo desde el panel del owner, auditados.

## 5.5 QR y puerta

- Secreto por entrada derivado en el servidor; firma HMAC-SHA256 truncada a 48 bits por ventana (suficiente para una ventana de 30 s; no se puede fabricar uno válido sin el secreto).
- Modo sin señal: el celular de puerta descarga una lista con el **hash** del secreto, no el secreto. La lista se borra al cerrar sesión.
- Celulares de puerta: con bloqueo de pantalla, sesión solo con rol `puerta`, sin acceso a montos.

## 5.6 Datos personales (Ley 25.326)

- Se pide lo mínimo: nombre, DNI, nacimiento, mail, celular. Política de privacidad publicada (`/privacidad`) y mails de marketing solo con consentimiento.
- Exportaciones (CSV) solo para el owner, y quedan auditadas.
- Después del evento: se conservan los datos para facturación/contabilidad y se ofrece la baja. Los backups están cifrados.

## 5.7 Infraestructura

- `public/_headers`: CSP, HSTS, `nosniff`, `DENY` de iframes, `Permissions-Policy` (cámara solo en el mismo sitio, para el scanner), `noindex` en panel y staff.
- Dependencias fijadas con `package-lock.json`; `npm audit` en CI.
- Repositorio privado, `main` protegida (merge solo por PR con checks en verde).

## 5.8 Checklist antes de abrir la venta

- [ ] RLS activado y `npm run test:db` en verde contra el proyecto real
- [ ] Secretos cargados en Supabase; ninguno en el repo (`git grep` de claves)
- [ ] Webhook de MP con firma validada y probado con un pago real + un reembolso
- [ ] 2FA activado en todas las cuentas owner/organizador
- [ ] Turnstile en registro y checkout
- [ ] Backup nocturno corriendo y una restauración probada
- [ ] Cabeceras verificadas (securityheaders.com)
- [ ] Términos y privacidad revisados por un abogado
