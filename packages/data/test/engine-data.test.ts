/**
 * De la base local al motor: las filas que guarda la app (con los nombres de columna de la base)
 * producen las mismas cifras que el motor calcula con sus propios tipos.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeSnapshot } from "../../engine/src/index.ts";
import { engineInput } from "../src/engine-data.ts";
import { Repository } from "../src/repository.ts";
import { MemoryStore } from "../src/store.ts";

const USER = "11111111-1111-4111-8111-111111111111";
const ACCOUNT = "a0000000-0000-4000-8000-000000000001";

async function scenario() {
  const repo = new Repository(new MemoryStore(USER, "navegador"));
  await repo.upsert("profiles", USER, { base_currency: "PEN", time_zone: "America/Lima", onboarding_done: true });
  await repo.upsert("settings", USER, { reserve_mode: "fixed", reserve_fixed_minor: 100000 });
  await repo.upsert("accounts", ACCOUNT, { name: "Cuenta sueldo", kind: "banco", currency: "PEN", opening_balance_minor: 425000, opening_date: "2026-12-03", include_in_available: true });
  const rule = async (id: string, name: string, direction: string, amount: number, day: number, primary = false) =>
    repo.upsert("recurring_rules", id, {
      name, direction, amount_minor: amount, currency: "PEN", source: "account", account_id: ACCOUNT,
      frequency: "monthly", interval: 1, by_month_day: day, weekend_policy: "keep", start_date: `2026-12-${String(day).padStart(2, "0")}`,
      status: "active", initial_status: "pending", is_primary_income: primary, ...(direction === "income" ? { income_class: "ordinary" } : {}),
    });
  await rule("b0000000-0000-4000-8000-000000000001", "Sueldo", "income", 520000, 15, true);
  await rule("b0000000-0000-4000-8000-000000000002", "Alquiler", "expense", 150000, 5);
  await rule("b0000000-0000-4000-8000-000000000003", "Seguro", "expense", 45000, 5);
  await rule("b0000000-0000-4000-8000-000000000004", "Luz y agua", "expense", 18000, 10);
  await rule("b0000000-0000-4000-8000-000000000005", "Cuota préstamo", "expense", 27000, 14);
  return repo;
}

test("Escenario de las maquetas: 4,250 − 2,400 − 1,000 = puedes gastar S/ 850", async () => {
  const repo = await scenario();
  const input = engineInput(repo, USER);
  assert.equal(input.onboardingDone, true);
  assert.deepEqual(input.options.primaryIncomeRuleIds, ["b0000000-0000-4000-8000-000000000001"]);
  const pen = computeSnapshot(input.data, "2026-12-03", input.options).byCurrency.PEN!;
  assert.equal(pen.available.usable, 425000n);
  assert.equal(pen.available.committed, 240000n);
  assert.equal(pen.available.reserve, 100000n);
  assert.equal(pen.available.available, 85000n);
  assert.equal(pen.available.lowestProjection.value, 185000n);
  assert.equal(pen.available.lowestProjection.date, "2026-12-14");
});

test("Sin datos: el motor recibe listas vacías y reserva 0, sin errores", () => {
  const repo = new Repository(new MemoryStore(USER, "navegador"));
  const input = engineInput(repo, USER);
  assert.equal(input.onboardingDone, false);
  assert.deepEqual(input.options.reserve, { mode: "fixed", amount: 0n });
  assert.equal(Object.keys(computeSnapshot(input.data, "2026-12-03", input.options).byCurrency).length, 0);
});

test("Reserva por porcentaje: puntos básicos y piso", async () => {
  const repo = new Repository(new MemoryStore(USER, "navegador"));
  await repo.upsert("settings", USER, { reserve_mode: "percent", reserve_percent_bp: 1000, reserve_floor_minor: 30000 });
  assert.deepEqual(engineInput(repo, USER).options.reserve, { mode: "percent", basisPoints: 1000n, floor: 30000n });
});

test("Sueldo quincenal: los días de pago llegan al motor y cada quincena es un ingreso", async () => {
  const repo = new Repository(new MemoryStore(USER, "navegador"));
  await repo.upsert("profiles", USER, { base_currency: "PEN", onboarding_done: true });
  await repo.upsert("accounts", ACCOUNT, { name: "Cuenta sueldo", currency: "PEN", opening_balance_minor: 100000, opening_date: "2026-12-03" });
  await repo.upsert("recurring_rules", "b0000000-0000-4000-8000-000000000009", {
    name: "Sueldo", direction: "income", amount_minor: 200000, currency: "PEN", source: "account", account_id: ACCOUNT,
    frequency: "semimonthly", interval: 1, semimonthly_days: [15, 31], weekend_policy: "keep", start_date: "2026-12-15",
    status: "active", initial_status: "pending", is_primary_income: true, income_class: "ordinary",
  });
  const input = engineInput(repo, USER);
  assert.deepEqual(input.data.recurring?.[0]?.rule.semimonthlyDays, [15, 31]);
  const pen = computeSnapshot(input.data, "2026-12-03", input.options).byCurrency.PEN!;
  const sueldos = pen.flows.filter((f) => f.kind === "income" && f.effectiveDate <= "2027-01-31").map((f) => f.effectiveDate);
  assert.deepEqual(sueldos, ["2026-12-15", "2026-12-31", "2027-01-15", "2027-01-31"]);
});

test("R10 y R17: transferencias y conciliaciones llegan al motor", async () => {
  const { Repository } = await import("../src/repository.ts");
  const { MemoryStore } = await import("../src/store.ts");
  const { engineInput } = await import("../src/engine-data.ts");
  const { computeSnapshot, realBalance } = await import("@fincal/engine");
  const U = "00000000-0000-4000-8000-0000000000a1";
  const SUELDO = "00000000-0000-4000-8000-0000000000c1";
  const AHORRO = "00000000-0000-4000-8000-0000000000c2";
  const repo = new Repository(new MemoryStore(U, "t"));
  await repo.upsert("profiles", U, { base_currency: "PEN", time_zone: "America/Lima" });
  await repo.upsert("settings", U, { reserve_mode: "fixed", reserve_fixed_minor: 0 });
  await repo.upsert("accounts", SUELDO, { name: "Sueldo", currency: "PEN", opening_balance_minor: 425000, opening_date: "2026-12-01", include_in_available: true });
  await repo.upsert("accounts", AHORRO, { name: "Ahorro", kind: "ahorro", currency: "PEN", opening_balance_minor: 300000, opening_date: "2026-12-01", include_in_available: false });
  const disponible = () => {
    const i = engineInput(repo, U);
    return computeSnapshot(i.data, "2026-12-03", i.options).byCurrency.PEN!.available;
  };
  assert.equal(disponible().usable, 425000n);
  // Pasar S/ 500 al ahorro baja el disponible en S/ 500; no es ingreso ni gasto.
  await repo.upsert("transfers", "00000000-0000-4000-8000-0000000000f1", {
    kind: "internal", status: "done", from_account_id: SUELDO, to_account_id: AHORRO, amount_from_minor: 50000, amount_to_minor: 50000,
    currency_from: "PEN", currency_to: "PEN", due_date: "2026-12-03", done_date: "2026-12-03",
  });
  assert.equal(disponible().usable, 375000n);
  const i = engineInput(repo, U);
  assert.equal(realBalance(i.data.accounts.find((a) => a.id === AHORRO)!, i.data, "2026-12-03"), 350000n);
  // Conciliación: el banco dice 3,732.50 → ajuste de −17.50.
  await repo.upsert("balance_adjustments", "00000000-0000-4000-8000-0000000000b1", {
    target_kind: "account", account_id: SUELDO, date: "2026-12-03", previous_minor: 375000, new_minor: 373250, delta_minor: -1750,
  });
  assert.equal(disponible().usable, 373250n);
});
