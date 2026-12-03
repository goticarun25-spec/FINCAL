import { test } from "node:test";
import assert from "node:assert/strict";
import { analysisTotals } from "../src/analysis.ts";
import { computeAvailable } from "../src/available.ts";
import { realBalance } from "../src/balance.ts";
import {
  cardBalance,
  cardDebtAdjustment,
  cardSchedule,
  cardSummary,
  isAcceptableCardName,
  needsCardInclusionQuestion,
  type CardData,
  type CreditCard,
  type InstallmentPlan,
} from "../src/cards.ts";
import type { LedgerData, Movement, Transfer } from "../src/types.ts";
import { account, cardPayment, doneTransfer, ledger, pendingExpense, salary } from "./fixtures.ts";

const visa: CreditCard = {
  id: "visa",
  name: "Visa",
  currency: "PEN",
  openingDebt: 45_000n,
  openingDate: "2026-12-03",
  creditLimit: 500_000n,
  closingDay: 20,
  dueDay: 5,
  status: "active",
};

function purchase(id: string, amount: bigint, date: string, extra: Partial<Movement> = {}): Movement {
  return {
    id,
    direction: "expense",
    status: "done",
    amount,
    currency: "PEN",
    source: "card",
    cardId: "visa",
    chargeKind: "purchase",
    dueDate: date,
    doneDate: date,
    affectsBalance: true,
    ...extra,
  };
}

function cardData(parts: Partial<CardData> = {}): CardData {
  return { movements: [], transfers: [], adjustments: [], plans: [], ...parts };
}

const threeInstallments: InstallmentPlan = {
  id: "plan-900",
  cardId: "visa",
  purchaseMovementId: "compra-900",
  count: 3,
  principal: 90_000n,
  total: 90_000n,
};

test("D10: el nombre no puede contener un número de tarjeta", () => {
  assert.equal(isAcceptableCardName("Visa del trabajo"), true);
  assert.equal(isAcceptableCardName("Visa 2026"), true);
  assert.equal(isAcceptableCardName("Visa 4111 1111 1111 1111"), false);
  assert.equal(isAcceptableCardName("4111-1111-1111"), false);
  assert.equal(isAcceptableCardName(""), false);
  assert.equal(isAcceptableCardName("x".repeat(41)), false);
});

test("ejemplo de la sección 6: deuda 1,350, crédito disponible 3,650 y pagos del 5 dic al 5 mar", () => {
  const data = cardData({ movements: [purchase("compra-900", 90_000n, "2026-12-03")], plans: [threeInstallments] });
  const summary = cardSummary(visa, data, "2026-12-03");
  assert.equal(summary.debt, 135_000n);
  assert.equal(summary.creditAvailable, 365_000n);
  const schedule = cardSchedule(visa, data, "2026-12-03");
  assert.deepEqual(
    schedule.projectedPayments.map((p) => [p.dueDate, p.amount]),
    [
      ["2026-12-05", 45_000n],
      ["2027-01-05", 30_000n],
      ["2027-02-05", 30_000n],
      ["2027-03-05", 30_000n],
    ],
  );
});

test("integración: el disponible calculado con la tarjeta da D = 0 y F = 120, como la especificación", () => {
  const data = cardData({ movements: [purchase("compra-900", 90_000n, "2026-12-03")], plans: [threeInstallments] });
  const schedule = cardSchedule(visa, data, "2026-12-03");
  const accounts: LedgerData = ledger({
    accounts: [account("corriente", 200_000n, { openingDate: "2026-12-01" })],
    movements: [
      pendingExpense("alquiler", 120_000n, "2026-12-05"),
      pendingExpense("internet", 12_000n, "2026-12-10"),
      salary("2026-12-15"),
      salary("2027-01-15"),
    ],
  });
  const result = computeAvailable({
    ledger: accounts,
    currency: "PEN",
    today: "2026-12-03",
    reserve: 35_000n,
    primaryIncomeRuleIds: ["sueldo"],
    externalObligations: schedule.projectedPayments,
  });
  assert.equal(result.committed, 177_000n);
  assert.equal(result.available, 0n);
  assert.equal(result.shortfall, 12_000n);
});

test("T1: compra de 900 y pago de 900 — gasto una sola vez, deuda 0, cuenta −900", () => {
  const card: CreditCard = { ...visa, openingDebt: 0n };
  const payment: Transfer = doneTransfer(cardPayment("pago", 90_000n, "2027-01-05"), "2027-01-05");
  const data = cardData({ movements: [purchase("compra", 90_000n, "2026-12-10")], transfers: [payment] });
  assert.equal(cardBalance(card, data, "2027-01-05"), 0n);
  const full: LedgerData = { ...ledger({ accounts: [account("corriente", 200_000n)] }), movements: data.movements, transfers: data.transfers };
  assert.equal(realBalance(full.accounts[0]!, full, "2027-01-05"), 110_000n);
  const totals = analysisTotals({ ledger: full, plans: [], currency: "PEN", from: "2026-12-01", to: "2027-01-31" });
  assert.equal(totals.expenses, 90_000n); // el pago no es gasto
});

test("T2 y T3 (H3): compra ya incluida en la deuda inicial, o no", () => {
  const before = purchase("antes", 90_000n, "2026-12-02");
  assert.equal(needsCardInclusionQuestion(visa, cardData(), before), true);
  const included = { ...before, affectsBalance: false, includedIn: "opening" as const };
  assert.equal(cardBalance(visa, cardData({ movements: [included] }), "2026-12-03"), 45_000n);
  // Fecha anterior a la tarjeta: no puede sumarse a la deuda en ningún caso.
  assert.equal(cardBalance(visa, cardData({ movements: [before] }), "2026-12-03"), 45_000n);
  // Misma fecha que el registro, marcada como no incluida: sí suma.
  const sameDay = purchase("mismo-dia", 90_000n, "2026-12-03");
  assert.equal(cardBalance(visa, cardData({ movements: [sameDay] }), "2026-12-03"), 135_000n);
  // La compra incluida igual cuenta como gasto en Análisis.
  const totals = analysisTotals({ ledger: { ...ledger({ accounts: [] }), movements: [included] }, plans: [], currency: "PEN", from: "2026-12-01", to: "2026-12-31" });
  assert.equal(totals.expenses, 90_000n);
});

test("T5: cuotas con intereses — precio 1,000, total 1,090", () => {
  const plan: InstallmentPlan = { ...threeInstallments, purchaseMovementId: "tv", principal: 100_000n, total: 109_000n };
  const data = cardData({ movements: [purchase("tv", 100_000n, "2026-12-10")], plans: [plan] });
  assert.equal(cardBalance(visa, data, "2026-12-10"), 45_000n + 109_000n);
  const totals = analysisTotals({ ledger: { ...ledger({ accounts: [] }), movements: data.movements }, plans: [plan], currency: "PEN", from: "2026-12-01", to: "2026-12-31" });
  assert.equal(totals.expenses, 109_000n);
  assert.equal(totals.interestAndFees, 9_000n);
  const parts = cardSchedule(visa, data, "2026-12-10").statements.filter((s) => s.dueDate > "2026-12-05").map((s) => s.charged);
  assert.deepEqual(parts, [36_334n, 36_333n, 36_333n]);
});

test("T11: actualizar la deuda de 1,350 a 1,400 crea un ajuste de +50 que no es gasto", () => {
  const data = cardData({ movements: [purchase("compra-900", 90_000n, "2026-12-03")], plans: [threeInstallments] });
  const adjustment = cardDebtAdjustment(visa, data, { id: "aj", date: "2026-12-04", statedDebt: 140_000n, reason: "Intereses del estado" });
  assert.equal(adjustment.previous, 135_000n);
  assert.equal(adjustment.delta, 5_000n);
  const withAdjustment = { ...data, adjustments: [adjustment] };
  assert.equal(cardBalance(visa, withAdjustment, "2026-12-04"), 140_000n);
  const totals = analysisTotals({ ledger: { ...ledger({ accounts: [] }), ...withAdjustment }, plans: data.plans, cards: [visa], currency: "PEN", from: "2026-12-01", to: "2026-12-31" });
  assert.equal(totals.expenses, 90_000n);
  assert.equal(totals.cardAdjustments, 5_000n);
  // T12: "Actualizar deuda" con la misma cifra después registra diferencia 0.
  assert.equal(cardDebtAdjustment(visa, withAdjustment, { id: "aj2", date: "2026-12-05", statedDebt: 140_000n }).delta, 0n);
});

test("T33 (M5): pagar de más deja saldo a favor, que consumen las compras siguientes", () => {
  const card: CreditCard = { ...visa, openingDebt: 30_000n };
  const pay = doneTransfer(cardPayment("pago", 50_000n, "2026-12-04"), "2026-12-04");
  const afterPayment = cardSummary(card, cardData({ transfers: [pay] }), "2026-12-04");
  assert.equal(afterPayment.debt, 0n);
  assert.equal(afterPayment.creditInFavor, 20_000n);
  assert.equal(afterPayment.creditAvailable, 520_000n);
  const afterPurchase = cardSummary(card, cardData({ transfers: [pay], movements: [purchase("c", 15_000n, "2026-12-06")] }), "2026-12-06");
  assert.equal(afterPurchase.debt, 0n);
  assert.equal(afterPurchase.creditInFavor, 5_000n);
});

test("T16 (A5): disposición de 1,000 con comisión de 30", () => {
  const advance: Transfer = { id: "disp", kind: "card_cash_advance", status: "done", fromCardId: "visa", toAccountId: "corriente", amountFrom: 100_000n, amountTo: 100_000n, dueDate: "2026-12-10", doneDate: "2026-12-10" };
  const fee = purchase("comision", 3_000n, "2026-12-10", { chargeKind: "fee" });
  const card: CreditCard = { ...visa, openingDebt: 0n };
  assert.equal(cardBalance(card, cardData({ transfers: [advance], movements: [fee] }), "2026-12-10"), 103_000n);
  const full: LedgerData = { ...ledger({ accounts: [account("corriente", 0n)] }), transfers: [advance], movements: [fee] };
  assert.equal(realBalance(full.accounts[0]!, full, "2026-12-10"), 100_000n);
  const totals = analysisTotals({ ledger: full, plans: [], currency: "PEN", from: "2026-12-01", to: "2026-12-31" });
  assert.equal(totals.income, 0n);
  assert.equal(totals.expenses, 3_000n);
});

test("T20: tarjeta solo con día de pago — la cuota k vence en el k-ésimo día de pago posterior", () => {
  const card: CreditCard = { id: "visa", name: "Visa", currency: "PEN", openingDebt: 0n, openingDate: "2026-12-01", dueDay: 5, status: "active" };
  const data = cardData({ movements: [purchase("compra-900", 90_000n, "2026-12-03")], plans: [threeInstallments] });
  assert.deepEqual(
    cardSchedule(card, data, "2026-12-03").projectedPayments.map((p) => [p.dueDate, p.amount]),
    [["2026-12-05", 30_000n], ["2027-01-05", 30_000n], ["2027-02-05", 30_000n]],
  );
});

test("P8: sin día de pago, la deuda se reserva sin fecha y descuenta los pagos programados", () => {
  const card: CreditCard = { id: "visa", name: "Visa", currency: "PEN", openingDebt: 60_000n, openingDate: "2026-12-01", status: "active" };
  const schedule = cardSchedule(card, cardData(), "2026-12-03");
  assert.equal(schedule.mode, "undated");
  assert.equal(schedule.undatedDebt, 60_000n);
  assert.deepEqual(schedule.projectedPayments, []);
  const programmed = cardSchedule(card, cardData({ transfers: [cardPayment("prog", 20_000n, "2026-12-20")] }), "2026-12-03");
  assert.equal(programmed.undatedDebt, 40_000n);
  // Al agregar el día de pago, la deuda pasa a un pago fechado y deja de estar "sin fecha".
  const dated = cardSchedule({ ...card, dueDay: 5 }, cardData(), "2026-12-03");
  assert.equal(dated.undatedDebt, 0n);
  assert.deepEqual(dated.projectedPayments.map((p) => [p.dueDate, p.amount]), [["2026-12-05", 60_000n]]);
});

test("P4: política de monto fijo — el resto pasa al siguiente vencimiento con aviso", () => {
  const card: CreditCard = { ...visa, paymentPolicy: "fixed", paymentFixed: 20_000n };
  const data = cardData({ movements: [purchase("compra-900", 90_000n, "2026-12-03")], plans: [threeInstallments] });
  const schedule = cardSchedule(card, data, "2026-12-03", 120);
  assert.equal(schedule.carriesBalance, true);
  assert.deepEqual(schedule.projectedPayments.map((p) => p.amount), [20_000n, 20_000n, 20_000n, 20_000n]);
});

test("R9: un pago programado reemplaza al previsto de ese vencimiento", () => {
  const data = cardData({ transfers: [cardPayment("prog", 45_000n, "2026-12-04")] });
  const schedule = cardSchedule(visa, data, "2026-12-03");
  assert.deepEqual(schedule.projectedPayments, []);
});

test("R2: un estado vencido e impago sigue como pago previsto, y la proyección lo trata como de hoy", () => {
  const schedule = cardSchedule(visa, cardData(), "2026-12-10");
  assert.equal(schedule.statements[0]?.status, "overdue");
  assert.deepEqual(schedule.projectedPayments.map((p) => [p.dueDate, p.amount]), [["2026-12-05", 45_000n]]);
});

test("P6: tarjeta en dólares sin cuentas en dólares — faltante en USD, sin conversión", () => {
  const usdCard: CreditCard = { ...visa, currency: "USD", openingDebt: 20_000n };
  const schedule = cardSchedule(usdCard, cardData(), "2026-12-03");
  const result = computeAvailable({
    ledger: ledger({ accounts: [account("corriente", 900_000n)] }),
    currency: "USD",
    today: "2026-12-03",
    reserve: 0n,
    primaryIncomeRuleIds: [],
    externalObligations: schedule.projectedPayments,
  });
  assert.equal(result.usable, 0n);
  assert.equal(result.shortfall, 20_000n);
});

test("R9: si la cuenta de pago habitual no es utilizable, el pago no reduce el disponible", () => {
  const card: CreditCard = { ...visa, paymentAccountId: "ahorros" };
  const schedule = cardSchedule(card, cardData(), "2026-12-03");
  const result = computeAvailable({
    ledger: ledger({ accounts: [account("corriente", 100_000n), account("ahorros", 100_000n, { includeInAvailable: false })] }),
    currency: "PEN",
    today: "2026-12-03",
    reserve: 0n,
    primaryIncomeRuleIds: [],
    externalObligations: schedule.projectedPayments,
  });
  assert.equal(result.committed, 0n);
});
