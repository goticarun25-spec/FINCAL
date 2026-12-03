-- FINCAL · Fase 3.2 · Sincronización: sync_push y sync_pull (especificación 2.6, sección 7)
--
-- Formato de una operación (la envía la cola `outbox` del dispositivo):
--   { "op_id": uuid, "table": "movements", "row_id": uuid, "kind": "upsert" | "delete",
--     "hlc": "000001764770400000:00000:dispositivo", "fields": { columna: valor, ... },
--     "base_hlc": { columna: hlc que el dispositivo tenía antes de cambiarla } }
--
-- Reglas (sección 7, M3 y M4), en este orden:
--   0. Idempotencia: un op_id ya aplicado devuelve el mismo resultado sin aplicarse otra vez.
--   1. Borrado explícito gana. Una edición posterior sobre una fila borrada se descarta, y si se
--      borra un movimiento realizado su versión queda en audit_log para poder restaurarla.
--   2. Lo realizado gana a cualquier edición hecha sin haberlo visto: si el dispositivo no conocía
--      el estado "realizado" (base_hlc distinto), se conservan el estado y la fecha real.
--   3. Conciliaciones y ajustes solo se insertan: nunca se editan ni se borran.
--   4. Resto de campos: fusión campo por campo con el reloj lógico híbrido (HLC). El valor
--      descartado se guarda en audit_log.
--   5. Ocurrencias recurrentes: el id determinista hace que dos dispositivos escriban la misma fila.
--   6. Configuración: gana el último cambio por HLC (regla 4).
-- Las funciones son `security invoker`: RLS y los triggers de la fase 3.1 se aplican igual.

-- ---------------------------------------------------------------------------
-- Orden de las revisiones por usuario
-- ---------------------------------------------------------------------------

-- Cada escritura de un usuario toma un candado de su usuario hasta el final de la transacción.
-- Así las revisiones de un usuario se confirman en orden, y sync_pull (que espera ese candado)
-- nunca salta una revisión que todavía no se confirmó.
create or replace function public.touch_row() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    if new.user_id is distinct from old.user_id then
      raise exception 'No se puede cambiar el dueño de una fila' using errcode = '42501';
    end if;
    if new.id is distinct from old.id then
      raise exception 'No se puede cambiar el id de una fila' using errcode = '22023';
    end if;
    new.created_at := old.created_at;
  else
    new.created_at := now();
  end if;
  if new.user_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
  end if;
  new.rev := nextval('public.sync_rev_seq');
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Reloj lógico híbrido (HLC)
-- ---------------------------------------------------------------------------

-- Formato: 15 dígitos de milisegundos, 5 de contador y el id del dispositivo. Se compara como texto.
create function public.hlc_is_valid(value text) returns boolean
language sql immutable as $$
  select value ~ '^[0-9]{15}:[0-9]{5}:[0-9a-z-]{1,40}$'
$$;

-- M3: un dispositivo con la hora adelantada no decide. Un HLC más de 5 minutos por delante del
-- servidor se reemplaza por la hora del servidor.
create function public.hlc_clamp(value text) returns text
language plpgsql stable as $$
declare
  server_ms bigint := floor(extract(epoch from clock_timestamp()) * 1000);
  wall bigint := split_part(value, ':', 1)::bigint;
begin
  if wall > server_ms + 300000 then
    return lpad(server_ms::text, 15, '0') || ':00000:' || split_part(value, ':', 3);
  end if;
  return value;
end $$;

-- ---------------------------------------------------------------------------
-- Tablas que se sincronizan
-- ---------------------------------------------------------------------------

create function public.sync_tables() returns text[]
language sql immutable as $$
  select array[
    'profiles', 'settings', 'accounts', 'categories', 'credit_cards', 'liabilities', 'exchange_rates',
    'recurring_rules', 'movements', 'transfers', 'card_installment_plans', 'card_statements',
    'balance_adjustments', 'reminders', 'reserves', 'devices'
  ]
$$;

-- Columnas que el dispositivo puede escribir en una tabla (las de servidor quedan fuera).
create function public.sync_writable_columns(tbl text) returns text[]
language sql stable as $$
  select coalesce(array_agg(a.attname::text), '{}')
  from pg_attribute a
  where a.attrelid = ('public.' || tbl)::regclass and a.attnum > 0 and not a.attisdropped
    and a.attname not in ('id', 'user_id', 'created_at', 'updated_at', 'deleted_at', 'rev', 'field_hlc')
$$;

-- ---------------------------------------------------------------------------
-- sync_push
-- ---------------------------------------------------------------------------

create function public.sync_apply_op(op jsonb) returns jsonb
language plpgsql as $$
declare
  v_tbl text := op ->> 'table';
  v_row_id uuid := (op ->> 'row_id')::uuid;
  v_kind text := op ->> 'kind';
  v_hlc text := op ->> 'hlc';
  fields jsonb := coalesce(op -> 'fields', '{}'::jsonb);
  base_hlc jsonb := coalesce(op -> 'base_hlc', '{}'::jsonb);
  existing jsonb;
  existing_hlc jsonb;
  accepted jsonb := '{}'::jsonb;
  discarded jsonb := '{}'::jsonb;
  accepted_hlc jsonb := '{}'::jsonb;
  col text;
  val jsonb;
  cols text;
  bad text[];
  new_rev bigint;
begin
  if v_tbl is null or not (v_tbl = any (public.sync_tables())) then
    raise exception 'Tabla no sincronizable: %', coalesce(v_tbl, 'nula') using errcode = '22023';
  end if;
  if v_row_id is null or v_kind not in ('upsert', 'delete') or not public.hlc_is_valid(v_hlc) then
    raise exception 'Operación mal formada' using errcode = '22023';
  end if;
  select array_agg(k) into bad from jsonb_object_keys(fields) k where not (k = any (public.sync_writable_columns(v_tbl)));
  if bad is not null then
    raise exception 'Campos no permitidos en %: %', v_tbl, array_to_string(bad, ', ') using errcode = '22023';
  end if;
  v_hlc := public.hlc_clamp(v_hlc);

  -- Sin FOR UPDATE: el candado por usuario de sync_push ya serializa las escrituras, y en las tablas
  -- de solo inserción FOR UPDATE ocultaría la fila (no tienen política de update).
  execute format('select to_jsonb(t) from public.%I t where id = $1', v_tbl) into existing using v_row_id;

  -- Regla 3: ajustes y conciliaciones solo se insertan.
  if v_tbl = 'balance_adjustments' and (v_kind = 'delete' or (existing is not null and exists (
       select 1 from jsonb_each(fields) f where existing -> f.key is distinct from f.value))) then
    raise exception 'Las conciliaciones y los ajustes no se editan ni se borran: se revierten con otro ajuste'
      using errcode = '42501';
  end if;

  -- Borrado (regla 1). Se borra de forma lógica para que los otros dispositivos se enteren.
  if v_kind = 'delete' then
    if existing is null or existing ->> 'deleted_at' is not null then
      return jsonb_build_object('status', 'applied', 'rev', (existing ->> 'rev')::bigint);
    end if;
    if v_tbl in ('movements', 'transfers') and existing ->> 'status' = 'done' then
      insert into public.audit_log (table_name, row_id, action, before, origin)
      values (v_tbl, v_row_id, 'deleted_done', existing, 'sync');
    end if;
    execute format('update public.%I set deleted_at = now(), field_hlc = field_hlc || $2 where id = $1 returning rev', v_tbl)
      into new_rev using v_row_id, jsonb_build_object('deleted_at', v_hlc);
    return jsonb_build_object('status', 'applied', 'rev', new_rev);
  end if;

  -- Inserción: la fila no existe todavía (o existe para otro usuario: el insert falla y se rechaza).
  if existing is null then
    select string_agg(format('%I', k), ', ') into cols from jsonb_object_keys(fields) k;
    select jsonb_object_agg(k, v_hlc) into accepted_hlc from jsonb_object_keys(fields) k;
    execute format(
      'insert into public.%1$I (id%2$s, field_hlc) select $1%3$s, $3 from jsonb_populate_record(null::public.%1$I, $2) r returning rev',
      v_tbl,
      case when cols is null then '' else ', ' || cols end,
      case when cols is null then '' else ', ' || (select string_agg(format('r.%I', k), ', ') from jsonb_object_keys(fields) k) end
    ) into new_rev using v_row_id, fields, coalesce(accepted_hlc, '{}'::jsonb);
    return jsonb_build_object('status', 'applied', 'rev', new_rev);
  end if;

  -- Regla 1: una edición no revive una fila borrada.
  if existing ->> 'deleted_at' is not null then
    insert into public.audit_log (table_name, row_id, action, after, origin)
    values (v_tbl, v_row_id, 'discarded_after_delete', fields, 'sync');
    return jsonb_build_object('status', 'applied', 'rev', (existing ->> 'rev')::bigint, 'discarded', fields);
  end if;

  existing_hlc := coalesce(existing -> 'field_hlc', '{}'::jsonb);
  for col, val in select key, value from jsonb_each(fields) loop
    if existing -> col is not distinct from val then
      continue; -- sin cambio real
    end if;
    -- Regla 4: gana el HLC más reciente de ese campo.
    if existing_hlc ->> col is not null and existing_hlc ->> col >= v_hlc then
      discarded := discarded || jsonb_build_object(col, val);
    else
      accepted := accepted || jsonb_build_object(col, val);
      accepted_hlc := accepted_hlc || jsonb_build_object(col, v_hlc);
    end if;
  end loop;

  -- Regla 2: lo realizado gana si el dispositivo no había visto que estaba realizado.
  if v_tbl in ('movements', 'transfers') and existing ->> 'status' = 'done'
     and accepted ? 'status' and accepted ->> 'status' <> 'done'
     and (base_hlc ->> 'status') is distinct from (existing_hlc ->> 'status') then
    discarded := discarded || jsonb_build_object('status', accepted -> 'status');
    accepted := accepted - 'status';
    accepted_hlc := accepted_hlc - 'status';
    for col in select unnest(array['done_date', 'done_at']) loop
      if accepted ? col then
        discarded := discarded || jsonb_build_object(col, accepted -> col);
        accepted := accepted - col;
        accepted_hlc := accepted_hlc - col;
      end if;
    end loop;
  end if;

  if discarded <> '{}'::jsonb then
    insert into public.audit_log (table_name, row_id, action, before, after, origin)
    values (v_tbl, v_row_id, 'conflict_discarded', existing, discarded, 'sync');
  end if;

  if accepted = '{}'::jsonb then
    return jsonb_build_object('status', 'applied', 'rev', (existing ->> 'rev')::bigint, 'discarded', discarded);
  end if;

  select string_agg(format('%1$I = r.%1$I', k), ', ') into cols from jsonb_object_keys(accepted) k;
  execute format(
    'update public.%1$I t set %2$s, field_hlc = t.field_hlc || $3 from jsonb_populate_record(null::public.%1$I, $2) r where t.id = $1 returning t.rev',
    v_tbl, cols
  ) into new_rev using v_row_id, accepted, accepted_hlc;
  return jsonb_strip_nulls(jsonb_build_object(
    'status', 'applied', 'rev', new_rev,
    'discarded', case when discarded = '{}'::jsonb then null else discarded end
  ));
end $$;

-- Aplica un lote de hasta 100 operaciones y responde operación por operación. Una operación
-- rechazada no bloquea a las demás: se aparta con su motivo para mostrarla al usuario.
create function public.sync_push(ops jsonb) returns jsonb
language plpgsql security invoker as $$
declare
  uid uuid := auth.uid();
  op jsonb;
  v_op_id uuid;
  stored jsonb;
  result jsonb;
  results jsonb := '[]'::jsonb;
begin
  if uid is null then
    raise exception 'Se necesita una sesión' using errcode = '42501';
  end if;
  if jsonb_typeof(ops) <> 'array' or jsonb_array_length(ops) > 100 then
    raise exception 'Se esperan hasta 100 operaciones por lote' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));

  for op in select value from jsonb_array_elements(ops) loop
    v_op_id := (op ->> 'op_id')::uuid;
    select s.result into stored from public.sync_ops s where s.op_id = v_op_id and s.user_id = uid;
    if stored is not null then
      results := results || jsonb_build_array(stored || jsonb_build_object('op_id', v_op_id, 'duplicate', true));
      continue;
    end if;
    begin
      result := public.sync_apply_op(op);
    exception when others then
      result := jsonb_build_object('status', 'rejected', 'code', sqlstate, 'error', sqlerrm);
    end;
    insert into public.sync_ops (op_id, user_id, result) values (v_op_id, uid, result);
    results := results || jsonb_build_array(result || jsonb_build_object('op_id', v_op_id));
  end loop;
  return results;
end $$;

-- ---------------------------------------------------------------------------
-- sync_pull
-- ---------------------------------------------------------------------------

-- Devuelve las filas del usuario (y las globales) con rev mayor que `since`, borradas incluidas,
-- en orden de rev y por páginas. `next_rev` es el valor a enviar en la siguiente llamada.
create function public.sync_pull(since bigint default 0, page_size integer default 500) returns jsonb
language plpgsql security invoker as $$
declare
  uid uuid := auth.uid();
  query text;
  rows jsonb;
  last_rev bigint;
  page integer := least(greatest(coalesce(page_size, 500), 1), 1000);
begin
  if uid is null then
    raise exception 'Se necesita una sesión' using errcode = '42501';
  end if;
  -- Espera a que terminen las escrituras en curso de este usuario (ver touch_row).
  perform pg_advisory_xact_lock_shared(hashtextextended(uid::text, 0));

  select string_agg(format('select %L as tbl, t.rev, to_jsonb(t) as row from public.%I t where t.rev > $1', name, name), ' union all ')
    into query
  from unnest(public.sync_tables()) name;

  execute format(
    'select coalesce(jsonb_agg(jsonb_build_object(''table'', tbl, ''row'', row) order by rev), ''[]''::jsonb), max(rev)
       from (select * from (%s) u order by rev limit %s) p', query, page + 1
  ) into rows, last_rev using coalesce(since, 0);

  if jsonb_array_length(rows) > page then
    rows := rows - page; -- quita el elemento de sobra (índice `page`)
    last_rev := (rows -> (page - 1) -> 'row' ->> 'rev')::bigint;
    return jsonb_build_object('rows', rows, 'next_rev', last_rev, 'has_more', true);
  end if;
  return jsonb_build_object('rows', rows, 'next_rev', coalesce(last_rev, since, 0), 'has_more', false);
end $$;

-- Purga de operaciones de más de 30 días (la llama una tarea programada con la llave de servicio).
create function public.purge_sync_ops() returns bigint
language sql security definer set search_path = public, pg_temp as $$
  with gone as (delete from public.sync_ops where applied_at < now() - interval '30 days' returning 1)
  select count(*) from gone
$$;
revoke all on function public.purge_sync_ops() from public, anon, authenticated;

grant execute on function public.sync_push(jsonb), public.sync_pull(bigint, integer) to authenticated;
revoke execute on function public.sync_push(jsonb), public.sync_pull(bigint, integer) from anon;
