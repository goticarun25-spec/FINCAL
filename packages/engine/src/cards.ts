/**
 * R7 · Tarjetas: deuda, saldo a favor y crédito disponible.
 * R8 · Tarjetas: cuándo hay que pagar.
 * R9 · Pagos previstos, sin doble conteo.
 *
 * Una tarjeta se registra solo con nombre, deuda actual y moneda (D10). Límite, día de
 * cierre, día de pago, cuenta de pago y política de pago son opcionales. El motor nunca
 * ve ni guarda número, CVV, banco ni titular.
 */
import type { CurrencyCode } from "./currency.ts";
import { addDays, makeDateClamped, parseDate, type CivilDate } from "./dates.ts";
import { minMinor, splitInstallments, type Minor } from "./money.ts";
import type { ExternalObligation } from "./projection.ts";
import type { LedgerData, Movement } from "./types.ts";

export type PaymentPolicy = "total" | "minimum" | "fixed";

export interface CreditCard {
  readonly id: string;
  readonly name: string;
  readonly currency: CurrencyCode;
  /** Deuda actual al registrar la tarjeta (puede ser 0). */
  readonly openingDebt: Minor;
  readonly openingDate: CivilDate;
  readonly creditLimit?: Minor;
  readonly closingDay?: number;
  readonly dueDay?: number;
  /** 0: la primera cuota se cobra en el ciclo de la compra; 1: en el siguiente. */
  readonly firstInstallmentOffset?: 0 | 1;
  readonly paymentPolicy?: PaymentPolicy;
  readonly paymentFixed?: Minor;
  readonly paymentAccountId?: string;
  readonly status: "active" | "archived";
}

export interface InstallmentPlan {
  readonly id: string;
  readonly cardId: string;
  readonly purchaseMovementId: string;
  readonly count: number;
  /** Precio (capital) P de la compra. */
  readonly principal: Minor;
  /** Total final T que indicó el banco (≥ P). La diferencia T − P son intereses. */
  readonly total: Minor;
}

/** Datos del banco para un vencimiento (card_statements): mínimo a pagar. */
export interface StatementInfo {
  readonly cardId: string;
  readonly dueDate: CivilDate;
  readonly bankMinimum?: Minor;
}

export interface CardData extends Omit<LedgerData, "accounts"> {
  readonly plans: readonly InstallmentPlan[];
  readonly statements?: readonly StatementInfo[];
}

/** D10: el nombre no puede contener 12 o más dígitos seguidos (ignorando espacios y guiones). */
export function isAcceptableCardName(name: string): boolean {
  const trimmed = name.trim();
  if (trimmed.length < 1 || trimmed.length > 40) return false;
  return !/\d{12,}/.test(trimmed.replace(/[\s-]/g, ""));
}

function planFor(movement: Movement, plans: readonly InstallmentPlan[]): InstallmentPlan | undefined {
  return plans.find((plan) => plan.purchaseMovementId === movement.id);
}

function assertValidPlan(plan: InstallmentPlan): void {
  if (!Number.isInteger(plan.count) || plan.count < 2 || plan.count > 60) {
    throw new RangeError(`Plan ${plan.id}: entre 2 y 60 cuotas`);
  }
  if (plan.total < plan.principal) {
    throw new RangeError(`Plan ${plan.id}: el total no puede ser menor que el precio`);
  }
}

/** Importe con el que un cargo afecta la deuda: el total T si va en cuotas. */
function chargeAmount(movement: Movement, plans: readonly InstallmentPlan[]): Minor {
  const plan = planFor(movement, plans);
  if (!plan) return movement.amount;
  assertValidPlan(plan);
  if (plan.principal !== movement.amount) {
    throw new RangeError(`Plan ${plan.id}: el precio no coincide con la compra ${movement.id}`);
  }
  return plan.total;
}

/**
 * B(asOf) = deuda inicial + compras que afectan + intereses y comisiones + disposiciones
 *           − devoluciones − pagos ± ajustes.
 * Deuda = max(0, B). Saldo a favor = max(0, −B). Devuelve null antes de registrar la tarjeta.
 */
export function cardBalance(card: CreditCard, data: CardData, asOf: CivilDate): Minor | null {
  if (asOf < card.openingDate) return null;
  const inWindow = (date: CivilDate): boolean => date >= card.openingDate && date <= asOf;
  let balance = card.openingDebt;
  for (const movement of data.movements) {
    if (movement.source !== "card" || movement.cardId !== card.id) continue;
    if (movement.status !== "done" || !movement.doneDate || !inWindow(movement.doneDate)) continue;
    if (movement.currency !== card.currency) {
      throw new RangeError(`Cargo ${movement.id}: moneda distinta de la tarjeta`);
    }
    if (!movement.affectsBalance) continue; // H3: ya incluida en la deuda inicial o en un ajuste
    balance += movement.direction === "expense" ? chargeAmount(movement, data.plans) : -movement.amount;
  }
  for (const transfer of data.transfers) {
    if (transfer.status !== "done" || !transfer.doneDate || !inWindow(transfer.doneDate)) continue;
    if (transfer.kind === "card_cash_advance" && transfer.fromCardId === card.id) balance += transfer.amountFrom;
    if (transfer.kind === "card_payment" && transfer.toCardId === card.id) balance -= transfer.amountTo;
  }
  for (const adjustment of data.adjustments) {
    if (adjustment.targetKind !== "card" || adjustment.targetId !== card.id) continue;
    if (!inWindow(adjustment.date)) continue;
    if (adjustment.delta !== adjustment.next - adjustment.previous) {
      throw new RangeError(`Ajuste ${adjustment.id}: la diferencia no es nueva − anterior`);
    }
    balance += adjustment.delta;
  }
  return balance;
}

export interface CardSummary {
  readonly balance: Minor;
  readonly debt: Minor;
  readonly creditInFavor: Minor;
  /** Solo si la tarjeta tiene límite. Supera el límite cuando hay saldo a favor. */
  readonly creditAvailable?: Minor;
  /** Uso del límite en puntos básicos (8000 = 80 %), solo si hay límite. */
  readonly utilizationBp?: bigint;
}

export function cardSummary(card: CreditCard, data: CardData, asOf: CivilDate): CardSummary {
  const balance = cardBalance(card, data, asOf) ?? card.openingDebt;
  const debt = balance > 0n ? balance : 0n;
  const creditInFavor = balance < 0n ? -balance : 0n;
  if (card.creditLimit === undefined || card.creditLimit <= 0n) return { balance, debt, creditInFavor };
  return {
    balance,
    debt,
    creditInFavor,
    creditAvailable: card.creditLimit - balance,
    utilizationBp: (debt * 10_000n) / card.creditLimit,
  };
}

/** P9: ajuste manual "mi deuda hoy es S/ X". Devuelve el ajuste a guardar. */
export function cardDebtAdjustment(
  card: CreditCard,
  data: CardData,
  input: { readonly id: string; readonly date: CivilDate; readonly statedDebt: Minor; readonly reason?: string; readonly statementDueDate?: CivilDate },
) {
  const previous = cardBalance(card, data, input.date);
  if (previous === null) throw new RangeError("No se puede ajustar antes de registrar la tarjeta");
  return {
    id: input.id,
    targetKind: "card" as const,
    targetId: card.id,
    date: input.date,
    previous,
    next: input.statedDebt,
    delta: input.statedDebt - previous,
    ...(input.reason === undefined ? {} : { reason: input.reason }),
    ...(input.statementDueDate === undefined ? {} : { statementDueDate: input.statementDueDate }),
  };
}

/** H3: ¿hay que preguntar si la compra ya estaba incluida en la deuda inicial o en un ajuste? */
export function needsCardInclusionQuestion(card: CreditCard, data: CardData, movement: Movement): boolean {
  if (movement.source !== "card" || movement.cardId !== card.id || movement.direction !== "expense") return false;
  const date = movement.doneDate ?? movement.dueDate;
  if (date <= card.openingDate) return true;
  return data.adjustments.some(
    (adjustment) => adjustment.targetKind === "card" && adjustment.targetId === card.id && date <= adjustment.date,
  );
}

// ---------------------------------------------------------------------------
// R8 · Calendario de pagos
// ---------------------------------------------------------------------------

/** Primera fecha ≥ `date` cuyo día es `day` (ajustado al último día en meses cortos). */
export function dayOnOrAfter(day: number, date: CivilDate): CivilDate {
  const { year, month } = parseDate(date);
  const candidate = makeDateClamped(year, month, day);
  return candidate >= date ? candidate : makeDateClamped(year, month + 1, day);
}

/** Primera fecha > `date` cuyo día es `day`. */
export function dayAfter(day: number, date: CivilDate): CivilDate {
  return dayOnOrAfter(day, addDays(date, 1));
}

/** Avanza `steps` ocurrencias mensuales de `day` a partir de `date` (que ya es una de ellas). */
function addDayOccurrences(day: number, date: CivilDate, steps: number): CivilDate {
  const { year, month } = parseDate(date);
  return makeDateClamped(year, month + steps, day);
}

export type CardMode = "undated" | "due-day-only" | "closing-and-due";

export function cardMode(card: CreditCard): CardMode {
  if (card.dueDay === undefined) return "undated";
  return card.closingDay === undefined ? "due-day-only" : "closing-and-due";
}

/** Vencimiento al que se asigna un cargo hecho en `date` (compra de un pago, intereses, disposición). */
export function dueForCharge(card: CreditCard, date: CivilDate): CivilDate {
  const dueDay = card.dueDay as number;
  if (card.closingDay === undefined) return dayOnOrAfter(dueDay, date);
  const close = dayOnOrAfter(card.closingDay, date);
  return dayAfter(dueDay, close);
}

/** Vencimiento de la cuota k (1..n) de una compra hecha en `date`. */
export function dueForInstallment(card: CreditCard, date: CivilDate, k: number): CivilDate {
  const dueDay = card.dueDay as number;
  if (card.closingDay === undefined) {
    return addDayOccurrences(dueDay, dayAfter(dueDay, date), k - 1);
  }
  const offset = card.firstInstallmentOffset ?? 0;
  const close = addDayOccurrences(card.closingDay, dayOnOrAfter(card.closingDay, date), offset + k - 1);
  return dayAfter(dueDay, close);
}

export interface StatementBucket {
  readonly dueDate: CivilDate;
  /** Cargos asignados a este vencimiento (puede ser negativo por devoluciones o ajustes). */
  readonly charged: Minor;
  /** Pagos realizados aplicados a este vencimiento (los más antiguos primero). */
  readonly paid: Minor;
  readonly remaining: Minor;
  readonly status: "paid" | "pending" | "overdue" | "future";
}

export interface CardSchedule {
  readonly mode: CardMode;
  readonly summary: CardSummary;
  /** P8: deuda sin día de pago, menos los pagos ya programados. */
  readonly undatedDebt: Minor;
  readonly statements: readonly StatementBucket[];
  /** R9: pagos previstos, para la proyección y el disponible. */
  readonly projectedPayments: readonly ExternalObligation[];
  /** Vencimientos futuros, para la regla del horizonte sin ingreso principal. */
  readonly dueDates: readonly CivilDate[];
  /** Hay saldo que pasa al siguiente vencimiento por la política de pago (aviso de intereses). */
  readonly carriesBalance: boolean;
}

/**
 * R8 + R9: estados de cuenta y pagos previstos de una tarjeta (hasta `windowDays` días, si se indica).
 * Cuenta los cargos realizados y los futuros conocidos (cuotas, cargos recurrentes
 * pendientes, disposiciones programadas). Los pagos realizados se aplican del
 * vencimiento más antiguo al más reciente.
 */
export function cardSchedule(card: CreditCard, data: CardData, today: CivilDate, windowDays?: number): CardSchedule {
  const summary = cardSummary(card, data, today);
  const mode = cardMode(card);
  const scheduledPayments = data.transfers.filter(
    (transfer) => transfer.kind === "card_payment" && transfer.toCardId === card.id && transfer.status === "pending",
  );

  if (mode === "undated") {
    const scheduled = scheduledPayments.reduce((sum, transfer) => sum + transfer.amountTo, 0n);
    const undated = summary.debt - scheduled;
    return {
      mode,
      summary,
      undatedDebt: undated > 0n ? undated : 0n,
      statements: [],
      projectedPayments: [],
      dueDates: [],
      carriesBalance: false,
    };
  }

  const dueDay = card.dueDay as number;
  // Sin límite: todas las cuotas conocidas aparecen en SP (T19), aunque pasen de un año.
  const limit = windowDays === undefined ? null : addDays(today, windowDays);
  const buckets = new Map<CivilDate, Minor>();
  const add = (due: CivilDate, amount: Minor): void => {
    buckets.set(due, (buckets.get(due) ?? 0n) + amount);
  };

  add(dayOnOrAfter(dueDay, card.openingDate), card.openingDebt);

  for (const movement of data.movements) {
    if (movement.source !== "card" || movement.cardId !== card.id) continue;
    if (movement.status === "cancelled" || !movement.affectsBalance) continue;
    const date = movement.status === "done" ? movement.doneDate : movement.dueDate;
    if (!date || date < card.openingDate) continue;
    if (movement.direction === "income") {
      if (movement.status === "done") add(dueForCharge(card, date), -movement.amount); // devolución
      continue;
    }
    const plan = planFor(movement, data.plans);
    if (plan) {
      assertValidPlan(plan);
      splitInstallments(plan.total, plan.count).forEach((part, index) => add(dueForInstallment(card, date, index + 1), part));
    } else {
      add(dueForCharge(card, date), movement.amount);
    }
  }
  for (const transfer of data.transfers) {
    if (transfer.kind !== "card_cash_advance" || transfer.fromCardId !== card.id || transfer.status === "cancelled") continue;
    const date = transfer.status === "done" ? transfer.doneDate : transfer.dueDate;
    if (date && date >= card.openingDate) add(dueForCharge(card, date), transfer.amountFrom);
  }
  for (const adjustment of data.adjustments) {
    if (adjustment.targetKind !== "card" || adjustment.targetId !== card.id || adjustment.date < card.openingDate) continue;
    add(adjustment.statementDueDate ?? dayOnOrAfter(dueDay, adjustment.date), adjustment.delta);
  }

  // Pagos realizados: del vencimiento más antiguo al más reciente.
  let paymentsLeft = data.transfers
    .filter((t) => t.kind === "card_payment" && t.toCardId === card.id && t.status === "done" && t.doneDate && t.doneDate >= card.openingDate && t.doneDate <= today)
    .reduce((sum, transfer) => sum + transfer.amountTo, 0n);

  const ordered = [...buckets.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const statements: StatementBucket[] = [];
  let negativeCarry = 0n; // devoluciones o ajustes que dejan un vencimiento en negativo
  for (const [dueDate, charged] of ordered) {
    let owed = charged + negativeCarry;
    negativeCarry = 0n;
    if (owed < 0n) {
      negativeCarry = owed;
      owed = 0n;
    }
    const paid = minMinor(owed, paymentsLeft);
    paymentsLeft -= paid;
    const remaining = owed - paid;
    const status: StatementBucket["status"] =
      remaining === 0n ? "paid" : dueDate < today ? "overdue" : dueDate > dayOnOrAfter(dueDay, today) ? "future" : "pending";
    statements.push({ dueDate, charged, paid, remaining, status });
  }

  // R9: pagos previstos según la política; un pago programado reemplaza al previsto.
  const projectedPayments: ExternalObligation[] = [];
  const policy = card.paymentPolicy ?? "total";
  let carry = 0n;
  let carriesBalance = false;
  let previousDue: CivilDate | null = null;
  for (const statement of statements) {
    if (limit !== null && statement.dueDate > limit) break;
    const owed = statement.remaining + carry;
    carry = 0n;
    const scheduled = scheduledPayments
      .filter((t) => t.dueDate <= statement.dueDate && (previousDue === null || t.dueDate > previousDue))
      .reduce((sum, t) => sum + t.amountTo, 0n);
    previousDue = statement.dueDate;
    if (owed <= 0n) continue;
    let pay: Minor;
    if (scheduled > 0n) {
      pay = 0n; // el pago programado ya es un flujo propio
      carry = owed - scheduled > 0n ? owed - scheduled : 0n;
    } else if (policy === "fixed") {
      pay = minMinor(card.paymentFixed ?? owed, owed);
      carry = owed - pay;
    } else if (policy === "minimum") {
      const info = data.statements?.find((s) => s.cardId === card.id && s.dueDate === statement.dueDate);
      pay = info?.bankMinimum === undefined ? owed : minMinor(info.bankMinimum, owed);
      carry = owed - pay;
    } else {
      pay = owed;
    }
    if (carry > 0n) carriesBalance = true;
    if (pay > 0n) {
      projectedPayments.push({
        id: `${card.id}:${statement.dueDate}`,
        amount: pay,
        dueDate: statement.dueDate,
        currency: card.currency,
        ...(card.paymentAccountId === undefined ? {} : { fromAccountId: card.paymentAccountId }),
      });
    }
  }

  const dueDates = statements.map((s) => s.dueDate).filter((date) => date >= today);
  return { mode, summary, undatedDebt: 0n, statements, projectedPayments, dueDates, carriesBalance };
}

/** M6: una tarjeta solo se archiva sin deuda ni saldo a favor. */
export function canArchiveCard(card: CreditCard, data: CardData, today: CivilDate): boolean {
  return cardSummary(card, data, today).balance === 0n;
}
