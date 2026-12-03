/**
 * Monedas y conversión (R15). Nunca se suman importes de monedas distintas
 * sin un tipo de cambio explícito, con fecha y fuente.
 */
import { divRoundHalfEven, type Minor } from "./money.ts";

export type CurrencyCode = "PEN" | "USD";

export interface Currency {
  readonly code: CurrencyCode;
  /** Cantidad de decimales de la unidad menor (2 para PEN y USD). */
  readonly minorUnit: number;
}

export const CURRENCIES: Readonly<Record<CurrencyCode, Currency>> = {
  PEN: { code: "PEN", minorUnit: 2 },
  USD: { code: "USD", minorUnit: 2 },
};

export interface ExchangeRate {
  readonly date: string;
  readonly base: CurrencyCode;
  readonly quote: CurrencyCode;
  /** Unidades de `quote` por 1 unidad de `base`, multiplicadas por 100 000 000. */
  readonly rateE8: bigint;
  readonly source: string;
}

/**
 * Convierte un importe de `base` a `quote` (R15). Se aplica una sola vez,
 * sobre el total, con redondeo bancario.
 */
export function convert(amount: Minor, rate: ExchangeRate, from: CurrencyCode, to: CurrencyCode): Minor {
  if (from !== rate.base || to !== rate.quote) {
    throw new RangeError(`El tipo de cambio ${rate.base}→${rate.quote} no corresponde a ${from}→${to}`);
  }
  if (rate.rateE8 <= 0n) {
    throw new RangeError("El tipo de cambio debe ser positivo");
  }
  const scaleFrom = 10n ** BigInt(CURRENCIES[from].minorUnit);
  const scaleTo = 10n ** BigInt(CURRENCIES[to].minorUnit);
  return divRoundHalfEven(amount * rate.rateE8 * scaleTo, 100_000_000n * scaleFrom);
}

/** Lanza un error si se intenta combinar importes de monedas distintas. */
export function assertSameCurrency(expected: CurrencyCode, actual: CurrencyCode, context: string): void {
  if (expected !== actual) {
    throw new RangeError(`${context}: moneda ${actual} distinta de ${expected}; se requiere conversión explícita`);
  }
}
