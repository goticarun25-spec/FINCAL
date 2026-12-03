/**
 * I4 · Conservación del patrimonio líquido: la prueba central contra el doble conteo.
 *
 * N = cuentas + saldos a favor − deudas de tarjetas − capital de préstamos.
 * ΔN = ingresos de Análisis − gastos de Análisis + conciliaciones − ajustes de deuda y de capital.
 * Transferencias, pagos de tarjeta, disposiciones, préstamos y pagos de capital no cambian N.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { analysisTotals } from "../src/analysis.ts";
import { realBalance } from "../src/balance.ts";
import { cardBalance, cardSummary, type CreditCard, type InstallmentPlan } from "../src/cards.ts";
import { splitInstallments } from "../src/money.ts";
import { addDays } from "../src/dates.ts";
import { loanCapital, type Liability } from "../src/loans.ts";
import type { Account, BalanceAdjustment, LedgerData, Movement, Transfer } from "../src/types.ts";
import { pick, randomInt, rng, type Random } from "./random.ts";

const START = "2026-12-01";
const END = "2027-06-30";

function day(random: Random): string {
  return addDays(START, randomInt(random, 0, 200));
}

function amount(random: Random, max = 300_000): bigint {
  return BigInt(randomInt(random, 1, max));
}

interface World {
  readonly ledger: LedgerData;
  readonly card: CreditCard;
  readonly loan: Liability;
  readonly plans: InstallmentPlan[];
}

function generate(random: Random): World {
  const accounts: Account[] = [
    { id: "a", currency: "PEN", openingBalance: amount(random, 2_000_000), openingDate: START, includeInAvailable: true, status: "active" },
    { id: "b", currency: "PEN", openingBalance: amount(random, 2_000_000), openingDate: START, includeInAvailable: false, status: "active" },
  ];
  const card: CreditCard = { id: "visa", name: "Visa", currency: "PEN", openingDebt: amount(random, 500_000), openingDate: START, dueDay: 5, closingDay: 20, status: "active" };
  const loanDate = day(random);
  const loan: Liability = { id: "p", name: "Préstamo", currency: "PEN", principal: amount(random, 1_000_000), receivedDate: loanDate, accountId: "a", status: "active" };

  const movements: Movement[] = [];
  const plans: InstallmentPlan[] = [];
  const transfers: Transfer[] = [
    { id: "desembolso", kind: "loan_disbursement", status: "done", fromLiabilityId: "p", toAccountId: "a", amountFrom: loan.principal, amountTo: loan.principal, dueDate: loanDate, doneDate: loanDate },
  ];
  const adjustments: BalanceAdjustment[] = [];
  const base = (id: string, date: string): Pick<Movement, "id" | "status" | "currency" | "dueDate" | "doneDate" | "affectsBalance"> => ({
    id,
    status: "done",
    currency: "PEN",
    dueDate: date,
    doneDate: date,
    affectsBalance: true,
  });

  for (let i = 0; i < randomInt(random, 5, 60); i += 1) {
    const date = day(random);
    const kind = randomInt(random, 0, 7);
    const id = `m${i}`;
    if (kind === 0) movements.push({ ...base(id, date), direction: "income", amount: amount(random), source: "account", accountId: pick(random, ["a", "b"]), incomeClass: pick(random, ["ordinary", "extraordinary"] as const) });
    if (kind === 1) movements.push({ ...base(id, date), direction: "expense", amount: amount(random), source: "account", accountId: pick(random, ["a", "b"]) });
    if (kind === 2) movements.push({ ...base(id, date), direction: "expense", amount: amount(random), source: "card", cardId: "visa", chargeKind: "purchase" });
    if (kind === 3) {
      const price = amount(random);
      movements.push({ ...base(id, date), direction: "expense", amount: price, source: "card", cardId: "visa", chargeKind: "purchase" });
      plans.push({ id: `plan${i}`, cardId: "visa", purchaseMovementId: id, count: randomInt(random, 2, 12), principal: price, total: price + amount(random, 20_000) });
    }
    if (kind === 4) movements.push({ ...base(id, date), direction: "expense", amount: amount(random, 20_000), source: "card", cardId: "visa", chargeKind: pick(random, ["interest", "fee"] as const) });
    if (kind === 5) movements.push({ ...base(id, date), direction: "income", amount: amount(random, 50_000), source: "card", cardId: "visa", chargeKind: "refund" });
    if (kind === 6 && date >= loanDate) movements.push({ ...base(id, date), direction: "expense", amount: amount(random, 10_000), source: "account", accountId: "a", liabilityId: "p", chargeKind: "interest" });
    if (kind === 7 && date >= loanDate) movements.push({ ...base(id, date), direction: "expense", amount: amount(random, 10_000), source: "liability", liabilityId: "p", chargeKind: "interest" });
  }

  for (let i = 0; i < randomInt(random, 0, 30); i += 1) {
    const date = day(random);
    const value = amount(random);
    const done = { status: "done" as const, amountFrom: value, amountTo: value, dueDate: date, doneDate: date };
    const kind = randomInt(random, 0, 3);
    if (kind === 0) transfers.push({ id: `t${i}`, kind: "internal", fromAccountId: "a", toAccountId: "b", ...done });
    if (kind === 1) transfers.push({ id: `t${i}`, kind: "card_payment", fromAccountId: "a", toCardId: "visa", ...done });
    if (kind === 2) transfers.push({ id: `t${i}`, kind: "card_cash_advance", fromCardId: "visa", toAccountId: "a", ...done });
    if (kind === 3 && date >= loanDate) transfers.push({ id: `t${i}`, kind: "loan_principal", fromAccountId: "a", toLiabilityId: "p", undivided: random() > 0.5, ...done });
  }

  for (let i = 0; i < randomInt(random, 0, 8); i += 1) {
    const previous = amount(random, 900_000);
    const next = amount(random, 900_000);
    const target = pick(random, [
      { targetKind: "account" as const, targetId: "a" },
      { targetKind: "account" as const, targetId: "b" },
      { targetKind: "card" as const, targetId: "visa" },
      { targetKind: "liability" as const, targetId: "p" },
    ]);
    const date = target.targetKind === "liability" ? addDays(loanDate, randomInt(random, 0, 60)) : day(random);
    adjustments.push({ id: `aj${i}`, ...target, date, previous, next, delta: next - previous });
  }

  return { ledger: { accounts, movements, transfers, adjustments }, card, loan, plans };
}

function netPosition(world: World, asOf: string): bigint {
  const { ledger, card, loan, plans } = world;
  const cash = ledger.accounts.reduce((sum, account) => sum + (realBalance(account, ledger, asOf) ?? 0n), 0n);
  const cardB = cardBalance(card, { ...ledger, plans }, asOf) ?? 0n;
  return cash - cardB - loanCapital(loan, ledger, asOf);
}

test("I4: ΔN = ingresos − gastos + conciliaciones − ajustes, en 2,000 mundos aleatorios", () => {
  const random = rng(4);
  for (let i = 0; i < 2_000; i += 1) {
    const world = generate(random);
    const opening = world.ledger.accounts.reduce((sum, a) => sum + a.openingBalance, 0n) - world.card.openingDebt;
    const totals = analysisTotals({ ledger: world.ledger, plans: world.plans, cards: [world.card], currency: "PEN", from: START, to: END });
    const liabilityAdjustments = world.ledger.adjustments
      .filter((a) => a.targetKind === "liability" && a.date <= END)
      .reduce((sum, a) => sum + a.delta, 0n);
    const expected =
      opening + totals.income - totals.expenses + totals.reconciliationDifferences - totals.cardAdjustments - liabilityAdjustments;
    assert.equal(netPosition(world, END), expected, `mundo ${i}`);
  }
});

test("I4: un pago de tarjeta, una disposición o un pago de capital no cambian N", () => {
  const random = rng(8);
  for (let i = 0; i < 500; i += 1) {
    const world = generate(random);
    const before = netPosition(world, END);
    const value = amount(random);
    const date = addDays(world.loan.receivedDate, 1);
    for (const extra of [
      { id: "x1", kind: "card_payment" as const, fromAccountId: "a", toCardId: "visa" },
      { id: "x2", kind: "card_cash_advance" as const, fromCardId: "visa", toAccountId: "a" },
      { id: "x3", kind: "loan_principal" as const, fromAccountId: "a", toLiabilityId: "p" },
      { id: "x4", kind: "internal" as const, fromAccountId: "b", toAccountId: "a" },
    ]) {
      const transfer: Transfer = { ...extra, status: "done", amountFrom: value, amountTo: value, dueDate: date, doneDate: date };
      const changed: World = { ...world, ledger: { ...world.ledger, transfers: [...world.ledger.transfers, transfer] } };
      assert.equal(netPosition(changed, END), before, `mundo ${i}, ${extra.kind}`);
    }
  }
});

test("T6: I2, I3, I4, I5 e I6 en 10,000 mundos aleatorios", () => {
  const random = rng(606);
  for (let i = 0; i < 10_000; i += 1) {
    const world = generate(random);
    const { ledger, card, loan, plans } = world;
    const cardData = { ...ledger, plans };

    // I2: deuda − saldo a favor = B, y nunca ambos mayores que cero.
    const b = cardBalance(card, cardData, END) ?? 0n;
    const summary = cardSummary(card, cardData, END);
    assert.equal(summary.debt - summary.creditInFavor, b, `mundo ${i}: I2`);
    assert.ok(!(summary.debt > 0n && summary.creditInFavor > 0n), `mundo ${i}: I2 ambos`);

    // I3: K = K₀ − capital pagado + intereses reclasificados ± ajustes de capital (suma independiente).
    let k = END >= loan.receivedDate ? loan.principal : 0n;
    if (END >= loan.receivedDate) {
      for (const t of ledger.transfers) if (t.kind === "loan_principal" && t.status === "done" && t.doneDate && t.doneDate <= END) k -= t.amountTo;
      for (const m of ledger.movements) {
        if (m.source === "liability" && m.status === "done" && m.doneDate && m.doneDate <= END) k += m.direction === "expense" ? m.amount : -m.amount;
      }
      for (const a of ledger.adjustments) if (a.targetKind === "liability" && a.date <= END) k += a.delta;
    }
    assert.equal(loanCapital(loan, ledger, END), k, `mundo ${i}: I3`);

    // I4: conservación del patrimonio líquido.
    const opening = ledger.accounts.reduce((sum, a) => sum + a.openingBalance, 0n) - card.openingDebt;
    const totals = analysisTotals({ ledger, plans, cards: [card], currency: "PEN", from: START, to: END });
    const liabilityAdjustments = ledger.adjustments.filter((a) => a.targetKind === "liability" && a.date <= END).reduce((s, a) => s + a.delta, 0n);
    assert.equal(
      netPosition(world, END),
      opening + totals.income - totals.expenses + totals.reconciliationDifferences - totals.cardAdjustments - liabilityAdjustments,
      `mundo ${i}: I4`,
    );

    // I5: Análisis no cambia sin transferencias ni ajustes.
    const bare = analysisTotals({ ledger: { ...ledger, transfers: [], adjustments: [] }, plans, cards: [card], currency: "PEN", from: START, to: END });
    assert.equal(bare.income, totals.income, `mundo ${i}: I5 ingresos`);
    assert.equal(bare.expenses, totals.expenses, `mundo ${i}: I5 gastos`);

    // I6: las n cuotas suman T y difieren a lo más en una unidad.
    for (const plan of plans) {
      const parts = splitInstallments(plan.total, plan.count);
      assert.equal(parts.reduce((s, p) => s + p, 0n), plan.total, `mundo ${i}: I6 suma`);
      const max = parts.reduce((m, p) => (p > m ? p : m), 0n);
      const min = parts.reduce((m, p) => (p < m ? p : m), max);
      assert.ok(max - min <= 1n, `mundo ${i}: I6 diferencia`);
    }
  }
});
