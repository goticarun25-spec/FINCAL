/**
 * Sincronizador (sección 7, "Flujo de una sincronización"):
 *   1. Enviar la cola en lotes de hasta 100 operaciones a sync_push.
 *   2. Confirmar: borrar de la cola solo las operaciones que el servidor confirmó; apartar las
 *      rechazadas para mostrarlas al usuario.
 *   3. Recibir: sync_pull desde la última revisión, por páginas.
 *   4. Aplicar: fusionar las filas recibidas. Un campo con un cambio local todavía en la cola
 *      conserva el valor local (el servidor decidirá al recibirlo).
 *   5. Recalcular: lo hace la app con el motor después de cada sincronización.
 *
 * Seguro ante cierres: si la app muere después de enviar y antes de confirmar, el siguiente
 * envío repite los mismos op_id y el servidor responde sin aplicarlos otra vez.
 */
import type { Repository } from "./repository.ts";
import { SERVER_COLUMNS } from "./repository.ts";
import { rowKey, type Fields, type JsonValue, type LocalRow, type OutboxOp, type StoreState } from "./store.ts";

export interface WireOp {
  readonly op_id: string;
  readonly table: string;
  readonly row_id: string;
  readonly kind: "upsert" | "delete";
  readonly hlc: string;
  readonly fields: Fields;
  readonly base_hlc: Record<string, string | null>;
}

export interface PushResult {
  readonly op_id: string;
  readonly status: "applied" | "rejected";
  readonly rev?: number;
  readonly code?: string;
  readonly error?: string;
  readonly discarded?: Fields;
  readonly duplicate?: boolean;
}

export interface PullPage {
  readonly rows: readonly { readonly table: string; readonly row: Record<string, JsonValue> }[];
  readonly next_rev: number;
  readonly has_more: boolean;
}

export interface SyncTransport {
  push(ops: readonly WireOp[]): Promise<readonly PushResult[]>;
  pull(since: number, pageSize: number): Promise<PullPage>;
}

/** Fallo de red o del servidor: se reintenta con espera creciente. */
export class NetworkError extends Error {}

/**
 * La cuenta fue eliminada (o está por eliminarse) desde otro dispositivo: el servidor responde
 * FC404. El dispositivo borra su base local (sección 7, "Multiusuario en el dispositivo").
 */
export class AccountDeletedError extends Error {}

export interface SyncReport {
  readonly pushed: number;
  readonly rejected: number;
  readonly pulled: number;
  /** Operaciones que esperan su próximo reintento. */
  readonly waiting: number;
  readonly error?: string;
  /** La cuenta ya no existe: la base local fue borrada. La app vuelve a la pantalla de inicio. */
  readonly accountDeleted?: boolean;
}

/** Espera antes del reintento n: 2 s, 4 s, 8 s… hasta 5 minutos. */
export function retryDelay(attempts: number): number {
  return Math.min(2000 * 2 ** Math.max(0, attempts - 1), 5 * 60 * 1000);
}

export class Synchronizer {
  private running: Promise<SyncReport> | null = null;
  private readonly repo: Repository;
  private readonly transport: SyncTransport;
  private readonly options: { now?: () => number; batchSize?: number; pageSize?: number };

  constructor(repo: Repository, transport: SyncTransport, options: { now?: () => number; batchSize?: number; pageSize?: number } = {}) {
    this.repo = repo;
    this.transport = transport;
    this.options = options;
  }

  /** Una sincronización completa. Si ya hay una en curso, devuelve esa misma. */
  sync(): Promise<SyncReport> {
    this.running ??= this.run().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private now(): number {
    return (this.options.now ?? Date.now)();
  }

  private async run(): Promise<SyncReport> {
    try {
      return await this.runSteps();
    } catch (error) {
      if (!(error instanceof AccountDeletedError)) throw error;
      await this.repo.store.destroy();
      return { pushed: 0, rejected: 0, pulled: 0, waiting: 0, accountDeleted: true, error: error.message };
    }
  }

  private async runSteps(): Promise<SyncReport> {
    let pushed = 0;
    let rejected = 0;
    try {
      // 1 y 2: enviar y confirmar, lote por lote.
      for (;;) {
        const batch = this.nextBatch();
        if (batch.length === 0) break;
        let results: readonly PushResult[];
        try {
          results = await this.transport.push(batch.map(toWire));
        } catch (error) {
          if (error instanceof AccountDeletedError) throw error;
          await this.deferBatch(batch, error);
          return { pushed, rejected, pulled: 0, waiting: this.repo.pendingCount(), error: message(error) };
        }
        const byId = new Map(results.map((result) => [result.op_id, result] as const));
        await this.repo.store.write((draft) => {
          draft.outbox = draft.outbox.flatMap((op) => {
            const result = byId.get(op.opId);
            if (!result || op.state !== "pending") return [op];
            if (result.status === "applied") {
              pushed += 1;
              // En la misma transacción: la fila ya está en el servidor con esta revisión.
              const row = draft.rows[rowKey(op.table, op.rowId)];
              if (row && typeof result.rev === "number" && (row.rev === null || result.rev > row.rev)) row.rev = result.rev;
              return [];
            }
            rejected += 1;
            const marked: OutboxOp = { ...op, state: "rejected", lastError: result.error ?? "Rechazada" };
            if (result.code !== undefined) marked.errorCode = result.code;
            return [marked];
          });
        });
        if (batch.every((op) => !byId.has(op.opId))) break; // respuesta incompleta: no insistir en bucle
      }

      // 3 y 4: recibir y aplicar, página por página.
      let pulled = 0;
      for (;;) {
        const since = this.repo.store.read((s) => s.meta.lastPulledRev);
        let page: PullPage;
        try {
          page = await this.transport.pull(since, this.options.pageSize ?? 500);
        } catch (error) {
          if (error instanceof AccountDeletedError) throw error;
          return { pushed, rejected, pulled, waiting: this.repo.pendingCount(), error: message(error) };
        }
        await this.repo.store.write((draft) => {
          for (const { table, row } of page.rows) this.applyServerRow(draft, table, row);
          draft.meta.lastPulledRev = Math.max(draft.meta.lastPulledRev, page.next_rev);
          draft.meta.hlc = this.repo.clock.state();
        });
        pulled += page.rows.length;
        if (!page.has_more) break;
      }
      return { pushed, rejected, pulled, waiting: this.repo.pendingCount() };
    } catch (error) {
      if (error instanceof AccountDeletedError) throw error;
      return { pushed, rejected, pulled: 0, waiting: this.repo.pendingCount(), error: message(error) };
    }
  }

  /** Operaciones pendientes en orden, si ya pasó su espera de reintento. */
  private nextBatch(): OutboxOp[] {
    const now = this.now();
    return this.repo.store.read((s) => {
      const pending = s.outbox.filter((op) => op.state === "pending");
      const first = pending[0];
      if (!first || first.nextAttemptAt > now) return [];
      return structuredClone(pending.slice(0, this.options.batchSize ?? 100));
    });
  }

  private async deferBatch(batch: readonly OutboxOp[], error: unknown): Promise<void> {
    const ids = new Set(batch.map((op) => op.opId));
    const now = this.now();
    await this.repo.store.write((draft) => {
      for (const op of draft.outbox) {
        if (!ids.has(op.opId)) continue;
        op.attempts += 1;
        op.nextAttemptAt = now + retryDelay(op.attempts);
        op.lastError = message(error);
      }
    });
  }

  private applyServerRow(draft: StoreState, table: string, row: Record<string, JsonValue>): void {
    const id = String(row["id"]);
    const key = rowKey(table, id);
    const local = draft.rows[key];
    const serverHlc = (row["field_hlc"] ?? {}) as Record<string, string>;
    for (const value of Object.values(serverHlc)) {
      if (typeof value === "string") this.repo.clock.receive(value, { trusted: true });
    }
    const fields: Fields = {};
    for (const [column, value] of Object.entries(row)) {
      if (!SERVER_COLUMNS.has(column)) fields[column] = value;
    }
    const next: LocalRow = {
      table,
      id,
      fields,
      fieldHlc: { ...serverHlc },
      rev: typeof row["rev"] === "number" ? row["rev"] : Number(row["rev"]),
      deletedAt: (row["deleted_at"] as string | null) ?? null,
    };
    // Cambios locales que todavía no llegan al servidor: se conservan hasta que respondan.
    const pending = draft.outbox.filter((op) => op.state === "pending" && op.table === table && op.rowId === id);
    if (local) {
      for (const op of pending) {
        for (const field of Object.keys(op.fields)) {
          next.fields[field] = local.fields[field] ?? null;
          const hlc = local.fieldHlc[field];
          if (hlc !== undefined) next.fieldHlc[field] = hlc;
        }
        if (op.kind === "delete" && next.deletedAt === null) next.deletedAt = local.deletedAt;
      }
    }
    draft.rows[key] = next;
  }
}

function toWire(op: OutboxOp): WireOp {
  return { op_id: op.opId, table: op.table, row_id: op.rowId, kind: op.kind, hlc: op.hlc, fields: op.fields, base_hlc: op.baseHlc };
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Cliente mínimo de Supabase que necesita el transporte (supabase-js lo cumple). */
export interface RpcClient {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
}

/** Transporte con Supabase: llama a las funciones sync_push y sync_pull de la base. */
export function supabaseTransport(client: RpcClient): SyncTransport {
  const call = async <T>(fn: string, args: Record<string, unknown>): Promise<T> => {
    let response: Awaited<ReturnType<RpcClient["rpc"]>>;
    try {
      response = await client.rpc(fn, args);
    } catch (error) {
      throw new NetworkError(message(error));
    }
    if (response.error) {
      if (response.error.code === "FC404") throw new AccountDeletedError(response.error.message);
      throw new NetworkError(response.error.message);
    }
    return response.data as T;
  };
  return {
    push: (ops) => call<PushResult[]>("sync_push", { ops }),
    pull: (since, pageSize) => call<PullPage>("sync_pull", { since, page_size: pageSize }),
  };
}
