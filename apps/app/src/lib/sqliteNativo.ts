import { CapacitorSQLite, SQLiteConnection } from "@capacitor-community/sqlite";
import type { FabricaSqlite } from "@fincal/data";

/**
 * E34: base local cifrada con SQLCipher en Android e iOS. La clave es al azar, la crea la app una
 * vez y el complemento la guarda en el llavero del teléfono (Keychain / Android Keystore): nunca
 * sale del teléfono ni pasa por el servidor.
 */
const sqlite = new SQLiteConnection(CapacitorSQLite);

async function asegurarClave(): Promise<void> {
  const { result } = await sqlite.isSecretStored();
  if (result) return;
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  await sqlite.setEncryptionSecret(btoa(String.fromCharCode(...bytes)));
}

async function conectar(nombre: string) {
  await asegurarClave();
  const existe = (await sqlite.isConnection(nombre, false)).result;
  const db = existe ? await sqlite.retrieveConnection(nombre, false) : await sqlite.createConnection(nombre, true, "secret", 1, false);
  if (!(await db.isDBOpen()).result) await db.open();
  return db;
}

export const fabricaNativa: FabricaSqlite = {
  async abrir(nombre) {
    const db = await conectar(nombre);
    return {
      async ejecutar(sql, valores = []) { await db.run(sql, [...valores], false); },
      async consultar(sql, valores = []) { return ((await db.query(sql, [...valores])).values ?? []) as Record<string, unknown>[]; },
      async cerrar() { await sqlite.closeConnection(nombre, false); },
    };
  },
  async borrar(nombre) {
    const db = await conectar(nombre);
    await db.delete();
    await sqlite.closeConnection(nombre, false).catch(() => undefined);
  },
};
