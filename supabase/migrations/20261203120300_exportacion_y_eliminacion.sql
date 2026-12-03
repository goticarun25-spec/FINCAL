-- FINCAL · Fase 3.4 · Exportación de datos y eliminación de la cuenta (sección 1, "Ciclo de vida")
--
-- - export_my_data(): todos los datos del usuario en JSON. Se ejecuta con sus permisos (RLS), así
--   que nunca puede incluir filas de otra persona. La Edge Function export-data lo empaqueta en un
--   ZIP con JSON y CSV.
-- - request_account_deletion(): bloquea la cuenta en el acto (la sincronización deja de aceptar y
--   entregar datos) y deja la solicitud registrada. La Edge Function delete-account borra después
--   el usuario de auth.users, y todo se elimina en cascada.

create function public.account_status() returns text
language sql stable security invoker as $$
  select case
    when auth.uid() is null then 'anonymous'
    when not exists (select 1 from public.profiles where user_id = auth.uid()) then 'deleted'
    when exists (select 1 from public.profiles where user_id = auth.uid() and deletion_requested_at is not null) then 'deleting'
    else 'active'
  end
$$;

-- La sincronización se niega con un código propio (FC404) cuando la cuenta fue eliminada o está
-- por eliminarse: el dispositivo lo detecta y borra su base local.
create or replace function public.assert_account_active() returns void
language plpgsql stable security invoker as $$
declare status text := public.account_status();
begin
  if status = 'anonymous' then
    raise exception 'Se necesita una sesión' using errcode = '42501';
  elsif status in ('deleted', 'deleting') then
    raise exception 'Cuenta eliminada' using errcode = 'FC404';
  end if;
end $$;

-- Exportación: una entrada por tabla con las filas del usuario (y su perfil y configuración).
create function public.export_my_data() returns jsonb
language plpgsql security invoker stable as $$
declare
  result jsonb := '{}'::jsonb;
  name text;
  rows jsonb;
begin
  perform public.assert_account_active();
  foreach name in array public.sync_tables() || array['audit_log', 'data_requests'] loop
    execute format(
      'select coalesce(jsonb_agg(to_jsonb(t) order by t.id), ''[]''::jsonb) from public.%I t where t.user_id = $1',
      name
    ) into rows using auth.uid();
    result := result || jsonb_build_object(name, rows);
  end loop;
  return jsonb_build_object('format', 'fincal-export-v1', 'exported_at', now(), 'user_id', auth.uid(), 'tables', result);
end $$;

create function public.request_account_deletion() returns void
language plpgsql security invoker as $$
begin
  perform public.assert_account_active();
  update public.profiles set deletion_requested_at = now() where user_id = auth.uid();
  insert into public.data_requests (kind, status) values ('delete', 'processing');
end $$;

-- sync_push y sync_pull: misma lógica de la fase 3.2, ahora con la cuenta activa como condición.
do $$
begin
  execute replace(
    pg_get_functiondef('public.sync_push(jsonb)'::regprocedure),
    $old$  if uid is null then
    raise exception 'Se necesita una sesión' using errcode = '42501';
  end if;
  if jsonb_typeof(ops)$old$,
    $new$  perform public.assert_account_active();
  if jsonb_typeof(ops)$new$
  );
  execute replace(
    pg_get_functiondef('public.sync_pull(bigint, integer)'::regprocedure),
    $old$  if uid is null then
    raise exception 'Se necesita una sesión' using errcode = '42501';
  end if;
  -- Espera$old$,
    $new$  perform public.assert_account_active();
  -- Espera$new$
  );
end $$;

grant execute on function public.export_my_data(), public.request_account_deletion(), public.account_status() to authenticated;
revoke execute on function public.export_my_data(), public.request_account_deletion() from anon;

-- Comprobación: si el reemplazo de arriba no encontró el texto, la migración falla en vez de
-- dejar la sincronización sin la condición.
do $$
begin
  if exists (select 1 from pg_proc where proname in ('sync_push', 'sync_pull') and prosrc not like '%assert_account_active%') then
    raise exception 'sync_push o sync_pull no quedaron con la condición de cuenta activa';
  end if;
end $$;
