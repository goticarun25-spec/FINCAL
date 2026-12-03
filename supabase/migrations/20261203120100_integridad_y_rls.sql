-- FINCAL · Fase 3 · Integridad entre tablas, saldos en SQL, alta de usuario y RLS
--
-- - Triggers: cada referencia (cuenta, tarjeta, préstamo, categoría, regla, plan…) pertenece al
--   mismo usuario que la fila; las monedas coinciden; límites por usuario.
-- - E3 y M6: no se archiva una cuenta con saldo ni una tarjeta con deuda o saldo a favor. Los
--   saldos se calculan en SQL con las mismas reglas que el motor (R1, R7); las pruebas comparan
--   ambos cálculos con datos al azar.
-- - RLS: (select auth.uid()) en políticas separadas de select, insert, update y delete.

-- ---------------------------------------------------------------------------
-- Pertenencia de las referencias
-- ---------------------------------------------------------------------------

-- ¿La fila `row_id` de `tbl` es del usuario `owner`? Las filas globales (user_id nulo) de
-- categorías y tipos de cambio también valen. Se ejecuta con los permisos del dueño de la
-- función para ver la fila aunque RLS la oculte, y así dar un error claro.
create function public.is_owned(tbl text, row_id uuid, owner uuid) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare found boolean;
begin
  if row_id is null then return true; end if;
  if tbl in ('categories', 'exchange_rates') then
    execute format('select exists (select 1 from public.%I where id = $1 and (user_id = $2 or user_id is null))', tbl)
      into found using row_id, owner;
  else
    execute format('select exists (select 1 from public.%I where id = $1 and user_id = $2)', tbl)
      into found using row_id, owner;
  end if;
  return found;
end $$;
revoke all on function public.is_owned(text, uuid, uuid) from public, anon;

-- Columna de referencia → tabla referenciada, por tabla.
create function public.reference_map() returns jsonb
language sql immutable as $$
  select '{
    "credit_cards": {"default_payment_account_id": "accounts"},
    "liabilities": {"account_id": "accounts"},
    "categories": {"parent_id": "categories"},
    "recurring_rules": {"account_id": "accounts", "card_id": "credit_cards", "liability_id": "liabilities",
                        "category_id": "categories", "previous_rule_id": "recurring_rules"},
    "movements": {"account_id": "accounts", "card_id": "credit_cards", "liability_id": "liabilities",
                  "category_id": "categories", "recurring_rule_id": "recurring_rules",
                  "installment_plan_id": "card_installment_plans"},
    "transfers": {"from_account_id": "accounts", "to_account_id": "accounts", "from_card_id": "credit_cards",
                  "to_card_id": "credit_cards", "from_liability_id": "liabilities", "to_liability_id": "liabilities",
                  "fx_rate_id": "exchange_rates", "card_statement_id": "card_statements"},
    "card_installment_plans": {"card_id": "credit_cards", "purchase_movement_id": "movements"},
    "card_statements": {"card_id": "credit_cards"},
    "balance_adjustments": {"account_id": "accounts", "card_id": "credit_cards", "liability_id": "liabilities",
                            "statement_id": "card_statements", "compensates_movement_id": "movements"},
    "reminders": {"movement_id": "movements", "recurring_rule_id": "recurring_rules", "card_id": "credit_cards"}
  }'::jsonb
$$;

create function public.check_references() returns trigger
language plpgsql as $$
declare
  row_data jsonb := to_jsonb(new);
  refs jsonb := public.reference_map() -> tg_table_name;
  col text;
  target text;
begin
  if refs is null then return new; end if;
  for col, target in select key, value #>> '{}' from jsonb_each(refs) loop
    if not public.is_owned(target, (row_data ->> col)::uuid, new.user_id) then
      raise exception 'La referencia %.% no pertenece al usuario', tg_table_name, col using errcode = '42501';
    end if;
  end loop;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Monedas coherentes y reglas entre tablas
-- ---------------------------------------------------------------------------

create function public.currency_of(tbl text, row_id uuid) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare result text;
begin
  if row_id is null then return null; end if;
  execute format('select currency from public.%I where id = $1', tbl) into result using row_id;
  return result;
end $$;
revoke all on function public.currency_of(text, uuid) from public, anon;

create function public.check_movement() returns trigger
language plpgsql as $$
declare expected text;
begin
  expected := coalesce(
    public.currency_of('accounts', new.account_id),
    public.currency_of('credit_cards', new.card_id),
    public.currency_of('liabilities', new.liability_id)
  );
  if new.source = 'account' and new.liability_id is not null
     and public.currency_of('liabilities', new.liability_id) <> new.currency then
    raise exception 'El movimiento y su préstamo deben tener la misma moneda' using errcode = '23514';
  end if;
  if expected is distinct from new.currency then
    raise exception 'La moneda del movimiento (%) no coincide con la de su cuenta, tarjeta o préstamo (%)', new.currency, expected
      using errcode = '23514';
  end if;
  return new;
end $$;

create function public.check_transfer() returns trigger
language plpgsql as $$
declare from_currency text; to_currency text;
begin
  from_currency := coalesce(
    public.currency_of('accounts', new.from_account_id),
    public.currency_of('credit_cards', new.from_card_id),
    public.currency_of('liabilities', new.from_liability_id)
  );
  to_currency := coalesce(
    public.currency_of('accounts', new.to_account_id),
    public.currency_of('credit_cards', new.to_card_id),
    public.currency_of('liabilities', new.to_liability_id)
  );
  if from_currency is distinct from new.currency_from or to_currency is distinct from new.currency_to then
    raise exception 'Las monedas de la transferencia no coinciden con las de su origen y destino' using errcode = '23514';
  end if;
  return new;
end $$;

create function public.check_recurring_rule() returns trigger
language plpgsql as $$
begin
  if coalesce(public.currency_of('accounts', new.account_id), public.currency_of('credit_cards', new.card_id))
     is distinct from new.currency then
    raise exception 'La moneda de la regla no coincide con la de su cuenta o tarjeta' using errcode = '23514';
  end if;
  return new;
end $$;

create function public.check_liability() returns trigger
language plpgsql as $$
begin
  if public.currency_of('accounts', new.account_id) is distinct from new.currency then
    raise exception 'El préstamo y su cuenta deben tener la misma moneda' using errcode = '23514';
  end if;
  return new;
end $$;

-- P3 · R8: el plan apunta a una compra con esa tarjeta, por el mismo precio, y la tarjeta tiene día de pago.
create function public.check_installment_plan() returns trigger
language plpgsql as $$
declare
  purchase public.movements%rowtype;
  card_due smallint;
begin
  select * into purchase from public.movements where id = new.purchase_movement_id;
  if purchase.source <> 'card' or purchase.card_id <> new.card_id or purchase.direction <> 'expense' then
    raise exception 'El plan de cuotas debe apuntar a una compra con la misma tarjeta' using errcode = '23514';
  end if;
  if purchase.amount_minor <> new.principal_minor then
    raise exception 'El precio del plan no coincide con la compra' using errcode = '23514';
  end if;
  select due_day into card_due from public.credit_cards where id = new.card_id;
  if card_due is null then
    raise exception 'Las cuotas exigen que la tarjeta tenga día de pago' using errcode = '23514';
  end if;
  return new;
end $$;

-- Límites por usuario (sección 1, "Escalabilidad y costo").
create function public.check_user_limits() returns trigger
language plpgsql as $$
declare
  limit_count integer := case tg_table_name when 'accounts' then 50 when 'credit_cards' then 20 when 'liabilities' then 20 end;
  current_count integer;
begin
  execute format('select count(*) from public.%I where user_id = $1 and deleted_at is null', tg_table_name)
    into current_count using new.user_id;
  if current_count >= limit_count then
    raise exception 'Se alcanzó el límite de % filas en %', limit_count, tg_table_name using errcode = '54000';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Saldos en SQL (mismas reglas que el motor: R1 y R7)
-- ---------------------------------------------------------------------------

-- R1: saldo real de una cuenta al final de `as_of` (nulo antes de su saldo inicial).
create function public.account_balance_minor(p_account_id uuid, as_of date default 'infinity') returns bigint
language sql stable as $$
  with a as (
    select id, opening_balance_minor, opening_date from public.accounts where id = p_account_id and deleted_at is null
  )
  select case when as_of < a.opening_date then null else
    a.opening_balance_minor
    + coalesce((
        select sum(case m.direction when 'income' then m.amount_minor else -m.amount_minor end)
        from public.movements m
        where m.source = 'account' and m.account_id = a.id and m.status = 'done' and m.affects_balance
          and m.deleted_at is null and m.done_date between a.opening_date and as_of
      ), 0)
    + coalesce((
        select sum(case when t.to_account_id = a.id then t.amount_to_minor else 0 end
                 - case when t.from_account_id = a.id then t.amount_from_minor else 0 end)
        from public.transfers t
        where (t.from_account_id = a.id or t.to_account_id = a.id) and t.status = 'done'
          and t.deleted_at is null and t.done_date between a.opening_date and as_of
      ), 0)
    + coalesce((
        select sum(b.delta_minor) from public.balance_adjustments b
        where b.target_kind = 'account' and b.account_id = a.id and b.deleted_at is null
          and b.date between a.opening_date and as_of
      ), 0)
  end
  from a
$$;

-- R7: B = deuda inicial + cargos (total T si va en cuotas) + disposiciones − devoluciones − pagos ± ajustes.
create function public.card_balance_minor(p_card_id uuid, as_of date default 'infinity') returns bigint
language sql stable as $$
  with c as (
    select id, opening_debt_minor, opening_debt_date from public.credit_cards where id = p_card_id and deleted_at is null
  )
  select case when as_of < c.opening_debt_date then null else
    c.opening_debt_minor
    + coalesce((
        select sum(case m.direction
                     when 'expense' then coalesce(p.total_minor, m.amount_minor)
                     else -m.amount_minor end)
        from public.movements m
        left join public.card_installment_plans p on p.purchase_movement_id = m.id and p.deleted_at is null
        where m.source = 'card' and m.card_id = c.id and m.status = 'done' and m.affects_balance
          and m.deleted_at is null and m.done_date between c.opening_debt_date and as_of
      ), 0)
    + coalesce((
        select sum(case when t.kind = 'card_cash_advance' then t.amount_from_minor else -t.amount_to_minor end)
        from public.transfers t
        where ((t.kind = 'card_cash_advance' and t.from_card_id = c.id) or (t.kind = 'card_payment' and t.to_card_id = c.id))
          and t.status = 'done' and t.deleted_at is null and t.done_date between c.opening_debt_date and as_of
      ), 0)
    + coalesce((
        select sum(b.delta_minor) from public.balance_adjustments b
        where b.target_kind = 'card' and b.card_id = c.id and b.deleted_at is null
          and b.date between c.opening_debt_date and as_of
      ), 0)
  end
  from c
$$;

-- M6 y E3: archivar exige saldo cero. Apagar el módulo de tarjetas nunca archiva tarjetas.
create function public.check_archive() returns trigger
language plpgsql as $$
begin
  if new.status = 'archived' and old.status is distinct from 'archived' then
    if tg_table_name = 'accounts' and coalesce(public.account_balance_minor(new.id), 0) <> 0 then
      raise exception 'No se puede archivar una cuenta con saldo: concíliala o transfiere el saldo primero'
        using errcode = '23514';
    end if;
    if tg_table_name = 'credit_cards' and coalesce(public.card_balance_minor(new.id), 0) <> 0 then
      raise exception 'No se puede archivar una tarjeta con deuda o saldo a favor' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Alta de usuario: perfil y configuración por defecto (PEN, America/Lima, reserva fija S/ 0,
-- tarjetas desactivadas).
-- ---------------------------------------------------------------------------

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.profiles (id, user_id) values (new.id, new.id);
  insert into public.settings (id, user_id) values (new.id, new.id);
  return new;
end $$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

do $$
declare t text;
begin
  foreach t in array array[
    'credit_cards', 'liabilities', 'categories', 'recurring_rules', 'movements', 'transfers',
    'card_installment_plans', 'card_statements', 'balance_adjustments', 'reminders'
  ] loop
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.check_references()', t || '_a_refs', t);
  end loop;
  foreach t in array array['accounts', 'credit_cards', 'liabilities'] loop
    execute format('create trigger %I before insert on public.%I for each row execute function public.check_user_limits()', t || '_limits', t);
  end loop;
end $$;

create trigger movements_check before insert or update on public.movements
  for each row execute function public.check_movement();
create trigger transfers_check before insert or update on public.transfers
  for each row execute function public.check_transfer();
create trigger recurring_rules_check before insert or update on public.recurring_rules
  for each row execute function public.check_recurring_rule();
create trigger liabilities_check before insert or update on public.liabilities
  for each row execute function public.check_liability();
create trigger card_installment_plans_check before insert or update on public.card_installment_plans
  for each row execute function public.check_installment_plan();
create trigger accounts_archive before update on public.accounts
  for each row execute function public.check_archive();
create trigger credit_cards_archive before update on public.credit_cards
  for each row execute function public.check_archive();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

-- Tablas del usuario con lectura y escritura completas sobre sus propias filas.
do $$
declare t text;
begin
  foreach t in array array[
    'accounts', 'credit_cards', 'liabilities', 'recurring_rules', 'movements', 'transfers',
    'card_installment_plans', 'card_statements', 'reminders', 'reserves', 'devices'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t || '_delete', t);
  end loop;
end $$;

-- Perfil y configuración: los crea el alta; el usuario solo los lee y los edita.
do $$
declare t text;
begin
  foreach t in array array['profiles', 'settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t || '_select', t);
    execute format('create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_update', t);
  end loop;
end $$;

-- Categorías y tipos de cambio: las globales se leen; solo se escriben las propias.
do $$
declare t text;
begin
  foreach t in array array['categories', 'exchange_rates'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()) or user_id is null)', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t || '_delete', t);
  end loop;
end $$;

-- Solo inserción: ajustes y conciliaciones (se revierten con otra fila), registro de auditoría,
-- operaciones aplicadas y solicitudes de datos. Sin políticas de update ni delete; el borrado de
-- la cuenta llega por la cascada desde auth.users, que no pasa por RLS.
do $$
declare t text;
begin
  foreach t in array array['balance_adjustments', 'audit_log', 'sync_ops', 'data_requests'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t || '_insert', t);
  end loop;
end $$;

-- Monedas: lectura para cualquiera; nadie las escribe desde la app.
alter table public.currencies enable row level security;
create policy currencies_select on public.currencies for select to anon, authenticated using (true);

-- La llave pública (anon) no toca datos de usuarios; solo puede leer las monedas.
revoke all on all tables in schema public from anon;
grant select on public.currencies to anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke insert, update, delete on public.currencies from authenticated;
