import { test } from "node:test";
import assert from "node:assert/strict";
import { analysisTotals } from "../src/analysis.ts";
import { realBalance } from "../src/balance.ts";
import { loanCapital, loanSummary, needsLoanReconciliation, reconcileLoan, undividedPaidSince, type Liability } from "../src/loans.ts";
import { computeReserve } from "../src/reserve.ts";
import type { LedgerData, Movement, Transfer } from "../src/types.ts";
import { account, ledger } from "./fixtures.ts";

const loan: Liability = {
  id: "prestamo",
  name: "Préstamo del carro",
  currency: "PEN",
  principal: 500_000n,
  receivedDate: "2026-12-03",
  accountId: "corriente",
  status: "active",
};

const disbursement: Transfer = {
  id: "desembolso",
  kind: "loan_disbursement",
  status: "done",
  fromLiabilityId: "prestamo",
  toAccountId: "corriente",
  amountFrom: 500_000n,
  amountTo: 500_000n,
  dueDate: "2026-12-03",
  doneDate: "2026-12-03",
};

function principalPayment(id: string, amount: bigint, date: string, undivided = false): Transfer {
  return {
    id,
    kind: "loan_principal",
    status: "done",
    fromAccountId: "corriente",
    toLiabilityId: "prestamo",
    amountFrom: amount,
    amountTo: amount,
    dueDate: date,
    doneDate: date,
    ...(undivided ? { undivided: true } : {}),
  };
}

function futurePrincipal(id: string, amount: bigint, date: string): Transfer {
  const { doneDate: _omitted, ...rest } = principalPayment(id, amount, date);
  return { ...rest, status: "pending" };
}

function loanCharge(id: string, amount: bigint, date: string, chargeKind: "interest" | "fee"): Movement {
  return {
    id,
    direction: "expense",
    status: "done",
    amount,
    currency: "PEN",
    source: "account",
    accountId: "corriente",
    liabilityId: "prestamo",
    chargeKind,
    dueDate: date,
    doneDate: date,
    affectsBalance: true,
  };
}

function data(parts: Partial<LedgerData>): LedgerData {
  return { ...ledger({ accounts: [account("corriente", 0n)] }), transfers: [disbursement], ...parts };
}

test("T13: préstamo de 5,000 — sube la cuenta y la deuda, no es ingreso ni cambia la reserva", () => {
  const d = data({});
  assert.equal(realBalance(d.accounts[0]!, d, "2026-12-03"), 500_000n);
  assert.equal(loanCapital(loan, d, "2026-12-03"), 500_000n);
  assert.equal(loanCapital(loan, d, "2026-12-02"), 0n);
  assert.equal(analysisTotals({ ledger: d, plans: [], currency: "PEN", from: "2026-12-01", to: "2026-12-31" }).income, 0n);
  const reserve = computeReserve({ config: { mode: "percent", basisPoints: 1_000n, floor: 0n }, ledger: d, currency: "PEN", baseCurrency: "PEN", today: "2027-01-05", userSince: "2026-01-01" });
  assert.equal(reserve.amount, 0n); // I9
});

test("T14: cuota de 470 = 420 de capital + 45 de interés + 5 de comisión", () => {
  const d = data({
    transfers: [disbursement, principalPayment("capital-1", 42_000n, "2027-01-03")],
    movements: [loanCharge("interes-1", 4_500n, "2027-01-03", "interest"), loanCharge("comision-1", 500n, "2027-01-03", "fee")],
  });
  assert.equal(realBalance(d.accounts[0]!, d, "2027-01-03"), 500_000n - 47_000n);
  assert.equal(loanCapital(loan, d, "2027-01-03"), 458_000n);
  const totals = analysisTotals({ ledger: d, plans: [], currency: "PEN", from: "2027-01-01", to: "2027-01-31" });
  assert.equal(totals.expenses, 5_000n);
  assert.equal(totals.interestAndFees, 5_000n);
  const summary = loanSummary(loan, d, "2027-01-31");
  assert.equal(summary.interestPaid, 4_500n);
  assert.equal(summary.feesPaid, 500n);
});

test("T15: dos cuotas de 470 sin desglose; el banco indica capital 4,170 → 110 de intereses", () => {
  const d = data({
    transfers: [disbursement, principalPayment("c1", 47_000n, "2027-01-03", true), principalPayment("c2", 47_000n, "2027-02-03", true)],
  });
  assert.equal(loanCapital(loan, d, "2027-02-10"), 406_000n); // provisional
  assert.equal(undividedPaidSince(loan, d, "2027-02-10"), 94_000n);
  const result = reconcileLoan({ liability: loan, data: d, date: "2027-02-10", bankCapital: 417_000n, interestMovementId: "int", adjustmentId: "conc" });
  assert.equal(result.interestMovement?.amount, 11_000n);
  assert.equal(result.capitalAdjustment.delta, 0n);
  const after = { ...d, movements: [result.interestMovement!], adjustments: [result.capitalAdjustment] };
  assert.equal(loanCapital(loan, after, "2027-02-10"), 417_000n);
  // El gasto de intereses aparece en Análisis; la cuenta no se mueve otra vez.
  assert.equal(analysisTotals({ ledger: after, plans: [], currency: "PEN", from: "2027-02-01", to: "2027-02-28" }).expenses, 11_000n);
  assert.equal(realBalance(after.accounts[0]!, after, "2027-02-10"), 500_000n - 94_000n);
  // Después de conciliar, ya no hay cuotas sin desglose pendientes.
  assert.equal(undividedPaidSince(loan, after, "2027-02-10"), 0n);
});

test("R16: si el banco indica menos capital que el calculado, es un ajuste de capital, no un gasto", () => {
  const d = data({ transfers: [disbursement, principalPayment("c1", 47_000n, "2027-01-03", true)] });
  const result = reconcileLoan({ liability: loan, data: d, date: "2027-01-10", bankCapital: 440_000n, interestMovementId: "int", adjustmentId: "conc" });
  assert.equal(result.interestMovement, undefined);
  assert.equal(result.capitalAdjustment.delta, -13_000n);
});

test("N3: recordatorio de conciliar el préstamo", () => {
  const d = data({ transfers: [disbursement, principalPayment("c1", 47_000n, "2027-01-03", true)] });
  assert.equal(needsLoanReconciliation(loan, d, "2027-02-01"), false);
  assert.equal(needsLoanReconciliation(loan, d, "2027-03-04"), true); // 90 días desde que se recibió
  const exhausted = data({
    transfers: [disbursement, principalPayment("todo", 500_000n, "2027-01-03", true), futurePrincipal("futura", 47_000n, "2027-02-03")],
  });
  assert.equal(needsLoanReconciliation(loan, exhausted, "2027-01-10"), true); // capital en 0 y quedan cuotas
});
