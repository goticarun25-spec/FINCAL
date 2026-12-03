/**
 * Base PostgreSQL real para las pruebas de sincronización: crea una base nueva con la imitación
 * de Supabase y las migraciones, y un transporte que llama a sync_push y sync_pull como lo haría
 * la app (rol `authenticated` y el token del usuario).
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { AccountDeletedError, NetworkError, type PullPage, type PushResult, type SyncTransport, type WireOp } from "../src/sync.ts";

const ROOT = join(import.meta.dirname, "..", "..", "..");

function psql(db: string, sql: string): string {
  return execFileSync("psql", ["-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-d", db], { input: sql, encoding: "utf8" });
}

export function pgAvailable(): boolean {
  try {
    psql("postgres", "select 1");
    return true;
  } catch {
    return false;
  }
}

export function setupDatabase(db: string): void {
  psql("postgres", `drop database if exists ${db}; create database ${db};`);
  psql(db, readFileSync(join(ROOT, "supabase/tests/00_supabase_shim.sql"), "utf8"));
  const dir = join(ROOT, "supabase/migrations");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    psql(db, readFileSync(join(dir, file), "utf8"));
  }
}

export function createUser(db: string, userId: string): void {
  psql(db, `insert into auth.users (id, email) values ('${userId}', '${userId}@prueba.pe') on conflict do nothing;`);
}

/** Ejecuta SQL como administrador (sin RLS): lo que hacen las Edge Functions con la llave de servicio. */
export function adminExec(db: string, sql: string): void {
  psql(db, sql);
}

/** Consulta como administrador (sin RLS), para verificar el estado del servidor. */
export function adminQuery<T>(db: string, sql: string): T {
  const out = psql(db, `select coalesce(jsonb_agg(q), '[]')::text from (${sql}) q;`).trim();
  return JSON.parse(out.split("\n").at(-1) ?? "[]") as T;
}

const asUser = (userId: string, call: string): string =>
  `set role authenticated; select set_config('request.jwt.claims', '{"sub":"${userId}","role":"authenticated"}', false) is null; select (${call})::text;`;

const DOLLAR = "$fincal_json$";

/** Transporte real contra PostgreSQL, como supabaseTransport pero por psql. */
export function psqlTransport(db: string, userId: string): SyncTransport {
  const run = <T>(call: string): T => {
    let out: string;
    try {
      out = psql(db, asUser(userId, call));
    } catch (error) {
      const text = (error as Error).message;
      if (text.includes("Cuenta eliminada")) throw new AccountDeletedError(text);
      throw new NetworkError(text);
    }
    return JSON.parse(out.trim().split("\n").at(-1) ?? "null") as T;
  };
  return {
    async push(ops: readonly WireOp[]): Promise<readonly PushResult[]> {
      return run<PushResult[]>(`public.sync_push(${DOLLAR}${JSON.stringify(ops)}${DOLLAR}::jsonb)`);
    },
    async pull(since: number, pageSize: number): Promise<PullPage> {
      return run<PullPage>(`public.sync_pull(${since}, ${pageSize})`);
    },
  };
}

/** Llama a una función de la base como el usuario (rol authenticated, con su token). */
export function rpcAsUser<T>(db: string, userId: string, call: string): T {
  return JSON.parse(psql(db, asUser(userId, call)).trim().split("\n").at(-1) ?? "null") as T;
}

export type Fault = "none" | "offline" | "lose-push-response" | "lose-pull-response";

/** Envuelve un transporte para simular fallas de red. */
export function faulty(transport: SyncTransport, next: () => Fault): SyncTransport {
  return {
    async push(ops) {
      const fault = next();
      if (fault === "offline") throw new NetworkError("Sin conexión");
      const result = await transport.push(ops);
      if (fault === "lose-push-response") throw new NetworkError("Se perdió la respuesta");
      return result;
    },
    async pull(since, pageSize) {
      const fault = next();
      if (fault === "offline") throw new NetworkError("Sin conexión");
      const result = await transport.pull(since, pageSize);
      if (fault === "lose-pull-response") throw new NetworkError("Se perdió la respuesta");
      return result;
    },
  };
}
