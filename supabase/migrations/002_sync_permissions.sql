-- Ejecutar después de 001_initial_schema.sql en el proyecto de Norma.
-- Los permisos de tabla y las políticas de fila son controles independientes.
begin;

alter table public.profiles enable row level security;
alter table public.routines enable row level security;
alter table public.series_history enable row level security;
alter table public.workout_logs enable row level security;

grant usage on schema public to authenticated;

-- El cliente usa SELECT y UPSERT. Los borrados se sincronizan con deleted_at.
-- Las políticas own_* de la migración 001 mantienen el aislamiento por user_id.
revoke all privileges on table
  public.profiles, public.routines, public.series_history, public.workout_logs
  from anon, authenticated;

grant select, insert, update on table
  public.profiles, public.routines, public.series_history, public.workout_logs
  to authenticated;

commit;

-- El SQL Editor debe devolver cuatro filas con todos los indicadores a true.
select t.tablename as tabla,
       t.rowsecurity as rls,
       exists (
         select 1 from pg_policies p
         where p.schemaname = t.schemaname and p.tablename = t.tablename
           and p.policyname = expected.policy_name
       ) as politica,
       has_table_privilege('authenticated', 'public.' || t.tablename, 'SELECT') as lectura,
       has_table_privilege('authenticated', 'public.' || t.tablename, 'INSERT') as insercion,
       has_table_privilege('authenticated', 'public.' || t.tablename, 'UPDATE') as actualizacion
from pg_tables t
join (values
  ('profiles', 'own_profile'),
  ('routines', 'own_routines'),
  ('series_history', 'own_series'),
  ('workout_logs', 'own_workout_logs')
) as expected(table_name, policy_name) on expected.table_name = t.tablename
where t.schemaname = 'public'
order by t.tablename;
