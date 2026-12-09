/**
 * Base local en SQLite (app de Android e iOS, fase 9.6, E34). Cumple el mismo contrato que
 * FileStore e IndexedDbStore:
 *
 * - Una base por usuario: «fincal-<user_id>». Quien entra después en el mismo teléfono abre otra
 *   base y nunca ve los datos del anterior.
 * - Cada transacción guarda el estado completo en una sola instrucción de SQLite (atómica): o queda
 *   el cambio con su operación en la cola, o no queda nada. La memoria cambia solo después.
 * - Las escrituras se encolan una detrás de otra.
 *
 * El cifrado (SQLCipher, con la clave en el llavero del teléfono) lo pone el conector nativo; aquí
 * solo se usa la interfaz ConexionSqlite, que en Node se prueba con node:sqlite.
 */
import { emptyState, type LocalStore, type StoreState } from "./store.ts";
import { databaseName } from "./indexeddb-store.ts";

export interface ConexionSqlite {
  ejecutar(sql: string, valores?: readonly (string | number)[]): Promise<void>;
  consultar(sql: string, valores?: readonly (string | number)[]): Promise<Record<string, unknown>[]>;
  cerrar(): Promise<void>;
}

export interface FabricaSqlite {
  abrir(nombre: string): Promise<ConexionSqlite>;
  borrar(nombre: string): Promise<void>;
}

export class SqliteStore implements LocalStore {
  private state: StoreState;
  private destroyed = false;
  private queue: Promise<unknown> = Promise.resolve();

  private readonly fabrica: FabricaSqlite;
  private readonly conexion: ConexionSqlite;
  private readonly nombre: string;

  private constructor(fabrica: FabricaSqlite, conexion: ConexionSqlite, nombre: string, state: StoreState) {
    this.fabrica = fabrica;
    this.conexion = conexion;
    this.nombre = nombre;
    this.state = state;
  }

  static async open(fabrica: FabricaSqlite, userId: string, deviceId: string): Promise<SqliteStore> {
    const nombre = databaseName(userId);
    const conexion = await fabrica.abrir(nombre);
    await conexion.ejecutar("create table if not exists estado (clave text primary key, valor text not null)");
    const filas = await conexion.consultar("select valor from estado where clave = ?", ["actual"]);
    const guardado = filas[0] ? (JSON.parse(String(filas[0].valor)) as StoreState) : undefined;
    const state = guardado ?? emptyState(userId, deviceId);
    if (state.meta.userId !== userId) {
      await conexion.cerrar();
      throw new Error("La base local pertenece a otro usuario");
    }
    return new SqliteStore(fabrica, conexion, nombre, state);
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
      await this.conexion.ejecutar("insert into estado (clave, valor) values (?, ?) on conflict (clave) do update set valor = excluded.valor", ["actual", JSON.stringify(draft)]);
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
    await this.conexion.cerrar();
    await this.fabrica.borrar(this.nombre);
  }

  private assertOpen(): void {
    if (this.destroyed) throw new Error("La base local fue borrada");
  }
}
