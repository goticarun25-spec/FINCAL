/**
 * Proceso que se mata a la fuerza en las pruebas de cierre: registra gastos numerados sin parar
 * (n1, n2, n3…) y, si se pide, sincroniza cada pocos gastos. Al reiniciar continúa donde quedó.
 * Uso: node crash-worker.ts <carpeta> <user_id> <base> <write|write-sync>
 */
import { FileStore } from "../src/file-store.ts";
import { Repository } from "../src/repository.ts";
import { Synchronizer } from "../src/sync.ts";
import { psqlTransport } from "./pg.ts";

const [dir, userId, db, mode] = process.argv.slice(2) as [string, string, string, string];
const repo = new Repository(FileStore.open(dir, userId, "telefono"));
const sync = new Synchronizer(repo, psqlTransport(db, userId));
const account = `a${userId.slice(1)}`;

export const movementId = (k: number): string => `c${String(k).padStart(7, "0")}-0000-4000-8000-${userId.slice(-12)}`;

if (!repo.get("accounts", account)) {
  await repo.upsert("accounts", account, { name: "Cuenta", currency: "PEN", opening_balance_minor: 0, opening_date: "2026-12-01" });
}
let k = repo.list("movements").length;
process.stdout.write("listo\n");
for (;;) {
  k += 1;
  await repo.upsert("movements", movementId(k), {
    direction: "expense", status: "pending", amount_minor: k, currency: "PEN", source: "account",
    account_id: account, due_date: "2026-12-05", description: `n${k}`,
  });
  if (mode === "write-sync" && k % 3 === 0) await sync.sync();
}
