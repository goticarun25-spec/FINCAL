-- Mini marco de pruebas en SQL (sin pgTAP): registra resultados y falla al final si alguno falla.
create schema if not exists tests;
create table if not exists tests.results (n serial, name text, ok boolean, detail text);
grant usage on schema tests to authenticated, anon;
grant insert, select on tests.results to authenticated, anon;
grant usage on sequence tests.results_n_seq to authenticated, anon;

create or replace function tests.ok(condition boolean, name text, detail text default null) returns void
language plpgsql as $$
begin
  insert into tests.results (name, ok, detail) values (name, coalesce(condition, false), detail);
end $$;

create or replace function tests.eq(actual anyelement, expected anyelement, name text) returns void
language plpgsql as $$
begin
  insert into tests.results (name, ok, detail)
  values (name, actual is not distinct from expected, format('obtenido %s · esperado %s', actual, expected));
end $$;

-- Ejecuta `statement` y comprueba que falla con el código esperado (o con cualquiera si es nulo).
create or replace function tests.throws(statement text, errcode text, name text) returns void
language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    insert into tests.results (name, ok, detail)
    values (name, errcode is null or sqlstate = errcode, format('%s: %s', sqlstate, sqlerrm));
    return;
  end;
  insert into tests.results (name, ok, detail) values (name, false, 'no falló');
end $$;

-- Cuántas filas devuelve una consulta (con RLS del rol actual).
create or replace function tests.count(statement text) returns bigint
language plpgsql as $$
declare result bigint;
begin
  execute format('select count(*) from (%s) q', statement) into result;
  return result;
end $$;

-- Actúa como un usuario autenticado de Supabase (o como anónimo con sub nulo).
create or replace function tests.act_as(user_id uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated')::text, false);
  execute 'set role authenticated';
end $$;

create or replace function tests.act_as_anon() returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', false);
  execute 'set role anon';
end $$;

grant execute on all functions in schema tests to authenticated, anon;
