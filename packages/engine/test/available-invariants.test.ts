/**
 * Invariantes I7 e I8 del disponible con datos aleatorios.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeAvailable, type AvailableInput } from "../src/available.ts";
import { addDays } from "../src/dates.ts";
import type { LedgerData, Movement, Transfer } from "../src/types.ts";
import { account, cardPayment, pendingExpense, pendingIncome } from "./fixtures.ts";
import { pick, randomInt, rng, type Random } from "./random.ts";

const TODAY = "2027-01-10";

function randomScenario(random: Random): AvailableInput {
  const movements: Movement[] = [];
  for (let i = 0; i < randomInt(random, 0, 25); i += 1) {
    const due = addDays(TODAY, randomInt(random, -20, 120));
    const amount = BigInt(randomInt(random, 1, 400_000));
    const roll = random();
    if (roll < 0.55) {
      movements.push(pendingExpense(`g${i}`, amount, due, { status: pick(random, ["pending", "planned"] as const) }));
    } else if (roll < 0.8) {
      movements.push(pendingIncome(`s${i}`, amount, due, { recurringRuleId: "sueldo" }));
    } else {
      movements.push(pendingIncome(`i${i}`, amount, due, { status: pick(random, ["pending", "planned"] as const) }));
    }
  }
  const transfers: Transfer[] = [];
  for (let i = 0; i < randomInt(random, 0, 6); i += 1) {
    transfers.push(cardPayment(`t${i}`, BigInt(randomInt(random, 1, 200_000)), addDays(TODAY, randomInt(random, -5, 100))));
  }
  const ledger: LedgerData = {
    accounts: [account("corriente", BigInt(randomInt(random, 0, 1_000_000)))],
    movements,
    transfers,
    adjustments: [],
  };
  return {
    ledger,
    currency: "PEN",
    today: TODAY,
    reserve: BigInt(randomInt(random, 0, 100_000)),
    primaryIncomeRuleIds: random() > 0.2 ? ["sueldo"] : [],
    undatedDebt: random() > 0.7 ? BigInt(randomInt(random, 1, 100_000)) : 0n,
  };
}

test("I7: D − F = mín(U − C − Q, mín SP − Q); D y F nunca son ambos positivos (3,000 casos)", () => {
  const random = rng(2027);
  for (let i = 0; i < 3_000; i += 1) {
    const scenario = randomScenario(random);
    const r = computeAvailable(scenario);
    const horizonLimit = r.usable - r.committed - r.reserve;
    const projectionLimit = r.lowestProjection.value - r.reserve;
    const binding = horizonLimit < projectionLimit ? horizonLimit : projectionLimit;
    assert.equal(r.available - r.shortfall, binding, `caso ${i}`);
    assert.ok(r.available >= 0n && r.shortfall >= 0n, `caso ${i}`);
    assert.ok(r.available === 0n || r.shortfall === 0n, `caso ${i}`);
  }
});

test("I8 (corregido por B1): D nunca supera U − C − Q, que no depende de ingresos futuros", () => {
  const random = rng(31);
  for (let i = 0; i < 3_000; i += 1) {
    const scenario = randomScenario(random);
    const r = computeAvailable(scenario);
    const strict = r.usable - r.committed - r.reserve;
    assert.ok(r.available <= (strict > 0n ? strict : 0n), `caso ${i}`);

    // Quitar todos los ingresos futuros no cambia U − C − Q (el horizonte depende solo de fechas).
    const withoutIncomeAmounts: AvailableInput = {
      ...scenario,
      ledger: {
        ...scenario.ledger,
        movements: scenario.ledger.movements.map((m) => (m.direction === "income" ? { ...m, amount: 1n } : m)),
      },
    };
    const r2 = computeAvailable(withoutIncomeAmounts);
    assert.equal(r2.usable - r2.committed - r2.reserve, strict, `caso ${i}`);
    // Y con menos ingresos confirmados, D nunca sube (solo pueden bajarlo).
    assert.ok(r2.available <= r.available, `caso ${i}`);
  }
});

test("pagar una obligación ya reservada no cambia D (sin doble resta)", () => {
  const random = rng(5);
  for (let i = 0; i < 1_000; i += 1) {
    const scenario = randomScenario(random);
    const dueToday = scenario.ledger.transfers.find((t) => t.dueDate === scenario.today);
    const target = dueToday ?? scenario.ledger.transfers[0];
    if (!target || target.dueDate > scenario.today) continue;
    const before = computeAvailable(scenario);
    const paid: AvailableInput = {
      ...scenario,
      ledger: {
        ...scenario.ledger,
        transfers: scenario.ledger.transfers.map((t) =>
          t.id === target.id ? { ...t, status: "done" as const, doneDate: scenario.today } : t,
        ),
      },
    };
    const after = computeAvailable(paid);
    assert.equal(after.available, before.available, `caso ${i}`);
    assert.equal(after.shortfall, before.shortfall, `caso ${i}`);
    assert.equal(after.usable, before.usable - target.amountFrom, `caso ${i}`);
  }
});
