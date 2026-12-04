/**
 * Contrato de la base local IndexedDB (app web): el mismo que cumple FileStore.
 * Usa un IndexedDB simulado (fake-indexeddb) que sigue la especificación del navegador.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { databaseName, IndexedDbStore } from "../src/indexeddb-store.ts";
import { PendingChangesError, Repository } from "../src/repository.ts";

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

test("IndexedDB: una base por usuario, con el user_id en el nombre", () => {
  assert.equal(databaseName(USER), `fincal-${USER}`);
  assert.throws(() => databaseName("../otro"), /user_id inválido/);
});

test("IndexedDB: el cambio y su operación en la cola sobreviven a cerrar y reabrir el navegador", async () => {
  const idb = new IDBFactory();
  const repo = new Repository(await IndexedDbStore.open(idb, USER, "navegador"));
  await repo.upsert("accounts", "a1", { name: "Cuenta sueldo" });
  const reopened = await IndexedDbStore.open(idb, USER, "navegador");
  assert.deepEqual(reopened.read((s) => s.rows["accounts:a1"]?.fields), { name: "Cuenta sueldo" });
  assert.equal(reopened.read((s) => s.outbox.length), 1);
  assert.ok(reopened.read((s) => s.meta.hlc.wall) > 0, "el reloj HLC también se guarda");
});

test("IndexedDB: si la transacción falla, no cambia nada (ni en memoria ni guardado)", async () => {
  const idb = new IDBFactory();
  const store = await IndexedDbStore.open(idb, USER, "navegador");
  await assert.rejects(store.write((draft) => {
    draft.meta.lastPulledRev = 99;
    throw new Error("falla a mitad");
  }));
  assert.equal(store.read((s) => s.meta.lastPulledRev), 0);
  assert.equal((await IndexedDbStore.open(idb, USER, "navegador")).read((s) => s.meta.lastPulledRev), 0);
});

test("IndexedDB: dos cambios a la vez no se pisan", async () => {
  const idb = new IDBFactory();
  const repo = new Repository(await IndexedDbStore.open(idb, USER, "navegador"));
  await Promise.all([repo.upsert("accounts", "a1", { name: "Uno" }), repo.upsert("accounts", "a2", { name: "Dos" })]);
  const reopened = await IndexedDbStore.open(idb, USER, "navegador");
  assert.deepEqual(Object.keys(reopened.read((s) => s.rows)).sort(), ["accounts:a1", "accounts:a2"]);
  assert.equal(reopened.read((s) => s.outbox.length), 2);
});

test("IndexedDB: otra persona en el mismo navegador abre su propia base, vacía", async () => {
  const idb = new IDBFactory();
  const mine = new Repository(await IndexedDbStore.open(idb, USER, "navegador"));
  await mine.upsert("accounts", "a1", { name: "Mía" });
  const theirs = await IndexedDbStore.open(idb, OTHER, "navegador");
  assert.equal(theirs.read((s) => Object.keys(s.rows).length), 0);
  assert.equal(theirs.read((s) => s.meta.userId), OTHER);
});

test("IndexedDB: cerrar sesión avisa de cambios pendientes y luego borra la base del navegador", async () => {
  const idb = new IDBFactory();
  const repo = new Repository(await IndexedDbStore.open(idb, USER, "navegador"));
  await repo.upsert("accounts", "a1", { name: "Cuenta sueldo" });
  await assert.rejects(repo.signOut({ discardPending: false }), PendingChangesError);
  await repo.signOut({ discardPending: true });
  const fresh = await IndexedDbStore.open(idb, USER, "navegador");
  assert.equal(fresh.read((s) => Object.keys(s.rows).length), 0, "no queda nada del usuario");
});
