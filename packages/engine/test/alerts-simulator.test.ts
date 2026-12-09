/** R11 alertas, R12 simulador y pruebas pendientes (T9, T19, T24, T32, T34). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeAvailable } from "../src/available.ts";
import { realBalance } from "../src/balance.ts";
import { canArchiveCard, cardSchedule, type CreditCard, type InstallmentPlan } from "../src/cards.ts";
import type { Liability } from "../src/loans.ts";
import { canArchiveAccount, compensatingReconciliation, reconcileAccount } from "../src/reconciliation.ts";
import { simulatePurchase, simulationSeries, whenCould } from "../src/simulator.ts";
import { computeSnapshot, type CurrencySnapshot, type EngineData, type SnapshotOptions } from "../src/snapshot.ts";
import type { Account, Movement, Transfer } from "../src/types.ts";
import { account, cardPayment, done, doneTransfer, pendingExpense, pendingIncome, salary } from "./fixtures.ts";

function engineData(parts: Partial<EngineData> & { accounts: Account[] }): EngineData {
  return { movements: [], transfers: [], adjustments: [], cards: [], plans: [], liabilities: [], ...parts };
}

const options: SnapshotOptions = {
  baseCurrency: "PEN",
  reserve: { mode: "fixed", amount: 20_000n },
  userSince: "2026-01-01",
  primaryIncomeRuleIds: ["sueldo"],
};

function pen(data: EngineData, today: string, extra: Partial<SnapshotOptions> = {}): CurrencySnapshot {
  const snap = computeSnapshot(data, today, { ...options, ...extra }).byCurrency.PEN;
  assert.ok(snap);
  return snap;
}

const kinds = (snap: CurrencySnapshot): string[] => snap.alerts.map((a) => a.kind);

// ---------------------------------------------------------------------------
// R11 · Alertas
// ---------------------------------------------------------------------------

test("R11: SP < 0 es crítico con importe −SP(d); un tramo continuo genera una sola alerta", () => {
  const data = engineData({
    accounts: [account("corriente", 50_000n)],
    movements: [pendingExpense("alquiler", 80_000n, "2026-12-05"), salary("2026-12-15")],
  });
  const snap = pen(data, "2026-12-03");
  const critical = snap.alerts.filter((a) => a.kind === "critical");
  assert.equal(critical.length, 1);
  assert.deepEqual(
    critical[0] && [critical[0].date, critical[0].until, critical[0].amount, critical[0].projected, critical[0].causes],
    ["2026-12-05", "2026-12-14", 30_000n, -30_000n, ["alquiler"]],
  );
  assert.equal(snap.nextRiskDay?.level, "critical");
  assert.equal(snap.riskDays.filter((d) => d.level === "critical").length, 10);
});

test("T24 · T39: sueldo esperado hoy y aún no recibido — aviso informativo", () => {
  const data = engineData({ accounts: [account("corriente", 100_000n)], movements: [salary("2026-12-15"), salary("2027-01-15")] });
  const snap = pen(data, "2026-12-15");
  assert.equal(snap.available.horizon.end, "2026-12-15");
  assert.ok(kinds(snap).includes("primary-income-expected-today"));
});

test("R6.3: sueldo no recibido — alerta con lo que queda sin cubrir; además, cobro atrasado", () => {
  const data = engineData({
    accounts: [account("corriente", 10_000n)],
    movements: [salary("2026-12-15"), salary("2027-01-15"), pendingExpense("luz", 30_000n, "2026-12-20")],
  });
  const snap = pen(data, "2026-12-16");
  const missing = snap.alerts.find((a) => a.kind === "primary-income-missing");
  assert.equal(missing?.date, "2026-12-15");
  assert.equal(missing?.amount, 20_000n);
  assert.deepEqual(missing?.causes, ["luz"]);
  assert.ok(snap.alerts.some((a) => a.kind === "overdue-income" && a.causes[0] === "sueldo-2026-12-15"));
});

test("R2: gasto atrasado (M1) — alerta con el importe del gasto", () => {
  const data = engineData({ accounts: [account("corriente", 100_000n)], movements: [pendingExpense("agua", 4_000n, "2026-11-30")] });
  const alert = pen(data, "2026-12-03", { primaryIncomeRuleIds: [] }).alerts.find((a) => a.kind === "overdue-expense");
  assert.deepEqual(alert && [alert.date, alert.amount, alert.causes], ["2026-11-30", 4_000n, ["agua"]]);
});

test("R11: acumulación — 3 pagos en 3 días seguidos generan un solo aviso", () => {
  const data = engineData({
    accounts: [account("corriente", 1_000_000n)],
    movements: [
      pendingExpense("a", 1_000n, "2026-12-10"),
      pendingExpense("b", 1_000n, "2026-12-11"),
      pendingExpense("c", 1_000n, "2026-12-12"),
      pendingExpense("d", 1_000n, "2026-12-20"),
      pendingExpense("e", 1_000n, "2026-12-23"),
    ],
  });
  const accumulation = pen(data, "2026-12-03", { primaryIncomeRuleIds: [] }).alerts.filter((a) => a.kind === "accumulation");
  assert.deepEqual(accumulation.map((a) => [a.date, a.causes]), [["2026-12-10", ["a", "b", "c"]]]);
});

test("R11: tarjeta con uso del límite de 80 % o más", () => {
  const card: CreditCard = { id: "visa", name: "Visa", currency: "PEN", openingDebt: 410_000n, openingDate: "2026-12-01", creditLimit: 500_000n, status: "active" };
  const data = engineData({ accounts: [account("corriente", 1_000_000n)], cards: [card] });
  const alert = pen(data, "2026-12-03", { primaryIncomeRuleIds: [] }).alerts.find((a) => a.kind === "card-utilization");
  assert.equal(alert?.targetId, "visa");
  assert.equal(alert?.amount, 410_000n);
});

test("R11: cuota de préstamo en 3 días o menos — capital + intereses + comisión", () => {
  const loan: Liability = { id: "prestamo", name: "Auto", currency: "PEN", principal: 500_000n, receivedDate: "2026-10-01", accountId: "corriente", status: "active" };
  const principal: Transfer = {
    id: "k-dic",
    kind: "loan_principal",
    status: "pending",
    fromAccountId: "corriente",
    toLiabilityId: "prestamo",
    amountFrom: 42_000n,
    amountTo: 42_000n,
    dueDate: "2026-12-05",
  };
  const interest = pendingExpense("i-dic", 4_500n, "2026-12-05", { liabilityId: "prestamo", chargeKind: "interest" });
  const fee = pendingExpense("c-dic", 500n, "2026-12-05", { liabilityId: "prestamo", chargeKind: "fee" });
  const later = pendingExpense("i-ene", 4_400n, "2027-01-05", { liabilityId: "prestamo", chargeKind: "interest" });
  const data = engineData({
    accounts: [account("corriente", 1_000_000n)],
    movements: [interest, fee, later],
    transfers: [principal],
    liabilities: [loan],
  });
  const alerts = pen(data, "2026-12-03", { primaryIncomeRuleIds: [] }).alerts.filter((a) => a.kind === "loan-installment");
  assert.deepEqual(alerts.map((a) => [a.date, a.amount]), [["2026-12-05", 47_000n]]);
});

test("R11: más de 30 días sin conciliar una cuenta con movimientos — aviso informativo", () => {
  const spent = done(pendingExpense("menu", 1_500n, "2026-11-10"), "2026-11-10");
  const data = engineData({ accounts: [account("corriente", 100_000n), account("vacia", 0n)], movements: [spent] });
  const reminders = pen(data, "2026-12-03", { primaryIncomeRuleIds: [] }).alerts.filter((a) => a.kind === "account-reconciliation");
  assert.deepEqual(reminders.map((a) => a.targetId), ["corriente"]);
  const reconciled = { ...data, adjustments: [reconcileAccount({ id: "r", account: account("corriente", 100_000n), data, date: "2026-11-20", statedBalance: 98_500n })] };
  assert.equal(pen(reconciled, "2026-12-03", { primaryIncomeRuleIds: [] }).alerts.some((a) => a.kind === "account-reconciliation"), false);
});

// ---------------------------------------------------------------------------
// R12 · Simulador
// ---------------------------------------------------------------------------

const simple = (): EngineData =>
  engineData({
    accounts: [account("corriente", 100_000n)],
    movements: [salary("2026-12-15"), salary("2027-01-15"), salary("2027-02-15"), salary("2027-03-15"), salary("2027-04-15")],
  });

test("R12: con dinero real se puede hoy si X ≤ D, y el simulador no guarda nada", () => {
  const data = simple();
  const copy = structuredClone(data);
  const ok = simulatePurchase(data, "2026-12-03", options, { amount: 50_000n, date: "2026-12-03", source: { accountId: "corriente" } });
  assert.equal(ok.before.available, 80_000n);
  assert.equal(ok.after.available, 30_000n);
  assert.equal(ok.canToday, true);
  assert.deepEqual(data, copy);

  const no = simulatePurchase(data, "2026-12-03", options, { amount: 90_000n, date: "2026-12-03", source: { accountId: "corriente" } });
  assert.equal(no.canToday, false);
  assert.deepEqual(no.blockedBy, ["exceeds-available"]);
  assert.equal(no.after.shortfall, 10_000n);
  assert.equal(no.after.lowest, 10_000n);
  assert.equal(no.after.daysBelowReserve > 0, true);
});

test("R12: con tarjeta, X no puede superar el crédito disponible", () => {
  const card: CreditCard = { id: "visa", name: "Visa", currency: "PEN", openingDebt: 450_000n, openingDate: "2026-12-01", creditLimit: 500_000n, closingDay: 20, dueDay: 5, status: "active" };
  const data = { ...simple(), accounts: [account("corriente", 1_000_000n)], cards: [card] };
  const result = simulatePurchase(data, "2026-12-03", options, { amount: 60_000n, date: "2026-12-03", source: { cardId: "visa" } });
  assert.ok(result.blockedBy.includes("exceeds-credit"));
  assert.equal(result.canToday, false);
  // La compra de hoy se paga el 5 ene: baja el saldo proyectado desde esa fecha.
  assert.equal(result.after.endOfMonth, result.before.endOfMonth);
});

test("R12: en una tarjeta sin día de pago, la compra simulada se suma a la deuda sin fecha", () => {
  const card: CreditCard = { id: "oh", name: "Tienda", currency: "PEN", openingDebt: 0n, openingDate: "2026-12-01", status: "active" };
  const data = { ...simple(), cards: [card] };
  const result = simulatePurchase(data, "2026-12-03", options, { amount: 30_000n, date: "2026-12-03", source: { cardId: "oh" } });
  assert.equal(result.before.available, 80_000n);
  assert.equal(result.after.available, 50_000n);
  assert.equal(result.canToday, true);
});

test("R12: ¿cuándo podría? — la primera fecha que mantiene SP ≥ Q por 92 días, condicionada a los ingresos", () => {
  const data = simple();
  const result = whenCould(data, "2026-12-03", options, { amount: 300_000n, source: { accountId: "corriente" } });
  assert.deepEqual(result, { date: "2026-12-15", conditional: "if-confirmed-income-arrives" });
  const today = whenCould(data, "2026-12-03", options, { amount: 50_000n, source: { accountId: "corriente" } });
  assert.equal(today.date, "2026-12-03");
  const never = whenCould(data, "2026-12-03", options, { amount: 100_000_000n, source: { accountId: "corriente" } });
  assert.equal(never.date, null);
});

// ---------------------------------------------------------------------------
// Pruebas pendientes de la especificación
// ---------------------------------------------------------------------------

test("T9: editar un movimiento anterior y mantener el saldo conciliado — conciliación compensatoria", () => {
  const cuenta = account("corriente", 100_000n);
  const spent = done(pendingExpense("menu", 2_000n, "2026-11-10"), "2026-11-10");
  const base = { movements: [spent], transfers: [], adjustments: [] };
  const reconciliation = reconcileAccount({ id: "r1", account: cuenta, data: base, date: "2026-11-30", statedBalance: 97_000n });
  const before = { ...base, adjustments: [reconciliation] };
  const after = { ...before, movements: [{ ...spent, amount: 3_500n }] };
  const compensation = compensatingReconciliation({ id: "r2", account: cuenta, before, after, movementName: "Menú" });
  assert.ok(compensation);
  assert.equal(compensation.date, "2026-11-30");
  assert.equal(compensation.delta, 1_500n);
  assert.equal(compensation.reason, "Corrección de Menú");
  const final = { ...after, adjustments: [...after.adjustments, compensation] };
  assert.equal(realBalance(cuenta, final, "2026-11-30"), 97_000n);
  assert.equal(realBalance(cuenta, before, "2026-11-30"), 97_000n);
  assert.equal(compensatingReconciliation({ id: "r3", account: cuenta, before, after: before, movementName: "x" }), null);
});

test("T19: compra en 12 cuotas — los 12 pagos en SP; en C solo los del horizonte", () => {
  const card: CreditCard = { id: "visa", name: "Visa", currency: "PEN", openingDebt: 0n, openingDate: "2026-12-01", closingDay: 20, dueDay: 5, status: "active" };
  const purchase: Movement = {
    id: "tv",
    direction: "expense",
    status: "done",
    amount: 120_000n,
    currency: "PEN",
    source: "card",
    cardId: "visa",
    chargeKind: "purchase",
    dueDate: "2026-12-03",
    doneDate: "2026-12-03",
    affectsBalance: true,
  };
  const plan: InstallmentPlan = { id: "p", cardId: "visa", purchaseMovementId: "tv", count: 12, principal: 120_000n, total: 120_000n };
  const schedule = cardSchedule(card, { movements: [purchase], transfers: [], adjustments: [], plans: [plan] }, "2026-12-03");
  assert.equal(schedule.projectedPayments.length, 12);
  assert.ok(schedule.projectedPayments.every((p) => p.amount === 10_000n));
  const data = engineData({ accounts: [account("corriente", 500_000n)], movements: [purchase, salary("2027-02-15")], cards: [card], plans: [plan] });
  const snap = pen(data, "2026-12-03");
  assert.equal(snap.available.horizon.end, "2027-02-14");
  assert.equal(snap.available.committed, 20_000n); // 5 ene y 5 feb
  assert.equal(snap.flows.filter((f) => f.source === "external").length, 12);
});

test("T32 · M1: gasto atrasado marcado como pagado con su fecha real — sale de C; el saldo se mueve en esa fecha", () => {
  const overdue = pendingExpense("agua", 4_000n, "2026-11-28");
  const cuenta = account("corriente", 100_000n);
  const data = engineData({ accounts: [cuenta], movements: [overdue] });
  const input = { ledger: data, currency: "PEN" as const, today: "2026-12-03", reserve: 0n, primaryIncomeRuleIds: [] };
  assert.equal(computeAvailable(input).committed, 4_000n);
  const paid = { ...data, movements: [done(overdue, "2026-12-01")] };
  assert.equal(computeAvailable({ ...input, ledger: paid }).committed, 0n);
  assert.equal(realBalance(cuenta, paid, "2026-11-30"), 100_000n);
  assert.equal(realBalance(cuenta, paid, "2026-12-01"), 96_000n);
});

test("T34 · M6: no se archiva una cuenta con saldo ni una tarjeta con deuda o saldo a favor", () => {
  const cuenta = account("corriente", 10_000n);
  const empty = { movements: [], transfers: [], adjustments: [] };
  assert.equal(canArchiveAccount(cuenta, empty, "2026-12-03"), false);
  const moved: Transfer = doneTransfer(
    { id: "t", kind: "internal", status: "pending", fromAccountId: "corriente", toAccountId: "ahorros", amountFrom: 10_000n, amountTo: 10_000n, dueDate: "2026-12-02" },
    "2026-12-02",
  );
  assert.equal(canArchiveAccount(cuenta, { ...empty, transfers: [moved] }, "2026-12-03"), true);

  const card: CreditCard = { id: "visa", name: "Visa", currency: "PEN", openingDebt: 30_000n, openingDate: "2026-12-01", status: "active" };
  const cardData = { ...empty, plans: [] };
  assert.equal(canArchiveCard(card, cardData, "2026-12-03"), false);
  const payAll = doneTransfer(cardPayment("pago", 30_000n, "2026-12-02"), "2026-12-02");
  assert.equal(canArchiveCard(card, { ...cardData, transfers: [payAll] }, "2026-12-03"), true);
  const overpay = doneTransfer(cardPayment("pago", 35_000n, "2026-12-02"), "2026-12-02");
  assert.equal(canArchiveCard(card, { ...cardData, transfers: [overpay] }, "2026-12-03"), false);
  void pendingIncome;
});

test("R12: el simulador rechaza importes no positivos, fechas pasadas y orígenes desconocidos", () => {
  const data = simple();
  const at = (amount: bigint, date: string, source: { accountId: string } | { cardId: string }) => () =>
    simulatePurchase(data, "2026-12-03", options, { amount, date, source });
  assert.throws(at(0n, "2026-12-03", { accountId: "corriente" }), RangeError);
  assert.throws(at(100n, "2026-12-02", { accountId: "corriente" }), RangeError);
  assert.throws(at(100n, "2026-12-03", { accountId: "no-existe" }), RangeError);
  assert.throws(at(100n, "2026-12-03", { cardId: "no-existe" }), RangeError);
  const later = simulatePurchase(data, "2026-12-03", options, { amount: 100n, date: "2026-12-20", source: { accountId: "corriente" } });
  assert.equal(later.canToday, null);
});

test("R12: las dos líneas del simulador difieren en la compra desde su fecha, y no se guarda nada", () => {
  const data = simple();
  const copy = structuredClone(data);
  const s = simulationSeries(data, "2026-12-03", options, { amount: 50_000n, date: "2026-12-10", source: { accountId: "corriente" } });
  assert.equal(s.before.length, s.after.length);
  const dif = s.before.map((p, i) => p.value - s.after[i]!.value);
  assert.equal(dif[0], 0n);
  assert.equal(dif[s.before.findIndex((p) => p.date === "2026-12-10")], 50_000n);
  assert.equal(dif.at(-1), 50_000n);
  assert.equal(s.reserve, 20_000n);
  assert.deepEqual(data, copy);
});
