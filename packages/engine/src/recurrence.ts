/**
 * R13 · Fechas de las recurrencias.
 *
 * Función determinista: para la misma regla y el mismo rango siempre devuelve
 * las mismas ocurrencias. La fecha nominal (occurrenceDate) identifica la
 * ocurrencia y, junto con la regla, forma su id determinista (UUIDv5, que se
 * calcula fuera del motor). La fecha de vencimiento (dueDate) aplica la
 * política de fin de semana.
 */
import {
  addDays,
  dayOfWeek,
  daysBetween,
  makeDateClamped,
  maxDate,
  minDate,
  parseDate,
  type CivilDate,
} from "./dates.ts";

export type Frequency =
  | "daily"
  | "weekly"
  /** Quincenal: dos veces al mes, por defecto el 15 y el último día del mes. */
  | "semimonthly"
  | "monthly"
  | "bimonthly"
  | "quarterly"
  | "semiannual"
  | "annual"
  /** Personalizada: cada `interval` días. */
  | "custom";

export type WeekendPolicy = "keep" | "before" | "after";

export interface RecurrenceRule {
  readonly frequency: Frequency;
  /** Multiplicador de la frecuencia (cada 2 semanas, cada 3 meses...). Para "custom", días. */
  readonly interval: number;
  readonly startDate: CivilDate;
  readonly endDate?: CivilDate;
  /** Día del mes para frecuencias mensuales o mayores; por defecto, el del inicio. */
  readonly byMonthDay?: number;
  /** Días del mes para "semimonthly"; por defecto [15, 31] (31 = último día). */
  readonly semimonthlyDays?: readonly [number, number];
  readonly weekendPolicy: WeekendPolicy;
  readonly status: "active" | "paused" | "cancelled";
}

export interface Occurrence {
  /** Fecha nominal: identifica la ocurrencia y no cambia con la política de fin de semana. */
  readonly occurrenceDate: CivilDate;
  /** Fecha en que vence, tras aplicar la política de fin de semana. */
  readonly dueDate: CivilDate;
}

const MONTH_STEP: Partial<Record<Frequency, number>> = {
  monthly: 1,
  bimonthly: 2,
  quarterly: 3,
  semiannual: 6,
  annual: 12,
};

function assertValidRule(rule: RecurrenceRule): void {
  if (!Number.isInteger(rule.interval) || rule.interval < 1) {
    throw new RangeError("El intervalo de la recurrencia debe ser un entero ≥ 1");
  }
  parseDate(rule.startDate);
  if (rule.endDate !== undefined && rule.endDate < rule.startDate) {
    throw new RangeError("La fecha de fin no puede ser anterior a la de inicio");
  }
  const day = rule.byMonthDay;
  if (day !== undefined && (!Number.isInteger(day) || day < 1 || day > 31)) {
    throw new RangeError("El día del mes debe estar entre 1 y 31");
  }
}

export function applyWeekendPolicy(date: CivilDate, policy: WeekendPolicy): CivilDate {
  if (policy === "keep") return date;
  const weekday = dayOfWeek(date);
  if (weekday !== 0 && weekday !== 6) return date;
  if (policy === "before") return addDays(date, weekday === 6 ? -1 : -2);
  return addDays(date, weekday === 6 ? 2 : 1);
}

/** Fechas nominales en [from, to] (ambos incluidos), sin aplicar la política de fin de semana. */
function nominalDates(rule: RecurrenceRule, from: CivilDate, to: CivilDate): CivilDate[] {
  const dates: CivilDate[] = [];
  const dayStep =
    rule.frequency === "daily" ? rule.interval
    : rule.frequency === "weekly" ? 7 * rule.interval
    : rule.frequency === "custom" ? rule.interval
    : null;

  if (dayStep !== null) {
    const offset = Math.max(0, daysBetween(rule.startDate, from));
    let k = Math.ceil(offset / dayStep);
    for (let date = addDays(rule.startDate, k * dayStep); date <= to; k += 1, date = addDays(rule.startDate, k * dayStep)) {
      dates.push(date);
    }
    return dates;
  }

  const start = parseDate(rule.startDate);
  const fromParts = parseDate(from);
  // Primer mes que puede contener fechas ≥ from.
  const firstMonthIndex = Math.max(
    start.year * 12 + (start.month - 1),
    fromParts.year * 12 + (fromParts.month - 1) - 1,
  );
  const toParts = parseDate(to);
  const lastMonthIndex = toParts.year * 12 + (toParts.month - 1);
  const startMonthIndex = start.year * 12 + (start.month - 1);

  if (rule.frequency === "semimonthly") {
    const [first, second] = rule.semimonthlyDays ?? [15, 31];
    const step = rule.interval;
    for (let index = firstMonthIndex; index <= lastMonthIndex; index += 1) {
      if ((index - startMonthIndex) % step !== 0) continue;
      const year = Math.floor(index / 12);
      const month = (index % 12) + 1;
      for (const day of [first, second].sort((a, b) => a - b)) {
        dates.push(makeDateClamped(year, month, day));
      }
    }
  } else {
    const monthStep = (MONTH_STEP[rule.frequency] ?? 1) * rule.interval;
    const day = rule.byMonthDay ?? start.day;
    for (let index = firstMonthIndex; index <= lastMonthIndex; index += 1) {
      if ((index - startMonthIndex) % monthStep !== 0) continue;
      dates.push(makeDateClamped(Math.floor(index / 12), (index % 12) + 1, day));
    }
  }
  return dates.filter((date) => date >= rule.startDate && date >= from && date <= to);
}

/**
 * Ocurrencias de la regla con fecha nominal entre `from` y `to`, ambos incluidos.
 * Una regla pausada o cancelada no genera ocurrencias.
 */
export function occurrences(rule: RecurrenceRule, from: CivilDate, to: CivilDate): Occurrence[] {
  assertValidRule(rule);
  if (rule.status !== "active") return [];
  const lower = maxDate(from, rule.startDate);
  const upper = rule.endDate === undefined ? to : minDate(to, rule.endDate);
  if (upper < lower) return [];
  const unique = [...new Set(nominalDates(rule, lower, upper))].sort();
  return unique.map((occurrenceDate) => ({
    occurrenceDate,
    dueDate: applyWeekendPolicy(occurrenceDate, rule.weekendPolicy),
  }));
}
