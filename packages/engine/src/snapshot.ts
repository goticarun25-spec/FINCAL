/**
 * Snapshot del motor: una sola llamada calcula todas las cifras que muestran Inicio,
 * Calendario y Análisis ("Coherencia entre pantallas", I11). Las pantallas reciben
 * valores ya calculados y no recalculan nada.
 *
 * - SP(d) es una sola curva: "Proyectado a fin de mes", el saldo de cada día del
 *   calendario y el tramo futuro del gráfico salen de la misma serie.
 * - El día del calendario cuadra: saldo inicial + entradas − salidas (+ conciliaciones y
 *   cuentas nuevas) = saldo final = SP(d) desde hoy, o el saldo real antes de hoy.
 * - Los gastos de los días de un mes suman "Gastos del mes" y la barra de Análisis.
 */
import {
  analysisScope,
  analysisTotals,
  committedRatio,
  estimatedSavings,
  scopedLedger,
  type AnalysisScope,
  type AnalysisTotals,
  type CommittedRatio,
  type EstimatedSavings,
} from "./analysis.ts";
import { computeAlerts, type Alert, type RiskDay } from "./alerts.ts";
import { computeAvailable, WINDOW_DAYS, type AvailableResult } from "./available.ts";
import { adjustmentEffect, movementEffect, realBalance, transferEffect, usableBalance } from "./balance.ts";
import { cardSchedule, type CardData, type CardSchedule, type CreditCard, type InstallmentPlan, type StatementInfo } from "./cards.ts";
import { convert, type CurrencyCode, type ExchangeRate } from "./currency.ts";
import { addDays, daysBetween, endOfMonth, maxDate, minDate, type CivilDate } from "./dates.ts";
import { loanSummary, needsLoanReconciliation, type Liability, type LoanSummary } from "./loans.ts";
import { minMinor, type Minor } from "./money.ts";
import { futureFlows, projectedSeries, type ExternalObligation, type Flow, type ProjectionPoint } from "./projection.ts";
import { computeReserve, type ReserveConfig, type ReserveResult } from "./reserve.ts";
import { virtualOccurrences, type RecurringTemplate } from "./virtual.ts";
import type { Account, LedgerData } from "./types.ts";

/** Todos los datos del usuario que usa el motor. */
export interface EngineData extends LedgerData {
  readonly cards: readonly CreditCard[];
  readonly plans: readonly InstallmentPlan[];
  readonly statements?: readonly StatementInfo[];
  readonly liabilities: readonly Liability[];
  /** Reglas recurrentes, para calcular en memoria las ocurrencias no guardadas (R13, M2). */
  readonly recurring?: readonly RecurringTemplate[];
}

export interface SnapshotOptions {
  /** Moneda base: la reserva se aplica solo en ella (R4). */
  readonly baseCurrency: CurrencyCode;
  readonly reserve: ReserveConfig;
  /** Fecha de alta del usuario (reserva provisional, R4). */
  readonly userSince: CivilDate;
  readonly primaryIncomeRuleIds: readonly string[];
  /** Monedas a calcular. Por defecto, las de las cuentas, tarjetas y préstamos activos. */
  readonly currencies?: readonly CurrencyCode[];
  /** Rango del calendario. Por defecto, del primer día del mes a hoy + 92. */
  readonly calendarFrom?: CivilDate;
  readonly calendarTo?: CivilDate;
  /** Cuentas elegidas en Análisis. Sin valor: las utilizables (el alcance de Inicio). */
  readonly analysisAccountIds?: readonly string[];
  /** Tasas registradas por el usuario, solo para el dato informativo M8. */
  readonly rates?: readonly ExchangeRate[];
  /** Hora del cálculo, que toda pantalla muestra. */
  readonly computedAt?: string;
  /** Uso interno del simulador (R12): deuda sin fecha adicional por moneda. */
  readonly extraUndatedDebt?: Partial<Record<CurrencyCode, Minor>>;
}

/** Totales del panel de un día del calendario. */
export interface DayPanel {
  readonly date: CivilDate;
  /** Saldo utilizable al empezar el día. */
  readonly opening: Minor;
  /** Saldos iniciales de cuentas que empiezan ese día. */
  readonly newAccounts: Minor;
  /** Entradas de dinero a cuentas utilizables (realizadas o, desde hoy, confirmadas). */
  readonly inflows: Minor;
  /** Salidas de dinero de cuentas utilizables (realizadas o, desde hoy, por pagar). */
  readonly outflows: Minor;
  /** Conciliaciones del día (B2): no son ingreso ni gasto. */
  readonly reconciliations: Minor;
  /** opening + newAccounts + inflows − outflows + reconciliations. Desde hoy, = SP(d). */
  readonly closing: Minor;
  /** Ingresos y gastos realizados del día, con la definición de R14. */
  readonly income: Minor;
  readonly expenses: Minor;
  readonly risk: RiskDay["level"] | null;
  /** Flujos futuros de ese día (desde hoy). */
  readonly flowIds: readonly string[];
}

export interface CardView {
  readonly card: CreditCard;
  readonly schedule: CardSchedule;
}

export interface LoanView {
  readonly liability: Liability;
  readonly summary: LoanSummary;
  readonly needsReconciliation: boolean;
}

export interface MonthView {
  readonly from: CivilDate;
  readonly to: CivilDate;
  readonly scope: AnalysisScope;
  readonly totals: AnalysisTotals;
  readonly committedRatio: CommittedRatio;
  readonly estimatedSavings: EstimatedSavings;
}

/** M8: dinero utilizable en otra moneda cuando hay faltante en esta. No cambia D ni F. */
export interface CrossCurrencyHint {
  readonly currency: CurrencyCode;
  readonly usable: Minor;
  /** Equivalente en la moneda del faltante, si hay una tasa registrada. */
  readonly converted?: Minor;
  readonly rate?: ExchangeRate;
}

export interface CurrencySnapshot {
  readonly currency: CurrencyCode;
  readonly accounts: readonly { readonly account: Account; readonly balance: Minor | null }[];
  readonly reserve: ReserveResult;
  readonly available: AvailableResult;
  /** R6.4: parte del disponible que es dinero prestado (préstamos o disposiciones de los últimos 30 días). */
  readonly borrowedInAvailable: Minor;
  /** SP(d) de hoy a hoy + 92. */
  readonly series: readonly ProjectionPoint[];
  readonly flows: readonly Flow[];
  readonly endOfMonthProjection: Minor;
  readonly days: readonly DayPanel[];
  readonly alerts: readonly Alert[];
  readonly riskDays: readonly RiskDay[];
  readonly nextRiskDay: RiskDay | null;
  readonly cards: readonly CardView[];
  readonly loans: readonly LoanView[];
  readonly month: MonthView;
  readonly crossCurrency: readonly CrossCurrencyHint[];
}

export interface Snapshot {
  readonly today: CivilDate;
  readonly computedAt?: string;
  readonly byCurrency: Partial<Record<CurrencyCode, CurrencySnapshot>>;
}

/** R6.4: ventana para rotular el dinero prestado. */
export const BORROWED_LOOKBACK_DAYS = 30;

function defaultCurrencies(data: EngineData): CurrencyCode[] {
  const set = new Set<CurrencyCode>();
  for (const account of data.accounts) if (account.status === "active") set.add(account.currency);
  for (const card of data.cards) if (card.status === "active") set.add(card.currency);
  for (const liability of data.liabilities) if (liability.status === "active") set.add(liability.currency);
  return [...set].sort();
}

function cardDataOf(data: EngineData): CardData {
  return {
    movements: data.movements,
    transfers: data.transfers,
    adjustments: data.adjustments,
    plans: data.plans,
    ...(data.statements === undefined ? {} : { statements: data.statements }),
  };
}

export function computeSnapshot(data: EngineData, today: CivilDate, options: SnapshotOptions): Snapshot {
  const currencies = options.currencies ?? defaultCurrencies(data);
  const byCurrency: Partial<Record<CurrencyCode, CurrencySnapshot>> = {};
  for (const currency of currencies) byCurrency[currency] = currencySnapshot(data, today, currency, options);

  // M8: dato informativo entre monedas, después de calcular todas.
  for (const currency of currencies) {
    const snap = byCurrency[currency];
    if (!snap || snap.available.shortfall <= 0n) continue;
    const hints: CrossCurrencyHint[] = [];
    for (const other of currencies) {
      const otherSnap = byCurrency[other];
      if (other === currency || !otherSnap || otherSnap.available.usable <= 0n) continue;
      const rate = latestRate(options.rates ?? [], other, currency, today);
      hints.push({
        currency: other,
        usable: otherSnap.available.usable,
        ...(rate ? { rate, converted: convert(otherSnap.available.usable, rate, other, currency) } : {}),
      });
    }
    byCurrency[currency] = { ...snap, crossCurrency: hints };
  }
  return { today, ...(options.computedAt === undefined ? {} : { computedAt: options.computedAt }), byCurrency };
}

function latestRate(rates: readonly ExchangeRate[], from: CurrencyCode, to: CurrencyCode, today: CivilDate): ExchangeRate | undefined {
  return rates
    .filter((r) => r.date <= today && ((r.base === from && r.quote === to) || (r.base === to && r.quote === from)))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))[0];
}

/** Entradas de la proyección de una moneda: pagos previstos de tarjetas, deuda sin fecha y reserva. */
export function projectionInputs(
  source: EngineData,
  today: CivilDate,
  currency: CurrencyCode,
  options: SnapshotOptions,
  until: CivilDate = addDays(today, WINDOW_DAYS),
) {
  // M2: ocurrencias recurrentes que no están guardadas, calculadas en memoria hasta `until`.
  const virtual = virtualOccurrences({ templates: source.recurring ?? [], stored: source.movements, today, until });
  const data: EngineData = {
    ...source,
    movements: [...source.movements, ...virtual.movements],
    transfers: [...source.transfers, ...virtual.transfers],
  };
  const ledger: LedgerData = { accounts: data.accounts, movements: data.movements, transfers: data.transfers, adjustments: data.adjustments };
  const cardData = cardDataOf(data);
  const cards: CardView[] = data.cards
    .filter((card) => card.currency === currency && card.status === "active")
    .map((card) => ({ card, schedule: cardSchedule(card, cardData, today) }));
  const externalObligations: ExternalObligation[] = cards.flatMap((view) => view.schedule.projectedPayments);
  const undatedDebt = cards.reduce((sum, view) => sum + view.schedule.undatedDebt, 0n) + (options.extraUndatedDebt?.[currency] ?? 0n);
  const cardDueDates = cards.flatMap((view) => view.schedule.dueDates);
  const reserve = computeReserve({
    config: options.reserve,
    ledger,
    currency,
    baseCurrency: options.baseCurrency,
    today,
    userSince: options.userSince,
  });
  return { ledger, cards, externalObligations, undatedDebt, cardDueDates, reserve, data };
}

function currencySnapshot(source: EngineData, today: CivilDate, currency: CurrencyCode, options: SnapshotOptions): CurrencySnapshot {
  const calendarFrom = options.calendarFrom ?? `${today.slice(0, 7)}-01`;
  const calendarTo = options.calendarTo ?? addDays(today, WINDOW_DAYS);
  const seriesEnd = maxDate(addDays(today, WINDOW_DAYS), maxDate(calendarTo, endOfMonth(today)));
  const inputs = projectionInputs(source, today, currency, options, seriesEnd);
  const { ledger, cards, externalObligations, undatedDebt, cardDueDates, reserve, data } = inputs;
  const scope = { ledger, currency, today, externalObligations };
  const available = computeAvailable({
    ...scope,
    reserve: reserve.amount,
    primaryIncomeRuleIds: options.primaryIncomeRuleIds,
    undatedDebt,
    cardDueDates,
  });

  const fullSeries = projectedSeries(scope, daysBetween(today, seriesEnd));
  const series = fullSeries.slice(0, WINDOW_DAYS + 1);
  const flows = futureFlows(scope);
  const valueOn = new Map(fullSeries.map((point) => [point.date, point.value] as const));
  const endOfMonthProjection = valueOn.get(endOfMonth(today)) as Minor;

  const liabilities = data.liabilities.filter((l) => l.currency === currency);
  const alerts = computeAlerts({
    ledger,
    currency,
    today,
    series,
    flows,
    available,
    cards,
    liabilities,
    primaryIncomeRuleIds: options.primaryIncomeRuleIds,
  });
  const riskOn = new Map(alerts.riskDays.map((day) => [day.date, day.level] as const));

  // Análisis del mes en curso, con el alcance elegido (T31: no cambia Inicio ni Calendario).
  const analysisScopeValue = analysisScope(ledger, currency, options.analysisAccountIds);
  const analysisLedger = scopedLedger(ledger, analysisScopeValue);
  const homeScope = analysisScope(ledger, currency);
  const homeLedger = scopedLedger(ledger, homeScope);
  const monthFrom = `${today.slice(0, 7)}-01`;
  const monthTo = endOfMonth(today);
  const cardRefs = data.cards.map((c) => ({ id: c.id, currency: c.currency }));
  const month: MonthView = {
    from: monthFrom,
    to: monthTo,
    scope: analysisScopeValue,
    totals: analysisTotals({ ledger: analysisLedger, plans: data.plans, cards: cardRefs, currency, from: monthFrom, to: monthTo }),
    committedRatio: committedRatio({ ledger: analysisLedger, currency, from: monthFrom, to: monthTo }),
    estimatedSavings: estimatedSavings({ ledger: analysisLedger, plans: data.plans, cards: cardRefs, currency, today, from: monthFrom, to: monthTo }),
  };

  const days = dayPanels({
    ledger,
    homeLedger,
    plans: data.plans,
    cardRefs,
    currency,
    today,
    from: calendarFrom,
    to: calendarTo,
    flows,
    valueOn,
    riskOn,
  });

  // R6.4 (T17): si U incluye dinero de un préstamo o de una disposición de efectivo recibidos en
  // los últimos 30 días, se indica qué parte del disponible es dinero prestado. D no cambia.
  const usableIds = new Set(homeScope.accountIds);
  const since = addDays(today, -BORROWED_LOOKBACK_DAYS);
  const borrowedRecently = data.transfers
    .filter(
      (t) =>
        (t.kind === "loan_disbursement" || t.kind === "card_cash_advance") &&
        t.status === "done" &&
        t.doneDate !== undefined &&
        t.doneDate >= since &&
        t.doneDate <= today &&
        t.toAccountId !== undefined &&
        usableIds.has(t.toAccountId),
    )
    .reduce((sum, t) => sum + t.amountTo, 0n);
  const borrowedInAvailable = borrowedRecently > 0n ? minMinor(available.available, borrowedRecently) : 0n;

  return {
    currency,
    accounts: data.accounts.filter((a) => a.currency === currency).map((account) => ({ account, balance: realBalance(account, data, today) })),
    reserve,
    available,
    borrowedInAvailable,
    series,
    flows,
    endOfMonthProjection,
    days,
    alerts: alerts.alerts,
    riskDays: alerts.riskDays,
    nextRiskDay: alerts.nextRiskDay,
    cards,
    loans: liabilities.map((liability) => ({
      liability,
      summary: loanSummary(liability, data, today),
      needsReconciliation: needsLoanReconciliation(liability, data, today),
    })),
    month,
    crossCurrency: [],
  };
}

function dayPanels(input: {
  readonly ledger: LedgerData;
  readonly homeLedger: LedgerData;
  readonly plans: readonly InstallmentPlan[];
  readonly cardRefs: readonly { readonly id: string; readonly currency: CurrencyCode }[];
  readonly currency: CurrencyCode;
  readonly today: CivilDate;
  readonly from: CivilDate;
  readonly to: CivilDate;
  readonly flows: readonly Flow[];
  readonly valueOn: ReadonlyMap<CivilDate, Minor>;
  readonly riskOn: ReadonlyMap<CivilDate, RiskDay["level"]>;
}): DayPanel[] {
  const { ledger, currency, today } = input;
  const usable = ledger.accounts.filter((a) => a.currency === currency && a.status === "active" && a.includeInAvailable);
  const panels: DayPanel[] = [];
  const lastPast = minDate(addDays(today, -1), input.to);

  // Efecto realizado de cada partida en un día: efecto acumulado hasta d menos hasta d − 1.
  const realizedOn = (date: CivilDate): { inflows: Minor; outflows: Minor; reconciliations: Minor; newAccounts: Minor } => {
    const before = addDays(date, -1);
    let inflows = 0n;
    let outflows = 0n;
    let reconciliations = 0n;
    let newAccounts = 0n;
    for (const account of usable) if (account.openingDate === date) newAccounts += account.openingBalance;
    const classify = (delta: Minor): void => {
      if (delta > 0n) inflows += delta;
      else outflows -= delta;
    };
    for (const movement of ledger.movements) {
      if (movement.status !== "done" || movement.doneDate !== date) continue;
      classify(usable.reduce((sum, a) => sum + movementEffect(a, movement, date) - movementEffect(a, movement, before), 0n));
    }
    for (const transfer of ledger.transfers) {
      if (transfer.status !== "done" || transfer.doneDate !== date) continue;
      classify(usable.reduce((sum, a) => sum + transferEffect(a, transfer, date) - transferEffect(a, transfer, before), 0n));
    }
    for (const adjustment of ledger.adjustments) {
      if (adjustment.date !== date) continue;
      reconciliations += usable.reduce((sum, a) => sum + adjustmentEffect(a, adjustment, date) - adjustmentEffect(a, adjustment, before), 0n);
    }
    return { inflows, outflows, reconciliations, newAccounts };
  };

  const realizedTotals = (date: CivilDate): AnalysisTotals =>
    analysisTotals({ ledger: input.homeLedger, plans: input.plans, cards: input.cardRefs, currency, from: date, to: date });

  for (let date = input.from; date <= input.to; date = addDays(date, 1)) {
    const totals = realizedTotals(date);
    const risk = input.riskOn.get(date) ?? null;
    if (date <= lastPast) {
      const realized = realizedOn(date);
      const opening = usableBalance(ledger, currency, addDays(date, -1));
      panels.push({
        date,
        opening,
        ...realized,
        closing: usableBalance(ledger, currency, date),
        income: totals.income,
        expenses: totals.expenses,
        risk,
        flowIds: [],
      });
      continue;
    }
    const todayFlows = input.flows.filter((flow) => flow.effectiveDate === date);
    let inflows = 0n;
    let outflows = 0n;
    let reconciliations = 0n;
    let newAccounts = 0n;
    let opening: Minor;
    if (date === today) {
      const realized = realizedOn(date);
      inflows = realized.inflows;
      outflows = realized.outflows;
      reconciliations = realized.reconciliations;
      newAccounts = realized.newAccounts;
      opening = usableBalance(ledger, currency, addDays(date, -1));
    } else {
      opening = input.valueOn.get(addDays(date, -1)) as Minor;
    }
    for (const flow of todayFlows) {
      if (flow.kind === "income") inflows += flow.amount;
      else outflows += flow.amount;
    }
    panels.push({
      date,
      opening,
      newAccounts,
      inflows,
      outflows,
      reconciliations,
      closing: input.valueOn.get(date) as Minor,
      income: totals.income,
      expenses: totals.expenses,
      risk,
      flowIds: todayFlows.map((flow) => flow.id),
    });
  }
  return panels;
}
