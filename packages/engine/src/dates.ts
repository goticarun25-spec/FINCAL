/**
 * Fechas civiles (AAAA-MM-DD) sin hora. Todo cálculo de días se hace con
 * números de día UTC para que la zona horaria del equipo no influya.
 * Especificación: sección 6, "Convenciones" (L2).
 */

/** Fecha civil en formato ISO AAAA-MM-DD. Se compara correctamente como texto. */
export type CivilDate = string;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

export interface DateParts {
  readonly year: number;
  readonly month: number; // 1–12
  readonly day: number; // 1–31
}

export function parseDate(date: CivilDate): DateParts {
  const match = ISO_DATE.exec(date);
  if (!match) {
    throw new RangeError(`Fecha no válida: "${date}"`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    throw new RangeError(`Fecha inexistente: "${date}"`);
  }
  return { year, month, day };
}

export function isCivilDate(value: string): boolean {
  try {
    parseDate(value);
    return true;
  } catch {
    return false;
  }
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Construye una fecha; si el día no existe en ese mes, usa el último día del mes (31 → 28/29/30). */
export function makeDateClamped(year: number, month: number, day: number): CivilDate {
  const normalizedYear = year + Math.floor((month - 1) / 12);
  const normalizedMonth = ((((month - 1) % 12) + 12) % 12) + 1;
  const clampedDay = Math.min(day, daysInMonth(normalizedYear, normalizedMonth));
  return formatDate(normalizedYear, normalizedMonth, clampedDay);
}

export function formatDate(year: number, month: number, day: number): CivilDate {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Días transcurridos desde 1970-01-01. */
export function toDayNumber(date: CivilDate): number {
  const { year, month, day } = parseDate(date);
  return Date.UTC(year, month - 1, day) / MS_PER_DAY;
}

export function fromDayNumber(dayNumber: number): CivilDate {
  const value = new Date(dayNumber * MS_PER_DAY);
  return formatDate(value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate());
}

export function addDays(date: CivilDate, days: number): CivilDate {
  return fromDayNumber(toDayNumber(date) + days);
}

export function daysBetween(from: CivilDate, to: CivilDate): number {
  return toDayNumber(to) - toDayNumber(from);
}

export function compareDates(a: CivilDate, b: CivilDate): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function minDate(a: CivilDate, b: CivilDate): CivilDate {
  return a <= b ? a : b;
}

export function maxDate(a: CivilDate, b: CivilDate): CivilDate {
  return a >= b ? a : b;
}

export function endOfMonth(date: CivilDate): CivilDate {
  const { year, month } = parseDate(date);
  return formatDate(year, month, daysInMonth(year, month));
}

/** 0 = domingo, 6 = sábado. */
export function dayOfWeek(date: CivilDate): number {
  return new Date(toDayNumber(date) * MS_PER_DAY).getUTCDay();
}

/**
 * "Hoy" en la zona horaria del perfil (no la del dispositivo), para un instante dado.
 * Ejemplo: 2026-12-04T03:30Z en America/Lima es 2026-12-03.
 */
export function todayInTimeZone(timeZone: string, instant: Date): CivilDate {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const get = (type: string): number => Number(parts.find((part) => part.type === type)?.value);
  return formatDate(get("year"), get("month"), get("day"));
}
