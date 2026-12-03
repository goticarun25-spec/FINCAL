import { test } from "node:test";
import assert from "node:assert/strict";
import { computeAvailable, computeHorizon, type AvailableInput } from "../src/available.ts";
import { projectedSeries } from "../src/projection.ts";
import type { LedgerData } from "../src/types.ts";
import {
  account,
  cardPayment,
  done,
  doneTransfer,
  ledger,
  pendingExpense,
  pendingIncome,
  salary,
} from "./fixtures.ts";

/** Ejemplo de comprobación de la sección 6 (montos en céntimos). */
function specExample(): LedgerData {
  return ledger({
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
    ],
    transfers: [
      cardPayment("visa-dic", 45_000n, "2026-12-05"),
      cardPayment("cuota-1", 30_000n, "2027-01-05"),
      cardPayment("cuota-2", 30_000n, "2027-02-05"),
      cardPayment("cuota-3", 30_000n, "2027-03-05"),
    ],
  });
}

function input(data: LedgerData, today: string, reserve: bigint, extra: Partial<AvailableInput> = {}): AvailableInput {
  return { ledger: data, currency: "PEN", today, reserve, primaryIncomeRuleIds: ["sueldo"], ...extra };
}

test("T22: ejemplo de la sección 6 — D = 0, F = 120, riesgo el 10 dic", () => {
  const result = computeAvailable(input(specExample(), "2026-12-03", 35_000n));
  assert.equal(result.usable, 200_000n);
  assert.equal(result.horizon.end, "2026-12-14");
  assert.equal(result.horizon.reason, "next-primary-income");
  assert.equal(result.committed, 177_000n); // 1,200 + 450 + 120; la cuota del 5 ene no se reserva hoy
  assert.equal(result.available, 0n);
  assert.equal(result.shortfall, 12_000n);
  assert.deepEqual(result.lowestProjection, { date: "2026-12-10", value: 23_000n });
});

test("H5 y T18: el saldo proyectado incluye las cuotas de los meses siguientes", () => {
  const series = projectedSeries({ ledger: specExample(), currency: "PEN", today: "2026-12-03" }, 92);
  const on = (date: string): bigint | undefined => series.find((point) => point.date === date)?.value;
  assert.equal(on("2026-12-04"), 200_000n);
  assert.equal(on("2026-12-05"), 35_000n);
  assert.equal(on("2026-12-10"), 23_000n);
  assert.equal(on("2026-12-15"), 373_000n);
  assert.equal(on("2027-01-05"), 343_000n);
  assert.equal(on("2027-01-15"), 693_000n);
  assert.equal(on("2027-02-05"), 663_000n);
  assert.equal(on("2027-02-15"), 1_013_000n);
  assert.equal(on("2027-03-05"), 983_000n);
});

function afterDecemberPayments(): LedgerData {
  const data = specExample();
  return {
    ...data,
    movements: data.movements.map((m) =>
      m.id === "alquiler" ? done(m, "2026-12-05") : m.id === "internet" ? done(m, "2026-12-10") : m,
    ),
    transfers: data.transfers.map((t) => (t.id === "visa-dic" ? doneTransfer(t, "2026-12-05") : t)),
  };
}

test("T23: el sueldo del 15 dic no llega — F = 420 y la Visa del 5 ene queda sin cubrir por 70", () => {
  const result = computeAvailable(input(afterDecemberPayments(), "2026-12-16", 35_000n));
  assert.equal(result.usable, 23_000n);
  assert.equal(result.horizon.reason, "primary-income-missing");
  assert.deepEqual(result.horizon.missingPrimaryDates, ["2026-12-15"]);
  assert.equal(result.horizon.end, "2027-01-14");
  assert.equal(result.committed, 30_000n);
  assert.equal(result.available, 0n);
  assert.equal(result.shortfall, 42_000n);
  assert.deepEqual(
    result.uncovered.map((item) => [item.flowId, item.date, item.shortfall]),
    [["cuota-1", "2027-01-05", 7_000n]],
  );
});

test("T25: el sueldo llega el 18 dic — D = 3,080", () => {
  const data = afterDecemberPayments();
  const received = {
    ...data,
    movements: data.movements.map((m) => (m.id === "sueldo-2026-12-15" ? done(m, "2026-12-18") : m)),
  };
  const result = computeAvailable(input(received, "2026-12-18", 35_000n));
  assert.equal(result.usable, 373_000n);
  assert.equal(result.horizon.end, "2027-01-14");
  assert.equal(result.committed, 30_000n);
  assert.equal(result.available, 308_000n);
  assert.equal(result.shortfall, 0n);
});

test("T24 y T39 (B3): el día de pago, antes de confirmar el sueldo, el horizonte no avanza", () => {
  const data = afterDecemberPayments();
  const horizon = computeHorizon(input(data, "2026-12-15", 35_000n));
  assert.equal(horizon.reason, "primary-income-expected-today");
  assert.equal(horizon.end, "2026-12-15");
  const dayBefore = computeAvailable(input(data, "2026-12-14", 35_000n));
  const payday = computeAvailable(input(data, "2026-12-15", 35_000n));
  assert.equal(payday.available, dayBefore.available);
  assert.equal(payday.shortfall, dayBefore.shortfall);
});

function a1Example(withTuition: boolean): LedgerData {
  return ledger({
    accounts: [account("corriente", 200_000n)],
    movements: [
      pendingExpense("pagos", 65_000n, "2027-01-10"),
      pendingIncome("sueldo-2027-01-30", 300_000n, "2027-01-30", { recurringRuleId: "sueldo" }),
      ...(withTuition ? [pendingExpense("matricula", 380_000n, "2027-02-01")] : []),
    ],
  });
}

test("T21: ejemplo de A1 — saldo 2,000, pagos 650, reserva 500 → D = 850", () => {
  const result = computeAvailable(input(a1Example(false), "2027-01-02", 50_000n));
  assert.equal(result.horizon.end, "2027-01-29");
  assert.equal(result.committed, 65_000n);
  assert.equal(result.available, 85_000n);
});

test("T38 (B1): una matrícula de 3,800 tras un sueldo de 3,000 limita D a 50", () => {
  const result = computeAvailable(input(a1Example(true), "2027-01-02", 50_000n));
  assert.equal(result.committed, 65_000n); // la matrícula no se reserva en el horizonte…
  assert.equal(result.available, 5_000n); // …pero el límite de 92 días la protege
  assert.equal(result.shortfall, 0n);
  assert.equal(result.limitedBy, "projection");
  assert.deepEqual(result.lowestProjection, { date: "2027-02-01", value: 55_000n });
});

test("H1: escenario de la primera auditoría — D = 850 en vez de faltante 1,150", () => {
  const data = ledger({
    accounts: [account("corriente", 230_000n)],
    movements: [
      pendingExpense("servicios", 30_000n, "2027-01-10"),
      pendingIncome("sueldo-2027-01-30", 350_000n, "2027-01-30", { recurringRuleId: "sueldo" }),
      pendingExpense("alquiler", 120_000n, "2027-02-01"),
    ],
    transfers: [cardPayment("tarjeta-ene", 80_000n, "2027-01-05"), cardPayment("tarjeta-feb", 80_000n, "2027-02-05")],
  });
  const result = computeAvailable(input(data, "2027-01-02", 35_000n));
  assert.equal(result.horizon.end, "2027-01-29");
  assert.equal(result.committed, 110_000n);
  assert.equal(result.available, 85_000n);
  assert.equal(result.lowestProjection.value, 120_000n);
});

test("T26: quincena y fin de mes como ingresos principales", () => {
  const data = ledger({
    accounts: [account("corriente", 100_000n)],
    movements: [
      pendingIncome("adelanto", 150_000n, "2027-01-15", { recurringRuleId: "quincena" }),
      pendingIncome("sueldo", 200_000n, "2027-01-31", { recurringRuleId: "fin-de-mes" }),
    ],
  });
  const horizon = computeHorizon(input(data, "2027-01-05", 0n, { primaryIncomeRuleIds: ["quincena", "fin-de-mes"] }));
  assert.equal(horizon.end, "2027-01-14");
  const later = computeHorizon(input(data, "2027-01-20", 0n, { primaryIncomeRuleIds: ["quincena", "fin-de-mes"] }));
  // El adelanto del 15 no llegó: falta, y se reserva hasta el día antes del sueldo del 31.
  assert.equal(later.reason, "primary-income-missing");
  assert.equal(later.end, "2027-01-30");
});

test("sin ingreso principal: fin de mes, hoy + 30 o el vencimiento de una tarjeta", () => {
  const data = ledger({ accounts: [account("corriente", 100_000n)] });
  assert.equal(computeHorizon(input(data, "2027-01-02", 0n, { primaryIncomeRuleIds: [] })).end, "2027-02-01");
  assert.equal(computeHorizon(input(data, "2027-01-20", 0n, { primaryIncomeRuleIds: [] })).end, "2027-02-19");
  const withCard = computeHorizon(input(data, "2027-01-20", 0n, { primaryIncomeRuleIds: [], cardDueDates: ["2027-03-05"] }));
  assert.equal(withCard.end, "2027-03-05");
  const capped = computeHorizon(input(data, "2027-01-20", 0n, { primaryIncomeRuleIds: [], cardDueDates: ["2027-12-05"] }));
  assert.equal(capped.end, "2027-04-22"); // máximo t + 92
});

test("P8: la deuda sin fecha se reserva en el disponible pero no aparece en SP", () => {
  const data = ledger({ accounts: [account("corriente", 200_000n)] });
  const result = computeAvailable(input(data, "2027-01-02", 0n, { primaryIncomeRuleIds: [], undatedDebt: 60_000n }));
  assert.equal(result.committed, 60_000n);
  assert.equal(result.available, 140_000n);
  assert.equal(result.lowestProjection.value, 200_000n);
});

test("R2: gasto atrasado vence hoy; ingreso previsto nunca cuenta; cancelados no cuentan", () => {
  const data = ledger({
    accounts: [account("corriente", 100_000n)],
    movements: [
      pendingExpense("atrasado", 10_000n, "2026-12-20"),
      pendingIncome("venta-estimada", 50_000n, "2027-01-10", { status: "planned" }),
      pendingExpense("cancelado", 99_000n, "2027-01-05", { status: "cancelled" }),
      pendingExpense("estimado", 5_000n, "2027-01-08", { status: "planned" }),
    ],
  });
  const series = projectedSeries({ ledger: data, currency: "PEN", today: "2027-01-02" }, 10);
  assert.equal(series[0]?.value, 90_000n); // el atrasado se resta hoy
  assert.equal(series.at(-1)?.value, 85_000n); // el gasto estimado sí; la venta estimada no
});

test("I8 original no se cumple tras B1: un sueldo mayor puede subir D hasta el límite del horizonte", () => {
  const base = a1Example(true);
  const higherSalary = {
    ...base,
    movements: base.movements.map((m) => (m.id === "sueldo-2027-01-30" ? { ...m, amount: 400_000n } : m)),
  };
  assert.equal(computeAvailable(input(base, "2027-01-02", 50_000n)).available, 5_000n);
  // Con S/ 4,000 la matrícula ya está cubierta: D vuelve a S/ 850, nunca más.
  assert.equal(computeAvailable(input(higherSalary, "2027-01-02", 50_000n)).available, 85_000n);
});
