/**
 * R17 · Conciliación de cuentas (A2).
 *
 * δ = S_b − R_a(f). La conciliación no es ingreso ni gasto, no altera Análisis,
 * nunca modifica movimientos y es inmutable: solo se revierte con otra.
 */
import { realBalance } from "./balance.ts";
import type { CivilDate } from "./dates.ts";
import type { Minor } from "./money.ts";
import type { Account, BalanceAdjustment, LedgerData, Movement } from "./types.ts";

export interface ReconcileInput {
  readonly id: string;
  readonly account: Account;
  readonly data: Omit<LedgerData, "accounts">;
  readonly date: CivilDate;
  /** Saldo según el banco o el efectivo contado. */
  readonly statedBalance: Minor;
  readonly reason?: string;
}

export function reconcileAccount(input: ReconcileInput): BalanceAdjustment {
  const previous = realBalance(input.account, input.data, input.date);
  if (previous === null) {
    throw new RangeError("No se puede conciliar antes de la fecha del saldo inicial");
  }
  return {
    id: input.id,
    targetKind: "account",
    targetId: input.account.id,
    date: input.date,
    previous,
    next: input.statedBalance,
    delta: input.statedBalance - previous,
    ...(input.reason === undefined ? {} : { reason: input.reason }),
  };
}

/** Revierte una conciliación con otra de signo contrario (T10). La original se conserva. */
export function reverseReconciliation(
  original: BalanceAdjustment,
  id: string,
  date: CivilDate,
  currentBalance: Minor,
): BalanceAdjustment {
  return {
    id,
    targetKind: original.targetKind,
    targetId: original.targetId,
    date,
    previous: currentBalance,
    next: currentBalance - original.delta,
    delta: -original.delta,
    reason: `Reversión de la conciliación ${original.id}`,
  };
}

/** Fecha de la última conciliación de una cuenta, o null si nunca se concilió. */
export function lastReconciliationDate(accountId: string, adjustments: readonly BalanceAdjustment[]): CivilDate | null {
  let last: CivilDate | null = null;
  for (const adjustment of adjustments) {
    if (adjustment.targetKind !== "account" || adjustment.targetId !== accountId) continue;
    if (last === null || adjustment.date > last) last = adjustment.date;
  }
  return last;
}

/**
 * ¿Hay que preguntar "¿Ya estaba reflejado en la conciliación?"? Ocurre cuando
 * se registra un movimiento realizado con fecha igual o anterior a la última
 * conciliación de su cuenta. No hay respuesta por defecto.
 */
export function needsInclusionQuestion(movement: Movement, adjustments: readonly BalanceAdjustment[]): boolean {
  if (movement.source !== "account" || !movement.accountId || movement.status !== "done" || !movement.doneDate) {
    return false;
  }
  const last = lastReconciliationDate(movement.accountId, adjustments);
  return last !== null && movement.doneDate <= last;
}

/**
 * T9 · Editar o borrar un movimiento con fecha igual o anterior a la última conciliación,
 * eligiendo "mantener el saldo conciliado": se registra una conciliación compensatoria en
 * la fecha de esa conciliación, para que el saldo conciliado no cambie.
 * Devuelve null si la edición no cambia el saldo en esa fecha.
 */
export function compensatingReconciliation(input: {
  readonly id: string;
  readonly account: Account;
  /** Datos antes y después de la edición (sin la compensación). */
  readonly before: Omit<LedgerData, "accounts">;
  readonly after: Omit<LedgerData, "accounts">;
  readonly movementName: string;
}): BalanceAdjustment | null {
  const date = lastReconciliationDate(input.account.id, input.after.adjustments);
  if (date === null) return null;
  const kept = realBalance(input.account, input.before, date);
  const changed = realBalance(input.account, input.after, date);
  if (kept === null || changed === null || kept === changed) return null;
  return {
    id: input.id,
    targetKind: "account",
    targetId: input.account.id,
    date,
    previous: changed,
    next: kept,
    delta: kept - changed,
    reason: `Corrección de ${input.movementName}`,
  };
}

/** M6: una cuenta solo se archiva con saldo cero (conciliado o transferido). */
export function canArchiveAccount(account: Account, data: Omit<LedgerData, "accounts">, today: CivilDate): boolean {
  return (realBalance(account, data, today) ?? 0n) === 0n;
}
