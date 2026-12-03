import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FileStore, storePath } from "../src/file-store.ts";
import { compareHlc, formatHlc, HybridLogicalClock, MAX_DRIFT_MS, parseHlc } from "../src/hlc.ts";
import { FINCAL_NAMESPACE, occurrenceId, uuidv5, uuidv7 } from "../src/ids.ts";
import { PendingChangesError, Repository } from "../src/repository.ts";
import { MemoryStore } from "../src/store.ts";
import { retryDelay } from "../src/sync.ts";

const USER = "11111111-1111-4111-8111-111111111111";

test("HLC: mismo formato que el servidor y orden como texto", () => {
  const value = formatHlc(1_764_770_400_000, 3, "telefono");
  assert.equal(value, "001764770400000:00003:telefono");
  assert.deepEqual(parseHlc(value), { wall: 1_764_770_400_000, counter: 3, node: "telefono" });
  assert.ok(compareHlc(formatHlc(9, 0, "a"), formatHlc(10, 0, "a")) < 0);
});

test("HLC: nunca retrocede, aunque la hora del dispositivo vuelva atrás", () => {
  let now = 1_000_000;
  const clock = new HybridLogicalClock("telefono", () => now);
  const a = clock.tick();
  now = 500_000; // el usuario atrasó la hora
  const b = clock.tick();
  const c = clock.tick();
  assert.ok(compareHlc(a, b) < 0 && compareHlc(b, c) < 0);
  assert.equal(parseHlc(c).wall, 1_000_000);
});

test("HLC: al recibir un valor remoto avanza; uno adelantado más de 5 min se ignora", () => {
  const now = 1_000_000;
  const clock = new HybridLogicalClock("laptop", () => now);
  clock.receive(formatHlc(1_200_000, 7, "telefono"));
  assert.ok(compareHlc(clock.tick(), formatHlc(1_200_000, 7, "telefono")) > 0);
  const before = clock.state();
  clock.receive(formatHlc(now + MAX_DRIFT_MS + 1_000_000, 0, "reloj-mal"));
  assert.deepEqual(clock.state(), before);
});

test("HLC: el estado guardado mantiene el orden tras un reinicio", () => {
  const first = new HybridLogicalClock("telefono", () => 5_000);
  const last = first.tick();
  const restarted = new HybridLogicalClock("telefono", () => 1_000, first.state());
  assert.ok(compareHlc(restarted.tick(), last) > 0);
});

test("UUIDv7: versión 7, variante RFC y orden por tiempo", () => {
  const a = uuidv7(1_000);
  const b = uuidv7(2_000);
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.ok(a < b);
  assert.notEqual(uuidv7(1_000), uuidv7(1_000));
});

test("UUIDv5: coincide con el vector de la RFC 4122 y es determinista", async () => {
  assert.equal(await uuidv5("6ba7b810-9dad-11d1-80b4-00c04fd430c8", "www.example.com"), "2ed6657d-e927-568b-95e1-2665a8aea6a2");
  const id = await occurrenceId("d0000000-0000-4000-8000-0000000000e1", "2026-12-15");
  assert.equal(id, await occurrenceId("d0000000-0000-4000-8000-0000000000e1", "2026-12-15"));
  assert.notEqual(id, await occurrenceId("d0000000-0000-4000-8000-0000000000e1", "2027-01-15"));
  assert.match(FINCAL_NAMESPACE, /^[0-9a-f-]{36}$/);
});

test("Repositorio: el cambio y su operación se guardan juntos; si algo falla, ninguno", async () => {
  const store = new MemoryStore(USER, "telefono");
  const repo = new Repository(store, () => 1_000);
  await repo.upsert("accounts", "a1", { name: "Sueldo", currency: "PEN" });
  assert.equal(repo.pendingCount(), 1);
  const outbox = store.read((s) => s.outbox);
  assert.deepEqual(outbox[0]?.baseHlc, { name: null, currency: null });
  await repo.upsert("accounts", "a1", { name: "Cuenta sueldo" });
  assert.equal(store.read((s) => s.outbox[1]?.baseHlc["name"]), outbox[0]?.hlc);
  await assert.rejects(repo.upsert("accounts", "a1", { rev: 9 }), /Campos de servidor/);
  await assert.rejects(store.write((draft) => {
    draft.outbox.push({ ...structuredClone(draft.outbox[0]!), opId: "x" });
    throw new Error("falla a mitad de la transacción");
  }));
  assert.equal(repo.pendingCount(), 2);
  assert.equal(repo.get("accounts", "a1")?.["name"], "Cuenta sueldo");
  await repo.remove("accounts", "a1");
  assert.equal(repo.get("accounts", "a1"), null);
  await assert.rejects(repo.upsert("accounts", "a1", { name: "Revive" }), /borrada/);
});

test("Base por usuario: otro usuario nunca abre el archivo de la anterior", async () => {
  const dir = mkdtempSync(join(tmpdir(), "fincal-"));
  const other = "22222222-2222-4222-8222-222222222222";
  const store = FileStore.open(dir, USER, "telefono");
  await new Repository(store).upsert("accounts", "a1", { name: "Privada" });
  assert.notEqual(storePath(dir, USER), storePath(dir, other));
  const otherStore = FileStore.open(dir, other, "telefono");
  assert.equal(otherStore.read((s) => Object.keys(s.rows).length), 0);
  writeFileSync(storePath(dir, other), JSON.stringify(store.read((s) => s)));
  assert.throws(() => FileStore.open(dir, other, "telefono"), /otro usuario/);
});

test("Cierre de sesión: con cambios pendientes pide confirmar; después borra la base local", async () => {
  const dir = mkdtempSync(join(tmpdir(), "fincal-"));
  const repo = new Repository(FileStore.open(dir, USER, "telefono"));
  await repo.upsert("accounts", "a1", { name: "Sueldo" });
  await assert.rejects(repo.signOut({ discardPending: false }), (error: unknown) => error instanceof PendingChangesError && error.pending === 1);
  await repo.signOut({ discardPending: true });
  assert.equal(FileStore.open(dir, USER, "telefono").read((s) => Object.keys(s.rows).length), 0);
});

test("Reintentos con espera creciente: 2 s, 4 s, 8 s… hasta 5 min", () => {
  assert.deepEqual([1, 2, 3, 4].map(retryDelay), [2000, 4000, 8000, 16000]);
  assert.equal(retryDelay(20), 300_000);
});
