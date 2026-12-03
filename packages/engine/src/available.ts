/**
 * R5 · Horizonte y dinero comprometido (A1, B3).
 * R6 · Disponible para gastar (D2, A1, B1).
 *
 * D = max(0, min(U − C − Q, mín_{t ≤ d ≤ t+92} SP(d) − Q))
 * F = max(0, max(C + Q − U, Q − mín_{t ≤ d ≤ t+92} SP(d)))
 *
 * Ningún ingreso futuro suma a D: el ingreso principal solo fija dónde termina el
 * horizonte, y los ingresos confirmados solo pueden bajar D a través del segundo límite.
 */
import { usableBalance } from "./balance.ts";
import { addDays, endOfMonth, maxDate, minDate, type CivilDate } from "./dates.ts";
import { maxMinor, minMinor, type Minor } from "./money.ts";
import {
  futureFlows,
  minimumPoint,
  projectedSeries,
  type Flow,
  type ProjectionPoint,
  type ProjectionScope,
} from "./projection.ts";

/** Ventana de revisión del motor: horizonte máximo, límite B1 y alertas (N6). */
export const WINDOW_DAYS = 92;

export type HorizonReason =
  /** Hay un ingreso principal futuro: el horizonte termina el día anterior. */
  | "next-primary-income"
  /** B3: el ingreso principal se espera hoy y aún no llega; el horizonte no avanza. */
  | "primary-income-expected-today"
  /** R6.3: el ingreso principal ya venció sin recibirse; se reserva hasta el siguiente. */
  | "primary-income-missing"
  /** No hay ingreso principal: fin de mes, hoy + 30 o próximo vencimiento de tarjeta. */
  | "no-primary-income";

export interface Horizon {
  readonly end: CivilDate;
  readonly reason: HorizonReason;
  /** Ocurrencias del ingreso principal vencidas y no recibidas (R6.3). */
  readonly missingPrimaryDates: readonly CivilDate[];
}

export interface AvailableInput extends ProjectionScope {
  /** Q de R4, ya calculada para esta moneda. */
  readonly reserve: Minor;
  /** Ids de las reglas recurrentes marcadas como ingreso principal (pueden ser varias). */
  readonly primaryIncomeRuleIds: readonly string[];
  /** Deuda de tarjetas sin día de pago (P8): se reserva entera, sin fecha. */
  readonly undatedDebt?: Minor;
  /** Próximos vencimientos de tarjetas con día de pago (regla sin ingreso principal). */
  readonly cardDueDates?: readonly CivilDate[];
}

export interface CoverageItem {
  readonly flowId: string;
  readonly date: CivilDate;
  readonly amount: Minor;
  /** SP del día de la obligación. */
  readonly projected: Minor;
  /** Lo que falta para cubrirla (solo en "sin cubrir"). */
  readonly shortfall: Minor;
}

export type LimitingFactor = "none" | "horizon" | "projection";

export interface AvailableResult {
  readonly usable: Minor; // U
  readonly reserve: Minor; // Q
  readonly committed: Minor; // C
  readonly undatedDebt: Minor;
  readonly available: Minor; // D
  readonly shortfall: Minor; // F
  readonly horizon: Horizon;
  /** Punto más bajo de SP en la ventana de 92 días (B1). */
  readonly lowestProjection: ProjectionPoint;
  /** Qué límite fija D (O3: "Limitado por…"). */
  readonly limitedBy: LimitingFactor;
  /** Obligaciones que forman C, para explicar la cifra. */
  readonly committedFlows: readonly Flow[];
  /** R6.3: obligaciones del horizonte sin cubrir o cubiertas usando la reserva. */
  readonly uncovered: readonly CoverageItem[];
  readonly coveredWithReserve: readonly CoverageItem[];
}

/** R5: dónde termina el horizonte. */
export function computeHorizon(input: AvailableInput): Horizon {
  const { today } = input;
  const primary = new Set(input.primaryIncomeRuleIds);
  // Ocurrencias del ingreso principal aún no recibidas (incluidas las vencidas).
  const pending = input.ledger.movements
    .filter(
      (movement) =>
        movement.direction === "income" &&
        movement.status === "pending" &&
        movement.currency === input.currency &&
        movement.recurringRuleId !== undefined &&
        primary.has(movement.recurringRuleId),
    )
    .map((movement) => movement.dueDate)
    .sort();
  const missing = pending.filter((date) => date < today);
  const future = pending.filter((date) => date > today);
  const cap = addDays(today, WINDOW_DAYS);
  const bounded = (end: CivilDate): CivilDate => maxDate(today, minDate(end, cap));

  const firstFuture = future[0];
  if (missing.length > 0) {
    const end = firstFuture === undefined ? cap : addDays(firstFuture, -1);
    return { end: bounded(end), reason: "primary-income-missing", missingPrimaryDates: missing };
  }
  if (pending.includes(today)) {
    return { end: today, reason: "primary-income-expected-today", missingPrimaryDates: [] };
  }
  if (firstFuture !== undefined) {
    return { end: bounded(addDays(firstFuture, -1)), reason: "next-primary-income", missingPrimaryDates: [] };
  }
  let end = maxDate(endOfMonth(today), addDays(today, 30));
  for (const due of input.cardDueDates ?? []) {
    if (due >= today) end = maxDate(end, due);
  }
  return { end: bounded(end), reason: "no-primary-income", missingPrimaryDates: [] };
}

/** R5 + R6: comprometido, disponible y faltante. */
export function computeAvailable(input: AvailableInput): AvailableResult {
  const usable = usableBalance(input.ledger, input.currency, input.today);
  const horizon = computeHorizon(input);
  const flows = futureFlows(input);
  const undatedDebt = input.undatedDebt ?? 0n;

  const committedFlows = flows.filter((flow) => flow.kind === "obligation" && flow.effectiveDate <= horizon.end);
  const committed = committedFlows.reduce((sum, flow) => sum + flow.amount, 0n) + undatedDebt;

  const series = projectedSeries(input, WINDOW_DAYS);
  const lowestProjection = minimumPoint(series);
  const q = input.reserve;

  const horizonLimit = usable - committed - q;
  const projectionLimit = lowestProjection.value - q;
  const binding = minMinor(horizonLimit, projectionLimit);
  const available = maxMinor(0n, binding);
  const shortfall = maxMinor(0n, -binding);
  const limitedBy: LimitingFactor =
    horizonLimit === projectionLimit ? "none" : horizonLimit < projectionLimit ? "horizon" : "projection";

  // R6.3: cobertura de las obligaciones del horizonte, con SP del día de cada una.
  const valueOn = new Map(series.map((point) => [point.date, point.value] as const));
  const uncovered: CoverageItem[] = [];
  const coveredWithReserve: CoverageItem[] = [];
  for (const flow of committedFlows) {
    const projected = valueOn.get(flow.effectiveDate) ?? usable;
    if (projected < 0n) {
      uncovered.push({
        flowId: flow.id,
        date: flow.effectiveDate,
        amount: flow.amount,
        projected,
        shortfall: minMinor(flow.amount, -projected),
      });
    } else if (projected < q) {
      coveredWithReserve.push({ flowId: flow.id, date: flow.effectiveDate, amount: flow.amount, projected, shortfall: 0n });
    }
  }

  return {
    usable,
    reserve: q,
    committed,
    undatedDebt,
    available,
    shortfall,
    horizon,
    lowestProjection,
    limitedBy,
    committedFlows,
    uncovered,
    coveredWithReserve,
  };
}
