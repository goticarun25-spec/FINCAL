/**
 * R16 · Préstamos (A5).
 *
 * K(d) = K₀ − capital pagado + intereses y comisiones cargados al préstamo ± ajustes de capital
 *
 * - El capital recibido nunca es ingreso: entra como transferencia "loan_disbursement".
 * - La devolución de capital no es gasto: sale como transferencia "loan_principal".
 * - Intereses y comisiones sí son gasto (movimientos con chargeKind "interest" o "fee").
 * - Una cuota sin desglose se trata como capital hasta conciliar el préstamo; en la
 *   conciliación, la parte que eran intereses se reclasifica como gasto y vuelve a K.
 * - FINCAL no calcula intereses (P5): el desglose viene del cronograma del banco.
 */
import type { CurrencyCode } from "./currency.ts";
import { addDays, type CivilDate } from "./dates.ts";
import { maxMinor, minMinor, type Minor } from "./money.ts";
import type { BalanceAdjustment, LedgerData, Movement } from "./types.ts";

export interface Liability {
  readonly id: string;
  /** Nombre personalizado; sin número de crédito ni datos de la entidad. */
  readonly name: string;
  readonly currency: CurrencyCode;
  /** Capital recibido K₀. */
  readonly principal: Minor;
  readonly receivedDate: CivilDate;
  readonly accountId: string;
  readonly status: "active" | "closed";
}

type LoanData = Omit<LedgerData, "accounts">;

/** Capital pendiente K al final del día `asOf` (0 antes de recibir el préstamo). */
export function loanCapital(liability: Liability, data: LoanData, asOf: CivilDate): Minor {
  if (asOf < liability.receivedDate) return 0n;
  let capital = liability.principal;
  for (const transfer of data.transfers) {
    if (transfer.kind !== "loan_principal" || transfer.toLiabilityId !== liability.id) continue;
    if (transfer.status !== "done" || !transfer.doneDate || transfer.doneDate > asOf) continue;
    capital -= transfer.amountTo;
  }
  for (const movement of data.movements) {
    if (movement.source !== "liability" || movement.liabilityId !== liability.id) continue;
    if (movement.status !== "done" || !movement.doneDate || movement.doneDate > asOf) continue;
    capital += movement.direction === "expense" ? movement.amount : -movement.amount;
  }
  for (const adjustment of data.adjustments) {
    if (adjustment.targetKind !== "liability" || adjustment.targetId !== liability.id || adjustment.date > asOf) continue;
    if (adjustment.delta !== adjustment.next - adjustment.previous) {
      throw new RangeError(`Ajuste ${adjustment.id}: la diferencia no es nuevo − anterior`);
    }
    capital += adjustment.delta;
  }
  return capital;
}

function lastLoanReconciliation(liability: Liability, data: LoanData): CivilDate | null {
  let last: CivilDate | null = null;
  for (const adjustment of data.adjustments) {
    if (adjustment.targetKind !== "liability" || adjustment.targetId !== liability.id) continue;
    if (last === null || adjustment.date > last) last = adjustment.date;
  }
  return last;
}

/** P_sd: cuotas pagadas sin desglose desde la última conciliación del préstamo hasta `asOf`. */
export function undividedPaidSince(liability: Liability, data: LoanData, asOf: CivilDate): Minor {
  const since = lastLoanReconciliation(liability, data);
  let total = 0n;
  for (const transfer of data.transfers) {
    if (transfer.kind !== "loan_principal" || transfer.toLiabilityId !== liability.id || !transfer.undivided) continue;
    if (transfer.status !== "done" || !transfer.doneDate || transfer.doneDate > asOf) continue;
    if (since !== null && transfer.doneDate <= since) continue;
    total += transfer.amountTo;
  }
  return total;
}

export interface LoanSummary {
  /** Capital pendiente K. Es provisional si hay cuotas sin desglose sin conciliar. */
  readonly capital: Minor;
  /**
   * true si K todavía trata como capital cuotas pagadas sin desglose: el capital real puede ser
   * mayor y los intereses de esas cuotas aún no se conocen. La interfaz lo rotula "Capital estimado"
   * y pide el desglose o la conciliación con el banco. FINCAL nunca inventa intereses.
   */
  readonly capitalIsProvisional: boolean;
  /** Cuotas pagadas sin desglose desde la última conciliación (para pedir su desglose). */
  readonly undividedInstallmentIds: readonly string[];
  /** Intereses pagados con desglose del cronograma del banco. */
  readonly interestPaid: Minor;
  /** Comisiones y seguros pagados con desglose del cronograma del banco. */
  readonly feesPaid: Minor;
  /**
   * Intereses y comisiones determinados al conciliar con el capital que indica el banco
   * (i = min(max(0, K_banco − K_calculado), P_sd)). Es una cifra real, no estimada, pero no se
   * puede separar entre intereses y comisiones: se muestra como "Intereses y comisiones (según
   * conciliación)".
   */
  readonly chargesFromReconciliation: Minor;
  /** Cuotas futuras (capital + intereses + comisiones), pendientes o previstas. */
  readonly futureInstallments: Minor;
}

function isLoanCharge(movement: Movement, liability: Liability): boolean {
  return movement.liabilityId === liability.id && movement.direction === "expense";
}

export function loanSummary(liability: Liability, data: LoanData, asOf: CivilDate): LoanSummary {
  let interestPaid = 0n;
  let feesPaid = 0n;
  let chargesFromReconciliation = 0n;
  let futureInstallments = 0n;
  for (const movement of data.movements) {
    if (!isLoanCharge(movement, liability)) continue;
    if (movement.status === "done" && movement.doneDate && movement.doneDate <= asOf) {
      if (movement.source === "liability") chargesFromReconciliation += movement.amount; // reclasificación
      else if (movement.chargeKind === "interest") interestPaid += movement.amount;
      else if (movement.chargeKind === "fee") feesPaid += movement.amount;
    } else if (movement.status === "pending" || movement.status === "planned") {
      futureInstallments += movement.amount;
    }
  }
  for (const transfer of data.transfers) {
    if (transfer.kind !== "loan_principal" || transfer.toLiabilityId !== liability.id) continue;
    if (transfer.status === "pending" || transfer.status === "planned") futureInstallments += transfer.amountTo;
  }
  const since = lastLoanReconciliation(liability, data);
  const undividedInstallmentIds = data.transfers
    .filter(
      (t) =>
        t.kind === "loan_principal" &&
        t.toLiabilityId === liability.id &&
        t.undivided === true &&
        t.status === "done" &&
        t.doneDate !== undefined &&
        t.doneDate <= asOf &&
        (since === null || t.doneDate > since),
    )
    .map((t) => t.id);
  return {
    capital: loanCapital(liability, data, asOf),
    capitalIsProvisional: undividedInstallmentIds.length > 0,
    undividedInstallmentIds,
    interestPaid,
    feesPaid,
    chargesFromReconciliation,
    futureInstallments,
  };
}

export interface LoanReconciliation {
  /** Gasto de intereses y comisiones reclasificado (sube K), si corresponde. */
  readonly interestMovement?: Movement;
  /** Ajuste de capital por el resto de la diferencia (puede ser 0: marca la fecha de conciliación). */
  readonly capitalAdjustment: BalanceAdjustment;
}

/**
 * Conciliación del préstamo con el capital que indica el banco.
 * i = min(max(0, K_banco − K_calculado), P_sd) se reclasifica como gasto de intereses;
 * el resto de la diferencia es un ajuste de capital (no es gasto).
 */
export function reconcileLoan(input: {
  readonly liability: Liability;
  readonly data: LoanData;
  readonly date: CivilDate;
  readonly bankCapital: Minor;
  readonly interestMovementId: string;
  readonly adjustmentId: string;
}): LoanReconciliation {
  const { liability, data, date } = input;
  const calculated = loanCapital(liability, data, date);
  const difference = input.bankCapital - calculated;
  const interest = minMinor(maxMinor(0n, difference), undividedPaidSince(liability, data, date));
  const afterInterest = calculated + interest;
  const capitalAdjustment: BalanceAdjustment = {
    id: input.adjustmentId,
    targetKind: "liability",
    targetId: liability.id,
    date,
    previous: afterInterest,
    next: input.bankCapital,
    delta: input.bankCapital - afterInterest,
    reason: "Conciliación del préstamo",
  };
  if (interest === 0n) return { capitalAdjustment };
  const interestMovement: Movement = {
    id: input.interestMovementId,
    direction: "expense",
    status: "done",
    amount: interest,
    currency: liability.currency,
    source: "liability",
    liabilityId: liability.id,
    chargeKind: "interest",
    dueDate: date,
    doneDate: date,
    affectsBalance: true,
  };
  return { interestMovement, capitalAdjustment };
}

/**
 * N3: recordar la conciliación si hay cuotas sin desglose y no se concilió en 90 días,
 * o si el capital calculado llegó a cero mientras quedan cuotas.
 */
export function needsLoanReconciliation(liability: Liability, data: LoanData, today: CivilDate): boolean {
  const summary = loanSummary(liability, data, today);
  if (summary.capital <= 0n && summary.futureInstallments > 0n) return true;
  if (undividedPaidSince(liability, data, today) === 0n) return false;
  const last = lastLoanReconciliation(liability, data) ?? liability.receivedDate;
  return addDays(last, 90) <= today;
}
