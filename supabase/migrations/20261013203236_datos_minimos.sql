-- APLICADA en Supabase el 13/10/2026 (versión 20261013203236) · perfiles: el dueño ve solo a su equipo.
-- Datos personales mínimos (plan 13 · B.8, Ley 25.326).
-- Antes: un dueño veía el perfil (nombre, mail, DNI, teléfono, nacimiento) de TODAS las personas
-- registradas en la plataforma, y el panel lo bajaba y guardaba en el celular.
-- Ahora: cada uno ve su perfil, y un dueño ve solo los perfiles del equipo de SUS eventos.
-- Los compradores no hacen falta: nombre, DNI y mail ya están en cada compra y cada entrada.
alter policy "mi perfil" on profiles using (
  id = (select auth.uid())
  or exists (
    select 1 from event_roles mine join event_roles theirs on theirs.event_id = mine.event_id
     where mine.user_id = (select auth.uid()) and mine.role = 'owner' and mine.active
       and theirs.user_id = profiles.id
  )
);
