/**
 * Cierre forzado y reinicio (criterio de aprobación de la fase 3): se mata el proceso de la app
 * con SIGKILL en momentos al azar, mientras escribe y mientras sincroniza. Tras cada reinicio:
 * la base abre, ningún cambio quedó sin su operación en la cola y, al sincronizar, el servidor
 * tiene exactamente los gastos registrados: ni pérdidas ni duplicados.
 */
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { FileStore } from "../src/file-store.ts";
import { Repository } from "../src/repository.ts";
import { Synchronizer } from "../src/sync.ts";
import { adminQuery, createUser, pgAvailable, psqlTransport, setupDatabase } from "./pg.ts";

const DB = "fincal_data_crash";
const available = pgAvailable();
const skip = available ? false : "PostgreSQL no disponible";
const WORKER = join(import.meta.dirname, "crash-worker.ts");

before(() => {
  if (available) setupDatabase(DB);
});

async function runAndKill(dir: string, userId: string, mode: string, afterMs: number): Promise<void> {
  const child = spawn(process.execPath, [WORKER, dir, userId, DB, mode], { stdio: ["ignore", "pipe", "inherit"] });
  await new Promise<void>((resolve) => child.stdout.once("data", () => resolve()));
  await sleep(afterMs);
  child.kill("SIGKILL");
  await new Promise((resolve) => child.once("exit", resolve));
}

function checkLocal(dir: string, userId: string): number {
  const store = FileStore.open(dir, userId, "telefono"); // la base abre después del cierre forzado
  return store.read((s) => {
    const movements = Object.values(s.rows).filter((row) => row.table === "movements" && row.deletedAt === null);
    const numbers = movements.map((row) => Number(String(row.fields["description"]).slice(1))).sort((a, b) => a - b);
    numbers.forEach((n, i) => assert.equal(n, i + 1, "los gastos locales son n1…nK, sin huecos"));
    for (const row of movements) {
      const queued = s.outbox.some((op) => op.state === "pending" && op.rowId === row.id);
      assert.ok(row.rev !== null || queued, `el gasto ${String(row.fields["description"])} está en el servidor o en la cola`);
    }
    return numbers.length;
  });
}

for (const mode of ["write", "write-sync"] as const) {
  test(`Cierre forzado ${mode === "write" ? "mientras escribe" : "mientras escribe y sincroniza"}: 8 reinicios sin pérdidas ni duplicados`, { skip }, async () => {
    const userId = mode === "write" ? "b1111111-0000-4000-8000-000000000001" : "b2222222-0000-4000-8000-000000000002";
    createUser(DB, userId);
    const dir = mkdtempSync(join(tmpdir(), "fincal-crash-"));
    let total = 0;
    let previous = 0;
    for (let round = 0; round < 8; round += 1) {
      await runAndKill(dir, userId, mode, 150 + ((round * 137) % 600));
      total = checkLocal(dir, userId);
      assert.ok(total >= previous, "un reinicio nunca pierde gastos ya guardados");
      previous = total;
    }
    await sleep(500); // procesos psql huérfanos que todavía estaban enviando
    const repo = new Repository(FileStore.open(dir, userId, "telefono"));
    const sync = new Synchronizer(repo, psqlTransport(DB, userId));
    for (let i = 0; i < 3 && (i === 0 || repo.pendingCount() > 0); i += 1) {
      repo.store.read((s) => s.outbox).forEach((op) => (op.nextAttemptAt = 0));
      await sync.sync();
    }
    assert.equal(repo.pendingCount(), 0);
    const server = adminQuery<{ description: string }[]>(DB, `select description from movements where user_id = '${userId}' and deleted_at is null order by amount_minor`);
    assert.ok(total > 20, `la prueba registró suficientes gastos (${total})`);
    assert.equal(server.length, total, "el servidor tiene exactamente los gastos registrados");
    assert.deepEqual(server.map((row) => row.description), Array.from({ length: total }, (_, i) => `n${i + 1}`));
    if (mode === "write-sync") {
      const duplicates = adminQuery<{ n: number }[]>(DB, `select count(*) - count(distinct description) n from movements where user_id = '${userId}'`)[0]?.n;
      assert.equal(duplicates, 0);
    }
  });
}
