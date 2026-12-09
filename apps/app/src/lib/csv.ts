/**
 * CSV para Excel y Google Sheets (E28): separado por comas, montos con punto (1500.00), fechas
 * AAAA-MM-DD y UTF-8 con BOM para que Excel muestre bien las tildes.
 */
export function celda(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  // Evita que una hoja de cálculo interprete el texto como fórmula.
  const seguro = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
}

export function aCsv(encabezados: readonly string[], filas: readonly (readonly unknown[])[]): string {
  return "﻿" + [encabezados, ...filas].map((f) => f.map(celda).join(",")).join("\r\n") + "\r\n";
}

/** Importe en unidades menores a texto con punto decimal: 150000n → "1500.00". */
export function montoCsv(minor: bigint): string {
  const neg = minor < 0n;
  const abs = neg ? -minor : minor;
  return `${neg ? "-" : ""}${abs / 100n}.${String(abs % 100n).padStart(2, "0")}`;
}

export function descargar(nombre: string, datos: string | Uint8Array, tipo: string): void {
  const blob = new Blob([datos as BlobPart], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
