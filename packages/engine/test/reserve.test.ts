import { test } from "node:test";
import assert from "node:assert/strict";
import { computeReserve, type ReserveInput } from "../src/reserve.ts";
import type { LedgerData } from "../src/types.ts";
import { account, done, ledger, pendingIncome } from "./fixtures.ts";

const percent10 = { mode: "percent" as const, basisPoints: 1_000n, floor: 0n };

function reserveInput(data: LedgerData, today: string, extra: Partial<ReserveInput> = {}): ReserveInput {
  return {
    config: percent10,
    ledger: data,
    currency: "PEN",
    baseCurrency: "PEN",
    today,
    userSince: "2026-01-01",
    ...extra,
  };
}

test("monto fijo (predeterminado)", () => {
  const result = computeReserve(reserveInput(ledger({ accounts: [account("corriente", 0n)] }), "2027-01-10", {
    config: { mode: "fixed", amount: 50_000n },
  }));
  assert.deepEqual(result, { amount: 50_000n, provisional: false });
});

test("T28 (A3): la gratificación de julio no eleva la reserva de agosto", () => {
  const data = ledger({
    accounts: [account("corriente", 0n)],
    movements: [
      done(pendingIncome("sueldo-jul", 350_000n, "2026-07-30", { occurrenceDate: "2026-07-30", recurringRuleId: "sueldo" }), "2026-07-30"),
      done(pendingIncome("gratificacion", 381_500n, "2026-07-15", { incomeClass: "extraordinary" }), "2026-07-15"),
    ],
  });
  const result = computeReserve(reserveInput(data, "2026-08-10"));
  assert.equal(result.amount, 35_000n); // S/ 350.00, no S/ 731.50
  assert.equal(result.base, 350_000n);
  assert.equal(result.referenceMonth, "2026-07");
  assert.equal(result.provisional, false);
});

test("A3: la CTS depositada en una cuenta no utilizable no cuenta", () => {
  const data = ledger({
    accounts: [account("corriente", 0n), account("cts", 0n, { includeInAvailable: false })],
    movements: [
      done(pendingIncome("sueldo", 350_000n, "2026-11-30"), "2026-11-30"),
      done(pendingIncome("cts", 175_000n, "2026-11-14", { accountId: "cts" }), "2026-11-14"),
    ],
  });
  assert.equal(computeReserve(reserveInput(data, "2026-12-03")).amount, 35_000n);
});

test("T27: un sueldo adelantado cuenta en el mes programado", () => {
  // Sueldo programado el 1 mar, pagado por adelantado el 27 feb.
  const data = ledger({
    accounts: [account("corriente", 0n)],
    movements: [done(pendingIncome("sueldo-mar", 350_000n, "2027-03-01", { occurrenceDate: "2027-03-01", recurringRuleId: "sueldo" }), "2027-02-27")],
  });
  assert.equal(computeReserve(reserveInput(data, "2027-03-10")).base, 0n); // referencia: febrero
  assert.equal(computeReserve(reserveInput(data, "2027-04-05")).base, 350_000n); // referencia: marzo
});

test("P1: usuario sin mes completo — reserva provisional con ingresos reales, nunca estimados", () => {
  const empty = ledger({ accounts: [account("corriente", 0n)] });
  const noIncome = computeReserve(reserveInput(empty, "2027-01-20", { userSince: "2027-01-10", config: { ...percent10, floor: 10_000n } }));
  assert.deepEqual(noIncome, { amount: 10_000n, provisional: true, base: 0n, referenceMonth: "2027-01" });

  const withIncome = ledger({
    accounts: [account("corriente", 0n)],
    movements: [
      done(pendingIncome("honorarios", 200_000n, "2027-01-15"), "2027-01-15"),
      pendingIncome("sueldo-futuro", 900_000n, "2027-01-30"), // confirmado pero no recibido: no cuenta
    ],
  });
  const provisional = computeReserve(reserveInput(withIncome, "2027-01-20", { userSince: "2027-01-10" }));
  assert.equal(provisional.amount, 20_000n);
  assert.equal(provisional.provisional, true);
});

test("la reserva solo existe en la moneda principal (O2)", () => {
  const result = computeReserve(reserveInput(ledger({ accounts: [account("usd", 0n, { currency: "USD" })] }), "2027-01-20", {
    currency: "USD",
  }));
  assert.deepEqual(result, { amount: 0n, provisional: false });
});
