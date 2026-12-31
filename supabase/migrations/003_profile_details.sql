-- Ejecutar después de 002_sync_permissions.sql. El alias sigue en display_name.
-- La foto reducida se guarda en la misma fila privada que el resto del perfil.
begin;

alter table public.profiles
  add column if not exists full_name text
    check (char_length(btrim(full_name)) between 1 and 120),
  add column if not exists sex text
    check (sex in ('female', 'male', 'other')),
  add column if not exists height_cm numeric(4,1)
    check (height_cm > 0 and height_cm <= 300),
  add column if not exists weight_kg numeric(4,1)
    check (weight_kg > 0 and weight_kg <= 999.9),
  add column if not exists avatar_data_url text
    check (octet_length(avatar_data_url) <= 160000 and
           avatar_data_url ~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]+={0,2}$');

commit;

select column_name, data_type
from information_schema.columns
where table_schema = 'public' and table_name = 'profiles'
  and column_name in ('full_name', 'sex', 'height_cm', 'weight_kg', 'avatar_data_url')
order by column_name;
