/**
 * Archivo de exportación de datos (derecho de acceso y portabilidad, sección 1).
 *
 * Un ZIP con:
 *   - LEEME.txt: qué contiene y cómo leerlo.
 *   - datos.json: todo, tal como lo guarda FINCAL (importes en céntimos, fechas AAAA-MM-DD).
 *   - csv/<tabla>.csv: una hoja por tabla para abrir en Excel o Google Sheets.
 *
 * Solo usa APIs web estándar (TextEncoder, Uint8Array): funciona igual en Deno (Edge Functions),
 * en el navegador y en Node, donde se prueba.
 */

export interface ExportPayload {
  readonly format: string;
  readonly exported_at: string;
  readonly user_id: string;
  readonly tables: Readonly<Record<string, readonly Record<string, unknown>[]>>;
}

/**
 * CSV con separador coma, comillas cuando hace falta y BOM para que Excel reconozca UTF-8.
 * Protección contra fórmulas: un texto que empieza con = + - @ o tabulador se precede de un
 * apóstrofo, para que la hoja de cálculo no lo ejecute.
 */
export function toCsv(rows: readonly Record<string, unknown>[]): string {
  const columns: string[] = [];
  for (const row of rows) for (const key of Object.keys(row)) if (!columns.includes(key)) columns.push(key);
  const cell = (value: unknown): string => {
    if (value === null || value === undefined) return "";
    let text = typeof value === "object" ? JSON.stringify(value) : String(value);
    if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = [columns.map(cell).join(","), ...rows.map((row) => columns.map((column) => cell(row[column])).join(","))];
  return `﻿${lines.join("\r\n")}\r\n`;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] as number) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** ZIP sin compresión (método "stored"), con nombres en UTF-8. */
export function buildZip(files: readonly { readonly name: string; readonly data: Uint8Array }[], date: Date): Uint8Array {
  const encoder = new TextEncoder();
  const dosTime = (date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | Math.floor(date.getUTCSeconds() / 2);
  const dosDate = ((date.getUTCFullYear() - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const crc = crc32(file.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // nombres en UTF-8
    local.setUint16(8, 0, true);
    local.setUint16(10, dosTime, true);
    local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, file.data.length, true);
    local.setUint32(22, file.data.length, true);
    local.setUint16(26, name.length, true);
    chunks.push(new Uint8Array(local.buffer), name, file.data);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(8, 0x0800, true);
    entry.setUint16(12, dosTime, true);
    entry.setUint16(14, dosDate, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, file.data.length, true);
    entry.setUint32(24, file.data.length, true);
    entry.setUint16(28, name.length, true);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), name);
    offset += 30 + name.length + file.data.length;
  }
  const centralSize = central.reduce((sum, chunk) => sum + chunk.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((sum, chunk) => sum + chunk.length, 0));
  let position = 0;
  for (const chunk of all) {
    out.set(chunk, position);
    position += chunk.length;
  }
  return out;
}

const README = `FINCAL · Exportación de tus datos

Este archivo contiene todos tus datos guardados en FINCAL en la fecha indicada.

- datos.json: todo, tal como lo guarda FINCAL.
- csv/: una tabla por archivo, para abrir en Excel o Google Sheets.

Cómo leer las cifras:
- Los importes están en céntimos (columnas *_minor): 120000 son S/ 1,200.00.
- Las fechas tienen el formato AAAA-MM-DD.
- Cada importe va con su moneda (PEN o USD).

FINCAL nunca guarda números de tarjeta, claves bancarias ni datos de tu banco.
Este archivo contiene datos financieros personales: guárdalo en un lugar seguro.
`;

export function buildExportZip(payload: ExportPayload, now: Date): { filename: string; bytes: Uint8Array } {
  const encoder = new TextEncoder();
  const files = [
    { name: "LEEME.txt", data: encoder.encode(`${README}\nExportado: ${payload.exported_at}\n`) },
    { name: "datos.json", data: encoder.encode(JSON.stringify(payload, null, 2)) },
    ...Object.entries(payload.tables)
      .filter(([, rows]) => rows.length > 0)
      .map(([table, rows]) => ({ name: `csv/${table}.csv`, data: encoder.encode(toCsv(rows)) })),
  ];
  const stamp = now.toISOString().slice(0, 10);
  return { filename: `fincal-datos-${stamp}.zip`, bytes: buildZip(files, now) };
}
