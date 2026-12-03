-- FINCAL · Fase 3 · Esquema inicial (especificación 2.6, sección 5)
--
-- 20 tablas. Cada fila de usuario lleva user_id, referencia a auth.users con borrado en
-- cascada y está protegida por RLS con (select auth.uid()). Los importes son enteros en
-- unidades menores (bigint) y van siempre con su moneda.
--
-- Columnas comunes de las tablas sincronizables:
--   id (UUID generado en el dispositivo) · user_id · created_at · updated_at (servidor)
--   deleted_at (borrado lógico) · rev (revisión del servidor) · field_hlc (reloj por campo)

-- ---------------------------------------------------------------------------
-- Funciones de apoyo
-- ---------------------------------------------------------------------------

-- Revisión global: sync_pull devuelve las filas con rev mayor que la última recibida.
create sequence public.sync_rev_seq as bigint;

-- D10: ningún texto libre puede contener 12 o más dígitos seguidos (sin contar espacios ni guiones).
create function public.has_card_like_number(value text) returns boolean
language sql immutable as $$
  select value is not null and regexp_replace(value, '[[:space:]-]', '', 'g') ~ '[0-9]{12,}'
$$;

-- Fija rev y updated_at en cada escritura y protege user_id, id y created_at.
create function public.touch_row() returns trigger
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
  new.rev := nextval('public.sync_rev_seq');
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Monedas (global, solo lectura)
-- ---------------------------------------------------------------------------

create table public.currencies (
  code text primary key check (code ~ '^[A-Z]{3}$'),
  name text not null,
  symbol text not null,
  minor_unit smallint not null check (minor_unit between 0 and 4)
);
insert into public.currencies (code, name, symbol, minor_unit) values
  ('PEN', 'Sol peruano', 'S/', 2),
  ('USD', 'Dólar estadounidense', 'US$', 2);

-- ---------------------------------------------------------------------------
-- Usuario y configuración
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key,
  user_id uuid not null unique references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 60),
  base_currency text not null default 'PEN' references public.currencies (code),
  time_zone text not null default 'America/Lima',
  locale text not null default 'es',
  terms_version text,
  terms_accepted_at timestamptz,
  onboarding_done boolean not null default false,
  deletion_requested_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  rev bigint not null default nextval('public.sync_rev_seq'),
  field_hlc jsonb not null default '{}'::jsonb,
  check (id = user_id)
);

create table public.settings (
  id uuid primary key,
  user_id uuid not null unique references auth.users (id) on delete cascade,
  reserve_mode text not null default 'fixed' check (reserve_mode in ('fixed', 'percent')),
  reserve_fixed_minor bigint not null default 0 check (reserve_fixed_minor >= 0),
  reserve_percent_bp integer not null default 0 check (reserve_percent_bp between 0 and 10000),
  reserve_floor_minor bigint not null default 0 check (reserve_floor_minor >= 0),
  cards_enabled boolean not null default false,
  notification_prefs jsonb not null default '{}'::jsonb,
  discreet_notifications boolean not null default false,
  app_lock text not null default 'none' check (app_lock in ('none', 'pin', 'biometric')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  rev bigint not null default nextval('public.sync_rev_seq'),
  field_hlc jsonb not null default '{}'::jsonb,
  check (id = user_id)
);

-- ---------------------------------------------------------------------------
-- Dinero y movimientos
-- ---------------------------------------------------------------------------

create table public.accounts (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40 and not public.has_card_like_number(name)),
  kind text not null default 'banco' check (kind in ('efectivo', 'banco', 'ahorro', 'billetera', 'otra')),
  currency text not null references public.currencies (code),
  opening_balance_minor bigint not null default 0,
  opening_date date not null,
  include_in_available boolean not null default true,
  status text not null default 'active' check (status in ('active', 'archived')),
  color text check (color ~ '^#[0-9a-fA-F]{6}$'),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  rev bigint not null default nextval('public.sync_rev_seq'),
  field_hlc jsonb not null default '{}'::jsonb
);
create index accounts_user_status on public.accounts (user_id, status);
create index accounts_user_rev on public.accounts (user_id, rev);

create table public.categories (
  id uuid primary key,
  -- Nulo en las categorías de sistema, que son de solo lectura.
  user_id uuid references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40 and not public.has_card_like_number(name)),
  direction text not null check (direction in ('income', 'expense')),
  income_class text check (income_class in ('ordinary', 'extraordinary')),
  icon text,
  color text check (color ~ '^#[0-9a-fA-F]{6}$'),
  parent_id uuid references public.categories (id) on delete set null,
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  rev bigint not null default nextval('public.sync_rev_seq'),
  field_hlc jsonb not null default '{}'::jsonb,
  check (is_system = (user_id is null)),
  check (income_class is null or direction = 'income')
);
create index categories_user_rev on public.categories (user_id, rev);

create table public.credit_cards (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40 and not public.has_card_like_number(name)),
  currency text not null references public.currencies (code),
  opening_debt_minor bigint not null check (opening_debt_minor >= 0),
  opening_debt_date date not null,
  credit_limit_minor bigint check (credit_limit_minor > 0),
  closing_day smallint check (closing_day between 1 and 31),
  due_day smallint check (due_day between 1 and 31),
  first_installment_offset smallint not null default 0 check (first_installment_offset between 0 and 3),
  payment_policy text not null default 'total' check (payment_policy in ('total', 'minimum', 'fixed')),
  payment_fixed_minor bigint check (payment_fixed_minor > 0),
  default_payment_account_id uuid references public.accounts (id) on delete set null,
  status text not null default 'active' check (status in ('active', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  rev bigint not null default nextval('public.sync_rev_seq'),
  field_hlc jsonb not null default '{}'::jsonb,
  -- Un día de cierre sin día de pago no permite calcular vencimientos (R8).
  check (closing_day is null or due_day is not null),
  check (payment_policy <> 'fixed' or payment_fixed_minor is not null)
);
create index credit_cards_user_rev on public.credit_cards (user_id, rev);

create table public.liabilities (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40 and not public.has_card_like_number(name)),
  currency text not null references public.currencies (code),
  principal_minor bigint not null check (principal_minor > 0),
  received_date date not null,
  account_id uuid not null references public.accounts (id),
  status text not null default 'active' check (status in ('active', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  rev bigint not null default nextval('public.sync_rev_seq'),
  field_hlc jsonb not null default '{}'::jsonb
);
create index liabilities_user_rev on public.liabilities (user_id, rev);

create table public.exchange_rates (
  id uuid primary key,
  -- Nulo en las tasas globales, que son de solo lectura.
  user_id uuid references auth.users (id) on delete cascade,
  date date not null,
  base text not null references public.currencies (code),
  quote text not null references public.currencies (code),
  rate_e8 bigint not null check (rate_e8 > 0),
  source text not null check (char_length(source) between 1 and 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  rev bigint not null default nextval('public.sync_rev_seq'),
  field_hlc jsonb not null default '{}'::jsonb,
  check (base <> quote),
  unique nulls not distinct (date, base, quote, source, user_id)
);

create table public.recurring_rules (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60 and not public.has_card_like_number(name)),
  direction text not null check (direction in ('income', 'expense')),
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null references public.currencies (code),
  source text not null check (source in ('account', 'card')),
  account_id uuid references public.accounts (id),
  card_id uuid references public.credit_cards (id),
  -- Regla de pago de préstamo (R16): cada ocurrencia es un grupo capital + interés + comisión.
  liability_id uuid references public.liabilities (id),
  principal_minor bigint check (principal_minor >= 0),
  interest_minor bigint check (interest_minor >= 0),
  fee_minor bigint check (fee_minor >= 0),
  category_id uuid references public.categories (id),
  frequency text not null check (frequency in ('daily', 'weekly', 'semimonthly', 'monthly', 'bimonthly', 'quarterly', 'semiannual', 'annual', 'custom')),
  interval integer not null default 1 check (interval >= 1),
  by_month_day smallint check (by_month_day between 1 and 31),
  semimonthly_days smallint[],
  weekend_policy text not null default 'keep' check (weekend_policy in ('keep', 'before', 'after')),
  start_date date not null,
  end_date date,
  status text not null default 'active' check (status in ('active', 'paused', 'cancelled')),
  initial_status text not null default 'pending' check (initial_status in ('pending', 'planned')),
  is_primary_income boolean not null default false,
  income_class text check (income_class in ('ordinary', 'extraordinary')),
  generated_until date,
  previous_rule_id uuid references public.recurring_rules (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  rev bigint not null default nextval('public.sync_rev_seq'),
  field_hlc jsonb not null default '{}'::jsonb,
  check (end_date is null or end_date >= start_date),
  check ((source = 'account') = (account_id is not null) and (source = 'card') = (card_id is not null)),
  -- A1: solo un ingreso puede ser principal, y nace confirmado.
  check (not is_primary_income or (direction = 'income' and initial_status = 'pending')),
  check (income_class is null or direction = 'income'),
  -- R16: el desglose de una cuota de préstamo suma el total.
  check (
    liability_id is null
    or (direction = 'expense' and source = 'account'
        and coalesce(principal_minor, 0) + coalesce(interest_minor, 0) + coalesce(fee_minor, 0) = amount_minor)
  )
);
create index recurring_rules_user_rev on public.recurring_rules (user_id, rev);

create table public.movements (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  direction text not null check (direction in ('income', 'expense')),
  status text not null check (status in ('planned', 'pending', 'done', 'cancelled')),
  description text check (char_length(description) <= 120 and not public.has_card_like_number(description)),
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null references public.currencies (code),
  source text not null check (source in ('account', 'card', 'liability')),
  account_id uuid references public.accounts (id),
  card_id uuid references public.credit_cards (id),
  liability_id uuid references public.liabilities (id),
  charge_kind text check (charge_kind in ('purchase', 'interest', 'fee', 'refund')),
  category_id uuid references public.categories (id),
  due_date date not null,
  done_date date,
  done_at timestamptz,
  notes text check (char_length(notes) <= 500 and not public.has_card_like_number(notes)),
  affects_balance boolean not null default true,
  included_in text check (included_in in ('opening', 'adjustment', 'reconciliation')),
  income_class text check (income_class in ('ordinary', 'extraordinary')),
  recurring_rule_id uuid references public.recurring_rules (id),
  occurrence_date date,
  is_exception boolean not null default false,
  installment_plan_id uuid,
  installment_no smallint check (installment_no between 1 and 60),
  group_id uuid,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  rev bigint not null default nextval('public.sync_rev_seq'),
  field_hlc jsonb not null default '{}'::jsonb,
  -- Exactamente un destino según el origen. Un gasto de cuenta puede indicar a qué préstamo
  -- corresponde (interés o comisión de una cuota) sin dejar de salir de la cuenta.
  check (
    (source = 'account' and account_id is not null and card_id is null)
    or (source = 'card' and card_id is not null and account_id is null and liability_id is null)
    or (source = 'liability' and liability_id is not null and account_id is null and card_id is null)
  ),
  check (status <> 'done' or done_date is not null),
  check (affects_balance or included_in is not null),
  check (income_class is null or direction = 'income'),
  check ((recurring_rule_id is null) = (occurrence_date is null)),
  unique (recurring_rule_id, occurrence_date)
);
create index movements_user_due on public.movements (user_id, due_date);
create index movements_user_done on public.movements (user_id, done_date);
create index movements_card_done on public.movements (card_id, done_date);
create index movements_user_rev on public.movements (user_id, rev);

create table public.transfers (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('internal', 'card_payment', 'card_cash_advance', 'loan_disbursement', 'loan_principal')),
  status text not null check (status in ('planned', 'pending', 'done', 'cancelled')),
  from_account_id uuid references public.accounts (id),
  to_account_id uuid references public.accounts (id),
  from_card_id uuid references public.credit_cards (id),
  to_card_id uuid references public.credit_cards (id),
  from_liability_id uuid references public.liabilities (id),
  to_liability_id uuid references public.liabilities (id),
  amount_from_minor bigint not null check (amount_from_minor > 0),
  amount_to_minor bigint not null check (amount_to_minor > 0),
  currency_from text not null references public.currencies (code),
  currency_to text not null references public.currencies (code),
  fx_rate_id uuid references public.exchange_rates (id),
  due_date date not null,
  done_date date,
  card_statement_id uuid,
  undivided boolean not null default false,
  group_id uuid,
  notes text check (char_length(notes) <= 500 and not public.has_card_like_number(notes)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  rev bigint not null default nextval('public.sync_rev_seq'),
  field_hlc jsonb not null default '{}'::jsonb,
  -- Origen y destino según el tipo (R10).
  check (
    case kind
      when 'internal' then from_account_id is not null and to_account_id is not null and from_account_id <> to_account_id
        and num_nonnulls(from_card_id, to_card_id, from_liability_id, to_liability_id) = 0
      when 'card_payment' then from_account_id is not null and to_card_id is not null
        and num_nonnulls(to_account_id, from_card_id, from_liability_id, to_liability_id) = 0
      when 'card_cash_advance' then from_card_id is not null and to_account_id is not null
        and num_nonnulls(from_account_id, to_card_id, from_liability_id, to_liability_id) = 0
      when 'loan_disbursement' then from_liability_id is not null and to_account_id is not null
        and num_nonnulls(from_account_id, from_card_id, to_card_id, to_liability_id) = 0
      when 'loan_principal' then from_account_id is not null and to_liability_id is not null
        and num_nonnulls(to_account_id, from_card_id, to_card_id, from_liability_id) = 0
    end
  ),
  check (undivided = false or kind = 'loan_principal'),
  check (status <> 'done' or done_date is not null),
  -- Monedas distintas exigen tipo de cambio; iguales exigen el mismo importe.
  check (currency_from = currency_to or fx_rate_id is not null),
  check (currency_from <> currency_to or amount_from_minor = amount_to_minor)
);
create index transfers_user_due on public.transfers (user_id, due_date);
create index transfers_user_rev on public.transfers (user_id, rev);

-- ---------------------------------------------------------------------------
-- Tarjetas: cuotas, estados y ajustes
-- ---------------------------------------------------------------------------

create table public.card_installment_plans (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  card_id uuid not null references public.credit_cards (id),
  purchase_movement_id uuid not null unique references public.movements (id),
  n_installments smallint not null check (n_installments between 2 and 60),
  principal_minor bigint not null check (principal_minor > 0),
  total_minor bigint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  rev bigint not null default nextval('public.sync_rev_seq'),
  field_hlc jsonb not null default '{}'::jsonb,
  check (total_minor >= principal_minor)
);
create index card_installment_plans_user_rev on public.card_installment_plans (user_id, rev);
alter table public.movements
  add constraint movements_installment_plan_fk foreign key (installment_plan_id) references public.card_installment_plans (id);

create table public.card_statements (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  card_id uuid not null references public.credit_cards (id),
  cycle_close date not null,
  due_date date not null,
  bank_minimum_minor bigint check (bank_minimum_minor >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  rev bigint not null default nextval('public.sync_rev_seq'),
  field_hlc jsonb not null default '{}'::jsonb,
  check (due_date > cycle_close),
  unique (card_id, cycle_close)
);
create index card_statements_user_rev on public.card_statements (user_id, rev);
alter table public.transfers
  add constraint transfers_statement_fk foreign key (card_statement_id) references public.card_statements (id);

-- Ajustes y conciliaciones de cuentas, tarjetas y préstamos (P9, A2, A5). Solo se insertan.
create table public.balance_adjustments (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  target_kind text not null check (target_kind in ('account', 'card', 'liability')),
  account_id uuid references public.accounts (id),
  card_id uuid references public.credit_cards (id),
  liability_id uuid references public.liabilities (id),
  date date not null,
  previous_minor bigint not null,
  new_minor bigint not null,
  delta_minor bigint not null,
  reason text check (char_length(reason) <= 200 and not public.has_card_like_number(reason)),
  statement_id uuid references public.card_statements (id),
  statement_due_date date,
  reclassified_interest_minor bigint check (reclassified_interest_minor >= 0),
  compensates_movement_id uuid references public.movements (id),
  -- B3 (auditoría de aceptación): dispositivo que hizo la conciliación (R17).
  device_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  rev bigint not null default nextval('public.sync_rev_seq'),
  field_hlc jsonb not null default '{}'::jsonb,
  check (delta_minor = new_minor - previous_minor),
  check (
    (target_kind = 'account') = (account_id is not null)
    and (target_kind = 'card') = (card_id is not null)
    and (target_kind = 'liability') = (liability_id is not null)
  ),
  check (target_kind <> 'card' or new_minor >= 0 or reason is not null)
);
create index balance_adjustments_user_rev on public.balance_adjustments (user_id, rev);

-- ---------------------------------------------------------------------------
-- Avisos y sistema
-- ---------------------------------------------------------------------------

create table public.reminders (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  movement_id uuid references public.movements (id) on delete cascade,
  recurring_rule_id uuid references public.recurring_rules (id) on delete cascade,
  card_id uuid references public.credit_cards (id) on delete cascade,
  offset_days smallint not null default 0 check (offset_days between 0 and 30),
  at_time time not null default '09:00',
  channel text not null default 'local' check (channel in ('local', 'push')),
  last_fired_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  rev bigint not null default nextval('public.sync_rev_seq'),
  field_hlc jsonb not null default '{}'::jsonb,
  check (num_nonnulls(movement_id, recurring_rule_id, card_id) = 1)
);
create index reminders_user_rev on public.reminders (user_id, rev);

-- Metas de ahorro: reservada para después del MVP.
create table public.reserves (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40 and not public.has_card_like_number(name)),
  target_minor bigint check (target_minor > 0),
  currency text not null references public.currencies (code),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  rev bigint not null default nextval('public.sync_rev_seq'),
  field_hlc jsonb not null default '{}'::jsonb
);

create table public.devices (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  platform text not null check (platform in ('web', 'android', 'ios')),
  label text check (char_length(label) <= 60),
  push_token text,
  last_sync_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  rev bigint not null default nextval('public.sync_rev_seq'),
  field_hlc jsonb not null default '{}'::jsonb
);

-- Operaciones de sincronización ya aplicadas (idempotencia por op_id). Se purgan a los 30 días.
create table public.sync_ops (
  op_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  applied_at timestamptz not null default now(),
  result jsonb not null,
  primary key (user_id, op_id)
);
create index sync_ops_user_applied on public.sync_ops (user_id, applied_at);

create table public.data_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('export', 'delete')),
  status text not null default 'requested' check (status in ('requested', 'processing', 'done', 'failed')),
  requested_at timestamptz not null default now(),
  completed_at timestamptz,
  file_path text,
  expires_at timestamptz
);

-- Registro de solo inserción: versiones descartadas en conflictos y acciones sensibles.
create table public.audit_log (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  table_name text not null,
  row_id uuid,
  action text not null check (char_length(action) <= 40),
  before jsonb,
  after jsonb,
  origin text not null default 'app' check (char_length(origin) <= 40),
  created_at timestamptz not null default now()
);
create index audit_log_user_created on public.audit_log (user_id, created_at);

-- ---------------------------------------------------------------------------
-- rev y updated_at en todas las tablas sincronizables
-- ---------------------------------------------------------------------------

do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'settings', 'accounts', 'categories', 'credit_cards', 'liabilities', 'exchange_rates',
    'recurring_rules', 'movements', 'transfers', 'card_installment_plans', 'card_statements',
    'balance_adjustments', 'reminders', 'reserves', 'devices'
  ] loop
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.touch_row()', t || '_touch', t);
  end loop;
end $$;
