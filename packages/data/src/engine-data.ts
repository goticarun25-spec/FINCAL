/**
 * Convierte las filas de la base local (columnas de la base de datos, en snake_case) en los
 * datos que recibe el motor. Es el único punto donde se traduce de un modelo al otro, para que
 * Inicio, Calendario y Análisis calculen siempre con lo mismo (I11).
 *
 * Tablas que se leen hoy: perfil, ajustes, cuentas, tarjetas, reglas recurrentes y movimientos.
 * Transferencias, ajustes de saldo, cuotas, estados de cuenta y préstamos se agregan con sus
 * pantallas (fases 5 y 6); mientras no existan en la app, se pasan vacíos.
 */
import type {
  Account,
  BalanceAdjustment,
  CivilDate,
  CreditCard,
  CurrencyCode,
  EngineData,
  Movement,
  RecurringTemplate,
  ReserveConfig,
  SnapshotOptions,
  Transfer,
  InstallmentPlan,
  StatementInfo,
  Liability,
} from "../../engine/src/index.ts";
import type { Fields, JsonValue } from "./store.ts";

/** Lo mínimo que se necesita del repositorio: las filas vivas de una tabla. */
export interface RowSource {
  list(table: string): (Fields & { id: string })[];
}

type Row = Fields & { id: string };

const str = (v: JsonValue | undefined): string | undefined => (typeof v === "string" && v !== "" ? v : undefined);
const num = (v: JsonValue | undefined): number | undefined => (typeof v === "number" ? v : typeof v === "string" && v !== "" ? Number(v) : undefined);
const minor = (v: JsonValue | undefined): bigint => {
  const n = num(v);
  return n === undefined || !Number.isFinite(n) ? 0n : BigInt(Math.trunc(n));
};
const optMinor = (v: JsonValue | undefined): bigint | undefined => (num(v) === undefined ? undefined : minor(v));
const bool = (v: JsonValue | undefined, fallback: boolean): boolean => (typeof v === "boolean" ? v : fallback);
const date = (v: JsonValue | undefined): CivilDate | undefined => {
  const s = str(v);
  return s ? s.slice(0, 10) : undefined;
};

/** Copia solo las propiedades definidas (exactOptionalPropertyTypes). */
function defined<T extends object>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, value]) => value !== undefined)) as T;
}

export function toAccount(r: Row): Account {
  return {
    id: r.id,
    currency: (str(r.currency) ?? "PEN") as CurrencyCode,
    openingBalance: minor(r.opening_balance_minor),
    openingDate: date(r.opening_date) ?? "1970-01-01",
    includeInAvailable: bool(r.include_in_available, true),
    status: r.status === "archived" ? "archived" : "active",
  };
}

export function toCard(r: Row): CreditCard {
  const offset = num(r.first_installment_offset);
  const policy = str(r.payment_policy);
  return defined({
    id: r.id,
    name: str(r.name) ?? "",
    currency: (str(r.currency) ?? "PEN") as CurrencyCode,
    openingDebt: minor(r.opening_debt_minor),
    openingDate: date(r.opening_debt_date) ?? "1970-01-01",
    creditLimit: optMinor(r.credit_limit_minor),
    closingDay: num(r.closing_day),
    dueDay: num(r.due_day),
    firstInstallmentOffset: offset === 1 ? 1 : offset === 0 ? 0 : undefined,
    paymentPolicy: policy === "total" || policy === "minimum" || policy === "fixed" ? policy : undefined,
    paymentFixed: optMinor(r.payment_fixed_minor),
    paymentAccountId: str(r.default_payment_account_id),
    status: r.status === "archived" ? "archived" : "active",
  } as CreditCard);
}

export function toTemplate(r: Row): RecurringTemplate {
  const days = Array.isArray(r.semimonthly_days) ? r.semimonthly_days.map((d) => Number(d)) : undefined;
  const liability = str(r.liability_id);
  return defined({
    id: r.id,
    rule: defined({
      frequency: str(r.frequency) ?? "monthly",
      interval: num(r.interval) ?? 1,
      startDate: date(r.start_date) ?? "1970-01-01",
      endDate: date(r.end_date),
      byMonthDay: num(r.by_month_day),
      semimonthlyDays: days && days.length === 2 ? [days[0], days[1]] : undefined,
      weekendPolicy: str(r.weekend_policy) ?? "keep",
      status: str(r.status) ?? "active",
    }),
    direction: r.direction === "income" ? "income" : "expense",
    amount: minor(r.amount_minor),
    currency: (str(r.currency) ?? "PEN") as CurrencyCode,
    source: r.source === "card" ? "card" : "account",
    accountId: str(r.account_id),
    cardId: str(r.card_id),
    initialStatus: r.initial_status === "planned" ? "planned" : "pending",
    incomeClass: r.income_class === "extraordinary" ? "extraordinary" : r.income_class === "ordinary" ? "ordinary" : undefined,
    loan: liability
      ? { liabilityId: liability, principal: minor(r.principal_minor), interest: minor(r.interest_minor), fee: minor(r.fee_minor) }
      : undefined,
    generatedUntil: date(r.generated_until),
  } as RecurringTemplate);
}

export function toMovement(r: Row): Movement {
  return defined({
    id: r.id,
    direction: r.direction === "income" ? "income" : "expense",
    status: (str(r.status) ?? "pending") as Movement["status"],
    amount: minor(r.amount_minor),
    currency: (str(r.currency) ?? "PEN") as CurrencyCode,
    source: (str(r.source) ?? "account") as Movement["source"],
    accountId: str(r.account_id),
    cardId: str(r.card_id),
    liabilityId: str(r.liability_id),
    chargeKind: str(r.charge_kind) as Movement["chargeKind"],
    dueDate: date(r.due_date) ?? "1970-01-01",
    doneDate: date(r.done_date),
    affectsBalance: bool(r.affects_balance, true),
    includedIn: str(r.included_in) as Movement["includedIn"],
    incomeClass: str(r.income_class) as Movement["incomeClass"],
    recurringRuleId: str(r.recurring_rule_id),
    occurrenceDate: date(r.occurrence_date),
  } as Movement);
}

export function toTransfer(r: Row): Transfer {
  return defined({
    id: r.id,
    kind: (str(r.kind) ?? "internal") as Transfer["kind"],
    status: (str(r.status) ?? "pending") as Transfer["status"],
    fromAccountId: str(r.from_account_id),
    toAccountId: str(r.to_account_id),
    fromCardId: str(r.from_card_id),
    toCardId: str(r.to_card_id),
    fromLiabilityId: str(r.from_liability_id),
    toLiabilityId: str(r.to_liability_id),
    amountFrom: minor(r.amount_from_minor),
    amountTo: minor(r.amount_to_minor),
    dueDate: date(r.due_date) ?? "1970-01-01",
    doneDate: date(r.done_date),
    undivided: bool(r.undivided, false) || undefined,
  } as Transfer);
}

/** Conciliación (R17) o ajuste de deuda (P9): solo se insertan, nunca se editan. */
export function toAdjustment(r: Row): BalanceAdjustment {
  const kind = r.target_kind === "card" ? "card" : r.target_kind === "liability" ? "liability" : "account";
  return defined({
    id: r.id,
    targetKind: kind,
    targetId: str(kind === "card" ? r.card_id : kind === "liability" ? r.liability_id : r.account_id) ?? "",
    date: date(r.date) ?? "1970-01-01",
    previous: minor(r.previous_minor),
    next: minor(r.new_minor),
    delta: minor(r.delta_minor),
    reason: str(r.reason),
    compensatesMovementId: str(r.compensates_movement_id),
    statementDueDate: date(r.statement_due_date),
  } as BalanceAdjustment);
}

/** Compra en cuotas (R8, P3): la compra es un movimiento de tarjeta; las cuotas las calcula el motor. */
export function toPlan(r: Row): InstallmentPlan {
  return {
    id: r.id,
    cardId: str(r.card_id) ?? "",
    purchaseMovementId: str(r.purchase_movement_id) ?? "",
    count: num(r.n_installments) ?? 2,
    principal: minor(r.principal_minor),
    total: minor(r.total_minor),
  };
}

/** Datos del banco para un vencimiento: el mínimo a pagar (P4). */
export function toStatement(r: Row): StatementInfo {
  return defined({ cardId: str(r.card_id) ?? "", dueDate: date(r.due_date) ?? "1970-01-01", bankMinimum: optMinor(r.bank_minimum_minor) } as StatementInfo);
}

/** Préstamo (R16): capital recibido, fecha y cuenta donde entró. */
export function toLiability(r: Row): Liability {
  return {
    id: r.id,
    name: str(r.name) ?? "",
    currency: (str(r.currency) ?? "PEN") as CurrencyCode,
    principal: minor(r.principal_minor),
    receivedDate: date(r.received_date) ?? "1970-01-01",
    accountId: str(r.account_id) ?? "",
    status: r.status === "closed" ? "closed" : "active",
  };
}

export function toReserve(settings: Row | undefined): ReserveConfig {
  if (settings?.reserve_mode === "percent") {
    return { mode: "percent", basisPoints: minor(settings.reserve_percent_bp), floor: minor(settings.reserve_floor_minor) };
  }
  return { mode: "fixed", amount: minor(settings?.reserve_fixed_minor) };
}

export interface EngineInput {
  readonly data: EngineData;
  readonly options: SnapshotOptions;
  readonly timeZone: string;
  readonly onboardingDone: boolean;
  readonly cardsEnabled: boolean;
}

/** Lee la base local de un usuario y prepara la entrada del motor. */
export function engineInput(source: RowSource, userId: string): EngineInput {
  const profile = source.list("profiles").find((r) => r.id === userId);
  const settings = source.list("settings").find((r) => r.id === userId);
  const rules = source.list("recurring_rules");
  const baseCurrency = (str(profile?.base_currency) ?? "PEN") as CurrencyCode;
  return {
    data: {
      accounts: source.list("accounts").map(toAccount),
      movements: source.list("movements").map(toMovement),
      transfers: source.list("transfers").map(toTransfer),
      adjustments: source.list("balance_adjustments").map(toAdjustment),
      cards: source.list("credit_cards").map(toCard),
      plans: source.list("card_installment_plans").map(toPlan),
      statements: source.list("card_statements").map(toStatement),
      liabilities: source.list("liabilities").map(toLiability),
      recurring: rules.map(toTemplate),
    },
    options: {
      baseCurrency,
      reserve: toReserve(settings),
      userSince: date(profile?.created_at) ?? "1970-01-01",
      primaryIncomeRuleIds: rules.filter((r) => r.is_primary_income === true && r.status !== "cancelled").map((r) => r.id),
    },
    timeZone: str(profile?.time_zone) ?? "America/Lima",
    onboardingDone: bool(profile?.onboarding_done, false),
    cardsEnabled: bool(settings?.cards_enabled, false),
  };
}
