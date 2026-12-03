import { test } from "node:test";
import assert from "node:assert/strict";
import { realBalance, usableBalance } from "../src/balance.ts";
import {
  lastReconciliationDate,
  needsInclusionQuestion,
  reconcileAccount,
  reverseReconciliation,
} from "../src/reconciliation.ts";
import type { Account, BalanceAdjustment, LedgerData, Movement, Transfer } from "../src/types.ts";

const corriente: Account = {
  id: "corriente",
  currency: "PEN",
  openingBalance: 200_000n,
  openingDate: "2026-12-01",
  includeInAvailable: true,
  status: "active",
};
const ahorros: Account = { ...corriente, id: "ahorros", openingBalance: 500_000n, includeInAvailable: false };
const dolares: Account = { ...corriente, id: "dolares", currency: "USD", openingBalance: 40_000n };

function withoutDoneDate(movement: Movement): Movement {
  const { doneDate: _omitted, ...rest } = movement;
  return rest;
}

function expense(id: string, amount: bigint, doneDate: string, extra: Partial<Movement> = {}): Movement {
  return {
    id,
    direction: "expense",
    status: "done",
    amount,
    currency: "PEN",
    source: "account",
    accountId: "corriente",
    dueDate: doneDate,
    doneDate,
    affectsBalance: true,
    ...extra,
  };
}

const empty: Omit<LedgerData, "accounts"> = { movements: [], transfers: [], adjustments: [] };

test("R1: movimientos realizados, pendientes, cancelados y anteriores al saldo inicial", () => {
  const data = {
    ...empty,
    movements: [
      expense("alquiler", 120_000n, "2026-12-05"),
      expense("antes", 9_999n, "2026-11-30"), // ya incluido en el saldo inicial
      withoutDoneDate(expense("pendiente", 12_000n, "2026-12-10", { status: "pending" })),
      expense("cancelado", 5_000n, "2026-12-06", { status: "cancelled" }),
      { ...expense("sueldo", 350_000n, "2026-12-15"), direction: "income" as const },
    ],
  };
  assert.equal(realBalance(corriente, data, "2026-11-30"), null);
  assert.equal(realBalance(corriente, data, "2026-12-04"), 200_000n);
  assert.equal(realBalance(corriente, data, "2026-12-05"), 80_000n);
  assert.equal(realBalance(corriente, data, "2026-12-15"), 430_000n);
});

test("R1: un realizado sin fecha real es un error de datos", () => {
  const broken = withoutDoneDate(expense("x", 100n, "2026-12-05"));
  assert.throws(() => realBalance(corriente, { ...empty, movements: [broken] }, "2026-12-31"), RangeError);
});

test("R1 y R10: transferencias internas, pago de tarjeta, disposición y préstamo", () => {
  const transfers: Transfer[] = [
    { id: "t1", kind: "internal", status: "done", fromAccountId: "corriente", toAccountId: "ahorros", amountFrom: 50_000n, amountTo: 50_000n, dueDate: "2026-12-02", doneDate: "2026-12-02" },
    { id: "t2", kind: "card_payment", status: "done", fromAccountId: "corriente", toCardId: "visa", amountFrom: 45_000n, amountTo: 45_000n, dueDate: "2026-12-05", doneDate: "2026-12-05" },
    { id: "t3", kind: "card_cash_advance", status: "done", fromCardId: "visa", toAccountId: "corriente", amountFrom: 100_000n, amountTo: 100_000n, dueDate: "2026-12-06", doneDate: "2026-12-06" },
    { id: "t4", kind: "loan_disbursement", status: "done", fromLiabilityId: "prestamo", toAccountId: "corriente", amountFrom: 500_000n, amountTo: 500_000n, dueDate: "2026-12-07", doneDate: "2026-12-07" },
    { id: "t5", kind: "loan_principal", status: "pending", fromAccountId: "corriente", toLiabilityId: "prestamo", amountFrom: 42_000n, amountTo: 42_000n, dueDate: "2027-01-03" },
  ];
  const data = { ...empty, transfers };
  assert.equal(realBalance(corriente, data, "2026-12-31"), 200_000n - 50_000n - 45_000n + 100_000n + 500_000n);
  assert.equal(realBalance(ahorros, data, "2026-12-31"), 550_000n);
  const ledger: LedgerData = { ...data, accounts: [corriente, ahorros, dolares] };
  // U solo suma cuentas utilizables de la moneda pedida.
  assert.equal(usableBalance(ledger, "PEN", "2026-12-31"), 705_000n);
  assert.equal(usableBalance(ledger, "USD", "2026-12-31"), 40_000n);
});

test("T7: conciliación — FINCAL 1,480.00, banco 1,452.30", () => {
  const account: Account = { ...corriente, openingBalance: 148_000n };
  const adjustment = reconcileAccount({ id: "c1", account, data: empty, date: "2026-12-31", statedBalance: 145_230n });
  assert.equal(adjustment.previous, 148_000n);
  assert.equal(adjustment.next, 145_230n);
  assert.equal(adjustment.delta, -2_770n);
  const data = { ...empty, adjustments: [adjustment] };
  assert.equal(realBalance(account, data, "2026-12-30"), 148_000n);
  assert.equal(realBalance(account, data, "2026-12-31"), 145_230n);
});

test("T8: un movimiento 'ya reflejado' en la conciliación no vuelve a mover el saldo", () => {
  const account: Account = { ...corriente, openingBalance: 148_000n };
  const adjustment = reconcileAccount({ id: "c1", account, data: empty, date: "2026-12-31", statedBalance: 145_230n });
  const commission = expense("comision", 2_770n, "2026-12-20");
  assert.equal(needsInclusionQuestion(commission, [adjustment]), true);
  const included = { ...commission, affectsBalance: false, includedIn: "reconciliation" as const };
  assert.equal(realBalance(account, { ...empty, movements: [included], adjustments: [adjustment] }, "2026-12-31"), 145_230n);
  // Si el usuario responde "no", el saldo cambia y habrá que conciliar de nuevo.
  assert.equal(realBalance(account, { ...empty, movements: [commission], adjustments: [adjustment] }, "2026-12-31"), 142_460n);
  // Un movimiento posterior a la conciliación no genera la pregunta.
  assert.equal(needsInclusionQuestion(expense("luego", 100n, "2027-01-02"), [adjustment]), false);
});

test("T10: revertir una conciliación conserva ambas filas en el historial", () => {
  const account: Account = { ...corriente, openingBalance: 148_000n };
  const original = reconcileAccount({ id: "c1", account, data: empty, date: "2026-12-31", statedBalance: 145_230n });
  const reversal = reverseReconciliation(original, "c2", "2027-01-02", 145_230n);
  assert.equal(reversal.delta, 2_770n);
  const adjustments: BalanceAdjustment[] = [original, reversal];
  assert.equal(realBalance(account, { ...empty, adjustments }, "2027-01-02"), 148_000n);
  assert.equal(adjustments.length, 2);
  assert.equal(lastReconciliationDate("corriente", adjustments), "2027-01-02");
});

test("una conciliación incoherente (delta ≠ nuevo − anterior) se rechaza", () => {
  const bad: BalanceAdjustment = { id: "x", targetKind: "account", targetId: "corriente", date: "2026-12-10", previous: 0n, next: 10n, delta: 5n };
  assert.throws(() => realBalance(corriente, { ...empty, adjustments: [bad] }, "2026-12-31"), RangeError);
});

test("no se mezclan monedas: un movimiento en USD en una cuenta en soles es un error", () => {
  const wrong = expense("usd", 100n, "2026-12-05", { currency: "USD" });
  assert.throws(() => realBalance(corriente, { ...empty, movements: [wrong] }, "2026-12-31"), RangeError);
});
