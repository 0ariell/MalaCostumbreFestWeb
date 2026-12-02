do $$
declare fk record; cols text;
begin
 for fk in select c.* from pg_constraint c join pg_class t on t.oid=c.conrelid join pg_namespace n on n.oid=t.relnamespace
 where c.contype='f' and n.nspname='public' and not exists
 (select 1 from pg_index i where i.indrelid=c.conrelid and (i.indkey::smallint[])[0:cardinality(c.conkey)-1]=c.conkey)
 loop
  select string_agg(quote_ident(a.attname), ', ' order by k.ord) into cols
  from unnest(fk.conkey) with ordinality k(num,ord) join pg_attribute a on a.attrelid=fk.conrelid and a.attnum=k.num;
  execute format('create index if not exists %I on %s (%s)', 'fk_'||fk.conname, fk.conrelid::regclass, cols);
 end loop;
end $$;
drop policy "owner edita carta" on public.bar_products;
drop policy "owner blacklist" on public.blacklist;
drop policy "owner edita reglas" on public.commission_rules;
drop policy "owner edita cupones" on public.coupons;
drop policy "owner edita tipos" on public.ticket_types;
drop policy "owner ve perfiles" on public.profiles;
alter policy "mi perfil" on public.profiles to authenticated using (
 id=(select auth.uid()) or exists(select 1 from public.event_roles r where r.user_id=(select auth.uid()) and r.role='owner' and r.active)
);
do $$
declare p record; statement text;
begin
 for p in select * from pg_policies where schemaname='public' loop
  statement := format('alter policy %I on public.%I to %s',p.policyname,p.tablename,
  case when p.policyname in ('eventos visibles','tipos visibles','tandas visibles','carta visible','slugs de públicas') then 'anon, authenticated' else 'authenticated' end);
  if p.qual is not null then statement := statement || ' using (' || replace(p.qual,'auth.uid()','(select auth.uid())') || ')'; end if;
  if p.with_check is not null then statement := statement || ' with check (' || replace(p.with_check,'auth.uid()','(select auth.uid())') || ')'; end if;
  if p.policyname <> 'mi perfil' then execute statement; end if;
 end loop;
end $$;