-- Pruebas de aislamiento entre usuarios (criterio de aprobación de la fase 3) e integridad.
-- A y B son dos usuarios reales; cada bloque actúa con el rol y el token de uno de ellos.

reset role;
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'a@prueba.pe'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@prueba.pe');
-- Categoría de sistema, visible para todos y de solo lectura.
insert into public.categories (id, user_id, name, direction, income_class, is_system)
values ('cccccccc-0000-4000-8000-000000000001', null, 'Sueldo', 'income', 'ordinary', true);

-- Alta: perfil y configuración por defecto -----------------------------------------------
select tests.eq((select count(*) from public.profiles), 2::bigint, 'Alta: cada usuario recibe su perfil');
select tests.eq((select base_currency || ' · ' || time_zone from public.profiles where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  'PEN · America/Lima', 'Alta: moneda PEN y zona America/Lima');
select tests.eq((select reserve_mode || ' · ' || reserve_fixed_minor || ' · ' || cards_enabled from public.settings where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  'fixed · 0 · false', 'Alta: reserva fija S/ 0 y tarjetas desactivadas');

-- A registra sus datos ----------------------------------------------------------------------
select tests.act_as('aaaaaaaa-0000-4000-8000-000000000001');
insert into public.accounts (id, name, currency, opening_balance_minor, opening_date)
values ('a0000000-0000-4000-8000-0000000000a1', 'Cuenta sueldo', 'PEN', 200000, '2026-12-01');
insert into public.credit_cards (id, name, currency, opening_debt_minor, opening_debt_date, credit_limit_minor, closing_day, due_day)
values ('a0000000-0000-4000-8000-0000000000c1', 'Visa', 'PEN', 45000, '2026-12-01', 500000, 20, 5);
insert into public.movements (id, direction, status, amount_minor, currency, source, account_id, due_date, done_date, category_id)
values ('a0000000-0000-4000-8000-0000000000d1', 'income', 'done', 350000, 'PEN', 'account', 'a0000000-0000-4000-8000-0000000000a1', '2026-12-01', '2026-12-01', 'cccccccc-0000-4000-8000-000000000001');
select tests.eq((select user_id from public.accounts where id = 'a0000000-0000-4000-8000-0000000000a1'),
  'aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'user_id se toma del token cuando no se envía');
select tests.eq(tests.count('select * from public.accounts'), 1::bigint, 'A ve su cuenta');
select tests.eq(tests.count('select * from public.categories where id = ''cccccccc-0000-4000-8000-000000000001'''), 1::bigint, 'A ve la categoría de sistema');

-- B no ve, no cambia y no usa nada de A -------------------------------------------------------
reset role;
select tests.act_as('bbbbbbbb-0000-4000-8000-000000000002');
select tests.eq(tests.count('select * from public.accounts'), 0::bigint, 'B no ve las cuentas de A');
select tests.eq(tests.count('select * from public.credit_cards'), 0::bigint, 'B no ve las tarjetas de A');
select tests.eq(tests.count('select * from public.movements'), 0::bigint, 'B no ve los movimientos de A');
select tests.eq(tests.count('select * from public.profiles'), 1::bigint, 'B solo ve su propio perfil');
select tests.eq(tests.count('select * from public.settings'), 1::bigint, 'B solo ve su propia configuración');
select tests.eq(tests.count('select * from public.categories where id = ''cccccccc-0000-4000-8000-000000000001'''), 1::bigint, 'B también ve la categoría de sistema');

update public.accounts set name = 'Hackeada' where id = 'a0000000-0000-4000-8000-0000000000a1';
delete from public.movements where id = 'a0000000-0000-4000-8000-0000000000d1';
update public.categories set name = 'Cambiada' where id = 'cccccccc-0000-4000-8000-000000000001';
reset role;
select tests.eq((select name from public.accounts where id = 'a0000000-0000-4000-8000-0000000000a1'), 'Cuenta sueldo', 'B no puede editar la cuenta de A');
select tests.eq((select count(*) from public.movements where id = 'a0000000-0000-4000-8000-0000000000d1'), 1::bigint, 'B no puede borrar un movimiento de A');
select tests.eq((select name from public.categories where id = 'cccccccc-0000-4000-8000-000000000001'), 'Sueldo', 'Nadie edita una categoría de sistema');

select tests.act_as('bbbbbbbb-0000-4000-8000-000000000002');
select tests.throws($$insert into public.accounts (id, user_id, name, currency, opening_date)
  values ('b0000000-0000-4000-8000-0000000000e1', 'aaaaaaaa-0000-4000-8000-000000000001', 'Intrusa', 'PEN', '2026-12-01')$$,
  '42501', 'B no puede crear filas a nombre de A');
insert into public.accounts (id, name, currency, opening_balance_minor, opening_date)
values ('b0000000-0000-4000-8000-0000000000b1', 'Cuenta de B', 'PEN', 10000, '2026-12-01');
select tests.throws($$insert into public.movements (id, direction, status, amount_minor, currency, source, account_id, due_date)
  values ('b0000000-0000-4000-8000-0000000000e2', 'expense', 'pending', 100, 'PEN', 'account', 'a0000000-0000-4000-8000-0000000000a1', '2026-12-10')$$,
  '42501', 'B no puede registrar un gasto en la cuenta de A');
select tests.throws($$insert into public.transfers (id, kind, status, from_account_id, to_card_id, amount_from_minor, amount_to_minor, currency_from, currency_to, due_date)
  values ('b0000000-0000-4000-8000-0000000000e3', 'card_payment', 'pending', 'b0000000-0000-4000-8000-0000000000b1', 'a0000000-0000-4000-8000-0000000000c1', 100, 100, 'PEN', 'PEN', '2026-12-10')$$,
  '42501', 'B no puede pagar la tarjeta de A');
select tests.throws($$update public.accounts set user_id = 'aaaaaaaa-0000-4000-8000-000000000001' where id = 'b0000000-0000-4000-8000-0000000000b1'$$,
  '42501', 'B no puede regalarle una fila a A');
select tests.throws($$insert into public.balance_adjustments (id, target_kind, account_id, date, previous_minor, new_minor, delta_minor)
  values ('b0000000-0000-4000-8000-0000000000e4', 'account', 'a0000000-0000-4000-8000-0000000000a1', '2026-12-05', 0, 1, 1)$$,
  '42501', 'B no puede conciliar la cuenta de A');
select tests.eq(public.account_balance_minor('a0000000-0000-4000-8000-0000000000a1'), null::bigint, 'B no obtiene el saldo de A ni con la función de saldos');

-- La llave pública (anon) no lee datos de nadie ------------------------------------------------
reset role;
select tests.act_as_anon();
select tests.throws('select * from public.accounts', '42501', 'Anónimo: sin acceso a cuentas');
select tests.throws('select * from public.movements', '42501', 'Anónimo: sin acceso a movimientos');
select tests.eq(tests.count('select * from public.currencies'), 2::bigint, 'Anónimo: puede leer las monedas');
reset role;

-- Integridad ----------------------------------------------------------------------------------
select tests.act_as('aaaaaaaa-0000-4000-8000-000000000001');
select tests.throws($$insert into public.credit_cards (id, name, currency, opening_debt_minor, opening_debt_date)
  values ('a0000000-0000-4000-8000-0000000000e5', 'Visa 4111 1111 1111 1111', 'PEN', 0, '2026-12-01')$$,
  '23514', 'D10: el nombre de una tarjeta no admite un número de tarjeta');
select tests.throws($$insert into public.movements (id, direction, status, amount_minor, currency, source, account_id, due_date, notes)
  values ('a0000000-0000-4000-8000-0000000000e6', 'expense', 'pending', 100, 'PEN', 'account', 'a0000000-0000-4000-8000-0000000000a1', '2026-12-10', 'tarjeta 4111-1111-1111-1111')$$,
  '23514', 'D10: las notas tampoco admiten números de tarjeta');
select tests.throws($$insert into public.movements (id, direction, status, amount_minor, currency, source, account_id, due_date)
  values ('a0000000-0000-4000-8000-0000000000e7', 'expense', 'pending', 100, 'USD', 'account', 'a0000000-0000-4000-8000-0000000000a1', '2026-12-10')$$,
  '23514', 'P6: un gasto en dólares no puede salir de una cuenta en soles');
select tests.throws($$insert into public.movements (id, direction, status, amount_minor, currency, source, account_id, due_date)
  values ('a0000000-0000-4000-8000-0000000000e8', 'expense', 'done', 100, 'PEN', 'account', 'a0000000-0000-4000-8000-0000000000a1', '2026-12-10')$$,
  '23514', 'Realizado exige fecha real');
select tests.throws($$insert into public.movements (id, direction, status, amount_minor, currency, source, account_id, due_date)
  values ('a0000000-0000-4000-8000-0000000000e9', 'expense', 'pending', 0, 'PEN', 'account', 'a0000000-0000-4000-8000-0000000000a1', '2026-12-10')$$,
  '23514', 'Los importes son siempre positivos');
select tests.throws($$insert into public.movements (id, direction, status, amount_minor, currency, source, account_id, due_date, affects_balance)
  values ('a0000000-0000-4000-8000-0000000000f1', 'expense', 'done', 100, 'PEN', 'account', 'a0000000-0000-4000-8000-0000000000a1', '2026-12-10', false)$$,
  '23514', 'H3: "no afecta el saldo" exige indicar dónde ya estaba incluido');
select tests.throws($$insert into public.transfers (id, kind, status, from_account_id, to_account_id, amount_from_minor, amount_to_minor, currency_from, currency_to, due_date)
  values ('a0000000-0000-4000-8000-0000000000f2', 'internal', 'pending', 'a0000000-0000-4000-8000-0000000000a1', 'a0000000-0000-4000-8000-0000000000a1', 100, 100, 'PEN', 'PEN', '2026-12-10')$$,
  '23514', 'R10: una transferencia no puede ir a la misma cuenta');
select tests.throws($$insert into public.transfers (id, kind, status, from_account_id, to_card_id, amount_from_minor, amount_to_minor, currency_from, currency_to, due_date)
  values ('a0000000-0000-4000-8000-0000000000f3', 'internal', 'pending', 'a0000000-0000-4000-8000-0000000000a1', 'a0000000-0000-4000-8000-0000000000c1', 100, 100, 'PEN', 'PEN', '2026-12-10')$$,
  '23514', 'R10: el destino debe corresponder al tipo de transferencia');

-- Cuotas: solo en tarjetas con día de pago ------------------------------------------------------
insert into public.credit_cards (id, name, currency, opening_debt_minor, opening_debt_date)
values ('a0000000-0000-4000-8000-0000000000c2', 'Tienda', 'PEN', 0, '2026-12-01');
insert into public.movements (id, direction, status, amount_minor, currency, source, card_id, due_date, done_date, charge_kind)
values ('a0000000-0000-4000-8000-0000000000d2', 'expense', 'done', 90000, 'PEN', 'card', 'a0000000-0000-4000-8000-0000000000c2', '2026-12-03', '2026-12-03', 'purchase');
select tests.throws($$insert into public.card_installment_plans (id, card_id, purchase_movement_id, n_installments, principal_minor, total_minor)
  values ('a0000000-0000-4000-8000-000000000ab1', 'a0000000-0000-4000-8000-0000000000c2', 'a0000000-0000-4000-8000-0000000000d2', 3, 90000, 90000)$$,
  '23514', 'R8: sin día de pago no se ofrecen cuotas');

-- Ajustes: solo se insertan ------------------------------------------------------------------------
insert into public.balance_adjustments (id, target_kind, account_id, date, previous_minor, new_minor, delta_minor, reason)
values ('a0000000-0000-4000-8000-000000000ac1', 'account', 'a0000000-0000-4000-8000-0000000000a1', '2026-12-02', 550000, 549000, -1000, 'Comisión');
select tests.throws($$insert into public.balance_adjustments (id, target_kind, account_id, date, previous_minor, new_minor, delta_minor)
  values ('a0000000-0000-4000-8000-000000000ac2', 'account', 'a0000000-0000-4000-8000-0000000000a1', '2026-12-02', 10, 20, 5)$$,
  '23514', 'Ajuste: delta = nuevo − anterior');
update public.balance_adjustments set delta_minor = -5000, new_minor = 545000 where id = 'a0000000-0000-4000-8000-000000000ac1';
delete from public.balance_adjustments where id = 'a0000000-0000-4000-8000-000000000ac1';
select tests.eq((select delta_minor from public.balance_adjustments where id = 'a0000000-0000-4000-8000-000000000ac1'), -1000::bigint,
  'R17: una conciliación no se edita ni se borra (se revierte con otra)');

-- E3 y M6: archivar exige saldo cero -----------------------------------------------------------------
select tests.eq(public.account_balance_minor('a0000000-0000-4000-8000-0000000000a1'), 549000::bigint, 'Saldo en SQL: 2,000 + 3,500 − 10 de conciliación');
select tests.throws($$update public.accounts set status = 'archived' where id = 'a0000000-0000-4000-8000-0000000000a1'$$,
  '23514', 'M6: no se archiva una cuenta con saldo');
select tests.eq(public.card_balance_minor('a0000000-0000-4000-8000-0000000000c1'), 45000::bigint, 'Deuda en SQL de la Visa: 450');
select tests.throws($$update public.credit_cards set status = 'archived' where id = 'a0000000-0000-4000-8000-0000000000c1'$$,
  '23514', 'E3: no se archiva una tarjeta con deuda');
insert into public.transfers (id, kind, status, from_account_id, to_card_id, amount_from_minor, amount_to_minor, currency_from, currency_to, due_date, done_date)
values ('a0000000-0000-4000-8000-000000000ad1', 'card_payment', 'done', 'a0000000-0000-4000-8000-0000000000a1', 'a0000000-0000-4000-8000-0000000000c1', 50000, 50000, 'PEN', 'PEN', '2026-12-04', '2026-12-04');
select tests.eq(public.card_balance_minor('a0000000-0000-4000-8000-0000000000c1'), -5000::bigint, 'Pago de 500 a una deuda de 450: saldo a favor de 50');
select tests.throws($$update public.credit_cards set status = 'archived' where id = 'a0000000-0000-4000-8000-0000000000c1'$$,
  '23514', 'E3: tampoco con saldo a favor');
insert into public.movements (id, direction, status, amount_minor, currency, source, card_id, due_date, done_date, charge_kind)
values ('a0000000-0000-4000-8000-0000000000d3', 'expense', 'done', 5000, 'PEN', 'card', 'a0000000-0000-4000-8000-0000000000c1', '2026-12-05', '2026-12-05', 'purchase');
update public.credit_cards set status = 'archived' where id = 'a0000000-0000-4000-8000-0000000000c1';
select tests.eq((select status from public.credit_cards where id = 'a0000000-0000-4000-8000-0000000000c1'), 'archived', 'E3: con saldo cero sí se archiva');
update public.settings set cards_enabled = true;
update public.settings set cards_enabled = false;
select tests.eq(tests.count($$select * from public.credit_cards where status = 'active'$$), 1::bigint, 'E3: apagar el módulo de tarjetas no archiva ninguna tarjeta');

-- rev crece en cada cambio y user_id no cambia -------------------------------------------------------
reset role;
select tests.act_as('aaaaaaaa-0000-4000-8000-000000000001');
create temp table rev_before as select rev from public.accounts where id = 'a0000000-0000-4000-8000-0000000000a1';
update public.accounts set color = '#1D4ED8' where id = 'a0000000-0000-4000-8000-0000000000a1';
select tests.ok((select rev from public.accounts where id = 'a0000000-0000-4000-8000-0000000000a1') > (select rev from rev_before), 'Cada cambio recibe una revisión nueva');

-- Límite de 50 cuentas ---------------------------------------------------------------------------------
insert into public.accounts (id, name, currency, opening_date)
select ('a1000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, 'Cuenta ' || i, 'PEN', '2026-12-01' from generate_series(1, 49) i;
select tests.throws($$insert into public.accounts (id, name, currency, opening_date) values ('a2000000-0000-4000-8000-000000000001', 'Una más', 'PEN', '2026-12-01')$$,
  '54000', 'Límite: 50 cuentas por usuario');

-- Eliminar la cuenta borra todo en cascada ----------------------------------------------------------------
reset role;
delete from auth.users where id = 'aaaaaaaa-0000-4000-8000-000000000001';
select tests.eq(
  (select count(*) from public.accounts where user_id = 'aaaaaaaa-0000-4000-8000-000000000001')
  + (select count(*) from public.movements where user_id = 'aaaaaaaa-0000-4000-8000-000000000001')
  + (select count(*) from public.balance_adjustments where user_id = 'aaaaaaaa-0000-4000-8000-000000000001')
  + (select count(*) from public.profiles where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  0::bigint, 'Eliminar la cuenta borra en cascada todos sus datos, también las conciliaciones');
select tests.eq((select count(*) from public.accounts where user_id = 'bbbbbbbb-0000-4000-8000-000000000002'), 1::bigint, 'Los datos de B no se tocan');

-- Fase 5: categorías del sistema --------------------------------------------------------------
select tests.act_as('aaaaaaaa-0000-4000-8000-000000000001');
select tests.eq(tests.count('select * from public.categories where is_system and id::text like ''0fca%'''), 18::bigint, 'Las 18 categorías del sistema se ven');
select tests.eq(tests.count('select * from public.categories where is_system and name = ''Intereses y comisiones'''), 1::bigint, 'Existe «Intereses y comisiones» (R9)');
update public.categories set name = 'Cambiada' where id = '0fca0000-0000-4000-8000-000000000101';
select tests.eq((select name from public.categories where id = '0fca0000-0000-4000-8000-000000000101'), 'Alimentación', 'Una categoría del sistema no se puede renombrar');
reset role;
