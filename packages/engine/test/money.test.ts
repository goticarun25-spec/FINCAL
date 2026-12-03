import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyBasisPoints,
  divRoundHalfEven,
  parseDecimal,
  splitInstallments,
  sumMinor,
  toDecimalString,
} from "../src/money.ts";
import { randomInt, rng } from "./random.ts";

test("redondeo bancario: los empates van al par", () => {
  assert.equal(divRoundHalfEven(5n, 2n), 2n); // 2.5 → 2
  assert.equal(divRoundHalfEven(7n, 2n), 4n); // 3.5 → 4
  assert.equal(divRoundHalfEven(-5n, 2n), -2n); // -2.5 → -2
  assert.equal(divRoundHalfEven(-7n, 2n), -4n); // -3.5 → -4
  assert.equal(divRoundHalfEven(1n, 3n), 0n);
  assert.equal(divRoundHalfEven(2n, 3n), 1n);
  assert.equal(divRoundHalfEven(-2n, 3n), -1n);
  assert.equal(divRoundHalfEven(10n, -4n), -2n); // -2.5 → -2
  assert.throws(() => divRoundHalfEven(1n, 0n), RangeError);
});

test("T28: reserva del 10 % con y sin gratificación (puntos básicos)", () => {
  // Sueldo de julio: S/ 3,500.00 → reserva de agosto S/ 350.00
  assert.equal(applyBasisPoints(350_000n, 1_000n), 35_000n);
  // Antes de A3: sueldo + gratificación = S/ 7,315.00 → S/ 731.50
  assert.equal(applyBasisPoints(731_500n, 1_000n), 73_150n);
  assert.throws(() => applyBasisPoints(100n, 10_001n), RangeError);
});

test("T4: S/ 100.00 en 3 cuotas = 33.34 + 33.33 + 33.33", () => {
  assert.deepEqual(splitInstallments(10_000n, 3), [3_334n, 3_333n, 3_333n]);
  assert.deepEqual(splitInstallments(100_000n, 3), [33_334n, 33_333n, 33_333n]);
  assert.deepEqual(splitInstallments(90_000n, 3), [30_000n, 30_000n, 30_000n]);
  assert.throws(() => splitInstallments(100n, 0), RangeError);
  assert.throws(() => splitInstallments(-1n, 2), RangeError);
});

test("I6: las cuotas suman exactamente el total y difieren a lo más en una unidad", () => {
  const random = rng(20261203);
  for (let i = 0; i < 5_000; i += 1) {
    const total = BigInt(randomInt(random, 0, 10_000_000));
    const count = randomInt(random, 1, 60);
    const parts = splitInstallments(total, count);
    assert.equal(parts.length, count);
    assert.equal(sumMinor(parts), total);
    const max = parts.reduce((a, b) => (a > b ? a : b));
    const min = parts.reduce((a, b) => (a < b ? a : b));
    assert.ok(max - min <= 1n);
  }
});

test("importes decimales sin errores de punto flotante", () => {
  assert.equal(parseDecimal("1452.30", 2), 145_230n);
  assert.equal(parseDecimal("-27.7", 2), -2_770n);
  assert.equal(parseDecimal("0", 2), 0n);
  assert.throws(() => parseDecimal("1.234", 2), RangeError);
  assert.throws(() => parseDecimal("1,50", 2), RangeError);
  assert.equal(toDecimalString(-2_770n, 2), "-27.70");
  assert.equal(toDecimalString(5n, 2), "0.05");
  // 0.10 + 0.20 sumado mil veces da exactamente 300.00
  let total = 0n;
  for (let i = 0; i < 1_000; i += 1) total += parseDecimal("0.10", 2) + parseDecimal("0.20", 2);
  assert.equal(toDecimalString(total, 2), "300.00");
});
