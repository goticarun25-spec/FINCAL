/**
 * R4 · Reserva de seguridad (D7, P1, A3).
 *
 * - Monto fijo (predeterminado): Q = monto.
 * - Porcentaje: Q = max(Q_min, redondeo(I_ord · p_bp / 10 000)), donde I_ord son los
 *   ingresos RECIBIDOS, ORDINARIOS, en cuentas utilizables y en la moneda principal,
 *   del mes calendario anterior completo.
 * - Un ingreso recurrente cuenta en el mes de su fecha programada, no en el de su fecha real.
 * - Sin un mes completo de uso, la reserva es "provisional" y usa los ingresos ordinarios
 *   ya recibidos en el mes en curso; si no hay ninguno, vale el piso. Nunca se estiman ingresos.
 * - Préstamos, disposiciones y transferencias no son movimientos de ingreso, así que nunca
 *   entran aquí. Tampoco los ajustes ni las conciliaciones.
 * - La reserva solo existe en la moneda principal; en las demás, Q = 0.
 */
import type { CurrencyCode } from "./currency.ts";
import { formatDate, parseDate, type CivilDate } from "./dates.ts";
import { applyBasisPoints, maxMinor, type Minor } from "./money.ts";
import type { LedgerData, Movement } from "./types.ts";

export type ReserveConfig =
  | { readonly mode: "fixed"; readonly amount: Minor }
  | { readonly mode: "percent"; readonly basisPoints: bigint; readonly floor: Minor };

export interface ReserveResult {
  readonly amount: Minor;
  readonly provisional: boolean;
  /** Base usada para el porcentaje (I_ord), si aplica. */
  readonly base?: Minor;
  /** Mes de referencia "AAAA-MM", si aplica. */
  readonly referenceMonth?: string;
}

export interface ReserveInput {
  readonly config: ReserveConfig;
  readonly ledger: LedgerData;
  readonly currency: CurrencyCode;
  readonly baseCurrency: CurrencyCode;
  readonly today: CivilDate;
  /** Primer día en que el usuario empezó a usar FINCAL. */
  readonly userSince: CivilDate;
}

function monthKey(date: CivilDate): string {
  return date.slice(0, 7);
}

function previousMonthStart(today: CivilDate): CivilDate {
  const { year, month } = parseDate(today);
  return month === 1 ? formatDate(year - 1, 12, 1) : formatDate(year, month - 1, 1);
}

/** Mes al que se atribuye un ingreso: el programado si es recurrente; si no, el real. */
export function attributionMonth(movement: Movement): string | null {
  const date = movement.occurrenceDate ?? movement.doneDate;
  return date === undefined ? null : monthKey(date);
}

/** I_ord para un mes "AAAA-MM", con ingresos recibidos hasta `asOf`. */
export function ordinaryIncome(ledger: LedgerData, currency: CurrencyCode, month: string, asOf: CivilDate): Minor {
  const usable = new Set(
    ledger.accounts
      .filter((account) => account.currency === currency && account.status === "active" && account.includeInAvailable)
      .map((account) => account.id),
  );
  let total = 0n;
  for (const movement of ledger.movements) {
    if (movement.direction !== "income" || movement.status !== "done" || !movement.doneDate) continue;
    if (movement.doneDate > asOf) continue;
    if (movement.source !== "account" || !movement.accountId || !usable.has(movement.accountId)) continue;
    if (movement.currency !== currency) continue;
    if ((movement.incomeClass ?? "ordinary") !== "ordinary") continue;
    if (attributionMonth(movement) !== month) continue;
    total += movement.amount;
  }
  return total;
}

export function computeReserve(input: ReserveInput): ReserveResult {
  if (input.currency !== input.baseCurrency) return { amount: 0n, provisional: false };
  const { config } = input;
  if (config.mode === "fixed") return { amount: config.amount, provisional: false };

  const previousStart = previousMonthStart(input.today);
  const hasCompleteMonth = input.userSince <= previousStart;
  const referenceMonth = hasCompleteMonth ? monthKey(previousStart) : monthKey(input.today);
  const base = ordinaryIncome(input.ledger, input.currency, referenceMonth, input.today);
  const amount = maxMinor(config.floor, applyBasisPoints(base, config.basisPoints));
  return { amount, provisional: !hasCompleteMonth, base, referenceMonth };
}
