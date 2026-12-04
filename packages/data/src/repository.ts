/**
 * Repositorio local (sección 1, capa 4): la interfaz lee y escribe aquí, nunca en Supabase.
 *
 * Cada escritura, en una sola transacción de la base local:
 *   1. aplica el cambio a la fila (lo ves al instante, con o sin conexión);
 *   2. agrega la operación a la cola (outbox) con su op_id, su HLC y el HLC anterior de cada campo;
 *   3. guarda el estado del reloj, para que tras un reinicio no retroceda.
 */
import { HybridLogicalClock } from "./hlc.ts";
import { uuidv7 } from "./ids.ts";
import { rowKey, type Fields, type LocalRow, type LocalStore, type OutboxOp } from "./store.ts";

/** Columnas que fija el servidor y que el dispositivo nunca envía. */
export const SERVER_COLUMNS = new Set(["id", "user_id", "created_at", "updated_at", "deleted_at", "rev", "field_hlc"]);

export class PendingChangesError extends Error {
  readonly pending: number;

  constructor(pending: number) {
    super(`Hay ${pending} cambios sin sincronizar`);
    this.pending = pending;
  }
}

export class Repository {
  readonly clock: HybridLogicalClock;
  readonly store: LocalStore;
  private readonly now: () => number;

  constructor(store: LocalStore, now: () => number = Date.now) {
    this.store = store;
    this.now = now;
    const { deviceId, hlc } = store.read((s) => s.meta);
    this.clock = new HybridLogicalClock(deviceId, now, hlc);
  }

  get(table: string, id: string): (Fields & { id: string }) | null {
    return this.store.read((s) => {
      const row = s.rows[rowKey(table, id)];
      return row && row.deletedAt === null ? { ...structuredClone(row.fields), id } : null;
    });
  }

  /** La fila existe en este dispositivo, aunque esté borrada (un borrado no se vuelve a crear). */
  has(table: string, id: string): boolean {
    return this.store.read((s) => s.rows[rowKey(table, id)] !== undefined);
  }

  list(table: string): (Fields & { id: string })[] {
    return this.store.read((s) =>
      Object.values(s.rows)
        .filter((row) => row.table === table && row.deletedAt === null)
        .map((row) => ({ ...structuredClone(row.fields), id: row.id })),
    );
  }

  /** Crea o modifica una fila. Solo se envían los campos que cambian. */
  async upsert(table: string, id: string, fields: Fields): Promise<string> {
    const forbidden = Object.keys(fields).filter((field) => SERVER_COLUMNS.has(field));
    if (forbidden.length > 0) throw new RangeError(`Campos de servidor: ${forbidden.join(", ")}`);
    const hlc = this.clock.tick();
    const opId = uuidv7(this.now());
    await this.store.write((draft) => {
      const key = rowKey(table, id);
      const row: LocalRow = draft.rows[key] ?? { table, id, fields: {}, fieldHlc: {}, rev: null, deletedAt: null };
      if (row.deletedAt !== null) throw new Error("No se puede editar una fila borrada");
      const baseHlc: Record<string, string | null> = {};
      for (const [field, value] of Object.entries(fields)) {
        baseHlc[field] = row.fieldHlc[field] ?? null;
        row.fields[field] = value;
        row.fieldHlc[field] = hlc;
      }
      draft.rows[key] = row;
      draft.outbox.push(this.op(opId, table, id, "upsert", hlc, fields, baseHlc));
      draft.meta.hlc = this.clock.state();
    });
    return opId;
  }

  /** Borrado lógico: la fila desaparece aquí y el borrado viaja a los demás dispositivos. */
  async remove(table: string, id: string): Promise<string> {
    const hlc = this.clock.tick();
    const opId = uuidv7(this.now());
    await this.store.write((draft) => {
      const row = draft.rows[rowKey(table, id)];
      if (!row) throw new Error("La fila no existe");
      row.deletedAt = new Date(this.now()).toISOString();
      row.fieldHlc["deleted_at"] = hlc;
      draft.outbox.push(this.op(opId, table, id, "delete", hlc, {}, {}));
      draft.meta.hlc = this.clock.state();
    });
    return opId;
  }

  /** Cambios guardados en el dispositivo que todavía no llegan al servidor. */
  pendingCount(): number {
    return this.store.read((s) => s.outbox.filter((op) => op.state === "pending").length);
  }

  /** Cambios que el servidor rechazó: se muestran al usuario para corregirlos o descartarlos. */
  rejected(): OutboxOp[] {
    return this.store.read((s) => structuredClone(s.outbox.filter((op) => op.state === "rejected")));
  }

  async dismissRejected(opId: string): Promise<void> {
    await this.store.write((draft) => {
      draft.outbox = draft.outbox.filter((op) => !(op.opId === opId && op.state === "rejected"));
    });
  }

  /**
   * Cierre de sesión (sección 7): con cambios pendientes, pide sincronizar o descartarlos.
   * Después borra la base local del usuario.
   */
  async signOut(options: { discardPending: boolean }): Promise<void> {
    const pending = this.pendingCount();
    if (pending > 0 && !options.discardPending) throw new PendingChangesError(pending);
    await this.store.destroy();
  }

  private op(opId: string, table: string, rowId: string, kind: OutboxOp["kind"], hlc: string, fields: Fields, baseHlc: Record<string, string | null>): OutboxOp {
    return { opId, table, rowId, kind, hlc, fields: structuredClone(fields), baseHlc, createdAt: this.now(), state: "pending", attempts: 0, nextAttemptAt: 0 };
  }
}
