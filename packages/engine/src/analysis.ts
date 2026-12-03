/**
 * R14 · Totales de ingresos y gastos (núcleo de Análisis).
 *
 * Ingresos: recibidos en cuentas, en el periodo; separados en ordinarios y extraordinarios.
 *   Nunca incluyen préstamos, disposiciones, transferencias, ajustes ni conciliaciones
 *   (ninguno de ellos es un movimiento de ingreso).
 * Gastos: pagados de cuenta + compras con tarjeta por su precio + intereses y comisiones
 *   (de tarjetas, préstamos y la diferencia T − P de las cuotas) − devoluciones.
 *   Nunca incluyen cuotas, pagos de tarjeta, capital de préstamos, transferencias,
 *   ajustes ni conciliaciones. Una compra en cuotas cuenta completa en su fecha (P3).
 * Las compras "ya incluidas" cuentan como gasto: solo dejan de mover saldos.
 * B2: las diferencias de conciliación se informan aparte, sin sumarse a los gastos.
 */
import type { InstallmentPlan } from "./cards.ts";
import type { CurrencyCode } from "./currency.ts";
import { endOfMonth, type CivilDate } from "./dates.ts";
import { divRoundHalfEven, type Minor } from "./money.ts";
import type { LedgerData, Movement } from "./types.ts";

export interface AnalysisTotals {
  readonly ordinaryIncome: Minor;
  readonly extraordinaryIncome: Minor;
  readonly income: Minor;
  /** Gastos netos de devoluciones, incluidos intereses y comisiones. */
  readonly expenses: Minor;
  /** Parte de los gastos que son intereses y comisiones. */
  readonly interestAndFees: Minor;
  /** B2: suma de las conciliaciones de cuenta del periodo (no se suma a los gastos). */
  readonly reconciliationDifferences: Minor;
  /** P9: suma de los ajustes de deuda de tarjetas del periodo (no se suma a los gastos). */
  readonly cardAdjustments: Minor;
}

export function analysisTotals(input: {
  readonly ledger: LedgerData;
  readonly plans: readonly InstallmentPlan[];
  /** Tarjetas con su moneda, para no mezclar ajustes de tarjetas en otra moneda. */
  readonly cards?: readonly { readonly id: string; readonly currency: CurrencyCode }[];
  readonly currency: CurrencyCode;
  readonly from: CivilDate;
  readonly to: CivilDate;
}): AnalysisTotals {
  const { ledger, plans, currency, from, to } = input;
  const cardsInCurrency = new Set((input.cards ?? []).filter((c) => c.currency === currency).map((c) => c.id));
  const inPeriod = (date: CivilDate | undefined): boolean => date !== undefined && date >= from && date <= to;
  let ordinaryIncome = 0n;
  let extraordinaryIncome = 0n;
  let expenses = 0n;
  let interestAndFees = 0n;

  for (const movement of ledger.movements) {
    if (movement.status !== "done" || movement.currency !== currency || !inPeriod(movement.doneDate)) continue;
    if (movement.direction === "income") {
      if (movement.source === "account") {
        if ((movement.incomeClass ?? "ordinary") === "ordinary") ordinaryIncome += movement.amount;
        else extraordinaryIncome += movement.amount;
      } else {
        expenses -= movement.amount; // devolución en una tarjeta: resta del gasto
      }
      continue;
    }
    expenses += movement.amount;
    if (movement.chargeKind === "interest" || movement.chargeKind === "fee") interestAndFees += movement.amount;
    const plan = plans.find((p) => p.purchaseMovementId === movement.id);
    if (plan) {
      const interest = plan.total - plan.principal;
      expenses += interest;
      interestAndFees += interest;
    }
  }

  let reconciliationDifferences = 0n;
  let cardAdjustments = 0n;
  const accountsInCurrency = new Set(ledger.accounts.filter((a) => a.currency === currency).map((a) => a.id));
  for (const adjustment of ledger.adjustments) {
    if (!inPeriod(adjustment.date)) continue;
    if (adjustment.targetKind === "account" && accountsInCurrency.has(adjustment.targetId)) {
      reconciliationDifferences += adjustment.delta;
    }
    if (adjustment.targetKind === "card" && cardsInCurrency.has(adjustment.targetId)) cardAdjustments += adjustment.delta;
  }

  return {
    ordinaryIncome,
    extraordinaryIncome,
    income: ordinaryIncome + extraordinaryIncome,
    expenses,
    interestAndFees,
    reconciliationDifferences,
    cardAdjustments,
  };
}

// ---------------------------------------------------------------------------
// Alcance de Análisis, % comprometido, ahorro estimado y serie mensual
// ---------------------------------------------------------------------------

export type AnalysisScopeKind = "usable" | "all" | "custom";

export interface AnalysisScope {
  readonly kind: AnalysisScopeKind;
  readonly accountIds: readonly string[];
}

/**
 * Alcance de Análisis. Por defecto, las cuentas utilizables (igual que Inicio y Calendario).
 * Los movimientos de cuenta se filtran por el alcance; los de tarjetas y préstamos son
 * deudas del usuario y se mantienen. Las conciliaciones solo cuentan las cuentas del alcance.
 */
export function analysisScope(ledger: LedgerData, currency: CurrencyCode, accountIds?: readonly string[]): AnalysisScope {
  const inCurrency = ledger.accounts.filter((a) => a.currency === currency);
  const usable = inCurrency.filter((a) => a.status === "active" && a.includeInAvailable).map((a) => a.id);
  if (accountIds === undefined) return { kind: "usable", accountIds: usable };
  const chosen = inCurrency.filter((a) => accountIds.includes(a.id)).map((a) => a.id);
  const same = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((id) => b.includes(id));
  if (same(chosen, usable)) return { kind: "usable", accountIds: usable };
  if (same(chosen, inCurrency.map((a) => a.id))) return { kind: "all", accountIds: chosen };
  return { kind: "custom", accountIds: chosen };
}

export function scopedLedger(ledger: LedgerData, scope: AnalysisScope): LedgerData {
  const ids = new Set(scope.accountIds);
  return {
    accounts: ledger.accounts.filter((a) => ids.has(a.id)),
    movements: ledger.movements.filter((m) => m.source !== "account" || (m.accountId !== undefined && ids.has(m.accountId))),
    transfers: ledger.transfers,
    adjustments: ledger.adjustments.filter((a) => a.targetKind !== "account" || ids.has(a.targetId)),
  };
}

export type CommittedRatio =
  | { readonly kind: "ratio"; readonly basisPoints: bigint; readonly recurringExpenses: Minor; readonly recurringIncome: Minor }
  /** L1: sin ingresos recurrentes no se divide. */
  | { readonly kind: "no-recurring-income"; readonly recurringExpenses: Minor };

/** Fecha que ubica un movimiento en el mes: la real si se realizó, si no la programada. */
function monthDate(movement: Movement): CivilDate {
  return movement.status === "done" && movement.doneDate ? movement.doneDate : movement.dueDate;
}

/** % de ingresos comprometido = gastos recurrentes del mes ÷ ingresos recurrentes del mes. */
export function committedRatio(input: {
  readonly ledger: LedgerData;
  readonly currency: CurrencyCode;
  readonly from: CivilDate;
  readonly to: CivilDate;
}): CommittedRatio {
  let recurringIncome = 0n;
  let recurringExpenses = 0n;
  for (const movement of input.ledger.movements) {
    if (movement.recurringRuleId === undefined || movement.status === "cancelled" || movement.currency !== input.currency) continue;
    const date = monthDate(movement);
    if (date < input.from || date > input.to) continue;
    if (movement.direction === "income") {
      if (movement.source === "account") recurringIncome += movement.amount;
    } else {
      recurringExpenses += movement.amount;
    }
  }
  if (recurringIncome <= 0n) return { kind: "no-recurring-income", recurringExpenses };
  return {
    kind: "ratio",
    basisPoints: divRoundHalfEven(recurringExpenses * 10_000n, recurringIncome),
    recurringExpenses,
    recurringIncome,
  };
}

export interface EstimatedSavings {
  readonly income: Minor;
  readonly expenses: Minor;
  readonly savings: Minor;
}

/**
 * Ahorro estimado = ingresos del mes − gastos del mes, contando lo recibido o pagado y lo
 * confirmado y pendiente hasta fin de mes. Ingresos: solo confirmados no atrasados (D5).
 * Gastos: pendientes y previstos, también los atrasados (vencen hoy, R2).
 */
export function estimatedSavings(input: {
  readonly ledger: LedgerData;
  readonly plans: readonly InstallmentPlan[];
  readonly cards?: readonly { readonly id: string; readonly currency: CurrencyCode }[];
  readonly currency: CurrencyCode;
  readonly today: CivilDate;
  readonly from: CivilDate;
  readonly to: CivilDate;
}): EstimatedSavings {
  const realized = analysisTotals(input);
  let income = realized.income;
  let expenses = realized.expenses;
  if (input.today <= input.to) {
    for (const movement of input.ledger.movements) {
      if (movement.currency !== input.currency || movement.status === "done" || movement.status === "cancelled") continue;
      if (movement.dueDate > input.to) continue;
      if (movement.direction === "income") {
        if (movement.source === "account" && movement.status === "pending" && movement.dueDate >= input.today && movement.dueDate >= input.from) {
          income += movement.amount;
        }
        continue;
      }
      const overdue = movement.dueDate < input.today;
      if (!overdue && movement.dueDate < input.from) continue;
      expenses += movement.amount;
      const plan = input.plans.find((p) => p.purchaseMovementId === movement.id);
      if (plan) expenses += plan.total - plan.principal;
    }
  }
  return { income, expenses, savings: income - expenses };
}

export interface MonthTotals extends AnalysisTotals {
  /** Mes en formato AAAA-MM. */
  readonly month: string;
}

/** Barras por mes de Análisis: los mismos totales de R14, mes a mes (ambos meses incluidos). */
export function monthlySeries(input: {
  readonly ledger: LedgerData;
  readonly plans: readonly InstallmentPlan[];
  readonly cards?: readonly { readonly id: string; readonly currency: CurrencyCode }[];
  readonly currency: CurrencyCode;
  readonly fromMonth: string;
  readonly toMonth: string;
}): MonthTotals[] {
  const result: MonthTotals[] = [];
  let [year, month] = input.fromMonth.split("-").map(Number) as [number, number];
  for (;;) {
    const key = `${year}-${String(month).padStart(2, "0")}`;
    if (key > input.toMonth) break;
    const from = `${key}-01`;
    result.push({ month: key, ...analysisTotals({ ...input, from, to: endOfMonth(from) }) });
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return result;
}
