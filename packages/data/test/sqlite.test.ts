/**
 * Contrato de la base local SQLite (app de Android e iOS): el mismo que cumplen FileStore e
 * IndexedDbStore. Se prueba con SQLite real (node:sqlite) en archivos temporales.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SqliteStore, type FabricaSqlite } from "../src/sqlite-store.ts";
import { PendingChangesError, Repository } from "../src/repository.ts";

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

function fabrica(): FabricaSqlite & { dir: string } {
  const dir = mkdtempSync(join(tmpdir(), "fincal-sqlite-"));
  return {
    dir,
    async abrir(nombre) {
      const db = new DatabaseSync(join(dir, `${nombre}.db`));
      return {
        async ejecutar(sql, valores = []) { db.prepare(sql).run(...valores); },
        async consultar(sql, valores = []) { return db.prepare(sql).all(...valores) as Record<string, unknown>[]; },
        async cerrar() { db.close(); },
      };
    },
    async borrar(nombre) { rmSync(join(dir, `${nombre}.db`), { force: true }); },
  };
}

test("SQLite: el cambio y su operación en la cola sobreviven a cerrar y reabrir la app", async () => {
  const f = fabrica();
  const store = await SqliteStore.open(f, USER, "telefono");
  const repo = new Repository(store);
  await repo.upsert("accounts", "a1", { name: "Cuenta sueldo" });
  const reopened = await SqliteStore.open(f, USER, "telefono");
  assert.deepEqual(reopened.read((s) => s.rows["accounts:a1"]?.fields), { name: "Cuenta sueldo" });
  assert.equal(reopened.read((s) => s.outbox.length), 1);
  assert.ok(reopened.read((s) => s.meta.hlc.wall) > 0, "el reloj HLC también se guarda");
});

test("SQLite: si la transacción falla, no cambia nada (ni en memoria ni guardado)", async () => {
  const f = fabrica();
  const store = await SqliteStore.open(f, USER, "telefono");
  await assert.rejects(store.write((draft) => { draft.meta.lastPulledRev = 99; throw new Error("falla a mitad"); }));
  assert.equal(store.read((s) => s.meta.lastPulledRev), 0);
  assert.equal((await SqliteStore.open(f, USER, "telefono")).read((s) => s.meta.lastPulledRev), 0);
});

test("SQLite: dos cambios a la vez no se pisan", async () => {
  const f = fabrica();
  const repo = new Repository(await SqliteStore.open(f, USER, "telefono"));
  await Promise.all([repo.upsert("accounts", "a1", { name: "Uno" }), repo.upsert("accounts", "a2", { name: "Dos" })]);
  const reopened = await SqliteStore.open(f, USER, "telefono");
  assert.deepEqual(Object.keys(reopened.read((s) => s.rows)).sort(), ["accounts:a1", "accounts:a2"]);
  assert.equal(reopened.read((s) => s.outbox.length), 2);
});

test("SQLite: otra persona en el mismo teléfono abre su propia base, vacía", async () => {
  const f = fabrica();
  const mine = new Repository(await SqliteStore.open(f, USER, "telefono"));
  await mine.upsert("accounts", "a1", { name: "Mía" });
  const theirs = await SqliteStore.open(f, OTHER, "telefono");
  assert.equal(theirs.read((s) => Object.keys(s.rows).length), 0);
  assert.equal(theirs.read((s) => s.meta.userId), OTHER);
});

test("SQLite: cerrar sesión avisa de cambios pendientes y luego borra el archivo de la base", async () => {
  const f = fabrica();
  const repo = new Repository(await SqliteStore.open(f, USER, "telefono"));
  await repo.upsert("accounts", "a1", { name: "Cuenta sueldo" });
  await assert.rejects(repo.signOut({ discardPending: false }), PendingChangesError);
  await repo.signOut({ discardPending: true });
  assert.equal(existsSync(join(f.dir, `fincal-${USER}.db`)), false, "no queda el archivo");
  const fresh = await SqliteStore.open(f, USER, "telefono");
  assert.equal(fresh.read((s) => Object.keys(s.rows).length), 0);
});
