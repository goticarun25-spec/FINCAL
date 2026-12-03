/**
 * Identificadores generados en el dispositivo (sección 7, D4).
 *
 * - UUIDv7 para filas nuevas: ordenados por tiempo y únicos sin consultar al servidor.
 * - UUIDv5 deterministas para las ocurrencias recurrentes y las cuotas: el mismo dato en dos
 *   dispositivos (o en el servidor) produce el mismo id, y la fila no se duplica (regla 5).
 * Usa Web Crypto, disponible en navegadores, Capacitor, Node 22 y Deno.
 */

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, "0"));

function toUuid(bytes: Uint8Array): string {
  const h = Array.from(bytes, (b) => HEX[b] as string).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

function fromUuid(uuid: string): Uint8Array {
  const hex = uuid.replace(/-/g, "");
  if (!/^[0-9a-f]{32}$/i.test(hex)) throw new RangeError(`UUID inválido: ${uuid}`);
  return Uint8Array.from({ length: 16 }, (_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16));
}

export function uuidv7(now: number = Date.now()): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  let ms = BigInt(now);
  for (let i = 5; i >= 0; i -= 1) {
    bytes[i] = Number(ms & 0xffn);
    ms >>= 8n;
  }
  bytes[6] = ((bytes[6] as number) & 0x0f) | 0x70;
  bytes[8] = ((bytes[8] as number) & 0x3f) | 0x80;
  return toUuid(bytes);
}

export async function uuidv5(namespace: string, name: string): Promise<string> {
  const ns = fromUuid(namespace);
  const data = new Uint8Array([...ns, ...new TextEncoder().encode(name)]);
  const hash = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-1", data)).slice(0, 16);
  hash[6] = ((hash[6] as number) & 0x0f) | 0x50;
  hash[8] = ((hash[8] as number) & 0x3f) | 0x80;
  return toUuid(hash);
}

/** Espacio de nombres de FINCAL para los ids deterministas. */
export const FINCAL_NAMESPACE = "6f1c2a4e-9d3b-5c7a-8e10-4b2d6f8a0c13";

/** Id de una ocurrencia recurrente: UUIDv5 de rule_id + occurrence_date (R13). */
export function occurrenceId(ruleId: string, occurrenceDate: string): Promise<string> {
  return uuidv5(FINCAL_NAMESPACE, `occurrence:${ruleId}:${occurrenceDate}`);
}

/** Id de la cuota k de un plan (P3). */
export function installmentId(planId: string, installmentNo: number): Promise<string> {
  return uuidv5(FINCAL_NAMESPACE, `installment:${planId}:${installmentNo}`);
}
