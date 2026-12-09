/**
 * R12 · Simulador y "¿cuándo podría?".
 *
 * Agrega en memoria una compra ficticia (importe X, fecha s, cuenta o tarjeta) y ejecuta
 * de nuevo el motor completo. Compara D, F, el mínimo de SP y su fecha, el saldo a fin de
 * mes y los días bajo la reserva. No guarda nada: los datos de entrada no se modifican.
 *
 * - Con dinero real, se puede hoy si X ≤ D.
 * - Con tarjeta, además, X no puede superar el crédito disponible si la tarjeta tiene límite.
 *   En una tarjeta sin día de pago, la compra se suma a la deuda sin fecha.
 * - "¿Cuándo podría?": la primera fecha s, dentro de 92 días, en la que, simulando la
 *   compra en s, SP(d) ≥ Q durante los 92 días que empiezan en s (el criterio de B1).
 *   Es condicional: "si recibes tus ingresos confirmados".
 */
import { WINDOW_DAYS } from "./available.ts";
import { cardMode, cardSummary } from "./cards.ts";
import type { CurrencyCode } from "./currency.ts";
import { addDays, type CivilDate } from "./dates.ts";
import type { Minor } from "./money.ts";
import { projectedSeries, type ProjectionPoint } from "./projection.ts";
import { computeSnapshot, projectionInputs, type CurrencySnapshot, type EngineData, type SnapshotOptions } from "./snapshot.ts";
import type { Movement } from "./types.ts";

export type PurchaseSource = { readonly accountId: string } | { readonly cardId: string };

export interface SimulatedPurchase {
  readonly amount: Minor;
  readonly date: CivilDate;
  readonly source: PurchaseSource;
}

export interface SimulationFigures {
  readonly available: Minor;
  readonly shortfall: Minor;
  readonly lowest: Minor;
  readonly lowestDate: CivilDate;
  readonly endOfMonth: Minor;
  /** Días de la ventana de 92 días con SP(d) < Q. */
  readonly daysBelowReserve: number;
}

export type SimulationBlock =
  /** X > D: con dinero real no se puede hoy. */
  | "exceeds-available"
  /** X supera el crédito disponible de la tarjeta. */
  | "exceeds-credit";

export interface SimulationResult {
  readonly currency: CurrencyCode;
  readonly before: SimulationFigures;
  readonly after: SimulationFigures;
  /** Solo cuando s es hoy: ¿se puede comprar hoy? */
  readonly canToday: boolean | null;
  readonly blockedBy: readonly SimulationBlock[];
}

const SIMULATED_ID = "__simulacion__";

function figures(snap: CurrencySnapshot): SimulationFigures {
  return {
    available: snap.available.available,
    shortfall: snap.available.shortfall,
    lowest: snap.available.lowestProjection.value,
    lowestDate: snap.available.lowestProjection.date,
    endOfMonth: snap.endOfMonthProjection,
    daysBelowReserve: snap.series.filter((point) => point.value < snap.reserve.amount).length,
  };
}

interface Prepared {
  readonly data: EngineData;
  readonly options: SnapshotOptions;
  readonly currency: CurrencyCode;
  /** Crédito disponible de la tarjeta hoy (si tiene límite). */
  readonly creditAvailable?: Minor;
}

/** Datos del motor con la compra ficticia agregada (copia; no modifica los originales). */
function withPurchase(data: EngineData, options: SnapshotOptions, purchase: SimulatedPurchase, today: CivilDate): Prepared {
  if (purchase.amount <= 0n) throw new RangeError("El importe simulado debe ser mayor que cero");
  if (purchase.date < today) throw new RangeError("La fecha simulada no puede ser anterior a hoy");
  const source = purchase.source;
  if ("accountId" in source) {
    const account = data.accounts.find((a) => a.id === source.accountId);
    if (!account) throw new RangeError(`Cuenta desconocida: ${source.accountId}`);
    const movement: Movement = {
      id: SIMULATED_ID,
      direction: "expense",
      status: "pending",
      amount: purchase.amount,
      currency: account.currency,
      source: "account",
      accountId: account.id,
      dueDate: purchase.date,
      affectsBalance: true,
    };
    return {
      data: { ...data, movements: [...data.movements, movement] },
      options: { ...options, currencies: [account.currency] },
      currency: account.currency,
    };
  }
  const card = data.cards.find((c) => c.id === source.cardId);
  if (!card) throw new RangeError(`Tarjeta desconocida: ${source.cardId}`);
  const summary = cardSummary(card, data, today);
  const base = { ...options, currencies: [card.currency] };
  const credit = summary.creditAvailable === undefined ? {} : { creditAvailable: summary.creditAvailable };
  if (cardMode(card) === "undated") {
    // Tarjeta sin día de pago: la compra se suma a la deuda sin fecha.
    const extra = (options.extraUndatedDebt?.[card.currency] ?? 0n) + purchase.amount;
    return { data, options: { ...base, extraUndatedDebt: { ...options.extraUndatedDebt, [card.currency]: extra } }, currency: card.currency, ...credit };
  }
  const movement: Movement = {
    id: SIMULATED_ID,
    direction: "expense",
    status: "pending",
    amount: purchase.amount,
    currency: card.currency,
    source: "card",
    cardId: card.id,
    dueDate: purchase.date,
    affectsBalance: true,
  };
  return { data: { ...data, movements: [...data.movements, movement] }, options: base, currency: card.currency, ...credit };
}

export function simulatePurchase(
  data: EngineData,
  today: CivilDate,
  options: SnapshotOptions,
  purchase: SimulatedPurchase,
): SimulationResult {
  const prepared = withPurchase(data, options, purchase, today);
  const { currency } = prepared;
  const before = computeSnapshot(data, today, { ...options, currencies: [currency] }).byCurrency[currency] as CurrencySnapshot;
  const after = computeSnapshot(prepared.data, today, prepared.options).byCurrency[currency] as CurrencySnapshot;

  const blockedBy: SimulationBlock[] = [];
  if (purchase.amount > before.available.available) blockedBy.push("exceeds-available");
  if (prepared.creditAvailable !== undefined && purchase.amount > prepared.creditAvailable) blockedBy.push("exceeds-credit");
  return {
    currency,
    before: figures(before),
    after: figures(after),
    canToday: purchase.date === today ? blockedBy.length === 0 : null,
    blockedBy,
  };
}

/** Saldo proyectado (SP) de hoy a hoy + 92 sin y con la compra, para dibujar las dos líneas (paso 7.4). */
export function simulationSeries(
  data: EngineData,
  today: CivilDate,
  options: SnapshotOptions,
  purchase: SimulatedPurchase,
): { readonly before: readonly ProjectionPoint[]; readonly after: readonly ProjectionPoint[]; readonly reserve: Minor } {
  const prepared = withPurchase(data, options, purchase, today);
  const { currency } = prepared;
  const before = computeSnapshot(data, today, { ...options, currencies: [currency] }).byCurrency[currency] as CurrencySnapshot;
  const after = computeSnapshot(prepared.data, today, prepared.options).byCurrency[currency] as CurrencySnapshot;
  return { before: before.series, after: after.series, reserve: before.reserve.amount };
}

export interface WhenCouldResult {
  /** Primera fecha posible, o null si no hay ninguna en 92 días. */
  readonly date: CivilDate | null;
  /** Siempre condicional: depende de recibir los ingresos confirmados. */
  readonly conditional: "if-confirmed-income-arrives";
}

/**
 * "¿Cuándo podría?": primera s en [hoy, hoy + 92] tal que, con la compra simulada en s,
 * SP(d) ≥ Q para todo d en [s, s + 92]. Con tarjeta con límite, además X ≤ crédito disponible.
 */
export function whenCould(
  data: EngineData,
  today: CivilDate,
  options: SnapshotOptions,
  purchase: Omit<SimulatedPurchase, "date">,
): WhenCouldResult {
  const conditional = "if-confirmed-income-arrives" as const;
  for (let offset = 0; offset <= WINDOW_DAYS; offset += 1) {
    const date = addDays(today, offset);
    const prepared = withPurchase(data, options, { ...purchase, date }, today);
    if (prepared.creditAvailable !== undefined && purchase.amount > prepared.creditAvailable) return { date: null, conditional };
    const inputs = projectionInputs(prepared.data, today, prepared.currency, prepared.options, addDays(date, WINDOW_DAYS));
    const q = inputs.reserve.amount;
    const scope = { ledger: inputs.ledger, currency: prepared.currency, today, externalObligations: inputs.externalObligations };
    const window = projectedSeries(scope, offset + WINDOW_DAYS).slice(offset);
      // E2 (aprobada): la deuda sin fecha (P8) no tiene día ni aparece en SP, así que se exige SP(d) − deuda sin fecha ≥ Q.
    const undated = inputs.undatedDebt;
    if (window.every((point) => point.value - undated >= q)) return { date, conditional };
  }
  return { date: null, conditional };
}
