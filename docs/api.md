# API de la base: funciones que se pueden llamar desde afuera

Inventario generado el 01/12/2026 (plan de escalado F2.5) desde producción (`has_function_privilege`) y cruzado con el
código (`src/`, `worker/`, `supabase/functions/`, sin pruebas). Son las funciones de `public` que `anon` (sin sesión) o
`authenticated` (con sesión) pueden ejecutar por `/rest/v1/rpc/<nombre>`. Cada una valida adentro quién la llama
(rol y fecha). "Definer" = corre con permisos de su dueño, así que su validación interna es la única barrera.

**Regla:** una función nueva que se llame desde afuera se agrega acá. Una que nadie usa se cierra en dos pasos:
se mira 7 días en `pg_stat_statements` que nadie la llame y después `revoke execute ... from anon, authenticated`.

Resumen: 159 funciones; 17 cerradas el 08/12 (quedan 142 que se pueden llamar desde afuera; `principal_event` sumada el 09/12; `door_list_v3`, `door_qr_config` y `owner_set_qr_mode` el 10/12; `door_list_v4` el 22/12; `door_list_v5` y `create_extra_with_batch` el 23/12; `create_bus_with_batch` se borró ese día; `door_list_v2`, `v3`, `v4` y `order_money` cerradas el 25/12; `public_boot` y `site_waiting` sumadas el 28/12); 1 sin uso en el código
sigue abierta a propósito (ver abajo).

## Cerradas el 08/12 (F2.5 parte 2)

Sin uso en el código y sin ninguna llamada nueva por la API entre el 01/12 y el 08/12 (`pg_stat_statements`).
Siguen en la base (algunas las usan otras funciones por dentro) pero ya no se pueden llamar desde afuera; solo el
servidor (`service_role`). Migración `20261208015107_cerrar_funciones_sin_uso.sql`; volver a abrir una:
`grant execute on function public.<firma> to authenticated;`.

`add_guest`, `bar_charge`, `bar_close`, `bar_lookup`, `bar_void`, `cash_void`, `check_in_token`, `create_benefit`, `data_version`, `door_guests`, `door_list`, `guest_admit`, `mail_set_reply_to`, `owner_guest_set_scopes`, `receive_cash`, `reconcile_cash`, `remove_guest` (`bar_charge` en sus dos versiones).

## Solo para el servidor (`service_role`)

No se pueden llamar con sesión ni sin sesión; las usan las Edge Functions con la clave de servicio. QR firmados (F7.2):
`qr_worker_authorize`, `qr_worker_pending`, `qr_worker_key`, `qr_worker_init_key`, `qr_worker_save` (`qr-firmar` y
`enviar-mails`, vía `supabase/functions/_shared/qrsign.ts`). 2FA de dueños (F9.1): `owner_mfa_ok_for(usuario, aal)` (las
funciones que actúan por un dueño, vía `supabase/functions/_shared/mfa.ts`).

## Cerradas el 25/12 (auditoría)

`door_list_v2`, `door_list_v3` y `door_list_v4` (la puerta usa la v5 desde el 23/12) y `order_money` (nunca tuvo pantalla).
Migración `20261225220000_cerrar_viejas.sql`, con cómo volver a abrirlas. Las pruebas de la base las abren mientras corren
(`supabase/tests/_viejas_abrir.sql`).
`pg_stat_statements` no tiene ninguna llamada a la v3, la v4 ni `order_money`; de la v2 hay 85 desde octubre, sin fecha de la última.
Se cerraron con OK del dueño sin esperar los 7 días: `/staff` baja siempre la web nueva si hay señal, así que solo afecta a una
pestaña que quedó abierta desde antes del 23/12.

## Sin uso en el código pero abiertas

| Función | Quién puede llamarla | Definer | Por qué sigue abierta |
|---|---|---|---|
| `catalog_batches` | Anónimo + Con sesión | sí | la llama por dentro `ticket_catalog` (catálogo público), que corre con los permisos del visitante |

## En uso
| Función | Quién puede llamarla | Definer | Dónde se usa |
|---|---|---|---|
| `owner_dashboard` | Con sesión | sí | Inicio del panel (dueño): números calculados en la base, F5.3 (`src/lib/data/supabase/dashboard.ts`) |
| `bar_stats` | Con sesión | sí | Carta de la barra: crédito vendido y consumido y unidades por producto, F5.4; con los permisos de quien llama (RLS) (`src/lib/data/supabase/barStats.ts`) |
| `batch_collected` | Con sesión | sí | Precios y entradas: lo cobrado por tanda (compras pagadas), F5.4; con los permisos de quien llama (RLS) (`src/lib/data/supabase/batchCollected.ts`) |
| `buyers_page` | Con sesión | sí | Compradores: búsqueda de entradas en la base, F5.3; con los permisos de quien llama (RLS) (`src/lib/data/supabase/buyersPage.ts`) |
| `sales_page` | Con sesión | sí | Ventas, Mis ventas y Ventas del equipo: la página, conteos y totales en la base, F5.3; corre con los permisos de quien llama (RLS) (`src/lib/data/supabase/salesPage.ts`) |
| `owner_health` | Con sesión | sí | Inicio del panel (dueño): "Para resolver" (`src/lib/data/supabase/health.ts`) |
| `promoter_public` | Anónimo + Con sesión | sí | portada y checkout: "De parte de Juana" y aviso de código inválido (`usePromoterPublic.ts`, desde 01/12) |
| `ticket_catalog` | Anónimo + Con sesión | no | portada y checkout: catálogo de la fecha, sin comisión ni ajustes internos (F9.5) (`src/lib/data/supabase/catalog.ts`, desde 02/12) |
| `backup_export` | Con sesión | sí | lib/data/supabase/catalog.ts |
| `bar_board` | Con sesión | sí | lib/door/bar.ts |
| `bar_charge_v2` | Con sesión | sí | lib/door/bar.ts |
| `bar_control` | Con sesión | sí | lib/door/bar.ts |
| `bar_lookup_v2` | Con sesión | sí | lib/door/bar.ts |
| `bar_margin` | Con sesión | sí | lib/data/supabase/barMargin.ts |
| `bar_me` | Con sesión | sí | lib/door/bar.ts |
| `bar_my_sales` | Con sesión | sí | lib/door/bar.ts |
| `bar_shift_close` | Con sesión | sí | lib/door/bar.ts |
| `bar_shift_open` | Con sesión | sí | lib/door/bar.ts |
| `bar_shift_review` | Con sesión | sí | lib/door/bar.ts |
| `bar_stock_count` | Con sesión | sí | lib/door/bar.ts |
| `bar_stock_left` | Con sesión | sí | lib/door/bar.ts |
| `bar_stock_status` | Con sesión | sí | lib/door/bar.ts |
| `bar_summary` | Con sesión | sí | lib/door/bar.ts |
| `bar_void_decide` | Con sesión | sí | lib/door/bar.ts |
| `bar_void_v2` | Con sesión | sí | lib/door/bar.ts |
| `bar_withdraw` | Con sesión | sí | lib/door/bar.ts |
| `benefit_preview` | Anónimo + Con sesión | sí | lib/data/supabase/benefits.ts |
| `cancel_pending_order` | Con sesión | sí | lib/data/supabase/sales.ts |
| `claim_benefit` | Con sesión | sí | lib/data/supabase/benefits.ts |
| `claim_goal_reward` | Con sesión | sí | lib/data/supabase/sales.ts |
| `confirm_transfer` | Con sesión | sí | lib/data/supabase/sales.ts |
| `coupon_preview` | Con sesión | sí | lib/data/supabase/sales.ts |
| `create_benefit_v2` | Con sesión | sí | lib/data/supabase/benefits.ts |
| `create_sales_link` | Con sesión | sí | lib/data/supabase/salesLinks.ts |
| `create_ticket_type_with_batch` | Con sesión | no | lib/data/supabase/catalog.ts |
| `door_admit` | Con sesión | sí | lib/door/door.ts |
| `door_list_v5` | Con sesión | sí | lib/door/door.ts (cada QR dice su lugar en `place`: puerta, bus, estacionamiento o retiro) |
| `create_extra_with_batch` | Con sesión | no | lib/data/supabase/catalog.ts (alta de un adicional, con talles, en un paso; decisión 023) |
| `door_qr_config` | Con sesión | sí | lib/door/door.ts (modo de QR de la fecha y clave pública, F7.2) |
| `door_sync` | Con sesión | sí | lib/door/door.ts |
| `event_sale_offer` | Anónimo + Con sesión | sí | lib/data/supabase/eventOffer.ts |
| `guest_buyers` | Con sesión | sí | lib/data/supabase/guests.ts |
| `guest_view` | Con sesión | sí | lib/data/supabase/guests.ts |
| `mail_status` | Con sesión | sí | lib/data/supabase/mail.ts |
| `mail_test` | Con sesión | sí | lib/data/supabase/mail.ts |
| `my_bootstrap` | Con sesión | no | lib/data/supabase/store.ts |
| `my_events` | Con sesión | sí | panel/sections/Fechas.tsx, lib/data/supabase/events.ts |
| `my_purchase_events` | Con sesión | no | lib/data/supabase/purchaseEvents.ts |
| `my_ticket_secrets` | Con sesión | sí | lib/data/supabase/payments.ts |
| `order_mail_history` | Con sesión | sí | lib/data/supabase/mail.ts |
| `outside_sales_list` | Con sesión | sí | lib/data/supabase/transactions.ts |
| `owner_account_deletable` | Con sesión | sí | lib/data/supabase/accounts.ts |
| `owner_apply_venue` | Con sesión | sí | lib/data/supabase/venues.ts |
| `owner_cancel_invitation` | Con sesión | sí | lib/data/supabase/accounts.ts |
| `owner_close_event` | Con sesión | sí | lib/data/supabase/ownerOperations.ts |
| `owner_create_event` | Con sesión | sí | lib/data/supabase/events.ts |
| `owner_delete_bar_product` | Con sesión | sí | lib/data/supabase/catalog.ts |
| `owner_delete_batch` | Con sesión | sí | lib/data/supabase/catalog.ts |
| `owner_delete_benefit` | Con sesión | sí | lib/data/supabase/benefits.ts |
| `owner_delete_event` | Con sesión | sí | lib/data/supabase/events.ts |
| `owner_delete_goal` | Con sesión | sí | lib/data/supabase/sales.ts |
| `owner_delete_venue` | Con sesión | sí | lib/data/supabase/venues.ts |
| `owner_restore_event` | Con sesión | sí | lib/data/supabase/events.ts |
| `owner_retire_event` | Con sesión | sí | lib/data/supabase/events.ts |
| `owner_retired_events` | Con sesión | sí | lib/data/supabase/events.ts |
| `owner_delete_ticket_type` | Con sesión | sí | lib/data/supabase/catalog.ts |
| `owner_event_devices` | Con sesión | sí | lib/data/supabase/eventDevices.ts (tablero Celulares, F7.3: batería, señal, todo subido, lista) |
| `owner_event_options` | Con sesión | sí | lib/data/supabase/events.ts |
| `owner_guest_list` | Con sesión | sí | lib/data/supabase/guests.ts |
| `owner_guest_set_access` | Con sesión | sí | lib/data/supabase/guests.ts |
| `owner_inbound_mail_mark_read` | Con sesión | sí | lib/data/supabase/inbox.ts |
| `owner_incident_create` | Con sesión | sí | lib/data/supabase/ownerOperations.ts |
| `owner_incident_resolve` | Con sesión | sí | lib/data/supabase/ownerOperations.ts |
| `owner_operations` | Con sesión | sí | lib/data/supabase/ownerOperations.ts, lib/errorLog.ts |
| `owner_pay_promoter` | Con sesión | sí | lib/data/supabase/sales.ts |
| `owner_pay_promoter_credit` | Con sesión | sí | lib/data/supabase/sales.ts |
| `owner_reinvite_team_member` | Con sesión | sí | lib/data/supabase/catalog.ts |
| `owner_reminder_complete` | Con sesión | sí | lib/data/supabase/ownerOperations.ts |
| `owner_reminder_create` | Con sesión | sí | lib/data/supabase/ownerOperations.ts |
| `owner_remove_team_member` | Con sesión | sí | lib/data/supabase/accounts.ts |
| `owner_resend_team_invitation` | Con sesión | sí | lib/data/supabase/catalog.ts |
| `owner_save_venue` | Con sesión | sí | lib/data/supabase/venues.ts |
| `owner_set_qr_mode` | Con sesión | sí | components/panel/sections/QrCard.tsx (qué QR acepta la fecha, F7.2) |
| `owner_set_promoter_sales` | Con sesión | sí | lib/data/supabase/catalog.ts |
| `owner_set_web_visible` | Con sesión | sí | lib/data/supabase/events.ts |
| `owner_venues` | Con sesión | sí | lib/data/supabase/venues.ts |
| `owner_web_discard` | Con sesión | sí | lib/data/supabase/webContent.ts |
| `owner_web_get` | Con sesión | sí | lib/data/supabase/webContent.ts |
| `owner_web_publish` | Con sesión | sí | lib/data/supabase/webContent.ts |
| `owner_web_restore` | Con sesión | sí | lib/data/supabase/webContent.ts |
| `owner_web_save` | Con sesión | sí | lib/data/supabase/webContent.ts |
| `pass_admit` | Con sesión | sí | lib/door/door.ts |
| `pass_check` | Con sesión | sí | lib/door/door.ts |
| `patch_event_settings` | Con sesión | no | lib/data/supabase/catalog.ts |
| `promoter_board` | Con sesión | sí | lib/data/supabase/sales.ts |
| `principal_event` | Anónimo + Con sesión | sí | config/supabase.ts, lib/data/supabase/sandbox.ts, functions/recibir-mail |
| `public_boot` | Anónimo + Con sesión | no | worker/cache.ts |
| `public_home` | Anónimo + Con sesión | sí | lib/domain/publicHome.ts |
| `public_promoter_ref` | Anónimo + Con sesión | sí | web/PublicHome.tsx |
| `push_public_key` | Con sesión | sí | lib/data/supabase/push.ts |
| `push_subscribe` | Con sesión | sí | lib/data/supabase/push.ts |
| `push_test` | Con sesión | sí | lib/data/supabase/push.ts |
| `push_unsubscribe` | Con sesión | sí | lib/data/supabase/push.ts |
| `qr_scans_overview` | Con sesión | sí | lib/data/supabase/scans.ts |
| `qr_scans_summary` | Con sesión | sí | lib/data/supabase/scans.ts |
| `recon_accept` | Con sesión | sí | lib/data/supabase/transactions.ts |
| `recon_ignore_payment` | Con sesión | sí | lib/data/supabase/transactions.ts |
| `recon_link` | Con sesión | sí | lib/data/supabase/transactions.ts |
| `recon_status` | Con sesión | sí | lib/data/supabase/transactions.ts |
| `recon_unmatched_payments` | Con sesión | sí | lib/data/supabase/transactions.ts |
| `record_outside_sale` | Con sesión | sí | lib/data/supabase/transactions.ts |
| `redeem_benefit` | Con sesión | sí | lib/data/supabase/benefits.ts |
| `refunds_pending` | Con sesión | sí | lib/data/supabase/payments.ts |
| `registered_users` | Con sesión | sí | lib/data/supabase/audience.ts |
| `regret_request` | Anónimo + Con sesión | sí | lib/data/supabase/regret.ts |
| `regret_resolve` | Con sesión | sí | lib/data/supabase/regret.ts |
| `reject_transfer` | Con sesión | sí | lib/data/supabase/sales.ts |
| `reorder_ticket_types` | Con sesión | sí | lib/data/supabase/catalog.ts |
| `report_event_device` | Con sesión | sí | lib/data/supabase/eventDevices.ts (`p_status` opcional desde F7.3) |
| `report_transfer` | Con sesión | sí | lib/data/supabase/sales.ts |
| `resend_ticket_mail` | Con sesión | sí | lib/data/supabase/mail.ts |
| `revoke_benefit_link` | Con sesión | sí | lib/data/supabase/benefits.ts |
| `sales_link_preview` | Anónimo + Con sesión | sí | lib/data/supabase/salesLinks.ts |
| `sandbox_current` | Anónimo + Con sesión | sí | lib/data/supabase/sandbox.ts, pages/prueba/index.astro |
| `sandbox_mark_paid` | Con sesión | sí | lib/data/supabase/sandbox.ts |
| `sandbox_overview` | Con sesión | sí | lib/data/supabase/sandbox.ts |
| `sandbox_qr_list` | Con sesión | sí | lib/data/supabase/sandbox.ts |
| `sandbox_reset` | Con sesión | sí | lib/data/supabase/sandbox.ts |
| `sandbox_simulate_payment` | Con sesión | sí | lib/data/supabase/sandbox.ts |
| `set_bar_lead` | Con sesión | sí | lib/door/bar.ts |
| `set_bar_product_cost` | Con sesión | sí | lib/data/supabase/barMargin.ts |
| `set_bar_stock_tracking` | Con sesión | sí | lib/door/bar.ts |
| `set_sale_status` | Con sesión | sí | lib/data/supabase/events.ts, lib/data/supabase/sales.ts |
| `set_sold_outside` | Con sesión | sí | lib/data/supabase/catalog.ts |
| `settle_order_balance` | Con sesión | sí | lib/data/supabase/sales.ts |
| `site_analytics` | Con sesión | sí | lib/data/supabase/audience.ts |
| `site_waiting` | Anónimo + Con sesión | sí | la llama `public_boot`: dice sí o no, nunca qué fecha |
| `split_pass` | Con sesión | sí | lib/data/supabase/sales.ts |
| `sync_markers` | Con sesión | no | lib/data/supabase/store.ts |
| `track_page_events` | Anónimo + Con sesión | sí | lib/analytics/track.ts |
| `transactions_overview` | Con sesión | sí | lib/data/supabase/transactions.ts |
| `transactions_summary` | Con sesión | sí | lib/data/supabase/transactions.ts |
| `transfer_suggestions` | Con sesión | sí | lib/data/supabase/sales.ts |
| `transfer_ticket` | Con sesión | sí | lib/data/supabase/operations.ts |
| `undo_checkin` | Con sesión | sí | lib/data/supabase/operations.ts |
| `vibe_counts` | Anónimo + Con sesión | sí | web/VibeCounter.tsx, lib/data/supabase/sales.ts |
| `void_order` | Con sesión | sí | lib/data/supabase/sales.ts |
| `web_public` | Anónimo + Con sesión | sí | web/webLook.ts, lib/data/supabase/webContent.ts |
