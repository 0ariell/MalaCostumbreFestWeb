-- APLICADA en Supabase (versiones 20261020162529 y 20261020162545, en 2 partes).
-- Resúmenes para los paneles "Transacciones" y "Escaneos de QR" (solo dueños, solo lectura).
--
-- No cambia ninguna regla ni ningún dato: son dos funciones que cuentan lo que ya está guardado.
--  · transactions_summary: plata del período (bruto, cargos, comisión de Mercado Pago, neto, devuelto),
--    ventas por hora o por día, por medio de pago, por tipo de entrada y por pública (Entradas),
--    o por producto, por barra y por barman (Barra), y cómo va la conciliación.
--  · qr_scans_summary: cuánta gente entró de cuántas entradas vendidas (total y por tipo), ingresos y rechazos
--    cada 15 minutos / hora / día, por puerta y por quién escanea, motivos de rechazo, los sin señal y las consultas de barra.
-- Las horas se agrupan en hora de Argentina.

-- Tamaño del intervalo de la serie: '15min', 'hora' o 'dia'.
create function private.bucket_of(p_at timestamptz, p_bucket text) returns timestamptz
language sql immutable as $$
  select case p_bucket
    when '15min' then date_bin('15 minutes', p_at, timestamptz '2000-01-01 00:00:00-03')
    when 'dia' then date_trunc('day', p_at at time zone 'America/Argentina/Buenos_Aires') at time zone 'America/Argentina/Buenos_Aires'
    else date_bin('1 hour', p_at, timestamptz '2000-01-01 00:00:00-03') end
$$;
revoke all on function private.bucket_of(timestamptz, text) from public, anon, authenticated;

create function public.transactions_summary(p_event uuid, p_scope text, p_from timestamptz default null, p_to timestamptz default null, p_bucket text default 'hora')
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_out jsonb; v_recon jsonb;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if p_scope not in ('entradas', 'barra') then raise exception 'Sección inválida' using errcode = '22023'; end if;
  if coalesce(p_bucket, '') not in ('15min', 'hora', 'dia') then p_bucket := 'hora'; end if;
  -- La conciliación sale de la misma cuenta que la lista, para que los números coincidan siempre.
  v_recon := public.transactions_overview(p_event, p_scope, null, null, null, p_from, p_to, 1, 0)->'totales';

  if p_scope = 'entradas' then
    with o as (
      select o.*, coalesce(o.paid_at, o.created_at) as at,
        coalesce(o.pay_method, case when o.channel = 'efectivo' then 'efectivo' end, 'mp') as method,
        mp.fee as mp_fee
      from orders o
      left join recon_items ri on ri.kind = 'orden' and ri.ref_id = o.id
      left join mp_payments mp on mp.id = coalesce(ri.payment_id, o.mp_payment_id)
      where o.event_id = p_event and o.status in ('pagada', 'reembolsada')
        and (p_from is null or coalesce(o.paid_at, o.created_at) >= p_from) and (p_to is null or coalesce(o.paid_at, o.created_at) < p_to)
    ), paid as (select * from o where status = 'pagada'),
    items as (
      select t.name, t.vip, sum(i.quantity) as qty, sum(i.quantity * i.unit_price) as amount, sum(i.quantity * t.people_per_unit) as people
        from paid p join order_items i on i.order_id = p.id join ticket_types t on t.id = i.ticket_type_id
       group by t.name, t.vip
    )
    select jsonb_build_object(
      'bruto', coalesce((select sum(total) from paid), 0),
      'cantidad', (select count(*) from paid),
      'cargos', coalesce((select sum(fees) from paid), 0),
      'comision', coalesce((select sum(mp_fee) from paid), 0),
      'devuelto', coalesce((select sum(total) from o where status = 'reembolsada'), 0),
      'cantidad_devuelta', (select count(*) from o where status = 'reembolsada'),
      'unidades', coalesce((select sum(qty) from items), 0),
      'personas', coalesce((select sum(people) from items), 0),
      'ultima', (select max(at) from paid),
      'serie', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'monto', m, 'cantidad', c) order by b)
          from (select private.bucket_of(at, p_bucket) b, sum(total) m, count(*) c from paid group by 1) s), '[]'::jsonb),
      'medios', coalesce((select jsonb_agg(jsonb_build_object('id', method, 'monto', m, 'cantidad', c) order by m desc)
          from (select method, sum(total) m, count(*) c from paid group by 1) s), '[]'::jsonb),
      'por_tipo', coalesce((select jsonb_agg(jsonb_build_object('nombre', name, 'vip', vip, 'cantidad', qty, 'monto', amount) order by amount desc, name) from items), '[]'::jsonb),
      'por_publica', coalesce((select jsonb_agg(jsonb_build_object('nombre', n, 'monto', m, 'cantidad', c) order by m desc)
          from (select coalesce(pr.name, case when p.promoter_id is null then 'Directo (sin pública)' else 'Pública' end) n, sum(p.total) m, count(*) c
                  from paid p left join profiles pr on pr.id = p.promoter_id group by 1) s), '[]'::jsonb),
      'conciliacion', v_recon
    ) into v_out;
  else
    with s as (
      select s.*, coalesce(sh.station, s.station) as bar, coalesce(u.name, 'Sin nombre') as who, mp.fee as mp_fee
        from bar_sales s
        left join bar_shifts sh on sh.id = s.shift_id
        left join profiles u on u.id = s.by
        left join recon_items ri on ri.kind = 'barra' and ri.ref_id = s.id
        left join mp_payments mp on mp.id = ri.payment_id
       where s.event_id = p_event and (p_from is null or s.at >= p_from) and (p_to is null or s.at < p_to)
    ), ok as (select * from s where voided_at is null),
    lines as (
      select coalesce(bp.name, 'Producto') as name, sum((i->>'quantity')::int) as qty,
             sum((i->>'quantity')::int * coalesce((i->>'unit_price')::int, bp.price, 0)) as amount
        from ok, jsonb_array_elements(ok.items) i left join bar_products bp on bp.id = (i->>'product_id')::uuid
       group by 1
    )
    select jsonb_build_object(
      'bruto', coalesce((select sum(total) from ok), 0),
      'cantidad', (select count(*) from ok),
      'cargos', 0,
      'comision', coalesce((select sum(mp_fee) from ok), 0),
      'devuelto', coalesce((select sum(total) from s where voided_at is not null), 0),
      'cantidad_devuelta', (select count(*) from s where voided_at is not null),
      'unidades', coalesce((select sum(qty) from lines), 0),
      'personas', (select count(distinct wallet_id) from ok where wallet_id is not null),
      'ultima', (select max(at) from ok),
      'serie', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'monto', m, 'cantidad', c) order by b)
          from (select private.bucket_of(at, p_bucket) b, sum(total) m, count(*) c from ok group by 1) x), '[]'::jsonb),
      -- Cómo entró la plata: una venta puede pagarse parte con saldo y parte en efectivo o transferencia.
      'medios', (select coalesce(jsonb_agg(x order by (x->>'monto')::int desc), '[]'::jsonb) from (
          select jsonb_build_object('id', 'efectivo', 'monto', coalesce(sum(paid_extra) filter (where extra_method = 'efectivo'), 0), 'cantidad', count(*) filter (where extra_method = 'efectivo' and paid_extra > 0)) x from ok
          union all select jsonb_build_object('id', 'transferencia', 'monto', coalesce(sum(paid_extra) filter (where extra_method = 'qr_mp'), 0), 'cantidad', count(*) filter (where extra_method = 'qr_mp' and paid_extra > 0)) from ok
          union all select jsonb_build_object('id', 'saldo', 'monto', coalesce(sum(from_wallet), 0), 'cantidad', count(*) filter (where from_wallet > 0)) from ok
        ) m where (x->>'monto')::int > 0),
      'beneficios', coalesce((select sum(discount) from ok), 0),
      'por_producto', coalesce((select jsonb_agg(jsonb_build_object('nombre', name, 'cantidad', qty, 'monto', amount) order by amount desc, name) from lines), '[]'::jsonb),
      'por_barra', coalesce((select jsonb_agg(jsonb_build_object('nombre', bar, 'monto', m, 'cantidad', c) order by m desc)
          from (select coalesce(bar, 'Barra') bar, sum(total) m, count(*) c from ok group by 1) x), '[]'::jsonb),
      'por_barman', coalesce((select jsonb_agg(jsonb_build_object('nombre', who, 'monto', m, 'cantidad', c, 'anuladas', v) order by m desc)
          from (select who, coalesce(sum(total) filter (where voided_at is null), 0) m, count(*) filter (where voided_at is null) c, count(*) filter (where voided_at is not null) v from s group by 1) x), '[]'::jsonb),
      'conciliacion', v_recon
    ) into v_out;
  end if;
  return v_out;
end $$;
revoke all on function public.transactions_summary(uuid, text, timestamptz, timestamptz, text) from public, anon;
grant execute on function public.transactions_summary(uuid, text, timestamptz, timestamptz, text) to authenticated;

create function public.qr_scans_summary(p_event uuid, p_from timestamptz default null, p_to timestamptz default null, p_bucket text default '15min')
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_out jsonb;
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if coalesce(p_bucket, '') not in ('15min', 'hora', 'dia') then p_bucket := 'hora'; end if;
  with sc as (
    select s.*, coalesce(u.name, 'Sin nombre') as who,
      -- Personas que pasaron con esta lectura (un QR de grupo puede hacer entrar a varias).
      case when not s.ok or s.place <> 'puerta' or s.action in ('grupo', 'consulta') then 0
           when s.action = 'grupo_ingreso' then coalesce(s.admitted, 1) else 1 end as people
      from qr_scans s left join profiles u on u.id = s.scanned_by
     where s.event_id = p_event and (p_from is null or s.at >= p_from) and (p_to is null or s.at < p_to)
  ), door as (select * from sc where place = 'puerta'), bar as (select * from sc where place = 'barra'),
  tk as (
    select t.name, t.vip, count(*) filter (where k.status in ('valida', 'usada')) as sold, count(*) filter (where k.status = 'usada' or (k.status = 'valida' and k.used_at is not null)) as inside
      from tickets k join ticket_types t on t.id = k.ticket_type_id
     where k.event_id = p_event group by t.name, t.vip
  )
  select jsonb_build_object(
    'vendidas', coalesce((select sum(sold) from tk), 0),
    'adentro', coalesce((select sum(inside) from tk), 0),
    'capacidad', (select capacity from events where id = p_event),
    'por_tipo', coalesce((select jsonb_agg(jsonb_build_object('nombre', name, 'vip', vip, 'vendidas', sold, 'adentro', inside) order by sold desc, name) from tk where sold > 0), '[]'::jsonb),
    'ultimos_15', (select coalesce(sum(people), 0) from door where at >= now() - interval '15 minutes'),
    'entraron', (select coalesce(sum(people), 0) from door),
    'rechazos', (select count(*) from door where not ok),
    'lecturas', (select count(*) from door),
    'primera', (select min(at) from door where people > 0),
    'ultima', (select max(at) from door where people > 0),
    'serie', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'entraron', e, 'rechazos', r) order by b)
        from (select private.bucket_of(at, p_bucket) b, sum(people) e, count(*) filter (where not ok) r from door group by 1) x), '[]'::jsonb),
    'por_puesto', coalesce((select jsonb_agg(jsonb_build_object('nombre', n, 'entraron', e, 'rechazos', r) order by e desc, n)
        from (select coalesce(gate, 'Puerta') n, sum(people) e, count(*) filter (where not ok) r from door group by 1) x), '[]'::jsonb),
    'por_quien', coalesce((select jsonb_agg(jsonb_build_object('nombre', who, 'entraron', e, 'rechazos', r, 'lecturas', c) order by c desc, who)
        from (select who, sum(people) e, count(*) filter (where not ok) r, count(*) c from door group by 1) x), '[]'::jsonb),
    'motivos', coalesce((select jsonb_object_agg(reason, n) from (select coalesce(reason, 'desconocido') reason, count(*) n from door where not ok group by 1) m), '{}'::jsonb),
    'sin_senal', (select count(*) from door where action = 'sin_senal'),
    'sin_senal_demora_max', (select coalesce(max(extract(epoch from logged_at - at))::int, 0) from door where action = 'sin_senal'),
    'a_mano', (select count(*) from door where action = 'manual'),
    'barra', jsonb_build_object(
      'consultas', (select count(*) from bar),
      'validas', (select count(*) from bar where ok),
      'rechazos', (select count(*) from bar where not ok),
      'personas', (select count(distinct ticket_id) from bar where ok),
      'saldo_promedio', (select coalesce(round(avg(balance))::int, 0) from bar where ok and balance is not null),
      'motivos', coalesce((select jsonb_object_agg(reason, n) from (select coalesce(reason, 'desconocido') reason, count(*) n from bar where not ok group by 1) m), '{}'::jsonb),
      'serie', coalesce((select jsonb_agg(jsonb_build_object('t', b, 'entraron', e, 'rechazos', r) order by b)
          from (select private.bucket_of(at, p_bucket) b, count(*) filter (where ok) e, count(*) filter (where not ok) r from bar group by 1) x), '[]'::jsonb))
  ) into v_out;
  return v_out;
end $$;
revoke all on function public.qr_scans_summary(uuid, timestamptz, timestamptz, text) from public, anon;
grant execute on function public.qr_scans_summary(uuid, timestamptz, timestamptz, text) to authenticated;
