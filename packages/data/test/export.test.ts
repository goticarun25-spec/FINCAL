/**
 * Archivo de exportación (derecho de acceso y portabilidad): ZIP válido, CSV que Excel abre sin
 * ejecutar fórmulas, y datos reales del usuario tomados de la base con export_my_data.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildExportZip, buildZip, crc32, toCsv, type ExportPayload } from "../../../supabase/functions/_shared/export.ts";
import { uuidv7 } from "../src/ids.ts";
import { Repository } from "../src/repository.ts";
import { MemoryStore } from "../src/store.ts";
import { Synchronizer } from "../src/sync.ts";
import { createUser, pgAvailable, psqlTransport, rpcAsUser, setupDatabase } from "./pg.ts";

/** Lee el ZIP con la biblioteca estándar de Python, independiente de nuestro código. */
function readZip(bytes: Uint8Array): Record<string, string> {
  const dir = mkdtempSync(join(tmpdir(), "fincal-zip-"));
  const path = join(dir, "export.zip");
  writeFileSync(path, bytes);
  const script = "import zipfile,json,sys\nz=zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\nprint(json.dumps({n: z.read(n).decode('utf-8') for n in z.namelist()}))";
  return JSON.parse(execFileSync("python3", ["-c", script, path], { encoding: "utf8" })) as Record<string, string>;
}

function parseCsv(text: string): string[][] {
  const script = "import csv,io,json,sys\nprint(json.dumps(list(csv.reader(io.StringIO(sys.stdin.read().lstrip('\\ufeff'))))))";
  return JSON.parse(execFileSync("python3", ["-c", script], { input: text, encoding: "utf8" })) as string[][];
}

test("CRC-32: coincide con el valor de referencia", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
});

test("ZIP: lo abre una implementación independiente, con nombres y textos en UTF-8", () => {
  const encoder = new TextEncoder();
  const zip = buildZip([{ name: "año/señal.txt", data: encoder.encode("Préstamo · S/ 1,200") }, { name: "vacío.txt", data: new Uint8Array() }], new Date("2026-12-03T15:00:00Z"));
  assert.deepEqual(readZip(zip), { "año/señal.txt": "Préstamo · S/ 1,200", "vacío.txt": "" });
});

test("CSV: comillas, saltos de línea, tildes y protección contra fórmulas", () => {
  const csv = toCsv([
    { description: 'Menú "del día", 2 platos', notes: "línea 1\nlínea 2", amount_minor: -500 },
    { description: "=HYPERLINK(\"http://x\")", notes: null, extra: { a: 1 } },
  ]);
  assert.ok(csv.startsWith("﻿"), "BOM para que Excel lea UTF-8");
  assert.deepEqual(parseCsv(csv), [
    ["description", "notes", "amount_minor", "extra"],
    ['Menú "del día", 2 platos', "línea 1\nlínea 2", "-500", ""],
    ["'=HYPERLINK(\"http://x\")", "", "", '{"a":1}'],
  ]);
});

const available = pgAvailable();
test("Exportación real: el ZIP tiene los datos del usuario y nada de otra persona", { skip: available ? false : "PostgreSQL no disponible" }, async () => {
  const DB = "fincal_data_export";
  setupDatabase(DB);
  const user = "e1111111-0000-4000-8000-000000000001";
  const other = "e2222222-0000-4000-8000-000000000002";
  createUser(DB, user);
  createUser(DB, other);
  for (const [id, name] of [[user, "Cuenta de Ana"], [other, "Cuenta de Beto"]] as const) {
    const repo = new Repository(new MemoryStore(id, "telefono"));
    const account = uuidv7();
    await repo.upsert("accounts", account, { name, currency: "PEN", opening_balance_minor: 100000, opening_date: "2026-12-01" });
    await repo.upsert("movements", uuidv7(), { direction: "expense", status: "pending", amount_minor: 12000, currency: "PEN", source: "account", account_id: account, due_date: "2026-12-10", description: "Internet" });
    await new Synchronizer(repo, psqlTransport(DB, id)).sync();
  }
  const payload = rpcAsUser<ExportPayload>(DB, user, "public.export_my_data()");
  const files = readZip(buildExportZip(payload, new Date("2026-12-03T15:00:00Z")).bytes);
  assert.ok("LEEME.txt" in files && "datos.json" in files);
  assert.ok(files["LEEME.txt"]?.includes("céntimos"));
  const accounts = parseCsv(files["csv/accounts.csv"] ?? "");
  assert.equal(accounts.length, 2, "encabezado y una cuenta");
  assert.ok(accounts[1]?.includes("Cuenta de Ana"));
  assert.ok(!JSON.stringify(files).includes("Cuenta de Beto"), "nada de otra persona");
  assert.equal(parseCsv(files["csv/movements.csv"] ?? "")[1]?.[(parseCsv(files["csv/movements.csv"] ?? "")[0] ?? []).indexOf("amount_minor")], "12000");
});
