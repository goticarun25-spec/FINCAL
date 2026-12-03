/**
 * R11 · Días críticos y alertas.
 *
 * Se revisan los próximos 92 días con SP(d), la misma curva que ven Inicio y Calendario.
 * - Crítico: SP(d) < 0, importe −SP(d).
 * - Advertencia: SP(d) < Q, importe Q − SP(d).
 * - Faltante hoy, sueldo no recibido o esperado hoy, gastos y cobros atrasados,
 *   acumulación de pagos, tarjetas, préstamos y conciliación.
 * Cada alerta guarda la fecha, el importe, SP(d), el motivo y los movimientos que la causan.
 * El próximo día de riesgo es el primer día en nivel crítico o de advertencia.
 */
import { WINDOW_DAYS, type AvailableResult } from "./available.ts";
import type { CardSchedule, CreditCard } from "./cards.ts";
import type { CurrencyCode } from "./currency.ts";
import { addDays, daysBetween, type CivilDate } from "./dates.ts";
import { needsLoanReconciliation, type Liability } from "./loans.ts";
import type { Minor } from "./money.ts";
import type { Flow, ProjectionPoint } from "./projection.ts";
import { lastReconciliationDate } from "./reconciliation.ts";
import type { LedgerData } from "./types.ts";

export type RiskLevel = "critical" | "warning";

export type AlertKind =
  | "critical"
  | "warning"
  | "shortfall"
  | "primary-income-missing"
  | "primary-income-expected-today"
  /** M1: aviso anticipado — si el próximo ingreso principal no llega, el saldo quedaría negativo. */
  | "primary-income-at-risk"
  | "overdue-expense"
  | "overdue-income"
  | "accumulation"
  | "large-payment"
  | "card-due"
  | "card-utilization"
  | "loan-installment"
  | "loan-reconciliation"
  | "account-reconciliation";

export interface Alert {
  readonly kind: AlertKind;
  readonly severity: RiskLevel | "info";
  /** Día al que se refiere la alerta. */
  readonly date: CivilDate;
  /** Importe que se muestra (según la tabla de R11); ausente en los avisos informativos. */
  readonly amount?: Minor;
  /** SP del día, cuando aplica. */
  readonly projected?: Minor;
  /** Último día de un tramo continuo de riesgo (críticos y advertencias). */
  readonly until?: CivilDate;
  /** Ids de los movimientos, transferencias o pagos previstos que la causan. */
  readonly causes: readonly string[];
  /** Cuenta, tarjeta o préstamo al que se refiere, si aplica. */
  readonly targetId?: string;
}

export interface RiskDay {
  readonly date: CivilDate;
  readonly level: RiskLevel;
  readonly projected: Minor;
}

export interface AlertsInput {
  readonly ledger: LedgerData;
  readonly currency: CurrencyCode;
  readonly today: CivilDate;
  /** SP(d) desde hoy, al menos 92 días. */
  readonly series: readonly ProjectionPoint[];
  /** Flujos futuros (R2) de la misma proyección. */
  readonly flows: readonly Flow[];
  readonly available: AvailableResult;
  readonly cards?: readonly { readonly card: CreditCard; readonly schedule: CardSchedule }[];
  readonly liabilities?: readonly Liability[];
  /** Reglas del ingreso principal, para el aviso anticipado M1. */
  readonly primaryIncomeRuleIds?: readonly string[];
}

export interface AlertsResult {
  readonly alerts: readonly Alert[];
  /** Días en crítico o advertencia (fondo ámbar y borde rojo del calendario). */
  readonly riskDays: readonly RiskDay[];
  /** Primer día en crítico o advertencia, o null. */
  readonly nextRiskDay: RiskDay | null;
}

/** Días de anticipación de los recordatorios de tarjetas y préstamos. */
export const DUE_SOON_DAYS = 3;
/** Uso del límite de la tarjeta que activa el aviso (80 %). */
export const CARD_UTILIZATION_ALERT_BP = 8_000n;
/** Un pago mayor a este porcentaje de U se avisa (30 %). */
export const LARGE_PAYMENT_BP = 3_000n;
/** Días sin conciliar una cuenta con movimientos. */
export const RECONCILIATION_REMINDER_DAYS = 30;

export function riskLevel(projected: Minor, reserve: Minor): RiskLevel | null {
  if (projected < 0n) return "critical";
  if (projected < reserve) return "warning";
  return null;
}

export function computeAlerts(input: AlertsInput): AlertsResult {
  const { today, available } = input;
  const q = available.reserve;
  const last = addDays(today, WINDOW_DAYS);
  const window = input.series.filter((point) => point.date >= today && point.date <= last);
  const obligations = input.flows.filter((flow) => flow.kind === "obligation" && flow.effectiveDate <= last);
  const alerts: Alert[] = [];

  // Días críticos y de advertencia: una alerta por tramo continuo del mismo nivel.
  const riskDays: RiskDay[] = [];
  for (const point of window) {
    const level = riskLevel(point.value, q);
    if (level) riskDays.push({ date: point.date, level, projected: point.value });
  }
  for (let i = 0; i < riskDays.length; i += 1) {
    const start = riskDays[i] as RiskDay;
    let end = start;
    while (i + 1 < riskDays.length) {
      const next = riskDays[i + 1] as RiskDay;
      if (next.level !== start.level || daysBetween(end.date, next.date) !== 1) break;
      end = next;
      i += 1;
    }
    alerts.push({
      kind: start.level,
      severity: start.level,
      date: start.date,
      until: end.date,
      amount: start.level === "critical" ? -start.projected : q - start.projected,
      projected: start.projected,
      causes: obligations.filter((flow) => flow.effectiveDate === start.date).map((flow) => flow.id),
    });
  }

  if (available.shortfall > 0n) {
    alerts.push({
      kind: "shortfall",
      severity: "critical",
      date: today,
      amount: available.shortfall,
      projected: available.lowestProjection.value,
      causes: available.uncovered.map((item) => item.flowId),
    });
  }

  // R6.3 y B3: sueldo no recibido o esperado hoy.
  if (available.horizon.reason === "primary-income-missing") {
    alerts.push({
      kind: "primary-income-missing",
      severity: "critical",
      date: available.horizon.missingPrimaryDates[0] ?? today,
      amount: available.uncovered.reduce((sum, item) => sum + item.shortfall, 0n),
      causes: [...available.uncovered, ...available.coveredWithReserve].map((item) => item.flowId),
    });
  } else if (available.horizon.reason === "primary-income-expected-today") {
    alerts.push({ kind: "primary-income-expected-today", severity: "info", date: today, causes: [] });
  }

  // E1 (hallazgo M1, aprobado el 3 dic 2026): aviso anticipado. Si la próxima ocurrencia del ingreso principal
  // no llegara, ¿qué día quedaría negativo el saldo? Se resta ese ingreso de SP desde su fecha y se
  // avisa el primer día con SP < 0. Es informativo: D y F no cambian.
  const primary = new Set(input.primaryIncomeRuleIds ?? []);
  const nextPrimary = input.flows.find(
    (flow) => flow.kind === "income" && flow.recurringRuleId !== undefined && primary.has(flow.recurringRuleId),
  );
  if (nextPrimary) {
    const atRisk = window.find((point) => point.date >= nextPrimary.effectiveDate && point.value - nextPrimary.amount < 0n);
    if (atRisk && atRisk.value >= 0n) {
      alerts.push({
        kind: "primary-income-at-risk",
        severity: "info",
        date: atRisk.date,
        amount: nextPrimary.amount - atRisk.value,
        projected: atRisk.value - nextPrimary.amount,
        causes: [nextPrimary.id, ...obligations.filter((flow) => flow.effectiveDate === atRisk.date).map((flow) => flow.id)],
      });
    }
  }

  // R2: gastos atrasados (hallazgo M1 de la v2.3) y cobros atrasados (D5).
  for (const flow of obligations) {
    if (!flow.overdue) continue;
    alerts.push({ kind: "overdue-expense", severity: "warning", date: flow.dueDate, amount: flow.amount, causes: [flow.id] });
  }
  for (const income of overdueIncomes(input)) {
    alerts.push({ kind: "overdue-income", severity: "warning", date: income.dueDate, amount: income.amount, causes: [income.id] });
  }

  // Acumulación: 3 o más pagos en 3 días seguidos, o un pago mayor al 30 % de U.
  const paymentDates = [...new Set(obligations.map((flow) => flow.effectiveDate))].sort();
  let skipUntil: CivilDate | null = null;
  for (const date of paymentDates) {
    if (skipUntil !== null && date <= skipUntil) continue;
    const windowEnd = addDays(date, 2);
    const cluster = obligations.filter((flow) => flow.effectiveDate >= date && flow.effectiveDate <= windowEnd);
    if (cluster.length >= 3) {
      alerts.push({
        kind: "accumulation",
        severity: "info",
        date,
        until: windowEnd,
        amount: cluster.reduce((sum, flow) => sum + flow.amount, 0n),
        causes: cluster.map((flow) => flow.id),
      });
      skipUntil = windowEnd;
    }
  }
  if (available.usable > 0n) {
    for (const flow of obligations) {
      if (flow.amount * 10_000n > available.usable * LARGE_PAYMENT_BP) {
        alerts.push({ kind: "large-payment", severity: "info", date: flow.effectiveDate, amount: flow.amount, causes: [flow.id] });
      }
    }
  }

  // Tarjetas: pago en 3 días o menos con saldo pendiente; uso del límite de 80 % o más.
  const soon = addDays(today, DUE_SOON_DAYS);
  for (const { card, schedule } of input.cards ?? []) {
    if (card.currency !== input.currency) continue;
    for (const statement of schedule.statements) {
      if (statement.remaining <= 0n || statement.dueDate < today || statement.dueDate > soon) continue;
      alerts.push({
        kind: "card-due",
        severity: "warning",
        date: statement.dueDate,
        amount: statement.remaining,
        causes: [`${card.id}:${statement.dueDate}`],
        targetId: card.id,
      });
    }
    const utilization = schedule.summary.utilizationBp;
    if (utilization !== undefined && utilization >= CARD_UTILIZATION_ALERT_BP) {
      alerts.push({ kind: "card-utilization", severity: "warning", date: today, amount: schedule.summary.debt, causes: [], targetId: card.id });
    }
  }

  // Préstamos: cuota en 3 días o menos; recordatorio de conciliación (N3).
  for (const liability of input.liabilities ?? []) {
    if (liability.currency !== input.currency || liability.status !== "active") continue;
    const parts = loanInstallmentParts(input.ledger, liability.id).filter((part) => part.dueDate >= today && part.dueDate <= soon);
    const byDate = new Map<CivilDate, { amount: Minor; ids: string[] }>();
    for (const part of parts) {
      const entry = byDate.get(part.dueDate) ?? { amount: 0n, ids: [] };
      entry.amount += part.amount;
      entry.ids.push(part.id);
      byDate.set(part.dueDate, entry);
    }
    for (const [date, entry] of [...byDate.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
      alerts.push({ kind: "loan-installment", severity: "warning", date, amount: entry.amount, causes: entry.ids, targetId: liability.id });
    }
    if (needsLoanReconciliation(liability, input.ledger, today)) {
      alerts.push({ kind: "loan-reconciliation", severity: "info", date: today, causes: [], targetId: liability.id });
    }
  }

  // Conciliación: más de 30 días sin conciliar una cuenta con movimientos.
  for (const account of input.ledger.accounts) {
    if (account.currency !== input.currency || account.status !== "active") continue;
    if (!accountHasActivity(input.ledger, account.id, today)) continue;
    const reference = lastReconciliationDate(account.id, input.ledger.adjustments) ?? account.openingDate;
    if (daysBetween(reference, today) > RECONCILIATION_REMINDER_DAYS) {
      alerts.push({ kind: "account-reconciliation", severity: "info", date: today, causes: [], targetId: account.id });
    }
  }

  return { alerts, riskDays, nextRiskDay: riskDays[0] ?? null };
}

/** Ingresos confirmados de cuentas utilizables con fecha vencida y no recibidos (D5). */
function overdueIncomes(input: AlertsInput): { id: string; amount: Minor; dueDate: CivilDate }[] {
  const usable = new Set(
    input.ledger.accounts
      .filter((a) => a.currency === input.currency && a.status === "active" && a.includeInAvailable)
      .map((a) => a.id),
  );
  const result: { id: string; amount: Minor; dueDate: CivilDate }[] = [];
  for (const movement of input.ledger.movements) {
    if (movement.direction !== "income" || movement.status !== "pending" || movement.source !== "account") continue;
    if (movement.currency !== input.currency || !movement.accountId || !usable.has(movement.accountId)) continue;
    if (movement.dueDate < input.today) result.push({ id: movement.id, amount: movement.amount, dueDate: movement.dueDate });
  }
  for (const transfer of input.ledger.transfers) {
    if (transfer.status !== "pending" || !transfer.toAccountId || !usable.has(transfer.toAccountId)) continue;
    if (transfer.fromAccountId !== undefined && usable.has(transfer.fromAccountId)) continue;
    if (transfer.dueDate < input.today) result.push({ id: transfer.id, amount: transfer.amountTo, dueDate: transfer.dueDate });
  }
  return result;
}

/** Partes de cuotas de un préstamo aún no pagadas: capital (transferencias) e intereses y comisiones. */
function loanInstallmentParts(ledger: LedgerData, liabilityId: string): { id: string; amount: Minor; dueDate: CivilDate }[] {
  const parts: { id: string; amount: Minor; dueDate: CivilDate }[] = [];
  for (const transfer of ledger.transfers) {
    if (transfer.kind !== "loan_principal" || transfer.toLiabilityId !== liabilityId) continue;
    if (transfer.status === "pending" || transfer.status === "planned") {
      parts.push({ id: transfer.id, amount: transfer.amountFrom, dueDate: transfer.dueDate });
    }
  }
  for (const movement of ledger.movements) {
    if (movement.liabilityId !== liabilityId || movement.direction !== "expense" || movement.source !== "account") continue;
    if (movement.status === "pending" || movement.status === "planned") {
      parts.push({ id: movement.id, amount: movement.amount, dueDate: movement.dueDate });
    }
  }
  return parts;
}

function accountHasActivity(ledger: LedgerData, accountId: string, today: CivilDate): boolean {
  const doneBy = (date: CivilDate | undefined): boolean => date !== undefined && date <= today;
  return (
    ledger.movements.some((m) => m.accountId === accountId && m.source === "account" && m.status === "done" && doneBy(m.doneDate)) ||
    ledger.transfers.some(
      (t) => (t.fromAccountId === accountId || t.toAccountId === accountId) && t.status === "done" && doneBy(t.doneDate),
    )
  );
}
