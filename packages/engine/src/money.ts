/**
 * Dinero en unidades menores (céntimos). Nunca se usa `number` para importes.
 * Especificación: sección 6, "Convenciones".
 */

/** Importe en unidades menores de su moneda. */
export type Minor = bigint;

/**
 * División entera con redondeo bancario (mitad al par).
 * Es el único redondeo permitido en el motor: conversiones de moneda,
 * porcentaje de la reserva y reparto de cuotas.
 */
export function divRoundHalfEven(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) {
    throw new RangeError("División entre cero");
  }
  let num = numerator;
  let den = denominator;
  if (den < 0n) {
    num = -num;
    den = -den;
  }
  const quotient = num / den; // trunca hacia cero
  const remainder = num - quotient * den; // mismo signo que num
  const twiceAbsRemainder = 2n * (remainder < 0n ? -remainder : remainder);
  const awayFromZero = num < 0n ? quotient - 1n : quotient + 1n;
  if (twiceAbsRemainder < den) return quotient;
  if (twiceAbsRemainder > den) return awayFromZero;
  // Empate exacto: se elige el resultado par.
  return quotient % 2n === 0n ? quotient : awayFromZero;
}

/** Aplica un porcentaje expresado en puntos básicos (1000 = 10 %). */
export function applyBasisPoints(amount: Minor, basisPoints: bigint): Minor {
  if (basisPoints < 0n || basisPoints > 10_000n) {
    throw new RangeError("Los puntos básicos deben estar entre 0 y 10000");
  }
  return divRoundHalfEven(amount * basisPoints, 10_000n);
}

/**
 * Reparte un total en n cuotas (R8): cada cuota recibe floor(T/n) y las r
 * unidades sobrantes van, de una en una, a las primeras r cuotas.
 */
export function splitInstallments(total: Minor, count: number): Minor[] {
  if (!Number.isInteger(count) || count < 1) {
    throw new RangeError("El número de cuotas debe ser un entero positivo");
  }
  if (total < 0n) {
    throw new RangeError("El total de las cuotas no puede ser negativo");
  }
  const n = BigInt(count);
  const base = total / n;
  const remainder = Number(total - base * n);
  return Array.from({ length: count }, (_, k) => (k < remainder ? base + 1n : base));
}

export function sumMinor(amounts: readonly Minor[]): Minor {
  let total = 0n;
  for (const amount of amounts) total += amount;
  return total;
}

export function minMinor(a: Minor, b: Minor): Minor {
  return a < b ? a : b;
}

export function maxMinor(a: Minor, b: Minor): Minor {
  return a > b ? a : b;
}

/**
 * Convierte texto decimal ("1452.30", "-27.7") a unidades menores con la
 * escala de la moneda. Rechaza más decimales de los que admite la escala.
 */
export function parseDecimal(text: string, scale: number): Minor {
  const match = /^(-)?(\d+)(?:\.(\d+))?$/.exec(text.trim());
  if (!match) {
    throw new RangeError(`Importe no válido: "${text}"`);
  }
  const [, sign, integerPart = "0", fraction = ""] = match;
  if (fraction.length > scale) {
    throw new RangeError(`El importe "${text}" tiene más de ${scale} decimales`);
  }
  const digits = integerPart + fraction.padEnd(scale, "0");
  const value = BigInt(digits);
  return sign ? -value : value;
}

/** Representación decimal sin separadores de miles ("-27.70"). El formato visual es tarea de la interfaz. */
export function toDecimalString(amount: Minor, scale: number): string {
  const negative = amount < 0n;
  const digits = (negative ? -amount : amount).toString().padStart(scale + 1, "0");
  const integerPart = scale === 0 ? digits : digits.slice(0, -scale);
  const fraction = scale === 0 ? "" : `.${digits.slice(-scale)}`;
  return `${negative ? "-" : ""}${integerPart}${fraction}`;
}
