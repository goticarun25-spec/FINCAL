/**
 * Base local del dispositivo (sección 7): filas, cola de operaciones pendientes (outbox) y
 * metadatos de sincronización, en un solo estado que cambia por transacciones.
 *
 * Garantía central (D4): un cambio y su operación en la cola se guardan en la misma transacción.
 * O quedan los dos, o ninguno; un cierre forzado nunca deja un cambio sin su operación.
 *
 * La base es por usuario (un archivo o una base IndexedDB/SQLite con el user_id en el nombre):
 * quien entra después en el mismo equipo nunca ve los datos del anterior.
 *
 * Implementaciones: MemoryStore (pruebas) y FileStore (Node, ver file-store.ts). Las de
 * IndexedDB (web) y SQLite cifrado (Android e iOS) llegan con la app (fases 4 y 9) y deben
 * pasar las mismas pruebas.
 */
import type { HlcState } from "./hlc.ts";

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
export type Fields = Record<string, JsonValue>;

export interface LocalRow {
  readonly table: string;
  readonly id: string;
  fields: Fields;
  /** HLC del último cambio de cada campo. */
  fieldHlc: Record<string, string>;
  /** Revisión del servidor (nula si nunca se sincronizó). */
  rev: number | null;
  deletedAt: string | null;
}

export type OpKind = "upsert" | "delete";

export interface OutboxOp {
  readonly opId: string;
  readonly table: string;
  readonly rowId: string;
  readonly kind: OpKind;
  readonly hlc: string;
  readonly fields: Fields;
  /** HLC que tenía cada campo antes del cambio (regla 2 del servidor). */
  readonly baseHlc: Record<string, string | null>;
  readonly createdAt: number;
  /** pending: por enviar; rejected: el servidor la rechazó y espera corrección del usuario. */
  state: "pending" | "rejected";
  attempts: number;
  nextAttemptAt: number;
  lastError?: string;
  errorCode?: string;
}

export interface StoreState {
  rows: Record<string, LocalRow>;
  outbox: OutboxOp[];
  meta: {
    userId: string;
    deviceId: string;
    lastPulledRev: number;
    hlc: HlcState;
  };
}

export interface LocalStore {
  /** Lee el estado confirmado. No se debe modificar lo que devuelve. */
  read<T>(fn: (state: Readonly<StoreState>) => T): T;
  /** Aplica `fn` sobre una copia y la confirma de forma atómica. Si `fn` falla, nada cambia. */
  write<T>(fn: (draft: StoreState) => T): Promise<T>;
  /** Borra la base del dispositivo (cierre de sesión o cuenta eliminada). */
  destroy(): Promise<void>;
}

export const rowKey = (table: string, id: string): string => `${table}:${id}`;

export function emptyState(userId: string, deviceId: string): StoreState {
  return { rows: {}, outbox: [], meta: { userId, deviceId, lastPulledRev: 0, hlc: { wall: 0, counter: 0 } } };
}

export class MemoryStore implements LocalStore {
  private state: StoreState;
  private destroyed = false;

  constructor(userId: string, deviceId: string) {
    this.state = emptyState(userId, deviceId);
  }

  read<T>(fn: (state: Readonly<StoreState>) => T): T {
    this.assertOpen();
    return fn(this.state);
  }

  async write<T>(fn: (draft: StoreState) => T): Promise<T> {
    this.assertOpen();
    const draft = structuredClone(this.state);
    const result = fn(draft);
    this.state = draft;
    return result;
  }

  async destroy(): Promise<void> {
    this.destroyed = true;
    this.state = emptyState("", "");
  }

  private assertOpen(): void {
    if (this.destroyed) throw new Error("La base local fue borrada");
  }
}
