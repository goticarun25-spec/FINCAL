import { test } from "node:test";
import assert from "node:assert/strict";
import { assertSameCurrency, convert, type ExchangeRate } from "../src/currency.ts";

const usdToPen: ExchangeRate = {
  date: "2026-12-03",
  base: "USD",
  quote: "PEN",
  rateE8: 375_000_000n, // 3.75
  source: "manual",
};

test("R15: conversión con tasa explícita y redondeo bancario", () => {
  assert.equal(convert(100_000n, usdToPen, "USD", "PEN"), 375_000n); // US$ 1,000.00 → S/ 3,750.00
  assert.equal(convert(40_000n, usdToPen, "USD", "PEN"), 150_000n); // US$ 400.00 → S/ 1,500.00
  const odd: ExchangeRate = { ...usdToPen, rateE8: 372_150_000n }; // 3.7215
  assert.equal(convert(1n, odd, "USD", "PEN"), 4n); // 0.037215 → 0.04
  assert.equal(convert(2n, odd, "USD", "PEN"), 7n); // 0.07443 → 0.07
});

test("R15: no se convierte con una tasa de otro par ni se mezclan monedas", () => {
  assert.throws(() => convert(100n, usdToPen, "PEN", "USD"), RangeError);
  assert.throws(() => assertSameCurrency("PEN", "USD", "Saldo"), RangeError);
  assert.doesNotThrow(() => assertSameCurrency("PEN", "PEN", "Saldo"));
});
