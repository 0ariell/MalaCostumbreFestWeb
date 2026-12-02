-- APLICADA en Supabase (versión 20261021213146).
-- Escaneos: además de cuánta gente entró, cuántos QR distintos ya se escanearon (un grupo o mesa es un solo QR).
create or replace function public.qr_scans_summary(p_event uuid, p_from timestamptz default null, p_to timestamptz default null, p_bucket text default '15min')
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
  ), qr as (
    -- Un QR por entrada suelta y uno por grupo o mesa (todo el grupo comparte el QR del titular).
    select coalesce(k.pass_id, k.id) as qr, bool_or(k.status = 'usada' or k.used_at is not null) as scanned
      from tickets k where k.event_id = p_event and k.status in ('valida', 'usada') group by 1
  )
  select jsonb_build_object(
    'qr_total', (select count(*) from qr),
    'qr_escaneados', (select count(*) from qr where scanned),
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
