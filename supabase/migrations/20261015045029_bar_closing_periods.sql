-- Cash periods use server acceptance time. The sale's at remains the actual sale time
-- for hourly reporting; a delayed offline upload belongs to the next open cash period.
alter table public.bar_sales add column accepted_at timestamptz;
-- No historical upload timestamp exists. at is the best available legacy approximation.
update public.bar_sales set accepted_at = at;
alter table public.bar_sales alter column accepted_at set default clock_timestamp();
alter table public.bar_sales alter column accepted_at set not null;
create index bar_sales_cash_period_idx on public.bar_sales (event_id, station, accepted_at)
  where extra_method = 'efectivo' and voided_at is null;

-- A station lock makes acceptance and closing boundaries serial, including old charge RPCs.
create function private.bar_sale_accept() returns trigger
language plpgsql set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.event_id::text || ':' || new.station, 0));
  new.accepted_at := clock_timestamp();
  return new;
end $$;
revoke execute on function private.bar_sale_accept() from public, anon, authenticated;
create trigger bar_sale_accept before insert on public.bar_sales
  for each row execute function private.bar_sale_accept();

alter table public.bar_closings add column period_start timestamptz;
alter table public.bar_closings add column period_end timestamptz;
-- Legacy rows stored cumulative totals. Their consecutive differences are the only
-- recoverable period snapshots; the first period starts before all existing sales.
with ordered as (
  select id,
    coalesce(lag(at) over (partition by event_id, station order by at, id), '-infinity'::timestamptz) as starts,
    at as ends,
    coalesce(lag(system_cash) over (partition by event_id, station order by at, id), 0) as previous_cash
  from public.bar_closings
)
update public.bar_closings c
set period_start = o.starts, period_end = o.ends, system_cash = c.system_cash - o.previous_cash
from ordered o where o.id = c.id;
alter table public.bar_closings alter column period_start set not null;
alter table public.bar_closings alter column period_end set not null;
alter table public.bar_closings add constraint bar_closings_period_order check (period_start < period_end);
create index bar_closings_latest_idx on public.bar_closings (event_id, station, period_end desc);

-- Preserve the recorded snapshot and boundaries, even if a later sale is voided.
create function private.bar_closing_immutable() returns trigger
language plpgsql set search_path = public as $$
begin
  raise exception 'Los cierres de caja no se pueden modificar' using errcode = '23514';
end $$;
revoke execute on function private.bar_closing_immutable() from public, anon, authenticated;
create trigger bar_closing_immutable before update or delete on public.bar_closings
  for each row execute function private.bar_closing_immutable();

create or replace function public.bar_close(p_event uuid, p_station text, p_counted int, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_sys int; v_start timestamptz; v_end timestamptz;
begin
  if not private.has_role(p_event, 'barra') and not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if p_counted is null or p_counted < 0 or nullif(btrim(p_station), '') is null then
    raise exception 'Cierre inválido' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_event::text || ':' || p_station, 0));
  select coalesce(max(period_end), '-infinity'::timestamptz) into v_start
    from bar_closings where event_id = p_event and station = p_station;
  v_end := clock_timestamp();
  select coalesce(sum(paid_extra), 0) into v_sys from bar_sales
    where event_id = p_event and station = p_station and extra_method = 'efectivo' and voided_at is null
      and accepted_at >= v_start and accepted_at < v_end;
  insert into bar_closings (event_id, station, system_cash, counted_cash, note, at, period_start, period_end)
    values (p_event, p_station, v_sys, p_counted, nullif(p_note, ''), v_end, v_start, v_end);
  return jsonb_build_object('system_cash', v_sys, 'counted_cash', p_counted, 'difference', p_counted - v_sys,
    'period_start', v_start, 'period_end', v_end);
end $$;
revoke execute on function public.bar_close(uuid, text, int, text) from public, anon;
grant execute on function public.bar_close(uuid, text, int, text) to authenticated;

create or replace function public.bar_summary(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  with s as (select * from bar_sales where event_id = p_event and voided_at is null)
  select jsonb_build_object(
    'total', coalesce((select sum(total) from s), 0),
    'sales', (select count(*) from s),
    'cash', coalesce((select sum(paid_extra) from s where extra_method = 'efectivo'), 0),
    'digital', coalesce((select sum(paid_extra) from s where extra_method = 'qr_mp'), 0),
    'wallet', coalesce((select sum(from_wallet) from s), 0),
    'discount', coalesce((select sum(discount) from s), 0),
    'stations', coalesce((select jsonb_agg(x order by x->>'station') from (
      select jsonb_build_object('station', names.station,
        'total', coalesce((select sum(total) from s where station = names.station), 0),
        'cash', coalesce((select sum(paid_extra) from s where station = names.station and extra_method = 'efectivo'), 0),
        'digital', coalesce((select sum(paid_extra) from s where station = names.station and extra_method = 'qr_mp'), 0),
        'wallet', coalesce((select sum(from_wallet) from s where station = names.station), 0),
        'sales', (select count(*) from s where station = names.station),
        'open_cash', coalesce((select sum(paid_extra) from s where station = names.station and extra_method = 'efectivo'
          and accepted_at >= coalesce(last_close.period_end, '-infinity'::timestamptz)), 0),
        'last_close', case when last_close.id is null then null else jsonb_build_object(
          'system_cash', last_close.system_cash, 'counted_cash', last_close.counted_cash,
          'difference', last_close.counted_cash - last_close.system_cash,
          'period_start', last_close.period_start, 'period_end', last_close.period_end) end) x
      from (select station from s union select station from bar_closings where event_id = p_event) names
      left join lateral (select * from bar_closings where event_id = p_event and station = names.station
        order by period_end desc, id desc limit 1) last_close on true) q), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(x order by (x->>'units')::int desc) from (
      select jsonb_build_object('product_id', (i->>'product_id'), 'name', p.name, 'units', sum((i->>'quantity')::int), 'amount', sum((i->>'quantity')::int * p.price)) x
      from s, jsonb_array_elements(s.items) i join bar_products p on p.id = (i->>'product_id')::uuid group by i->>'product_id', p.name) q), '[]'::jsonb),
    'hours', coalesce((select jsonb_agg(x order by x->>'hour') from (
      select jsonb_build_object('hour', to_char(date_trunc('hour', at at time zone 'America/Argentina/Buenos_Aires'), 'HH24:00'), 'total', sum(total)) x
      from s group by date_trunc('hour', at at time zone 'America/Argentina/Buenos_Aires')) q), '[]'::jsonb)
  ) into v;
  return v;
end $$;
revoke execute on function public.bar_summary(uuid) from public, anon;
grant execute on function public.bar_summary(uuid) to authenticated;
