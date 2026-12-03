/** M2 · R13: ocurrencias recurrentes calculadas en memoria más allá de las guardadas. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeSnapshot, type EngineData, type SnapshotOptions } from "../src/snapshot.ts";
import type { Movement, Transfer } from "../src/types.ts";
import { virtualOccurrences, type RecurringTemplate } from "../src/virtual.ts";
import { account, salary } from "./fixtures.ts";

const options: SnapshotOptions = { baseCurrency: "PEN", reserve: { mode: "fixed", amount: 0n }, userSince: "2026-01-01", primaryIncomeRuleIds: [] };

const loanRule: RecurringTemplate = {
  id: "cuota-auto",
  rule: { frequency: "monthly", interval: 1, startDate: "2027-01-03", endDate: "2029-12-03", weekendPolicy: "keep", status: "active" },
  direction: "expense",
  amount: 47_000n,
  currency: "PEN",
  source: "account",
  accountId: "corriente",
  initialStatus: "pending",
  loan: { liabilityId: "auto", principal: 42_000n, interest: 4_500n, fee: 500n },
  generatedUntil: "2027-12-03",
};

/** Las 12 primeras cuotas, guardadas como lo hace la app (capital + interés + comisión). */
function storedInstallments(): { movements: Movement[]; transfers: Transfer[] } {
  const movements: Movement[] = [];
  const transfers: Transfer[] = [];
  for (let m = 1; m <= 12; m += 1) {
    const date = `2027-${String(m).padStart(2, "0")}-03`;
    transfers.push({ id: `k-${date}`, kind: "loan_principal", status: "pending", fromAccountId: "corriente", toLiabilityId: "auto", amountFrom: 42_000n, amountTo: 42_000n, dueDate: date });
    for (const [part, amount, kind] of [["i", 4_500n, "interest"], ["c", 500n, "fee"]] as const) {
      movements.push({ id: `${part}-${date}`, direction: "expense", status: "pending", amount, currency: "PEN", source: "account", accountId: "corriente", liabilityId: "auto", chargeKind: kind, dueDate: date, affectsBalance: true, recurringRuleId: "cuota-auto", occurrenceDate: date });
    }
  }
  return { movements, transfers };
}

function data(parts: Partial<EngineData> = {}): EngineData {
  return {
    accounts: [account("corriente", 5_000_000n, { openingDate: "2026-12-01" })],
    movements: [],
    transfers: [],
    adjustments: [],
    cards: [],
    plans: [],
    liabilities: [{ id: "auto", name: "Auto", currency: "PEN", principal: 1_512_000n, receivedDate: "2026-12-01", accountId: "corriente", status: "active" }],
    ...parts,
  };
}

test("M2: un préstamo a 36 cuotas aparece completo aunque solo 12 estén guardadas", () => {
  const stored = storedInstallments();
  const snap = computeSnapshot(data({ ...stored, recurring: [loanRule] }), "2026-12-03", { ...options, calendarTo: "2029-12-31" }).byCurrency.PEN;
  assert.ok(snap);
  const outflowDays = snap.days.filter((d) => d.outflows > 0n);
  assert.equal(outflowDays.length, 36);
  assert.ok(outflowDays.every((d) => d.outflows === 47_000n), "cada cuota completa: capital + interés + comisión, una sola vez");
  assert.equal(outflowDays.at(-1)?.date, "2029-12-03");
  assert.equal(snap.days.at(-1)?.closing, 5_000_000n - 36n * 47_000n);
  assert.equal(snap.loans[0]?.summary.futureInstallments, 36n * 47_000n, "Deudas muestra las 36 cuotas futuras");
});

test("M2: lo guardado manda; una ocurrencia cancelada o editada nunca se recalcula", () => {
  const stored: Movement[] = [
    { ...salary("2027-01-15"), recurringRuleId: "sueldo", occurrenceDate: "2027-01-15", status: "cancelled" },
    { ...salary("2027-02-15", 380_000n), recurringRuleId: "sueldo", occurrenceDate: "2027-02-15" },
  ];
  const template: RecurringTemplate = {
    id: "sueldo",
    rule: { frequency: "monthly", interval: 1, startDate: "2027-01-15", weekendPolicy: "keep", status: "active" },
    direction: "income", amount: 350_000n, currency: "PEN", source: "account", accountId: "corriente", initialStatus: "pending",
    generatedUntil: "2027-02-15",
  };
  const virtual = virtualOccurrences({ templates: [template], stored, today: "2026-12-03", until: "2027-05-31" });
  assert.deepEqual(virtual.movements.map((m) => m.occurrenceDate), ["2027-03-15", "2027-04-15", "2027-05-15"]);
  assert.ok(virtual.movements.every((m) => m.amount === 350_000n && m.status === "pending"));
});

test("M2: una regla pausada no genera nada en memoria", () => {
  const paused = { ...loanRule, rule: { ...loanRule.rule, status: "paused" as const } };
  assert.equal(virtualOccurrences({ templates: [paused], stored: [], today: "2026-12-03", until: "2029-12-31" }).transfers.length, 0);
});

test("M2: si la generación se atrasó, las ocurrencias que faltan sí cuentan y el disponible no queda optimista", () => {
  const rent: RecurringTemplate = {
    id: "alquiler",
    rule: { frequency: "monthly", interval: 1, startDate: "2026-10-05", weekendPolicy: "keep", status: "active" },
    direction: "expense", amount: 120_000n, currency: "PEN", source: "account", accountId: "corriente", initialStatus: "pending",
    generatedUntil: "2026-10-05", // la app no se abrió desde octubre
  };
  const base = data({ liabilities: [] });
  const without = computeSnapshot(base, "2026-12-03", options).byCurrency.PEN;
  const withRule = computeSnapshot({ ...base, recurring: [rent] }, "2026-12-03", options).byCurrency.PEN;
  assert.ok(without && withRule);
  // Sin ingreso principal, el horizonte llega al 2 ene (hoy + 30). Faltan el 5 nov (atrasado: vence hoy) y el 5 dic.
  assert.equal(withRule.available.horizon.end, "2027-01-02");
  assert.equal(without.available.committed, 0n);
  assert.equal(withRule.available.committed, 2n * 120_000n);
  assert.ok(withRule.alerts.some((a) => a.kind === "overdue-expense" && a.date === "2026-11-05"));
});

test("M2: la cuota debe sumar capital + interés + comisión", () => {
  const broken = { ...loanRule, amount: 46_000n };
  assert.throws(() => virtualOccurrences({ templates: [broken], stored: [], today: "2026-12-03", until: "2028-12-31" }), /sumar la cuota/);
});
