/**
 * Base local en IndexedDB (app web, fase 4). Cumple el mismo contrato que FileStore:
 *
 * - Una base por usuario: «fincal-<user_id>». Quien entra después en el mismo navegador abre otra
 *   base y nunca ve los datos del anterior.
 * - Cada transacción guarda el estado completo en una sola transacción de IndexedDB con
 *   durabilidad estricta: o queda el cambio con su operación en la cola, o no queda nada.
 *   El estado en memoria solo cambia cuando IndexedDB confirmó la escritura.
 * - Las escrituras se encolan una detrás de otra, para que dos cambios simultáneos no se pisen.
 */
import { emptyState, type LocalStore, type StoreState } from "./store.ts";

const STORE = "estado";
const KEY = "actual";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function databaseName(userId: string): string {
  if (!UUID.test(userId)) throw new RangeError("user_id inválido");
  return `fincal-${userId}`;
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Error de IndexedDB"));
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("La transacción de IndexedDB falló"));
    tx.onabort = () => reject(tx.error ?? new Error("La transacción de IndexedDB se canceló"));
  });
}

export class IndexedDbStore implements LocalStore {
  private state: StoreState;
  private destroyed = false;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly db: IDBDatabase;
  private readonly factory: IDBFactory;
  private readonly name: string;

  private constructor(factory: IDBFactory, db: IDBDatabase, name: string, state: StoreState) {
    this.factory = factory;
    this.db = db;
    this.name = name;
    this.state = state;
  }

  /** Abre (o crea) la base del usuario. Si guarda datos de otro usuario, se niega a abrirla. */
  static async open(factory: IDBFactory, userId: string, deviceId: string): Promise<IndexedDbStore> {
    const name = databaseName(userId);
    const openReq = factory.open(name, 1);
    openReq.onupgradeneeded = () => {
      if (!openReq.result.objectStoreNames.contains(STORE)) openReq.result.createObjectStore(STORE);
    };
    const db = await request(openReq);
    const tx = db.transaction(STORE, "readonly");
    const saved = (await request(tx.objectStore(STORE).get(KEY))) as StoreState | undefined;
    const state = saved ?? emptyState(userId, deviceId);
    if (state.meta.userId !== userId) {
      db.close();
      throw new Error("La base local pertenece a otro usuario");
    }
    return new IndexedDbStore(factory, db, name, state);
  }

  read<T>(fn: (state: Readonly<StoreState>) => T): T {
    this.assertOpen();
    return fn(this.state);
  }

  write<T>(fn: (draft: StoreState) => T): Promise<T> {
    const run = async (): Promise<T> => {
      this.assertOpen();
      const draft = structuredClone(this.state);
      const result = fn(draft);
      const tx = this.db.transaction(STORE, "readwrite", { durability: "strict" });
      tx.objectStore(STORE).put(draft, KEY);
      await done(tx);
      this.state = draft;
      return result;
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  async destroy(): Promise<void> {
    this.destroyed = true;
    await this.queue;
    this.db.close();
    await request(this.factory.deleteDatabase(this.name));
  }

  private assertOpen(): void {
    if (this.destroyed) throw new Error("La base local fue borrada");
  }
}
