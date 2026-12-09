import assert from "node:assert/strict";
import { test } from "node:test";
import { computeSnapshot } from "../../../packages/engine/src/index.ts";
import { engineInput, MemoryStore, Repository } from "../../../packages/data/src/index.ts";
import { cargarDemo, DEMO_USER } from "../../../apps/app/src/lib/demo.ts";
import { avisosDelDia, fechaCorta } from "./avisos.ts";

const repo = new Repository(new MemoryStore(DEMO_USER, "demo"));
cargarDemo(repo);
const input = engineInput(repo, DEMO_USER);
const todas = { saldo: true, atrasos: true, tarjetas: true, hoy: true };
const dia = (hoy: string, prefs = todas) => avisosDelDia(computeSnapshot(input.data, hoy, input.options), prefs, () => "Visa");

test("fechas cortas en español", () => {
  assert.equal(fechaCorta("2026-12-05"), "sáb 5 dic");
  assert.equal(fechaCorta("2027-01-05"), "mar 5 ene");
});

test("demostración, 5 dic: vencen alquiler y seguro, y el sueldo de enero es clave", () => {
  const a = dia("2026-12-05");
  assert.deepEqual(a.map((x) => x.tipo), ["saldo", "hoy"]);
  assert.equal(a[0]!.titulo, "Tu próximo ingreso es clave");
  assert.equal(a[1]!.cuerpo, "Hoy vencen 2 pagos.");
  assert.equal(a[1]!.url, "/calendario?fecha=2026-12-05&vista=dia");
});

test("14 dic: un solo pago (la cuota del préstamo)", () => {
  assert.deepEqual(dia("2026-12-14").map((x) => x.cuerpo), ["Hoy vence 1 pago."]);
});

test("sin nada que avisar: lista vacía", () => {
  assert.deepEqual(dia("2026-12-07"), []);
});

test("respeta lo que la persona apagó", () => {
  assert.deepEqual(dia("2026-12-05", { saldo: false, atrasos: true, tarjetas: true, hoy: false }), []);
  assert.deepEqual(dia("2026-12-05", { ...todas, saldo: false }).map((x) => x.tipo), ["hoy"]);
});

test("los avisos nunca llevan montos", () => {
  for (const hoy of ["2026-12-03", "2026-12-05", "2026-12-14", "2027-01-04", "2027-01-05"]) {
    for (const a of dia(hoy)) assert.doesNotMatch(`${a.titulo} ${a.cuerpo}`, /S\/|US\$|\d+[.,]\d{2}/, `${hoy}: ${a.cuerpo}`);
  }
});
