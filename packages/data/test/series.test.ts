/**
 * Criterio de la fase 5: editar «esta y las siguientes» no genera duplicados. Se revisa fecha
 * por fecha durante un año que nunca hay dos ocurrencias activas del mismo fijo.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeSnapshot } from "@fincal/engine";
import { MemoryStore } from "../src/store.ts";
import { Repository } from "../src/repository.ts";
import { engineInput } from "../src/engine-data.ts";
import { occurrenceId } from "../src/ids.ts";
import { generarOcurrencias } from "../src/ocurrencias.ts";
import { dividirRegla, finalizarRegla, fotoRegla, pausarRegla, reactivarRegla, restaurarRegla } from "../src/series.ts";

const USER = "00000000-0000-4000-8000-0000000000a1";
const CUENTA = "00000000-0000-4000-8000-0000000000c1";
const R = "00000000-0000-4000-8000-0000000000e1";
const HOY = "2026-12-04";

async function datos(): Promise<Repository> {
  const repo = new Repository(new MemoryStore(USER, "prueba"));
  await repo.upsert("profiles", USER, { base_currency: "PEN", time_zone: "America/Lima", onboarding_done: true });
  await repo.upsert("settings", USER, { reserve_mode: "fixed", reserve_fixed_minor: 0, cards_enabled: false });
  await repo.upsert("accounts", CUENTA, { name: "Cuenta", kind: "banco", currency: "PEN", opening_balance_minor: 900000, opening_date: "2026-12-01", include_in_available: true });
  await repo.upsert("recurring_rules", R, {
    name: "Alquiler", direction: "expense", amount_minor: 150000, currency: "PEN", source: "account", account_id: CUENTA,
    frequency: "monthly", interval: 1, by_month_day: 5, weekend_policy: "keep", start_date: "2026-12-05", status: "active", initial_status: "pending",
  });
  await generarOcurrencias(repo, HOY);
  return repo;
}

/** Ocurrencias activas (no canceladas) por mes, de todas las reglas. */
function activasPorMes(repo: Repository): Map<string, { importe: number; estado: string }[]> {
  const out = new Map<string, { importe: number; estado: string }[]>();
  for (const m of repo.list("movements")) {
    if (m.status === "cancelled" || typeof m.recurring_rule_id !== "string") continue;
    const mes = String(m.due_date).slice(0, 7);
    out.set(mes, [...(out.get(mes) ?? []), { importe: Number(m.amount_minor), estado: String(m.status) }]);
  }
  return out;
}

function sinDuplicados(repo: Repository) {
  for (const [mes, lista] of activasPorMes(repo)) assert.equal(lista.length, 1, `${mes}: ${JSON.stringify(lista)}`);
}

test("cambiar el importe desde febrero: diciembre y enero siguen igual, sin duplicados", async () => {
  const repo = await datos();
  const nueva = await dividirRegla(repo, R, "2027-02-05", { amount_minor: 160000 }, HOY);
  sinDuplicados(repo);
  const meses = activasPorMes(repo);
  assert.equal(meses.get("2026-12")![0]!.importe, 150000);
  assert.equal(meses.get("2027-01")![0]!.importe, 150000);
  assert.equal(meses.get("2027-02")![0]!.importe, 160000);
  assert.equal(meses.get("2027-11")![0]!.importe, 160000);
  assert.equal(repo.get("recurring_rules", R)?.end_date, "2027-02-04");
  assert.equal(repo.get("recurring_rules", nueva)?.previous_rule_id, R);
  assert.equal(repo.get("recurring_rules", nueva)?.start_date, "2027-02-05");
  // El motor también lo ve sin duplicar, más allá de los 12 meses guardados.
  const input = engineInput(repo, USER);
  const snap = computeSnapshot(input.data, HOY, { ...input.options, calendarFrom: "2026-12-01", calendarTo: "2028-03-31" }).byCurrency.PEN!;
  const salidas = snap.days.filter((d) => d.outflows > 0n).map((d) => [d.date, d.outflows]);
  assert.ok(salidas.every(([, v]) => v === 150000n || v === 160000n), String(salidas));
  assert.equal(salidas.filter(([d]) => String(d).endsWith("-05")).length, salidas.length);
});

test("se respetan los meses ya pagados y los editados a mano", async () => {
  const repo = await datos();
  const feb = await occurrenceId(R, "2027-02-05");
  const mar = await occurrenceId(R, "2027-03-05");
  await repo.upsert("movements", feb, { status: "done", done_date: "2026-12-04" });   // pagado por adelantado
  await repo.upsert("movements", mar, { amount_minor: 99900, is_exception: true });    // cambiado a mano
  await dividirRegla(repo, R, "2027-01-05", { amount_minor: 170000 }, HOY);
  sinDuplicados(repo);
  const meses = activasPorMes(repo);
  assert.deepEqual(meses.get("2027-02"), [{ importe: 150000, estado: "done" }]);
  assert.deepEqual(meses.get("2027-03"), [{ importe: 99900, estado: "pending" }]);
  assert.equal(meses.get("2027-04")![0]!.importe, 170000);
  // Generar otra vez (otro día, otro dispositivo) no cambia nada.
  await generarOcurrencias(repo, "2027-01-20");
  sinDuplicados(repo);
});

test("cambiar desde el primer pago reemplaza la regla entera", async () => {
  const repo = await datos();
  const nueva = await dividirRegla(repo, R, "2026-12-05", { amount_minor: 155000, by_month_day: 6, start_date: "2026-12-06" }, HOY);
  sinDuplicados(repo);
  assert.equal(repo.get("recurring_rules", R)?.status, "cancelled");
  const fechas = repo.list("movements").filter((m) => m.recurring_rule_id === nueva && m.status !== "cancelled").map((m) => String(m.due_date)).sort();
  assert.equal(fechas[0], "2026-12-06");
  assert.ok(fechas.every((f) => f.endsWith("-06")));
});

test("cambiar el día de pago desde marzo mueve solo de marzo en adelante", async () => {
  const repo = await datos();
  await dividirRegla(repo, R, "2027-03-05", { by_month_day: 10, start_date: "2027-03-10" }, HOY);
  sinDuplicados(repo);
  const dias = [...activasPorMes(repo).keys()].sort();
  assert.equal(dias[0], "2026-12");
  const venc = repo.list("movements").filter((m) => m.status !== "cancelled").map((m) => String(m.due_date)).sort();
  assert.ok(venc.includes("2027-02-05") && venc.includes("2027-03-10") && !venc.includes("2027-03-05"));
});

test("pausar y reactivar: lo cancelado a mano no vuelve", async () => {
  const repo = await datos();
  const ene = await occurrenceId(R, "2027-01-05");
  await repo.upsert("movements", ene, { status: "cancelled", is_exception: true });
  await pausarRegla(repo, R, HOY);
  assert.equal(activasPorMes(repo).size, 0);
  await reactivarRegla(repo, R, HOY);
  sinDuplicados(repo);
  assert.equal(activasPorMes(repo).has("2027-01"), false, "enero lo canceló la persona");
  assert.equal(activasPorMes(repo).get("2027-02")![0]!.estado, "pending");
});

test("finalizar deja lo vencido sin pagar y cancela lo futuro", async () => {
  const repo = await datos();
  await finalizarRegla(repo, R, "2027-01-10");
  assert.equal(repo.get("recurring_rules", R)?.status, "cancelled");
  assert.equal(repo.get("recurring_rules", R)?.end_date, "2027-01-09");
  const activas = [...activasPorMes(repo).keys()].sort();
  assert.deepEqual(activas, ["2026-12", "2027-01"], "diciembre y enero vencieron antes: siguen pendientes");
});

test("deshacer un cambio devuelve la regla y borra la nueva", async () => {
  const repo = await datos();
  const foto = fotoRegla(repo, R);
  const antes = JSON.stringify([...activasPorMes(repo)].sort());
  const nueva = await dividirRegla(repo, R, "2027-02-05", { amount_minor: 160000 }, HOY);
  await restaurarRegla(repo, foto, [nueva]);
  assert.equal(repo.get("recurring_rules", nueva), null);
  assert.equal(repo.get("recurring_rules", R)?.end_date ?? null, null);
  assert.equal(JSON.stringify([...activasPorMes(repo)].sort()), antes);
});
