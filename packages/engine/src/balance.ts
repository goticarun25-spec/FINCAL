/**
 * R1 · Saldo real.
 *
 * R_a(d) = S_a + Σ realizados que afectan (f_a ≤ fecha real ≤ d) ± transferencias realizadas
 *          + Σ conciliaciones (fecha ≤ d)
 *
 * Lo anterior a la fecha del saldo inicial ya está dentro de ese saldo y se ignora.
 */
import { assertSameCurrency, type CurrencyCode } from "./currency.ts";
import type { CivilDate } from "./dates.ts";
import type { Minor } from "./money.ts";
import type { Account, BalanceAdjustment, LedgerData, Movement, Transfer } from "./types.ts";

function inWindow(date: CivilDate, from: CivilDate, to: CivilDate): boolean {
  return date >= from && date <= to;
}

/** Valida la coherencia de un ajuste: delta = nuevo − anterior. */
export function assertValidAdjustment(adjustment: BalanceAdjustment): void {
  if (adjustment.delta !== adjustment.next - adjustment.previous) {
    throw new RangeError(`Ajuste ${adjustment.id}: la diferencia no es nuevo − anterior`);
  }
}

/** Efecto de un movimiento realizado sobre el saldo de una cuenta (0 si no la afecta). */
export function movementEffect(account: Account, movement: Movement, asOf: CivilDate): Minor {
  if (movement.source !== "account" || movement.accountId !== account.id) return 0n;
  if (movement.status !== "done") return 0n;
  if (!movement.doneDate) {
    throw new RangeError(`Movimiento ${movement.id}: realizado sin fecha real`);
  }
  if (!movement.affectsBalance) return 0n;
  if (!inWindow(movement.doneDate, account.openingDate, asOf)) return 0n;
  assertSameCurrency(account.currency, movement.currency, `Movimiento ${movement.id}`);
  return movement.direction === "income" ? movement.amount : -movement.amount;
}

/** Efecto de una transferencia realizada sobre el saldo de una cuenta (entradas suman, salidas restan). */
export function transferEffect(account: Account, transfer: Transfer, asOf: CivilDate): Minor {
  if (transfer.status !== "done") return 0n;
  if (!transfer.doneDate) {
    throw new RangeError(`Transferencia ${transfer.id}: realizada sin fecha real`);
  }
  if (!inWindow(transfer.doneDate, account.openingDate, asOf)) return 0n;
  let effect = 0n;
  if (transfer.fromAccountId === account.id) effect -= transfer.amountFrom;
  if (transfer.toAccountId === account.id) effect += transfer.amountTo;
  return effect;
}

/** Efecto de una conciliación sobre el saldo de una cuenta. */
export function adjustmentEffect(account: Account, adjustment: BalanceAdjustment, asOf: CivilDate): Minor {
  if (adjustment.targetKind !== "account" || adjustment.targetId !== account.id) return 0n;
  if (!inWindow(adjustment.date, account.openingDate, asOf)) return 0n;
  assertValidAdjustment(adjustment);
  return adjustment.delta;
}

/**
 * Saldo real de una cuenta al final del día `asOf`.
 * Devuelve null si `asOf` es anterior a la fecha del saldo inicial.
 */
export function realBalance(account: Account, data: Omit<LedgerData, "accounts">, asOf: CivilDate): Minor | null {
  if (asOf < account.openingDate) return null;
  let balance = account.openingBalance;
  for (const movement of data.movements) balance += movementEffect(account, movement, asOf);
  for (const transfer of data.transfers) balance += transferEffect(account, transfer, asOf);
  for (const adjustment of data.adjustments) balance += adjustmentEffect(account, adjustment, asOf);
  return balance;
}

/**
 * Saldo utilizable U: suma de saldos reales de las cuentas activas marcadas
 * "cuenta para el disponible", en una moneda.
 */
export function usableBalance(data: LedgerData, currency: CurrencyCode, asOf: CivilDate): Minor {
  let total = 0n;
  for (const account of data.accounts) {
    if (account.currency !== currency) continue;
    if (account.status !== "active" || !account.includeInAvailable) continue;
    total += realBalance(account, data, asOf) ?? 0n;
  }
  return total;
}
