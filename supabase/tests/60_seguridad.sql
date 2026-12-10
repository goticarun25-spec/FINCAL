-- Revisión de seguridad (paso 10.3, E42): reglas que deben cumplir todas las tablas, también las
-- que se agreguen en el futuro.

reset role;
select tests.eq(
  (select coalesce(string_agg(c.relname, ', ' order by c.relname), '') from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  '', 'Seguridad: todas las tablas de public tienen RLS activado');
select tests.eq(
  (select coalesce(string_agg(p.proname, ', ' order by p.proname), '') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')),
  '', 'Seguridad: toda función SECURITY DEFINER fija su search_path');
select tests.eq(
  (select coalesce(string_agg(distinct table_name, ', ' order by table_name), '') from information_schema.role_table_grants
   where table_schema = 'public' and grantee = 'anon' and privilege_type in ('INSERT', 'UPDATE', 'DELETE')
     and table_name not in (select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relrowsecurity)),
  '', 'Seguridad: anon no puede escribir en ninguna tabla sin RLS');
