-- Importes efectivamente cobrados por mesas externas: privados, separados del catálogo.
create table public.outside_sales (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id),
  ticket_type_id uuid not null unique references public.ticket_types(id),
  amount integer not null check (amount > 0),
  pay_method text not null default 'otro' check (pay_method in ('otro','efectivo','transferencia')),
  recorded_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index outside_sales_event_idx on public.outside_sales(event_id);
alter table public.outside_sales enable row level security;
revoke all on public.outside_sales from public, anon, authenticated;
grant select on public.outside_sales to authenticated;
create policy outside_sales_owner_read on public.outside_sales for select to authenticated
  using (event_id in (select private.my_owned_events()));

create function public.outside_sales_list(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
begin
  if auth.uid() is null or not private.is_owner(p_event) then raise exception 'Solo un dueño puede ver los cobros por fuera.' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(s) order by s.created_at desc) from outside_sales s where s.event_id=p_event),'[]'::jsonb);
end $$;

create function public.record_outside_sale(p_type uuid,p_amount integer,p_method text default 'otro') returns uuid
language plpgsql security definer set search_path=public as $$
declare t ticket_types; s outside_sales; v_id uuid;
begin
  select * into t from ticket_types where id=p_type for update;
  if not found or auth.uid() is null or not private.is_owner(t.event_id) then raise exception 'Solo un dueño puede registrar el cobro.' using errcode='42501'; end if;
  if t.kind<>'mesa' or not t.sold_outside then raise exception 'Primero marcá la mesa como vendida por fuera.' using errcode='22023'; end if;
  if p_amount is null or p_amount<=0 or p_method is null or p_method not in ('otro','efectivo','transferencia') then raise exception 'Revisá el importe cobrado y el medio de pago.' using errcode='22023'; end if;
  select * into s from outside_sales where ticket_type_id=p_type;
  if found and s.amount=p_amount and s.pay_method=p_method then return s.id; end if;
  insert into outside_sales(event_id,ticket_type_id,amount,pay_method,recorded_by)
    values(t.event_id,t.id,p_amount,p_method,auth.uid())
    on conflict(ticket_type_id) do update set amount=excluded.amount,pay_method=excluded.pay_method,
      recorded_by=excluded.recorded_by,updated_at=now() returning id into v_id;
  insert into audit_log(event_id,actor_id,action,entity,entity_id,detail)
    values(t.event_id,auth.uid(),'venta_fuera.cobro_registrado','outside_sales',v_id::text,
      jsonb_build_object('mesa',t.name,'importe',p_amount,'medio',p_method,'importe_anterior',s.amount));
  return v_id;
end $$;
revoke all on function public.outside_sales_list(uuid),public.record_outside_sale(uuid,integer,text) from public,anon;
grant execute on function public.outside_sales_list(uuid),public.record_outside_sale(uuid,integer,text) to authenticated;
create trigger zz_avisar_cambio after insert or update on public.outside_sales for each row execute function private.notify_change();
