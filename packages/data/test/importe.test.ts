import { test } from "node:test";
import assert from "node:assert/strict";
import { leerImporte } from "../src/importe.ts";

test("importes escritos como en Perú", () => {
  assert.equal(leerImporte("35"), 3500n);
  assert.equal(leerImporte("35.5"), 3550n);
  assert.equal(leerImporte("35,50"), 3550n);
  assert.equal(leerImporte("S/ 1,500"), 150000n);
  assert.equal(leerImporte("1,500.75"), 150075n);
  assert.equal(leerImporte("1,234,567"), 123456700n);
  assert.equal(leerImporte(" 0.10 "), 10n);
});

test("lo que no es un importe válido", () => {
  for (const t of ["", "0", "0.00", "abc", "1.234", "-5", "1e3", "12.3.4", "35,5,0"]) assert.equal(leerImporte(t), null, t);
});
