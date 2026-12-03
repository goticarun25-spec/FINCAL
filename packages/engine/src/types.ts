/**
 * Tipos del dominio que usa el motor. Corresponden al modelo de datos de la
 * especificación (sección 5), con los cambios de la versión 2.4.
 */
import type { CurrencyCode } from "./currency.ts";
import type { CivilDate } from "./dates.ts";
import type { Minor } from "./money.ts";

export type Direction = "income" | "expense";

/** D1: realizado = recibido o pagado; pendiente = confirmado; previsto = estimado. */
export type MovementStatus = "planned" | "pending" | "done" | "cancelled";

export type IncomeClass = "ordinary" | "extraordinary";

/** Por qué un movimiento no vuelve a mover el saldo (H3, A2). */
export type IncludedIn = "opening" | "adjustment" | "reconciliation";

export interface Account {
  readonly id: string;
  readonly currency: CurrencyCode;
  readonly openingBalance: Minor;
  readonly openingDate: CivilDate;
  /** "Cuenta para el disponible". */
  readonly includeInAvailable: boolean;
  readonly status: "active" | "archived";
}

export interface Movement {
  readonly id: string;
  readonly direction: Direction;
  readonly status: MovementStatus;
  /** Siempre positivo; la dirección indica el signo. */
  readonly amount: Minor;
  readonly currency: CurrencyCode;
  readonly source: "account" | "card";
  readonly accountId?: string;
  readonly cardId?: string;
  readonly dueDate: CivilDate;
  /** Fecha real en que se recibió o pagó. Obligatoria si status = "done". */
  readonly doneDate?: CivilDate;
  /** Falso solo si el usuario confirmó que ya estaba incluido (R1, R7, R17). */
  readonly affectsBalance: boolean;
  readonly includedIn?: IncludedIn;
  readonly incomeClass?: IncomeClass;
  readonly recurringRuleId?: string;
  readonly occurrenceDate?: CivilDate;
}

export type TransferKind =
  | "internal"
  | "card_payment"
  | "card_cash_advance"
  | "loan_disbursement"
  | "loan_principal";

export interface Transfer {
  readonly id: string;
  readonly kind: TransferKind;
  readonly status: MovementStatus;
  readonly fromAccountId?: string;
  readonly toAccountId?: string;
  readonly fromCardId?: string;
  readonly toCardId?: string;
  readonly fromLiabilityId?: string;
  readonly toLiabilityId?: string;
  readonly amountFrom: Minor;
  readonly amountTo: Minor;
  readonly dueDate: CivilDate;
  readonly doneDate?: CivilDate;
}

/** Ajuste de deuda (P9) o conciliación (A2). Solo se insertan; nunca se editan. */
export interface BalanceAdjustment {
  readonly id: string;
  readonly targetKind: "account" | "card" | "liability";
  readonly targetId: string;
  readonly date: CivilDate;
  readonly previous: Minor;
  readonly next: Minor;
  readonly delta: Minor;
  readonly reason?: string;
  readonly compensatesMovementId?: string;
}

/** Datos que el motor necesita para calcular saldos de cuentas. */
export interface LedgerData {
  readonly accounts: readonly Account[];
  readonly movements: readonly Movement[];
  readonly transfers: readonly Transfer[];
  readonly adjustments: readonly BalanceAdjustment[];
}
