/**
 * Fase 6.1: tarjetas y préstamos guardados llegan al motor. Casos de la especificación:
 * T18 (cuotas en varios meses), mínimo del banco (P4), T14 (cuota de préstamo con desglose),
 * cuota sin desglose y ninguna cuota duplicada entre lo guardado y lo calculado en memoria.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cardSchedule, cardSummary, computeSnapshot, loanSummary, realBalance } from "@fincal/engine";
import { MemoryStore } from "../src/store.ts";
import { Repository } from "../src/repository.ts";
import { engineInput } from "../src/engine-data.ts";
import { generarOcurrencias } from "../src/ocurrencias.ts";

const U = "00000000-0000-4000-8000-0000000000a1";
const CUENTA = "00000000-0000-4000-8000-0000000000c1";
const VISA = "00000000-0000-4000-8000-0000000000d1";
const COMPRA = "00000000-0000-4000-8000-0000000000e1";
const PRESTAMO = "00000000-0000-4000-8000-0000000000f1";
const CUOTA = "00000000-0000-4000-8000-0000000000f2";
const HOY = "2026-12-04";

async function base(): Promise<Repository> {
  const repo = new Repository(new MemoryStore(U, "t"));
  await repo.upsert("profiles", U, { base_currency: "PEN", time_zone: "America/Lima" });
  await repo.upsert("settings", U, { reserve_mode: "fixed", reserve_fixed_minor: 0, cards_enabled: true });
  await repo.upsert("accounts", CUENTA, { name: "Cuenta", currency: "PEN", opening_balance_minor: 400000, opening_date: "2026-12-01", include_in_available: true });
  return repo;
}

test("T18: compra de S/ 900 en 3 cuotas con cierre el 20 y pago el 5", async () => {
  const repo = await base();
  await repo.upsert("credit_cards", VISA, { name: "Visa", currency: "PEN", opening_debt_minor: 0, opening_debt_date: "2026-12-01", closing_day: 20, due_day: 5, status: "active" });
  await repo.upsert("movements", COMPRA, { direction: "expense", status: "done", amount_minor: 90000, currency: "PEN", source: "card", card_id: VISA, due_date: "2026-12-10", done_date: "2026-12-10", charge_kind: "purchase" });
  await repo.upsert("card_installment_plans", "00000000-0000-4000-8000-0000000000e2", { card_id: VISA, purchase_movement_id: COMPRA, n_installments: 3, principal_minor: 90000, total_minor: 90000 });
  const i = engineInput(repo, U);
  const card = i.data.cards[0]!;
  assert.equal(cardSummary(card, i.data, "2026-12-10").debt, 90000n, "la deuda sube por el total de la compra");
  const pagos = cardSchedule(card, i.data, HOY).projectedPayments.map((p) => [p.dueDate, p.amount]);
  assert.deepEqual(pagos, [["2027-01-05", 30000n], ["2027-02-05", 30000n], ["2027-03-05", 30000n]]);
  // La compra no baja el saldo de la cuenta (R9).
  assert.equal(realBalance(i.data.accounts[0]!, i.data, "2026-12-10"), 400000n);
});

test("P4: con política de mínimo, el pago previsto es el mínimo que anotó la persona", async () => {
  const repo = await base();
  await repo.upsert("credit_cards", VISA, { name: "Visa", currency: "PEN", opening_debt_minor: 45000, opening_debt_date: "2026-12-01", closing_day: 25, due_day: 5, payment_policy: "minimum", status: "active" });
  await repo.upsert("card_statements", "00000000-0000-4000-8000-0000000000e3", { card_id: VISA, cycle_close: "2026-11-25", due_date: "2026-12-05", bank_minimum_minor: 4500 });
  const i = engineInput(repo, U);
  const primero = cardSchedule(i.data.cards[0]!, i.data, HOY).projectedPayments[0]!;
  assert.equal(primero.dueDate, "2026-12-05");
  assert.equal(primero.amount, 4500n);
});

async function conPrestamo(regla: Record<string, number | null>) {
  const repo = await base();
  await repo.upsert("liabilities", PRESTAMO, { name: "Préstamo personal", currency: "PEN", principal_minor: 500000, received_date: "2026-12-01", account_id: CUENTA, status: "active" });
  await repo.upsert("transfers", "00000000-0000-4000-8000-0000000000f3", {
    kind: "loan_disbursement", status: "done", from_liability_id: PRESTAMO, to_account_id: CUENTA, amount_from_minor: 500000, amount_to_minor: 500000,
    currency_from: "PEN", currency_to: "PEN", due_date: "2026-12-01", done_date: "2026-12-01",
  });
  await repo.upsert("recurring_rules", CUOTA, {
    name: "Préstamo personal", direction: "expense", amount_minor: 47000, currency: "PEN", source: "account", account_id: CUENTA, liability_id: PRESTAMO,
    frequency: "monthly", interval: 1, by_month_day: 20, weekend_policy: "keep", start_date: "2026-12-20", status: "active", initial_status: "pending", ...regla,
  });
  return repo;
}

test("T14: la cuota de S/ 470 = 420 + 45 + 5 se guarda en grupo y cuadra al pagarla", async () => {
  const repo = await conPrestamo({ principal_minor: 42000, interest_minor: 4500, fee_minor: 500 });
  const g = await generarOcurrencias(repo, HOY);
  assert.equal(g.creados, 36, "12 meses × (capital + interés + comisión)");
  // El préstamo recibido sube la cuenta y no es ingreso.
  let i = engineInput(repo, U);
  assert.equal(realBalance(i.data.accounts[0]!, i.data, "2026-12-01"), 900000n);
  // Pagar la cuota de diciembre: las tres partes del grupo.
  const grupo = repo.list("transfers").find((t) => t.kind === "loan_principal" && t.due_date === "2026-12-20")!.group_id;
  for (const t of repo.list("transfers").filter((x) => x.group_id === grupo)) await repo.upsert("transfers", t.id, { status: "done", done_date: "2026-12-20" });
  for (const m of repo.list("movements").filter((x) => x.group_id === grupo)) await repo.upsert("movements", m.id, { status: "done", done_date: "2026-12-20" });
  i = engineInput(repo, U);
  const r = loanSummary(i.data.liabilities[0]!, i.data, "2026-12-20");
  assert.equal(r.capital, 458000n);
  assert.equal(r.interestPaid, 4500n);
  assert.equal(r.feesPaid, 500n);
  assert.equal(realBalance(i.data.accounts[0]!, i.data, "2026-12-20"), 900000n - 47000n);
});

test("ninguna cuota se duplica entre lo guardado (12 meses) y lo calculado más allá", async () => {
  const repo = await conPrestamo({ principal_minor: 42000, interest_minor: 4500, fee_minor: 500 });
  await generarOcurrencias(repo, HOY);
  await generarOcurrencias(repo, HOY);
  const i = engineInput(repo, U);
  const snap = computeSnapshot(i.data, HOY, { ...i.options, calendarFrom: "2026-12-01", calendarTo: "2028-06-30" }).byCurrency.PEN!;
  const dia20 = snap.days.filter((d) => d.date.endsWith("-20") && d.date >= "2026-12-20");
  assert.equal(dia20.length, 19);
  for (const d of dia20) assert.equal(d.outflows, 47000n, d.date);
});

test("cuota sin desglose: todo es capital provisional", async () => {
  const repo = await conPrestamo({ principal_minor: 47000 });
  await generarOcurrencias(repo, HOY);
  const t = repo.list("transfers").filter((x) => x.kind === "loan_principal");
  assert.equal(t.length, 12);
  assert.ok(t.every((x) => x.amount_from_minor === 47000 && x.undivided === true));
  assert.equal(repo.list("movements").length, 0);
});
