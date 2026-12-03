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
import type { CivilDate } from "./dates.ts";
import type { Minor } from "./money.ts";
import type { LedgerData } from "./types.ts";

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
