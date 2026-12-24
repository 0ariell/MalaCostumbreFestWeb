-- Pagarle a una pública en consumo de barra: mismo tope y auditoría que en plata, y un beneficio de saldo a su nombre.
\set ON_ERROR_STOP on
\set QUIET on
\set ev 'e0000000-0000-0000-0000-000000000001'
\set owner '00000000-0000-0000-0000-000000000001'
\set rp '00000000-0000-0000-0000-000000000004'
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALLÓ: %', msg; end if; end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'SIN ERROR'; exception when others then return sqlerrm; end $$;

\echo '99v. Pago a una pública en consumo'
-- Con la fiesta terminada ese consumo no serviría (decisión 024): se rechaza. Después, la fecha vuelve a ser futura.
select set_config('request.jwt.claim.sub', :'owner', false);
select status as antes, starts_at as antes_dia, coalesce(ends_at::text, '') as antes_fin from events where id = :'ev' \gset
update events set starts_at = now() - interval '5 days', ends_at = null where id = :'ev';
select pg_temp.check(pg_temp.err(format('select owner_pay_promoter_credit(%L, %L, 1000)', :'ev', :'rp')) like 'La fiesta ya terminó%', 'terminada la fiesta no se paga en consumo');
update events set starts_at = now() + interval '30 days', status = 'en_venta' where id = :'ev';
set role authenticated;
select set_config('request.jwt.claim.sub', :'rp', false);
select pg_temp.check(pg_temp.err(format('select owner_pay_promoter_credit(%L, %L, 1000)', :'ev', :'rp')) like 'Solo un dueño%', 'una pública no se paga a sí misma en consumo');
select set_config('request.jwt.claim.sub', :'owner', false);
select (r->>'owed')::int as owed_before from jsonb_array_elements((promoter_board(:'ev'))->'rows') r where r->>'promoter_id' = :'rp' \gset
select pg_temp.check(:owed_before > 5000, 'hay deuda para probar');
select pg_temp.check(pg_temp.err(format('select owner_pay_promoter_credit(%L, %L, %s)', :'ev', :'rp', :owed_before + 1)) like '%no se puede pagar de más%', 'en consumo tampoco se paga de más');
select owner_pay_promoter_credit(:'ev', :'rp', 5000, 'Consumo barra') as res \gset
select pg_temp.check((select (r->>'owed')::int = :owed_before - 5000 from jsonb_array_elements((promoter_board(:'ev'))->'rows') r where r->>'promoter_id' = :'rp'), 'el consumo se descuenta de lo que se le debe');
reset role;
select pg_temp.check(exists (select 1 from promoter_payouts p join benefits b on b.id = p.benefit_id
  where p.id = (:'res'::jsonb->>'payout_id')::uuid and p.method = 'consumo' and b.kind = 'saldo' and b.amount = 5000), 'queda como pago en consumo con su saldo');
select pg_temp.check(exists (select 1 from benefit_links where id = (:'res'::jsonb->>'link_id')::uuid and claimed_by = :'rp' and redeemed_at is null), 'el saldo queda a nombre de la pública, sin canjear');
select pg_temp.check(exists (select 1 from audit_log where event_id = :'ev' and action = 'liquidacion.pago_consumo'), 'el pago en consumo queda en la auditoría');
select pg_temp.check((select method from promoter_payouts where method = 'plata' limit 1) = 'plata', 'los pagos en plata siguen como plata');
update events set status = :'antes', starts_at = :'antes_dia', ends_at = nullif(:'antes_fin', '')::timestamptz where id = :'ev';
\echo 'OK: pago en consumo'
