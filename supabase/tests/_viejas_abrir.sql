-- Las funciones viejas cerradas el 08/12 (F2.5, migración 20261208015107) y el 25/12 (20261225220000) siguen en la base y algunas las usan otras
-- por dentro. Las pruebas que revisan su lógica las abren solo mientras corren (y _viejas_cerrar.sql las vuelve a cerrar).
do $$ declare f text; begin
  foreach f in array array['public.add_guest(uuid,text,text,public.guest_kind)','public.bar_charge(uuid,uuid,jsonb,text,text,uuid)','public.bar_charge(uuid,uuid,jsonb,text,text)','public.bar_close(uuid,text,integer,text)','public.bar_lookup(text)','public.bar_void(uuid)','public.cash_void(uuid)','public.check_in_token(text,text,text)','public.create_benefit(uuid,text,text,integer,uuid,integer,integer,uuid,integer,text,text,timestamp with time zone)','public.data_version(uuid)','public.door_guests(uuid)','public.door_list(uuid)','public.guest_admit(uuid,text,timestamp with time zone)','public.mail_set_reply_to(uuid,text)','public.owner_guest_set_scopes(uuid,uuid,text[])','public.receive_cash(uuid,uuid,integer)','public.reconcile_cash(uuid)','public.remove_guest(uuid)','public.door_list_v2(uuid)','public.door_list_v3(uuid)','public.door_list_v4(uuid)','public.order_money(uuid)'] loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
