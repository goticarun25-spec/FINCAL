-- Pruebas de sync_push y sync_pull: envío duplicado, rechazo aislado, conflictos y descarga.

reset role;
insert into auth.users (id, email) values
  ('dddddddd-0000-4000-8000-000000000001', 'd@prueba.pe'),
  ('eeeeeeee-0000-4000-8000-000000000002', 'e@prueba.pe');

-- HLC con una hora dada (milisegundos desde 1970) y un dispositivo.
create or replace function tests.hlc(ms bigint, node text) returns text
language sql immutable as $$ select lpad(ms::text, 15, '0') || ':00000:' || node $$;
create or replace function tests.op(op_id text, tbl text, row_id text, kind text, hlc text, fields jsonb, base_hlc jsonb default null)
returns jsonb language sql immutable as $$
  select jsonb_build_object('op_id', op_id, 'table', tbl, 'row_id', row_id, 'kind', kind, 'hlc', hlc, 'fields', fields)
    || case when base_hlc is null then '{}'::jsonb else jsonb_build_object('base_hlc', base_hlc) end
$$;
grant execute on all functions in schema tests to authenticated, anon;

select tests.act_as('dddddddd-0000-4000-8000-000000000001');

-- Envío normal y envío duplicado ----------------------------------------------------------------
create temp table r1 as select public.sync_push(jsonb_build_array(
  tests.op('10000000-0000-4000-8000-000000000001', 'accounts', 'd0000000-0000-4000-8000-0000000000a1', 'upsert',
    tests.hlc(1764770400000, 'telefono'),
    '{"name":"Cuenta sueldo","currency":"PEN","opening_balance_minor":200000,"opening_date":"2026-12-01"}'),
  tests.op('10000000-0000-4000-8000-000000000002', 'movements', 'd0000000-0000-4000-8000-0000000000d1', 'upsert',
    tests.hlc(1764770400001, 'telefono'),
    '{"direction":"expense","status":"pending","amount_minor":120000,"currency":"PEN","source":"account","account_id":"d0000000-0000-4000-8000-0000000000a1","due_date":"2026-12-05","description":"Alquiler"}')
)) as result;
select tests.eq((select string_agg(e ->> 'status', ',') from r1, jsonb_array_elements(result) e), 'applied,applied', 'push: dos operaciones aplicadas');

create temp table r2 as select public.sync_push(jsonb_build_array(
  tests.op('10000000-0000-4000-8000-000000000002', 'movements', 'd0000000-0000-4000-8000-0000000000d1', 'upsert',
    tests.hlc(1764770400001, 'telefono'),
    '{"direction":"expense","status":"pending","amount_minor":120000,"currency":"PEN","source":"account","account_id":"d0000000-0000-4000-8000-0000000000a1","due_date":"2026-12-05","description":"Alquiler"}')
)) as result;
select tests.eq((select (result -> 0 ->> 'duplicate') from r2), 'true', 'Envío duplicado: se reconoce por op_id');
select tests.eq((select (result -> 0 ->> 'rev') from r2), (select (result -> 1 ->> 'rev') from r1), 'Envío duplicado: misma respuesta que la primera vez');
select tests.eq(tests.count('select * from public.movements'), 1::bigint, 'Envío duplicado: no se crea un segundo movimiento');

-- Una operación rechazada no bloquea a las demás --------------------------------------------------
create temp table r3 as select public.sync_push(jsonb_build_array(
  tests.op('10000000-0000-4000-8000-000000000003', 'movements', 'd0000000-0000-4000-8000-0000000000d2', 'upsert',
    tests.hlc(1764770400002, 'telefono'),
    '{"direction":"expense","status":"pending","amount_minor":5000,"currency":"USD","source":"account","account_id":"d0000000-0000-4000-8000-0000000000a1","due_date":"2026-12-06"}'),
  tests.op('10000000-0000-4000-8000-000000000004', 'movements', 'd0000000-0000-4000-8000-0000000000d3', 'upsert',
    tests.hlc(1764770400003, 'telefono'),
    '{"direction":"expense","status":"pending","amount_minor":12000,"currency":"PEN","source":"account","account_id":"d0000000-0000-4000-8000-0000000000a1","due_date":"2026-12-10","description":"Internet"}'),
  tests.op('10000000-0000-4000-8000-000000000005', 'movements', 'd0000000-0000-4000-8000-0000000000d4', 'upsert',
    tests.hlc(1764770400004, 'telefono'), '{"rev": 1}'),
  tests.op('10000000-0000-4000-8000-000000000006', 'audit_log', 'd0000000-0000-4000-8000-0000000000d5', 'upsert',
    tests.hlc(1764770400005, 'telefono'), '{}')
)) as result;
select tests.eq((select string_agg(e ->> 'status', ',' order by ord) from r3, jsonb_array_elements(result) with ordinality x(e, ord)),
  'rejected,applied,rejected,rejected', 'Lote: las rechazadas se apartan y la válida se aplica');
select tests.eq((select result -> 0 ->> 'code' from r3), '23514', 'Rechazo por validación: moneda distinta de la cuenta');
select tests.ok((select result -> 2 ->> 'error' from r3) like 'Campos no permitidos%', 'Rechazo: el dispositivo no puede escribir rev');
select tests.ok((select result -> 3 ->> 'error' from r3) like 'Tabla no sincronizable%', 'Rechazo: audit_log no se escribe por sincronización');
select tests.throws($$select public.sync_push((select jsonb_agg(jsonb_build_object('op_id', gen_random_uuid())) from generate_series(1, 101)))$$,
  '22023', 'Lotes de hasta 100 operaciones');

-- Fusión campo por campo (regla 4) ------------------------------------------------------------------
-- Dos dispositivos cambian campos distintos: se conservan ambos.
select public.sync_push(jsonb_build_array(
  tests.op('10000000-0000-4000-8000-000000000010', 'movements', 'd0000000-0000-4000-8000-0000000000d1', 'upsert',
    tests.hlc(1764770500000, 'telefono'), '{"description":"Alquiler diciembre"}'),
  tests.op('10000000-0000-4000-8000-000000000011', 'movements', 'd0000000-0000-4000-8000-0000000000d1', 'upsert',
    tests.hlc(1764770500100, 'laptop'), '{"amount_minor":125000}')
));
select tests.eq((select description || ' · ' || amount_minor from public.movements where id = 'd0000000-0000-4000-8000-0000000000d1'),
  'Alquiler diciembre · 125000', 'Campos distintos en dos dispositivos: se conservan ambos cambios');

-- El mismo campo: gana el HLC más reciente, aunque llegue antes al servidor.
select public.sync_push(jsonb_build_array(
  tests.op('10000000-0000-4000-8000-000000000012', 'movements', 'd0000000-0000-4000-8000-0000000000d1', 'upsert',
    tests.hlc(1764770600000, 'laptop'), '{"due_date":"2026-12-06"}'),
  tests.op('10000000-0000-4000-8000-000000000013', 'movements', 'd0000000-0000-4000-8000-0000000000d1', 'upsert',
    tests.hlc(1764770590000, 'telefono'), '{"due_date":"2026-12-07"}')
));
select tests.eq((select due_date::text from public.movements where id = 'd0000000-0000-4000-8000-0000000000d1'), '2026-12-06',
  'Mismo campo: gana el cambio más reciente según el HLC, no el último en llegar');
select tests.eq((select after ->> 'due_date' from public.audit_log where row_id = 'd0000000-0000-4000-8000-0000000000d1' and action = 'conflict_discarded' order by id desc limit 1),
  '2026-12-07', 'El valor descartado queda en audit_log');

-- M3: un teléfono con la hora adelantada no decide ---------------------------------------------------
select public.sync_push(jsonb_build_array(
  tests.op('10000000-0000-4000-8000-000000000014', 'movements', 'd0000000-0000-4000-8000-0000000000d3', 'upsert',
    tests.hlc(4102444800000, 'reloj-mal'), '{"description":"Internet (reloj en 2100)"}')
));
select tests.ok((select split_part(field_hlc ->> 'description', ':', 1)::bigint from public.movements where id = 'd0000000-0000-4000-8000-0000000000d3')
  <= floor(extract(epoch from clock_timestamp()) * 1000) + 300000, 'M3: un HLC del año 2100 se limita a la hora del servidor');
select public.sync_push(jsonb_build_array(
  tests.op('10000000-0000-4000-8000-000000000015', 'movements', 'd0000000-0000-4000-8000-0000000000d3', 'upsert',
    tests.hlc(floor(extract(epoch from clock_timestamp()) * 1000)::bigint + 1000, 'laptop'), '{"description":"Internet fibra"}')
));
select tests.eq((select description from public.movements where id = 'd0000000-0000-4000-8000-0000000000d3'), 'Internet fibra',
  'M3: un cambio posterior de otro dispositivo sí gana');

-- Regla 2: lo realizado gana a una edición hecha sin haberlo visto -------------------------------------
select public.sync_push(jsonb_build_array(
  tests.op('10000000-0000-4000-8000-000000000020', 'movements', 'd0000000-0000-4000-8000-0000000000d1', 'upsert',
    tests.hlc(1764770700000, 'telefono'), '{"status":"done","done_date":"2026-12-05"}')
));
-- La laptop, que no vio el pago, reprograma el alquiler al 8 dic como pendiente (con un HLC posterior).
create temp table r4 as select public.sync_push(jsonb_build_array(
  tests.op('10000000-0000-4000-8000-000000000021', 'movements', 'd0000000-0000-4000-8000-0000000000d1', 'upsert',
    tests.hlc(1764770800000, 'laptop'), '{"status":"pending","due_date":"2026-12-08"}', '{"status":null}')
)) as result;
select tests.eq((select status || ' · ' || done_date || ' · ' || due_date from public.movements where id = 'd0000000-0000-4000-8000-0000000000d1'),
  'done · 2026-12-05 · 2026-12-08', 'Regla 2: se conserva "realizado" con su fecha real; el resto de la edición se aplica');
select tests.eq((select result -> 0 -> 'discarded' ->> 'status' from r4), 'pending', 'Regla 2: el dispositivo recibe lo que se descartó');
-- Deshacer a propósito: el dispositivo sí había visto "realizado" (base_hlc igual) y lo revierte.
select public.sync_push(jsonb_build_array(
  tests.op('10000000-0000-4000-8000-000000000022', 'movements', 'd0000000-0000-4000-8000-0000000000d1', 'upsert',
    tests.hlc(1764770900000, 'telefono'), '{"status":"pending","done_date":null}',
    jsonb_build_object('status', (select field_hlc ->> 'status' from public.movements where id = 'd0000000-0000-4000-8000-0000000000d1')))
));
select tests.eq((select status || ' · ' || coalesce(done_date::text, 'sin fecha') from public.movements where id = 'd0000000-0000-4000-8000-0000000000d1'),
  'pending · sin fecha', 'Regla 2: quien vio el pago sí puede deshacerlo');

-- Regla 1: el borrado gana; borrar algo realizado deja su versión en audit_log -----------------------------
select public.sync_push(jsonb_build_array(
  tests.op('10000000-0000-4000-8000-000000000030', 'movements', 'd0000000-0000-4000-8000-0000000000d3', 'upsert',
    tests.hlc(floor(extract(epoch from clock_timestamp()) * 1000)::bigint + 2000, 'laptop'), '{"status":"done","done_date":"2026-12-10"}'),
  tests.op('10000000-0000-4000-8000-000000000031', 'movements', 'd0000000-0000-4000-8000-0000000000d3', 'delete',
    tests.hlc(floor(extract(epoch from clock_timestamp()) * 1000)::bigint + 3000, 'telefono'), '{}'),
  tests.op('10000000-0000-4000-8000-000000000032', 'movements', 'd0000000-0000-4000-8000-0000000000d3', 'upsert',
    tests.hlc(floor(extract(epoch from clock_timestamp()) * 1000)::bigint + 4000, 'laptop'), '{"description":"Internet editado"}')
));
select tests.ok((select deleted_at is not null and description = 'Internet fibra' from public.movements where id = 'd0000000-0000-4000-8000-0000000000d3'),
  'Regla 1: una edición posterior no revive una fila borrada');
select tests.eq((select before ->> 'status' from public.audit_log where row_id = 'd0000000-0000-4000-8000-0000000000d3' and action = 'deleted_done'),
  'done', 'Regla 1: el movimiento realizado borrado queda en audit_log para restaurarlo');

-- Regla 3: conciliaciones solo se insertan ------------------------------------------------------------------
create temp table r5 as select public.sync_push(jsonb_build_array(
  tests.op('10000000-0000-4000-8000-000000000040', 'balance_adjustments', 'd0000000-0000-4000-8000-0000000000b1', 'upsert',
    tests.hlc(1764771000000, 'telefono'),
    '{"target_kind":"account","account_id":"d0000000-0000-4000-8000-0000000000a1","date":"2026-12-31","previous_minor":148000,"new_minor":145230,"delta_minor":-2770}'),
  tests.op('10000000-0000-4000-8000-000000000041', 'balance_adjustments', 'd0000000-0000-4000-8000-0000000000b1', 'upsert',
    tests.hlc(1764771000001, 'laptop'),
    '{"target_kind":"account","account_id":"d0000000-0000-4000-8000-0000000000a1","date":"2026-12-31","previous_minor":148000,"new_minor":145230,"delta_minor":-2770}'),
  tests.op('10000000-0000-4000-8000-000000000042', 'balance_adjustments', 'd0000000-0000-4000-8000-0000000000b1', 'upsert',
    tests.hlc(1764771000002, 'laptop'), '{"new_minor":140000,"delta_minor":-8000}'),
  tests.op('10000000-0000-4000-8000-000000000043', 'balance_adjustments', 'd0000000-0000-4000-8000-0000000000b1', 'delete',
    tests.hlc(1764771000003, 'laptop'), '{}')
)) as result;
select tests.eq((select string_agg(e ->> 'status', ',' order by ord) from r5, jsonb_array_elements(result) with ordinality x(e, ord)),
  'applied,applied,rejected,rejected', 'Regla 3: la misma conciliación desde otro dispositivo no duplica; editarla o borrarla se rechaza');
select tests.eq((select delta_minor from public.balance_adjustments where id = 'd0000000-0000-4000-8000-0000000000b1'), -2770::bigint,
  'Regla 3: la conciliación queda como se registró');

-- Regla 5: dos dispositivos generan la misma ocurrencia recurrente ------------------------------------------
select public.sync_push(jsonb_build_array(
  tests.op('10000000-0000-4000-8000-000000000050', 'recurring_rules', 'd0000000-0000-4000-8000-0000000000e1', 'upsert',
    tests.hlc(1764771100000, 'telefono'),
    '{"name":"Sueldo","direction":"income","amount_minor":350000,"currency":"PEN","source":"account","account_id":"d0000000-0000-4000-8000-0000000000a1","frequency":"monthly","start_date":"2026-12-15","is_primary_income":true}'),
  tests.op('10000000-0000-4000-8000-000000000051', 'movements', 'd0000000-0000-4000-8000-0000000000f1', 'upsert',
    tests.hlc(1764771100001, 'telefono'),
    '{"direction":"income","status":"pending","amount_minor":350000,"currency":"PEN","source":"account","account_id":"d0000000-0000-4000-8000-0000000000a1","due_date":"2026-12-15","recurring_rule_id":"d0000000-0000-4000-8000-0000000000e1","occurrence_date":"2026-12-15"}'),
  tests.op('10000000-0000-4000-8000-000000000052', 'movements', 'd0000000-0000-4000-8000-0000000000f1', 'upsert',
    tests.hlc(1764771100002, 'laptop'),
    '{"direction":"income","status":"pending","amount_minor":350000,"currency":"PEN","source":"account","account_id":"d0000000-0000-4000-8000-0000000000a1","due_date":"2026-12-15","recurring_rule_id":"d0000000-0000-4000-8000-0000000000e1","occurrence_date":"2026-12-15"}')
));
select tests.eq(tests.count($$select * from public.movements where recurring_rule_id = 'd0000000-0000-4000-8000-0000000000e1'$$), 1::bigint,
  'Regla 5: la ocurrencia generada en dos dispositivos es una sola fila');

-- Regla 6: configuración, gana el último cambio -----------------------------------------------------------------
select public.sync_push(jsonb_build_array(
  tests.op('10000000-0000-4000-8000-000000000060', 'settings', 'dddddddd-0000-4000-8000-000000000001', 'upsert',
    tests.hlc(1764771200000, 'laptop'), '{"reserve_mode":"percent","reserve_percent_bp":1000}'),
  tests.op('10000000-0000-4000-8000-000000000061', 'settings', 'dddddddd-0000-4000-8000-000000000001', 'upsert',
    tests.hlc(1764771190000, 'telefono'), '{"reserve_mode":"fixed","reserve_fixed_minor":50000}')
));
select tests.eq((select reserve_mode || ' · ' || reserve_percent_bp || ' · ' || reserve_fixed_minor from public.settings),
  'percent · 1000 · 50000', 'Regla 6: en la configuración gana el cambio más reciente de cada campo');

-- sync_pull -----------------------------------------------------------------------------------------------------
create temp table p1 as select public.sync_pull(0, 500) as result;
select tests.ok((select (result ->> 'has_more')::boolean = false from p1), 'pull: todo en una página');
select tests.eq((select count(*) from p1, jsonb_array_elements(result -> 'rows') e where e ->> 'table' = 'movements'), 3::bigint,
  'pull: trae los 3 movimientos, también el borrado');
select tests.ok((select bool_and((e -> 'row' ->> 'user_id') = 'dddddddd-0000-4000-8000-000000000001') from p1, jsonb_array_elements(result -> 'rows') e
  where e -> 'row' ->> 'user_id' is not null), 'pull: solo filas del propio usuario');
select tests.ok((select bool_and((e -> 'row' ->> 'rev')::bigint > 0) from p1, jsonb_array_elements(result -> 'rows') e), 'pull: cada fila trae su rev');
create temp table p2 as select public.sync_pull(0, 3) as result;
create temp table p3 as select public.sync_pull((select (result ->> 'next_rev')::bigint from p2), 500) as result;
select tests.eq((select jsonb_array_length(result -> 'rows') from p2) + (select jsonb_array_length(result -> 'rows') from p3),
  (select jsonb_array_length(result -> 'rows') from p1)::integer, 'pull por páginas: misma cantidad de filas, sin huecos ni repetidos');
select tests.ok((select (result ->> 'has_more')::boolean from p2), 'pull por páginas: avisa que hay más');
create temp table p4 as select public.sync_pull((select (result ->> 'next_rev')::bigint from p1), 500) as result;
select tests.eq((select jsonb_array_length(result -> 'rows') from p4), 0, 'pull sin cambios nuevos: lista vacía');
select public.sync_push(jsonb_build_array(
  tests.op('10000000-0000-4000-8000-000000000070', 'accounts', 'd0000000-0000-4000-8000-0000000000a1', 'upsert',
    tests.hlc(1764771300000, 'telefono'), '{"color":"#1D4ED8"}')));
create temp table p5 as select public.sync_pull((select (result ->> 'next_rev')::bigint from p1), 500) as result;
select tests.eq((select string_agg(e ->> 'table', ',') from p5, jsonb_array_elements(result -> 'rows') e), 'accounts',
  'pull incremental: solo la fila que cambió');

-- Aislamiento en la sincronización --------------------------------------------------------------------------------
reset role;
select tests.act_as('eeeeeeee-0000-4000-8000-000000000002');
create temp table r6 as select public.sync_push(jsonb_build_array(
  tests.op('20000000-0000-4000-8000-000000000001', 'movements', 'd0000000-0000-4000-8000-0000000000d1', 'upsert',
    tests.hlc(1764771400000, 'intruso'), '{"amount_minor":1}'),
  tests.op('20000000-0000-4000-8000-000000000002', 'movements', 'd0000000-0000-4000-8000-0000000000d1', 'delete',
    tests.hlc(1764771400001, 'intruso'), '{}'),
  tests.op('10000000-0000-4000-8000-000000000001', 'accounts', 'e0000000-0000-4000-8000-0000000000a1', 'upsert',
    tests.hlc(1764771400002, 'intruso'), '{"name":"Op ajena","currency":"PEN","opening_date":"2026-12-01"}')
)) as result;
select tests.eq((select result -> 0 ->> 'status' from r6), 'rejected', 'B no puede editar por sincronización un movimiento de A');
select tests.eq((select coalesce(result -> 2 ->> 'duplicate', 'no') || ' · ' || (result -> 2 ->> 'status') from r6), 'no · applied',
  'Un op_id usado por A no le devuelve a B el resultado de A: se aplica como operación propia de B');
select tests.eq((select jsonb_array_length(public.sync_pull(0, 500) -> 'rows')
  - (select count(*)::int from public.categories where user_id is null)), 3, 'B solo descarga su perfil, su configuración y su cuenta');
reset role;
select tests.eq((select amount_minor || ' · ' || (deleted_at is null) from public.movements where id = 'd0000000-0000-4000-8000-0000000000d1'),
  '125000 · true', 'El movimiento de A sigue intacto');
select tests.act_as_anon();
select tests.throws($$select public.sync_pull(0, 10)$$, '42501', 'Sin sesión no se descarga nada');
reset role;
