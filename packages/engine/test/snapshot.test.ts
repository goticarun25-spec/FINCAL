/** Snapshot central: coherencia entre Inicio, Calendario y Análisis (I11, T17, T22, T29–T31, T35, T36, T40). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { analysisScope, monthlySeries, scopedLedger } from "../src/analysis.ts";
import type { CreditCard, InstallmentPlan } from "../src/cards.ts";
import { addDays, endOfMonth } from "../src/dates.ts";
import type { Liability } from "../src/loans.ts";
import { computeSnapshot, type CurrencySnapshot, type EngineData, type SnapshotOptions } from "../src/snapshot.ts";
import type { Account, BalanceAdjustment, Movement, Transfer } from "../src/types.ts";
import { account, done, pendingExpense, pendingIncome, salary } from "./fixtures.ts";
import { pick, randomInt, rng } from "./random.ts";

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

function cardPurchase(id: string, amount: bigint, date: string, extra: Partial<Movement> = {}): Movement {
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

function engineData(parts: Partial<EngineData> & { accounts: Account[] }): EngineData {
  return { movements: [], transfers: [], adjustments: [], cards: [], plans: [], liabilities: [], ...parts };
}

const options: SnapshotOptions = {
  baseCurrency: "PEN",
  reserve: { mode: "fixed", amount: 35_000n },
  userSince: "2026-01-01",
  primaryIncomeRuleIds: ["sueldo"],
};

function pen(data: EngineData, today: string, extra: Partial<SnapshotOptions> = {}): CurrencySnapshot {
  const snap = computeSnapshot(data, today, { ...options, ...extra }).byCurrency.PEN;
  assert.ok(snap);
  return snap;
}

/** Ejemplo de la sección 6, con la Visa calculada por el motor. */
function specExample(): EngineData {
  const plan: InstallmentPlan = { id: "plan", cardId: "visa", purchaseMovementId: "compra-900", count: 3, principal: 90_000n, total: 90_000n };
  return engineData({
    accounts: [
      account("corriente", 200_000n, { openingDate: "2026-12-01" }),
      account("ahorros", 500_000n, { openingDate: "2026-12-01", includeInAvailable: false }),
    ],
    movements: [
      pendingExpense("alquiler", 120_000n, "2026-12-05"),
      pendingExpense("internet", 12_000n, "2026-12-10"),
      salary("2026-12-15"),
      salary("2027-01-15"),
      salary("2027-02-15"),
      salary("2027-03-15"),
      cardPurchase("compra-900", 90_000n, "2026-12-03"),
    ],
    cards: [visa],
    plans: [plan],
  });
}

test("T22 completo: D = 0, F = 120 y próximo día de riesgo el 10 dic (advertencia)", () => {
  const snap = pen(specExample(), "2026-12-03");
  assert.equal(snap.available.available, 0n);
  assert.equal(snap.available.shortfall, 12_000n);
  assert.deepEqual(snap.nextRiskDay, { date: "2026-12-10", level: "warning", projected: 23_000n });
  const warning = snap.alerts.find((a) => a.kind === "warning");
  assert.deepEqual(
    warning && [warning.date, warning.until, warning.amount, warning.causes],
    ["2026-12-10", "2026-12-14", 12_000n, ["internet"]],
  );
  assert.ok(snap.alerts.some((a) => a.kind === "shortfall" && a.amount === 12_000n));
  // El 5 dic SP = Q exactamente: no es día de riesgo.
  assert.equal(snap.riskDays.some((d) => d.date === "2026-12-05"), false);
  // Pago de la Visa en 2 días con saldo pendiente.
  assert.ok(snap.alerts.some((a) => a.kind === "card-due" && a.date === "2026-12-05" && a.amount === 45_000n));
  // El alquiler supera el 30 % de U.
  assert.ok(snap.alerts.some((a) => a.kind === "large-payment" && a.causes[0] === "alquiler"));
});

test("T29 · I11: Proyectado a fin de mes = último día del calendario = punto del gráfico", () => {
  const snap = pen(specExample(), "2026-12-03");
  const eom = endOfMonth("2026-12-03");
  const panel = snap.days.find((d) => d.date === eom);
  const point = snap.series.find((p) => p.date === eom);
  assert.equal(snap.endOfMonthProjection, 23_000n + 350_000n);
  assert.equal(panel?.closing, snap.endOfMonthProjection);
  assert.equal(point?.value, snap.endOfMonthProjection);
});

/** Mundo aleatorio con historia antes de hoy y obligaciones futuras. */
function randomWorld(seed: number, today: string): EngineData {
  const random = rng(seed);
  const accounts = [
    account("corriente", BigInt(randomInt(random, 0, 500_000)), { openingDate: "2026-11-01" }),
    account("efectivo", BigInt(randomInt(random, 0, 50_000)), { openingDate: pick(random, ["2026-11-01", "2026-12-02"]) }),
    account("ahorros", BigInt(randomInt(random, 0, 900_000)), { openingDate: "2026-11-01", includeInAvailable: false }),
  ];
  const ids = ["corriente", "efectivo", "ahorros"];
  const movements: Movement[] = [];
  const transfers: Transfer[] = [];
  const adjustments: BalanceAdjustment[] = [];
  const plans: InstallmentPlan[] = [];
  const day = (from: number, to: number): string => addDays(today, randomInt(random, from, to));
  for (let i = 0; i < 40; i += 1) {
    const kind = randomInt(random, 0, 9);
    const amount = BigInt(randomInt(random, 100, 80_000));
    const accountId = pick(random, ids);
    if (kind <= 3) {
      const m = pendingExpense(`g${i}`, amount, day(-20, 40), { accountId, ...(random() < 0.3 ? { recurringRuleId: "r" } : {}) });
      movements.push(m.dueDate < today && random() < 0.7 ? done(m, m.dueDate) : random() < 0.2 ? { ...m, status: "planned" } : m);
    } else if (kind <= 5) {
      const m = pendingIncome(`i${i}`, amount, day(-20, 40), { accountId, incomeClass: random() < 0.2 ? "extraordinary" : "ordinary" });
      movements.push(m.dueDate <= today && random() < 0.8 ? done(m, m.dueDate) : m);
    } else if (kind === 6) {
      const date = day(-20, 0);
      const id = `c${i}`;
      movements.push(cardPurchase(id, amount, date));
      if (random() < 0.4) plans.push({ id: `p${i}`, cardId: "visa", purchaseMovementId: id, count: 3, principal: amount, total: amount + 500n });
    } else if (kind === 7) {
      const date = day(-20, 30);
      const status = date < today ? "done" : "pending";
      transfers.push({
        id: `t${i}`,
        kind: "internal",
        status,
        fromAccountId: accountId,
        toAccountId: pick(random, ids.filter((x) => x !== accountId)),
        amountFrom: amount,
        amountTo: amount,
        dueDate: date,
        ...(status === "done" ? { doneDate: date } : {}),
      });
    } else if (kind === 8) {
      const date = day(-20, 0);
      const status = date < today ? "done" : "pending";
      transfers.push({
        id: `pago${i}`,
        kind: "card_payment",
        status,
        fromAccountId: accountId,
        toCardId: "visa",
        amountFrom: amount,
        amountTo: amount,
        dueDate: date,
        ...(status === "done" ? { doneDate: date } : {}),
      });
    } else {
      const date = day(-25, 0);
      const delta = BigInt(randomInt(random, -5_000, 5_000));
      adjustments.push({ id: `a${i}`, targetKind: "account", targetId: accountId, date, previous: 0n, next: delta, delta });
    }
  }
  const card: CreditCard = { ...visa, openingDate: "2026-11-01" };
  return engineData({ accounts, movements, transfers, adjustments, cards: [card], plans });
}

test("I11 y cuadre del día: en 300 mundos, cada panel suma y SP es una sola curva", () => {
  for (let seed = 1; seed <= 300; seed += 1) {
    const today = "2026-12-12";
    const data = randomWorld(seed, today);
    const snap = pen(data, today, { reserve: { mode: "fixed", amount: 20_000n }, primaryIncomeRuleIds: [] });
    let previous: bigint | null = null;
    for (const day of snap.days) {
      const sum = day.opening + day.newAccounts + day.inflows - day.outflows + day.reconciliations;
      assert.equal(sum, day.closing, `semilla ${seed}, ${day.date}`);
      if (previous !== null) assert.equal(day.opening, previous, `semilla ${seed}, ${day.date}: saldo inicial ≠ final del día anterior`);
      previous = day.closing;
      if (day.date >= today) {
        assert.equal(day.closing, snap.series.find((p) => p.date === day.date)?.value, `semilla ${seed}, ${day.date}: SP`);
      }
    }
    assert.equal(snap.days.find((d) => d.date === "2026-12-31")?.closing, snap.endOfMonthProjection);
    const todayPanel = snap.days.find((d) => d.date === today);
    assert.equal(todayPanel?.opening, snap.days.find((d) => d.date === "2026-12-11")?.closing);
  }
});

test("T30: un mes con 40 movimientos — gastos del calendario = Gastos del mes = barra de Análisis", () => {
  for (let seed = 1; seed <= 50; seed += 1) {
    const today = "2026-12-28";
    const data = randomWorld(seed, today);
    const snap = pen(data, today, { primaryIncomeRuleIds: [] });
    const monthDays = snap.days.filter((d) => d.date.startsWith("2026-12"));
    assert.equal(monthDays.length, 31);
    const calendar = monthDays.reduce((sum, d) => sum + d.expenses, 0n);
    const calendarIncome = monthDays.reduce((sum, d) => sum + d.income, 0n);
    const scoped = scopedLedger(data, analysisScope(data, "PEN"));
    const [bar] = monthlySeries({ ledger: scoped, plans: data.plans, cards: data.cards, currency: "PEN", fromMonth: "2026-12", toMonth: "2026-12" });
    assert.equal(calendar, snap.month.totals.expenses, `semilla ${seed}`);
    assert.equal(bar?.expenses, snap.month.totals.expenses, `semilla ${seed}`);
    assert.equal(calendarIncome, snap.month.totals.income, `semilla ${seed}`);
  }
});

test("T31: cambiar las cuentas en Análisis no cambia Inicio ni Calendario y rotula el alcance", () => {
  const today = "2026-12-20";
  const data = randomWorld(7, today);
  const base = pen(data, today);
  const all = pen(data, today, { analysisAccountIds: ["corriente", "efectivo", "ahorros"] });
  const custom = pen(data, today, { analysisAccountIds: ["efectivo"] });
  assert.equal(base.month.scope.kind, "usable");
  assert.equal(all.month.scope.kind, "all");
  assert.equal(custom.month.scope.kind, "custom");
  for (const other of [all, custom]) {
    assert.deepEqual(other.available, base.available);
    assert.deepEqual(other.days, base.days);
    assert.deepEqual(other.series, base.series);
    assert.equal(other.endOfMonthProjection, base.endOfMonthProjection);
  }
});

test("T17 · R6.4: un préstamo recibido en una cuenta utilizable sube D y se rotula como dinero prestado", () => {
  const base = engineData({ accounts: [account("corriente", 100_000n)] });
  const loan: Liability = { id: "prestamo", name: "Préstamo", currency: "PEN", principal: 500_000n, receivedDate: "2026-12-03", accountId: "corriente", status: "active" };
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
  const withLoan = { ...base, transfers: [disbursement], liabilities: [loan] };
  const opts = { reserve: { mode: "fixed" as const, amount: 0n }, primaryIncomeRuleIds: [] };
  const before = pen(base, "2026-12-03", opts);
  const after = pen(withLoan, "2026-12-03", opts);
  assert.equal(before.available.available, 100_000n);
  assert.equal(after.available.available, 600_000n);
  assert.equal(before.borrowedInAvailable, 0n);
  assert.equal(after.borrowedInAvailable, 500_000n);
  assert.equal(after.month.totals.income, 0n); // el préstamo no es ingreso
});

test("T35 · M8: faltante en soles con dinero en dólares — dato informativo; D y F no cambian", () => {
  const data = engineData({
    accounts: [account("corriente", 10_000n), account("dolares", 40_000n, { currency: "USD" })],
    movements: [pendingExpense("alquiler", 120_000n, "2026-12-05")],
  });
  const rates = [{ date: "2026-12-01", base: "USD" as const, quote: "PEN" as const, rateE8: 375_000_000n, source: "usuario" }];
  const both = computeSnapshot(data, "2026-12-03", { ...options, primaryIncomeRuleIds: [], rates });
  const alone = pen(data, "2026-12-03", { primaryIncomeRuleIds: [], currencies: ["PEN"] });
  const snap = both.byCurrency.PEN;
  assert.ok(snap);
  assert.deepEqual(snap.available, alone.available);
  assert.equal(snap.crossCurrency.length, 1);
  assert.equal(snap.crossCurrency[0]?.currency, "USD");
  assert.equal(snap.crossCurrency[0]?.usable, 40_000n);
  assert.equal(snap.crossCurrency[0]?.converted, 150_000n);
  assert.deepEqual(both.byCurrency.USD?.crossCurrency, []);
});

test("T36 · L1: mes sin ingresos recurrentes — sin división entre cero", () => {
  const data = engineData({
    accounts: [account("corriente", 100_000n)],
    movements: [pendingExpense("luz", 9_000n, "2026-12-20", { recurringRuleId: "luz" })],
  });
  assert.deepEqual(pen(data, "2026-12-03").month.committedRatio, { kind: "no-recurring-income", recurringExpenses: 9_000n });
  const withSalary = { ...data, movements: [...data.movements, salary("2026-12-15"), pendingExpense("alquiler", 120_000n, "2026-12-05", { recurringRuleId: "alquiler" })] };
  const ratio = pen(withSalary, "2026-12-03").month.committedRatio;
  assert.equal(ratio.kind, "ratio");
  // (1,200 + 90) ÷ 3,500 = 36.857 % → 3,686 puntos básicos
  assert.equal(ratio.kind === "ratio" && ratio.basisPoints, 3_686n);
});

test("T40 · B2: conciliaciones de −40 y −15 — gastos sin cambio y línea aparte de −55", () => {
  const cash = account("efectivo", 50_000n);
  const spent = done(pendingExpense("menu", 1_500n, "2026-12-02", { accountId: "efectivo" }), "2026-12-02");
  const plain = engineData({ accounts: [cash], movements: [spent] });
  const adjustments: BalanceAdjustment[] = [
    { id: "c1", targetKind: "account", targetId: "efectivo", date: "2026-12-04", previous: 48_500n, next: 44_500n, delta: -4_000n },
    { id: "c2", targetKind: "account", targetId: "efectivo", date: "2026-12-08", previous: 44_500n, next: 43_000n, delta: -1_500n },
  ];
  const reconciled = { ...plain, adjustments };
  const before = pen(plain, "2026-12-10");
  const after = pen(reconciled, "2026-12-10");
  assert.equal(after.month.totals.expenses, before.month.totals.expenses);
  assert.equal(after.month.totals.reconciliationDifferences, -5_500n);
  assert.equal(after.days.find((d) => d.date === "2026-12-04")?.reconciliations, -4_000n);
});

test("R14: ahorro estimado = recibido o pagado + confirmado y pendiente hasta fin de mes", () => {
  const data = engineData({
    accounts: [account("corriente", 100_000n)],
    movements: [
      done(pendingIncome("extra", 20_000n, "2026-12-01"), "2026-12-01"),
      done(pendingExpense("mercado", 5_000n, "2026-12-02"), "2026-12-02"),
      pendingExpense("atrasado", 1_000n, "2026-11-28"), // vence hoy (R2)
      pendingExpense("luz", 9_000n, "2026-12-20"),
      pendingIncome("cobro-viejo", 7_000n, "2026-12-01"), // atrasado: no cuenta (D5)
      salary("2026-12-15"),
      pendingExpense("enero", 3_000n, "2027-01-02"),
    ],
  });
  assert.deepEqual(pen(data, "2026-12-03").month.estimatedSavings, {
    income: 20_000n + 350_000n,
    expenses: 5_000n + 1_000n + 9_000n,
    savings: 355_000n,
  });
});

test("R14: el ahorro estimado no cuenta gastos ni ingresos previstos (estimados)", () => {
  const data = engineData({
    accounts: [account("corriente", 100_000n)],
    movements: [pendingExpense("estimado", 9_000n, "2026-12-20", { status: "planned" }), pendingIncome("venta", 5_000n, "2026-12-21", { status: "planned" })],
  });
  assert.deepEqual(pen(data, "2026-12-03").month.estimatedSavings, { income: 0n, expenses: 0n, savings: 0n });
});
