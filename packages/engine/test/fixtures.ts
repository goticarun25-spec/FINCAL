/** Constructores de datos para las pruebas, con importes en céntimos. */
import type { Account, BalanceAdjustment, LedgerData, Movement, Transfer } from "../src/types.ts";

export function account(id: string, openingBalance: bigint, options: Partial<Account> = {}): Account {
  return {
    id,
    currency: "PEN",
    openingBalance,
    openingDate: "2026-11-01",
    includeInAvailable: true,
    status: "active",
    ...options,
  };
}

export function pendingExpense(id: string, amount: bigint, dueDate: string, options: Partial<Movement> = {}): Movement {
  return {
    id,
    direction: "expense",
    status: "pending",
    amount,
    currency: "PEN",
    source: "account",
    accountId: "corriente",
    dueDate,
    affectsBalance: true,
    ...options,
  };
}

export function pendingIncome(id: string, amount: bigint, dueDate: string, options: Partial<Movement> = {}): Movement {
  return { ...pendingExpense(id, amount, dueDate), direction: "income", incomeClass: "ordinary", ...options };
}

/** Marca un movimiento como realizado en una fecha real. */
export function done(movement: Movement, doneDate: string, amount: bigint = movement.amount): Movement {
  return { ...movement, status: "done", doneDate, amount };
}

export function cardPayment(id: string, amount: bigint, dueDate: string, options: Partial<Transfer> = {}): Transfer {
  return {
    id,
    kind: "card_payment",
    status: "pending",
    fromAccountId: "corriente",
    toCardId: "visa",
    amountFrom: amount,
    amountTo: amount,
    dueDate,
    ...options,
  };
}

export function doneTransfer(transfer: Transfer, doneDate: string): Transfer {
  return { ...transfer, status: "done", doneDate };
}

export function ledger(parts: Partial<LedgerData> & { accounts: Account[] }): LedgerData {
  return {
    accounts: parts.accounts,
    movements: parts.movements ?? [],
    transfers: parts.transfers ?? [],
    adjustments: parts.adjustments ?? ([] as BalanceAdjustment[]),
  };
}

/** Sueldo mensual recurrente (ingreso principal "sueldo"), confirmado. */
export function salary(dueDate: string, amount = 350_000n): Movement {
  return pendingIncome(`sueldo-${dueDate}`, amount, dueDate, { recurringRuleId: "sueldo", occurrenceDate: dueDate });
}
