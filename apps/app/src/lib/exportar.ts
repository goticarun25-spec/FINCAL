import type { Repository } from "@fincal/data";
import { aCsv, montoCsv } from "./csv.ts";
import { armarZip } from "./zip.ts";
import type { FilaAnalisis, FiltroAnalisis } from "./analisis.ts";

const TIPOS = { ingreso: "Ingreso", gasto: "Gasto", devolucion: "Devolución" } as const;

/** CSV de los movimientos de un filtro de Análisis: las mismas filas que «Ver estos movimientos». */
export function csvMovimientos(filas: readonly FilaAnalisis[], f: FiltroAnalisis, categoria: (id: string | null) => string): string {
  return aCsv(
    ["Fecha", "Descripción", "Categoría", "Tipo", "Monto", "Moneda", "Cuenta o tarjeta", "Estado"],
    [...filas].sort((a, b) => a.fecha.localeCompare(b.fecha)).map((x) => [
      x.fecha, x.nombre, categoria(x.categoria),
      x.tipo === "ingreso" && x.clase === "extraordinary" ? "Ingreso extra" : TIPOS[x.tipo],
      montoCsv(x.monto), f.moneda, x.medio, "Realizado",
    ]),
  );
}

export const nombreCsv = (f: FiltroAnalisis) => `fincal-movimientos-${f.desde}_${f.hasta}.csv`;

/** Nombres legibles de las tablas en el ZIP. */
const ARCHIVOS: Record<string, string> = {
  accounts: "cuentas", movements: "movimientos", recurring_rules: "fijos", transfers: "transferencias", balance_adjustments: "ajustes-de-saldo",
  credit_cards: "tarjetas", card_installment_plans: "compras-en-cuotas", card_statements: "estados-de-cuenta", liabilities: "prestamos",
  categories: "categorias", settings: "ajustes", profiles: "perfil",
};

/**
 * «Descargar mis datos» (E25): todo lo que hay en este dispositivo, una tabla por CSV y todo junto en
 * un JSON. Se arma aquí mismo: no pasa por ningún servidor.
 */
export function zipDeDatos(repo: Repository, cuando = new Date()): { nombre: string; datos: Uint8Array; tablas: number; filas: number } {
  const tablas = [...new Set(repo.store.read((s) => Object.values(s.rows).filter((r) => r.deletedAt === null).map((r) => r.table)))].sort();
  const todo: Record<string, unknown[]> = {};
  const archivos = [];
  let filas = 0;
  for (const t of tablas) {
    const lista = repo.list(t).sort((a, b) => a.id.localeCompare(b.id));
    filas += lista.length;
    todo[t] = lista;
    const columnas = ["id", ...[...new Set(lista.flatMap((r) => Object.keys(r)))].filter((c) => c !== "id").sort()];
    archivos.push({ nombre: `${ARCHIVOS[t] ?? t}.csv`, contenido: aCsv(columnas, lista.map((r) => columnas.map((c) => (r as Record<string, unknown>)[c]))) });
  }
  const fecha = cuando.toISOString().slice(0, 10);
  const json = JSON.stringify({ app: "FINCAL", exportado: cuando.toISOString(), tablas: todo }, null, 2);
  const leeme = [
    "FINCAL · tus datos",
    `Exportado el ${fecha}.`,
    "",
    "datos.json tiene todo junto. Cada archivo .csv es una tabla (se abre en Excel o Google Sheets).",
    "Los montos están en céntimos (amount_minor: 150000 = 1500.00) y las fechas en formato AAAA-MM-DD.",
  ].join("\r\n");
  return { nombre: `fincal-mis-datos-${fecha}.zip`, datos: armarZip([{ nombre: "LEEME.txt", contenido: leeme }, { nombre: "datos.json", contenido: json }, ...archivos], cuando), tablas: tablas.length, filas };
}
