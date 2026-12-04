/**
 * R13 · Ocurrencias guardadas: cuántas se crean, que no se dupliquen, que lo vencido sin pagar
 * siga contando (atrasado) y que una ocurrencia borrada o editada no se vuelva a crear.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeSnapshot } from "@fincal/engine";
import { MemoryStore } from "../src/store.ts";
import { Repository } from "../src/repository.ts";
import { engineInput } from "../src/engine-data.ts";
import { occurrenceId } from "../src/ids.ts";
import { generarOcurrencias, unAnoDespues } from "../src/ocurrencias.ts";

const USER = "00000000-0000-4000-8000-0000000000a1";
const CUENTA = "00000000-0000-4000-8000-0000000000c1";
const ALQUILER = "00000000-0000-4000-8000-0000000000e1";

async function datos(regla: Record<string, unknown> = {}): Promise<Repository> {
  const repo = new Repository(new MemoryStore(USER, "prueba"));
  await repo.upsert("profiles", USER, { base_currency: "PEN", time_zone: "America/Lima", onboarding_done: true });
  await repo.upsert("settings", USER, { reserve_mode: "fixed", reserve_fixed_minor: 0, cards_enabled: false });
  await repo.upsert("accounts", CUENTA, { name: "Cuenta", kind: "banco", currency: "PEN", opening_balance_minor: 448000, opening_date: "2026-12-01", include_in_available: true });
  await repo.upsert("recurring_rules", ALQUILER, {
    name: "Alquiler", direction: "expense", amount_minor: 150000, currency: "PEN", source: "account", account_id: CUENTA,
    frequency: "monthly", interval: 1, by_month_day: 5, weekend_policy: "keep", start_date: "2026-12-05",
    status: "active", initial_status: "pending", ...regla,
  });
  return repo;
}

const delAlquiler = (repo: Repository) => repo.list("movements").filter((m) => m.recurring_rule_id === ALQUILER);

test("un año después, también desde un 29 de febrero", () => {
  assert.equal(unAnoDespues("2026-12-04"), "2027-12-04");
  assert.equal(unAnoDespues("2028-02-29"), "2029-02-28");
});

test("guarda las ocurrencias de los próximos 12 meses y avanza generated_until", async () => {
  const repo = await datos();
  const r = await generarOcurrencias(repo, "2026-12-04");
  assert.deepEqual(r, { creados: 12, reglas: 1 });
  const fechas = delAlquiler(repo).map((m) => m.occurrence_date).sort();
  assert.equal(fechas[0], "2026-12-05");
  assert.equal(fechas.at(-1), "2027-11-05");
  assert.equal(repo.get("recurring_rules", ALQUILER)?.generated_until, "2027-12-04");
  const primera = repo.get("movements", await occurrenceId(ALQUILER, "2026-12-05"));
  assert.equal(primera?.status, "pending");
  assert.equal(primera?.description, "Alquiler");
  assert.equal(primera?.due_date, "2026-12-05");
});

test("generar dos veces no duplica; al pasar el tiempo solo agrega lo nuevo", async () => {
  const repo = await datos();
  await generarOcurrencias(repo, "2026-12-04");
  assert.deepEqual(await generarOcurrencias(repo, "2026-12-04"), { creados: 0, reglas: 0 });
  assert.deepEqual(await generarOcurrencias(repo, "2027-01-10"), { creados: 2, reglas: 1 });
  const fechas = delAlquiler(repo).map((m) => m.occurrence_date);
  assert.equal(fechas.length, 14);
  assert.equal(new Set(fechas).size, 14);
});

test("un pago vencido y no pagado sigue contando como atrasado en vez de desaparecer", async () => {
  const sinGuardar = await datos();
  const guardado = await datos();
  await generarOcurrencias(guardado, "2026-12-04");
  const calcular = (repo: Repository) => {
    const input = engineInput(repo, USER);
    return computeSnapshot(input.data, "2026-12-07", input.options).byCurrency.PEN!;
  };
  const antes = calcular(sinGuardar);
  const ahora = calcular(guardado);
  // Sin guardarlo, el alquiler del 5 de diciembre desaparece el día 6: solo queda el de enero.
  assert.equal(antes.available.committed, 150000n);
  assert.equal(ahora.available.committed, 300000n);
  // Sin ingresos, la proyección queda corta: el atrasado agranda el faltante en lo que se debe.
  assert.equal(ahora.available.shortfall, antes.available.shortfall + 150000n);
  const atrasado = ahora.available.committedFlows.find((f) => f.dueDate === "2026-12-05");
  assert.equal(atrasado?.overdue, true);
  assert.equal(atrasado?.effectiveDate, "2026-12-07");
  const hoy = ahora.days.find((d) => d.date === "2026-12-07")!;
  assert.ok(hoy.flowIds.includes(await occurrenceId(ALQUILER, "2026-12-05")), "el atrasado vence hoy (R2)");
});

test("una ocurrencia borrada o editada no se vuelve a crear", async () => {
  const repo = await datos();
  await generarOcurrencias(repo, "2026-12-04");
  const enero = await occurrenceId(ALQUILER, "2027-01-05");
  const febrero = await occurrenceId(ALQUILER, "2027-02-05");
  await repo.remove("movements", enero);
  await repo.upsert("movements", febrero, { amount_minor: 160000, is_exception: true });
  await repo.upsert("recurring_rules", ALQUILER, { generated_until: null });
  assert.deepEqual(await generarOcurrencias(repo, "2026-12-04"), { creados: 0, reglas: 1 });
  assert.equal(repo.get("movements", enero), null);
  assert.equal(repo.get("movements", febrero)?.amount_minor, 160000);
});

test("reglas pausadas, canceladas, terminadas y quincenales", async () => {
  const pausada = await datos({ status: "paused" });
  assert.deepEqual(await generarOcurrencias(pausada, "2026-12-04"), { creados: 0, reglas: 0 });
  const termina = await datos({ end_date: "2027-02-28" });
  assert.equal((await generarOcurrencias(termina, "2026-12-04")).creados, 3);
  assert.equal(termina.get("recurring_rules", ALQUILER)?.generated_until, "2027-02-28");
  const quincenal = await datos({ frequency: "semimonthly", by_month_day: null, semimonthly_days: [15, 31], start_date: "2027-02-01" });
  await generarOcurrencias(quincenal, "2026-12-04");
  const febrero = delAlquiler(quincenal).map((m) => m.due_date).filter((d) => String(d).startsWith("2027-02")).sort();
  assert.deepEqual(febrero, ["2027-02-15", "2027-02-28"]);
});
