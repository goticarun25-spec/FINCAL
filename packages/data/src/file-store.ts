/**
 * Base local en un archivo (Node). Cada transacción escribe el estado completo en un archivo
 * temporal, lo fuerza al disco (fsync) y lo renombra sobre el anterior: el cambio de nombre es
 * atómico, así que un corte de energía o un cierre forzado deja la versión anterior o la nueva,
 * nunca una mezcla.
 *
 * Sirve para las pruebas de cierre forzado y reinicio, y define el contrato que deben cumplir
 * las bases de IndexedDB y SQLite.
 */
import { closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeSync } from "node:fs";
import { dirname, join } from "node:path";
import { emptyState, type LocalStore, type StoreState } from "./store.ts";

/** Ruta de la base de un usuario: una por usuario y dispositivo. */
export function storePath(directory: string, userId: string): string {
  if (!/^[0-9a-f-]{36}$/.test(userId)) throw new RangeError("user_id inválido");
  return join(directory, `fincal-${userId}.json`);
}

export class FileStore implements LocalStore {
  private state: StoreState;
  private destroyed = false;
  private readonly path: string;

  private constructor(path: string, state: StoreState) {
    this.path = path;
    this.state = state;
  }

  /** Abre (o crea) la base del usuario. Si el archivo es de otro usuario, se niega a abrirlo. */
  static open(directory: string, userId: string, deviceId: string): FileStore {
    const path = storePath(directory, userId);
    mkdirSync(dirname(path), { recursive: true });
    let state: StoreState;
    try {
      state = JSON.parse(readFileSync(path, "utf8")) as StoreState;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      state = emptyState(userId, deviceId);
    }
    if (state.meta.userId !== userId) throw new Error("La base local pertenece a otro usuario");
    return new FileStore(path, state);
  }

  read<T>(fn: (state: Readonly<StoreState>) => T): T {
    this.assertOpen();
    return fn(this.state);
  }

  async write<T>(fn: (draft: StoreState) => T): Promise<T> {
    this.assertOpen();
    const draft = structuredClone(this.state);
    const result = fn(draft);
    this.persist(draft);
    this.state = draft;
    return result;
  }

  async destroy(): Promise<void> {
    this.destroyed = true;
    rmSync(this.path, { force: true });
    rmSync(`${this.path}.tmp`, { force: true });
  }

  private persist(state: StoreState): void {
    const temp = `${this.path}.tmp`;
    const fd = openSync(temp, "w");
    try {
      writeSync(fd, JSON.stringify(state));
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(temp, this.path);
    const dir = openSync(dirname(this.path), "r");
    try {
      fsyncSync(dir);
    } finally {
      closeSync(dir);
    }
  }

  private assertOpen(): void {
    if (this.destroyed) throw new Error("La base local fue borrada");
  }
}
