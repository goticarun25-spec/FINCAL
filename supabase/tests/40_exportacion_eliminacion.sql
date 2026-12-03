-- Exportación de datos y eliminación de la cuenta.

reset role;
insert into auth.users (id, email) values
  ('f1111111-0000-4000-8000-000000000001', 'f@prueba.pe'),
  ('f2222222-0000-4000-8000-000000000002', 'g@prueba.pe');

select tests.act_as('f1111111-0000-4000-8000-000000000001');
insert into public.accounts (id, name, currency, opening_balance_minor, opening_date)
values ('f0000000-0000-4000-8000-0000000000a1', 'Cuenta de F', 'PEN', 100000, '2026-12-01');
insert into public.movements (id, direction, status, amount_minor, currency, source, account_id, due_date, description)
values ('f0000000-0000-4000-8000-0000000000d1', 'expense', 'pending', 12000, 'PEN', 'account', 'f0000000-0000-4000-8000-0000000000a1', '2026-12-10', 'Internet');
reset role;
select tests.act_as('f2222222-0000-4000-8000-000000000002');
insert into public.accounts (id, name, currency, opening_balance_minor, opening_date)
values ('f0000000-0000-4000-8000-0000000000a2', 'Cuenta de G', 'PEN', 5000, '2026-12-01');
reset role;

-- Exportación -----------------------------------------------------------------------------------
select tests.act_as('f1111111-0000-4000-8000-000000000001');
create temp table e1 as select public.export_my_data() as data;
select tests.eq((select data ->> 'format' from e1), 'fincal-export-v1', 'Exportación: formato con versión');
select tests.eq((select jsonb_array_length(data -> 'tables' -> 'accounts') from e1), 1, 'Exportación: incluye la cuenta del usuario');
select tests.eq((select data -> 'tables' -> 'movements' -> 0 ->> 'description' from e1), 'Internet', 'Exportación: incluye sus movimientos');
select tests.eq((select jsonb_array_length(data -> 'tables' -> 'profiles') + jsonb_array_length(data -> 'tables' -> 'settings') from e1), 2,
  'Exportación: incluye su perfil y su configuración');
select tests.ok((select not (data::text like '%Cuenta de G%') from e1), 'Exportación: nunca incluye datos de otra persona');
select tests.eq((select count(*) from e1, jsonb_object_keys(data -> 'tables')), 18::bigint, 'Exportación: las 16 tablas sincronizables, la auditoría y las solicitudes');
reset role;
select tests.act_as_anon();
select tests.throws('select public.export_my_data()', '42501', 'Exportación: sin sesión no hay datos');
reset role;

-- Eliminación ----------------------------------------------------------------------------------
select tests.act_as('f1111111-0000-4000-8000-000000000001');
select tests.eq(public.account_status(), 'active', 'Cuenta activa antes de pedir la eliminación');
select public.request_account_deletion();
select tests.eq(public.account_status(), 'deleting', 'Al pedir la eliminación, la cuenta queda bloqueada en el acto');
select tests.throws($$select public.sync_pull(0, 10)$$, 'FC404', 'Cuenta bloqueada: la descarga se niega con el código FC404');
select tests.throws($$select public.sync_push('[]'::jsonb)$$, 'FC404', 'Cuenta bloqueada: el envío también se niega');
select tests.throws($$select public.export_my_data()$$, 'FC404', 'Cuenta bloqueada: ya no se exporta');
reset role;
select tests.eq((select kind || ' · ' || status from public.data_requests where user_id = 'f1111111-0000-4000-8000-000000000001'),
  'delete · processing', 'La solicitud queda registrada para la función de borrado');

-- La Edge Function borra el usuario de auth.users (con la llave de servicio): todo cae en cascada.
delete from auth.users where id = 'f1111111-0000-4000-8000-000000000001';
select tests.eq((select count(*) from public.accounts where user_id = 'f1111111-0000-4000-8000-000000000001')
  + (select count(*) from public.movements where user_id = 'f1111111-0000-4000-8000-000000000001')
  + (select count(*) from public.data_requests where user_id = 'f1111111-0000-4000-8000-000000000001'), 0::bigint,
  'Tras el borrado no queda ninguna fila del usuario');
select tests.act_as('f1111111-0000-4000-8000-000000000001');
select tests.eq(public.account_status(), 'deleted', 'Un dispositivo con un token viejo ve la cuenta como eliminada');
select tests.throws($$select public.sync_pull(0, 10)$$, 'FC404', 'Y la sincronización le responde FC404 para que borre su base local');
reset role;
select tests.eq((select count(*) from public.accounts where user_id = 'f2222222-0000-4000-8000-000000000002'), 1::bigint, 'La cuenta de otra persona no se toca');
