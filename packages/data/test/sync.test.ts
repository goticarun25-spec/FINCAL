/**
 * Sincronización de punta a punta contra PostgreSQL con las migraciones reales: sin conexión,
 * respuestas perdidas, dos dispositivos, rechazos, páginas y relojes desfasados.
 * Se omite si no hay PostgreSQL (variables PGHOST, PGPORT, PGUSER).
 * Con FINCAL_STORE=indexeddb, las mismas pruebas corren con la base IndexedDB de la app web
 * (cada dispositivo con su propio IndexedDB simulado).
 */
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { formatHlc } from "../src/hlc.ts";
import { occurrenceId, uuidv7 } from "../src/ids.ts";
import { generarOcurrencias } from "../src/ocurrencias.ts";
import { Repository } from "../src/repository.ts";
import { MemoryStore, type LocalStore } from "../src/store.ts";
import { IndexedDbStore } from "../src/indexeddb-store.ts";
import { Synchronizer, type SyncTransport } from "../src/sync.ts";
import { adminExec, adminQuery, createUser, faulty, pgAvailable, psqlTransport, setupDatabase, type Fault } from "./pg.ts";

const DB = "fincal_data_sync";
const available = pgAvailable();
const skip = available ? false : "PostgreSQL no disponible";

before(() => {
  if (available) setupDatabase(DB);
});

let counter = 0;
function newUser(): string {
  counter += 1;
  const id = `5${String(counter).padStart(7, "0")}-0000-4000-8000-000000000000`;
  createUser(DB, id);
  return id;
}

async function newStore(userId: string, name: string): Promise<LocalStore> {
  if (process.env.FINCAL_STORE !== "indexeddb") return new MemoryStore(userId, name);
  const { IDBFactory } = await import("fake-indexeddb");
  return IndexedDbStore.open(new IDBFactory(), userId, name);
}

async function device(userId: string, name: string, transport: SyncTransport, now: () => number = Date.now) {
  const repo = new Repository(await newStore(userId, name), now);
  return { repo, sync: new Synchronizer(repo, transport, { now }) };
}

const ACCOUNT = { name: "Cuenta sueldo", currency: "PEN", opening_balance_minor: 200000, opening_date: "2026-12-01" };
const expense = (accountId: string, amount: number, extra: Record<string, string | number> = {}) => ({
  direction: "expense", status: "pending", amount_minor: amount, currency: "PEN", source: "account",
  account_id: accountId, due_date: "2026-12-05", ...extra,
});

test("Sin conexión: los cambios se guardan y se envían al volver la red", { skip }, async () => {
  const user = newUser();
  let fault: Fault = "offline";
  const phone = await device(user, "telefono", faulty(psqlTransport(DB, user), () => fault));
  const account = uuidv7();
  await phone.repo.upsert("accounts", account, ACCOUNT);
  await phone.repo.upsert("movements", uuidv7(), expense(account, 120000, { description: "Alquiler" }));
  const offline = await phone.sync.sync();
  assert.equal(offline.error, "Sin conexión");
  assert.equal(phone.repo.pendingCount(), 2);
  assert.equal(phone.repo.list("movements").length, 1, "se ve en el dispositivo aunque no haya red");
  assert.equal(phone.repo.store.read((s) => s.outbox[0]?.attempts), 1);

  fault = "none";
  phone.repo.store.read((s) => s.outbox).forEach((op) => (op.nextAttemptAt = 0)); // pasó la espera
  const online = await phone.sync.sync();
  assert.equal(online.pushed, 2);
  assert.equal(phone.repo.pendingCount(), 0);
  assert.equal(adminQuery<{ n: number }[]>(DB, `select count(*) n from movements where user_id = '${user}'`)[0]?.n, 1);
  assert.ok(phone.repo.store.read((s) => Object.values(s.rows).every((row) => row.rev !== null)), "cada fila recibe su revisión");
});

test("Respuesta perdida: el reenvío no duplica nada", { skip }, async () => {
  const user = newUser();
  const faults: Fault[] = ["lose-push-response"];
  const phone = await device(user, "telefono", faulty(psqlTransport(DB, user), () => faults.shift() ?? "none"));
  const account = uuidv7();
  await phone.repo.upsert("accounts", account, ACCOUNT);
  for (let i = 0; i < 5; i += 1) await phone.repo.upsert("movements", uuidv7(), expense(account, 1000 + i));
  const lost = await phone.sync.sync();
  assert.equal(lost.error, "Se perdió la respuesta");
  assert.equal(phone.repo.pendingCount(), 6, "el dispositivo no sabe que el servidor ya los guardó");
  phone.repo.store.read((s) => s.outbox).forEach((op) => (op.nextAttemptAt = 0));
  const retry = await phone.sync.sync();
  assert.equal(retry.pushed, 6);
  assert.equal(phone.repo.pendingCount(), 0);
  assert.equal(adminQuery<{ n: number }[]>(DB, `select count(*) n from movements where user_id = '${user}'`)[0]?.n, 5, "5 gastos, ninguno duplicado");
});

test("Dos dispositivos editan sin conexión: se fusionan y ambos terminan iguales al servidor", { skip }, async () => {
  const user = newUser();
  const phone = await device(user, "telefono", psqlTransport(DB, user));
  const laptop = await device(user, "laptop", psqlTransport(DB, user));
  const account = uuidv7();
  const rent = uuidv7();
  await phone.repo.upsert("accounts", account, ACCOUNT);
  await phone.repo.upsert("movements", rent, expense(account, 120000, { description: "Alquiler" }));
  await phone.sync.sync();
  await laptop.sync.sync();
  assert.equal(laptop.repo.get("movements", rent)?.["description"], "Alquiler");

  await phone.repo.upsert("movements", rent, { description: "Alquiler diciembre" });
  await laptop.repo.upsert("movements", rent, { amount_minor: 125000 });
  await laptop.sync.sync();
  await phone.sync.sync();
  await laptop.sync.sync();
  for (const d of [phone, laptop]) {
    const row = d.repo.get("movements", rent);
    assert.equal(row?.["description"], "Alquiler diciembre");
    assert.equal(row?.["amount_minor"], 125000);
  }
});

test("Pago en un dispositivo y reprogramación en otro: se conserva el pago (regla 2)", { skip }, async () => {
  const user = newUser();
  const phone = await device(user, "telefono", psqlTransport(DB, user));
  const laptop = await device(user, "laptop", psqlTransport(DB, user));
  const account = uuidv7();
  const rent = uuidv7();
  await phone.repo.upsert("accounts", account, ACCOUNT);
  await phone.repo.upsert("movements", rent, expense(account, 120000));
  await phone.sync.sync();
  await laptop.sync.sync();
  await phone.repo.upsert("movements", rent, { status: "done", done_date: "2026-12-05" });
  await phone.sync.sync();
  await laptop.repo.upsert("movements", rent, { status: "pending", due_date: "2026-12-08" }); // sin haber visto el pago
  await laptop.sync.sync();
  await phone.sync.sync();
  for (const d of [phone, laptop]) {
    const row = d.repo.get("movements", rent);
    assert.equal(row?.["status"], "done");
    assert.equal(row?.["done_date"], "2026-12-05");
    assert.equal(row?.["due_date"], "2026-12-08");
  }
});

test("Un cambio rechazado se aparta para el usuario y no bloquea a los demás", { skip }, async () => {
  const user = newUser();
  const phone = await device(user, "telefono", psqlTransport(DB, user));
  const account = uuidv7();
  await phone.repo.upsert("accounts", account, ACCOUNT);
  await phone.repo.upsert("movements", uuidv7(), expense(account, 500, { currency: "USD" }));
  await phone.repo.upsert("movements", uuidv7(), expense(account, 12000, { description: "Internet" }));
  const report = await phone.sync.sync();
  assert.equal(report.pushed, 2);
  assert.equal(report.rejected, 1);
  const [rejected] = phone.repo.rejected();
  assert.match(rejected?.lastError ?? "", /moneda/);
  assert.equal(phone.repo.pendingCount(), 0, "el rechazado no se reintenta solo");
  await phone.repo.dismissRejected(rejected?.opId ?? "");
  assert.equal(phone.repo.rejected().length, 0);
});

test("Descarga por páginas: un dispositivo nuevo recibe todo, sin huecos ni repetidos", { skip }, async () => {
  const user = newUser();
  const phone = await device(user, "telefono", psqlTransport(DB, user));
  const account = uuidv7();
  await phone.repo.upsert("accounts", account, ACCOUNT);
  for (let i = 0; i < 23; i += 1) await phone.repo.upsert("movements", uuidv7(), expense(account, 100 + i));
  await phone.sync.sync();
  const repo = new Repository(await newStore(user, "tablet"));
  const report = await new Synchronizer(repo, psqlTransport(DB, user), { pageSize: 5 }).sync();
  assert.equal(repo.list("movements").length, 23);
  assert.equal(repo.list("accounts").length, 1);
  const sistema = adminQuery<{ n: number }[]>(DB, "select count(*)::int as n from public.categories where user_id is null")[0]!.n;
  assert.equal(repo.list("categories").length, sistema, "también recibe las categorías del sistema");
  assert.equal(report.pulled, 26 + sistema, "23 movimientos, 1 cuenta, perfil, configuración y categorías del sistema");
});

test("Reloj atrasado: un cambio hecho después de ver el del otro dispositivo gana (M3)", { skip }, async () => {
  const user = newUser();
  const phone = await device(user, "telefono", psqlTransport(DB, user));
  const old = await device(user, "tablet-vieja", psqlTransport(DB, user), () => Date.parse("2020-01-01T00:00:00Z"));
  const account = uuidv7();
  await phone.repo.upsert("accounts", account, ACCOUNT);
  await phone.repo.upsert("accounts", account, { name: "Nombre del teléfono" });
  await phone.sync.sync();
  await old.sync.sync();
  await old.repo.upsert("accounts", account, { name: "Nombre de la tablet" });
  const sent = old.repo.store.read((s) => s.outbox[0]?.hlc ?? "");
  assert.ok(sent > formatHlc(Date.parse("2026-01-01"), 0, "x"), "el reloj de la tablet avanzó al recibir los datos");
  await old.sync.sync();
  await phone.sync.sync();
  assert.equal(phone.repo.get("accounts", account)?.["name"], "Nombre de la tablet");
});

test("Convergencia: 3 dispositivos, 40 rondas al azar con fallas de red; todos terminan iguales al servidor", { skip }, async () => {
  let seed = 20261203;
  const random = (): number => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed / 2 ** 31;
  };
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
  const user = newUser();
  const faultFor = (): Fault => pick(["none", "none", "none", "offline", "lose-push-response", "lose-pull-response"] as const);
  const pending = ["telefono", "laptop", "tablet"].map((name) => device(user, name, faulty(psqlTransport(DB, user), faultFor)));
  const devices = await Promise.all(pending);
  const account = uuidv7();
  await devices[0]!.repo.upsert("accounts", account, ACCOUNT);
  await devices[0]!.sync.sync();
  const ids: string[] = [];

  for (let round = 0; round < 40; round += 1) {
    const d = pick(devices);
    const action = random();
    const known = ids.filter((id) => d.repo.get("movements", id) !== null);
    if (action < 0.35 || known.length === 0) {
      const id = uuidv7();
      ids.push(id);
      await d.repo.upsert("movements", id, expense(account, 100 + round, { description: `Gasto ${round}` }));
    } else if (action < 0.7) {
      await d.repo.upsert("movements", pick(known), pick([{ description: `Editado ${round}` }, { amount_minor: 500 + round }, { status: "done", done_date: "2026-12-06" }]));
    } else if (action < 0.8) {
      await d.repo.remove("movements", pick(known));
    } else {
      d.repo.store.read((s) => s.outbox).forEach((op) => (op.nextAttemptAt = 0));
      await d.sync.sync();
    }
  }

  // Red estable: varias rondas de sincronización en todos los dispositivos.
  const stable = psqlTransport(DB, user);
  const finals = devices.map((d) => new Synchronizer(d.repo, stable));
  for (let i = 0; i < 3; i += 1) {
    for (const [index, s] of finals.entries()) {
      devices[index]!.repo.store.read((st) => st.outbox).forEach((op) => (op.nextAttemptAt = 0));
      await s.sync();
    }
  }
  const server = adminQuery<{ id: string; description: string | null; amount_minor: number; status: string; deleted: boolean }[]>(DB,
    `select id, description, amount_minor, status, deleted_at is not null as deleted from movements where user_id = '${user}' order by id`);
  const live = server.filter((row) => !row.deleted);
  for (const d of devices) {
    assert.equal(d.repo.pendingCount(), 0);
    const local = d.repo.list("movements")
      .map((row) => ({ id: row.id, description: row["description"] ?? null, amount_minor: row["amount_minor"], status: row["status"] }))
      .sort((a, b) => (a.id < b.id ? -1 : 1));
    assert.deepEqual(local, live.map(({ deleted: _d, ...row }) => row));
  }
  assert.ok(ids.length >= 10 && server.some((row) => row.deleted) && live.length >= 5, "la prueba ejerció altas, ediciones y borrados");
  const unique = new Set(server.map((row) => row.id));
  assert.equal(unique.size, server.length, "ninguna fila duplicada en el servidor");
  assert.ok(ids.every((id) => unique.has(id)), "ningún gasto creado se perdió");
});

test("Cuenta eliminada desde otro dispositivo: el resto borra su base local al sincronizar", { skip }, async () => {
  const user = newUser();
  const phone = await device(user, "telefono", psqlTransport(DB, user));
  const laptop = await device(user, "laptop", psqlTransport(DB, user));
  await phone.repo.upsert("accounts", uuidv7(), ACCOUNT);
  await phone.sync.sync();
  await laptop.sync.sync();
  assert.equal(laptop.repo.list("accounts").length, 1);
  // El teléfono pide la eliminación y la Edge Function borra el usuario de auth.users.
  adminExec(DB, `delete from auth.users where id = '${user}';`);
  const report = await laptop.sync.sync();
  assert.equal(report.accountDeleted, true);
  assert.throws(() => laptop.repo.list("accounts"), /borrada/, "la base local de la laptop ya no existe");
});

const REGLA = (accountId: string) => ({
  name: "Alquiler", direction: "expense", amount_minor: 150000, currency: "PEN", source: "account", account_id: accountId,
  frequency: "monthly", interval: 1, by_month_day: 5, weekend_policy: "keep", start_date: "2026-12-05",
  status: "active", initial_status: "pending",
});

test("R13: dos dispositivos generan las mismas ocurrencias sin duplicarlas", { skip }, async () => {
  const user = newUser();
  const phone = await device(user, "telefono", psqlTransport(DB, user));
  const laptop = await device(user, "laptop", psqlTransport(DB, user));
  const account = uuidv7();
  const rule = uuidv7();
  await phone.repo.upsert("accounts", account, ACCOUNT);
  await phone.repo.upsert("recurring_rules", rule, REGLA(account));
  await phone.sync.sync();
  await laptop.sync.sync();
  // Los dos generan sin haber visto lo que generó el otro.
  assert.equal((await generarOcurrencias(phone.repo, "2026-12-04")).creados, 12);
  assert.equal((await generarOcurrencias(laptop.repo, "2026-12-04")).creados, 12);
  await phone.sync.sync();
  await laptop.sync.sync();
  await phone.sync.sync();
  const filas = adminQuery<{ n: number; fechas: number }[]>(DB,
    `select count(*)::int as n, count(distinct occurrence_date)::int as fechas from public.movements where recurring_rule_id = '${rule}' and deleted_at is null`);
  assert.deepEqual(filas, [{ n: 12, fechas: 12 }]);
  assert.equal(phone.repo.list("movements").length, 12);
  assert.equal(laptop.repo.list("movements").length, 12);
});

test("R13: un pago marcado como realizado no se pierde si otro dispositivo regenera", { skip }, async () => {
  const user = newUser();
  const phone = await device(user, "telefono", psqlTransport(DB, user));
  const account = uuidv7();
  const rule = uuidv7();
  await phone.repo.upsert("accounts", account, ACCOUNT);
  await phone.repo.upsert("recurring_rules", rule, REGLA(account));
  await generarOcurrencias(phone.repo, "2026-12-04");
  const diciembre = await occurrenceId(rule, "2026-12-05");
  await phone.repo.upsert("movements", diciembre, { status: "done", done_date: "2026-12-05" });
  await phone.sync.sync();
  // Un dispositivo nuevo recibe solo la regla (como si hubiera bajado antes que los movimientos)
  // y la regenera: su ocurrencia "pendiente" llega después del pago.
  const tablet = await device(user, "tablet", psqlTransport(DB, user));
  await tablet.repo.upsert("accounts", account, ACCOUNT);
  await tablet.repo.upsert("recurring_rules", rule, REGLA(account));
  await generarOcurrencias(tablet.repo, "2026-12-04");
  await tablet.sync.sync();
  const fila = adminQuery<{ status: string; done_date: string }[]>(DB,
    `select status, done_date::text from public.movements where id = '${diciembre}'`);
  assert.deepEqual(fila, [{ status: "done", done_date: "2026-12-05" }]);
  assert.equal(tablet.repo.get("movements", diciembre)?.status, "done");
});

test("Fase 6: préstamo con cuotas guardadas y compra en cuotas pasan las reglas de la base", { skip }, async () => {
  const user = newUser();
  const phone = await device(user, "telefono", psqlTransport(DB, user));
  const account = uuidv7();
  const prestamo = uuidv7();
  const regla = uuidv7();
  const tarjeta = uuidv7();
  const compra = uuidv7();
  await phone.repo.upsert("accounts", account, ACCOUNT);
  await phone.repo.upsert("liabilities", prestamo, { name: "Préstamo personal", currency: "PEN", principal_minor: 500000, received_date: "2026-12-01", account_id: account });
  await phone.repo.upsert("transfers", uuidv7(), { kind: "loan_disbursement", status: "done", from_liability_id: prestamo, to_account_id: account, amount_from_minor: 500000, amount_to_minor: 500000, currency_from: "PEN", currency_to: "PEN", due_date: "2026-12-01", done_date: "2026-12-01" });
  await phone.repo.upsert("recurring_rules", regla, {
    name: "Préstamo personal", direction: "expense", amount_minor: 47000, currency: "PEN", source: "account", account_id: account, liability_id: prestamo,
    principal_minor: 42000, interest_minor: 4500, fee_minor: 500, frequency: "monthly", interval: 1, by_month_day: 20, weekend_policy: "keep",
    start_date: "2026-12-20", status: "active", initial_status: "pending",
  });
  await generarOcurrencias(phone.repo, "2026-12-04");
  await phone.repo.upsert("credit_cards", tarjeta, { name: "Visa", currency: "PEN", opening_debt_minor: 0, opening_debt_date: "2026-12-01", closing_day: 20, due_day: 5 });
  await phone.repo.upsert("movements", compra, { direction: "expense", status: "done", amount_minor: 90000, currency: "PEN", source: "card", card_id: tarjeta, due_date: "2026-12-10", done_date: "2026-12-10", charge_kind: "purchase" });
  await phone.repo.upsert("card_installment_plans", uuidv7(), { card_id: tarjeta, purchase_movement_id: compra, n_installments: 3, principal_minor: 90000, total_minor: 90000 });
  const r = await phone.sync.sync();
  assert.equal(r.error, undefined, String(r.error));
  assert.equal(phone.repo.rejected().length, 0, JSON.stringify(phone.repo.rejected()));
  const filas = adminQuery<{ t: number; m: number }[]>(DB,
    `select (select count(*)::int from public.transfers where to_liability_id = '${prestamo}') as t, (select count(*)::int from public.movements where liability_id = '${prestamo}') as m`);
  assert.deepEqual(filas, [{ t: 12, m: 24 }]);
});
