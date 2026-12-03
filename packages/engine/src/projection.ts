/**
 * R2 · Fecha efectiva y atrasos.
 * R3 · Saldo proyectado confirmado (A4): la única curva de saldo proyectado.
 *
 * SP(d) = U + Σ entradas confirmadas (t ≤ e ≤ d) − Σ obligaciones no realizadas (t ≤ e ≤ d)
 *
 * - Entradas confirmadas: ingresos pendientes (nunca los previstos) y transferencias
 *   pendientes que entran a una cuenta utilizable desde fuera del alcance.
 * - Obligaciones: gastos pendientes y previstos de cuenta, y transferencias pendientes o
 *   previstas que salen de una cuenta utilizable (pagos de tarjeta, capital de préstamos,
 *   traspasos al ahorro), más las obligaciones externas que calculan otras reglas
 *   (pagos previstos de tarjeta R9, cuotas de préstamo R16).
 * - Las compras con tarjeta no aparecen: su efecto llega con el pago.
 * - La deuda sin fecha (P8) no tiene día: se reserva en el disponible, no en SP.
 */
import { usableBalance } from "./balance.ts";
import type { CurrencyCode } from "./currency.ts";
import { addDays, type CivilDate } from "./dates.ts";
import type { Minor } from "./money.ts";
import type { Account, LedgerData } from "./types.ts";

export type FlowKind = "income" | "obligation";

/** Un flujo futuro, ya con su fecha efectiva (R2). */
export interface Flow {
  readonly id: string;
  readonly kind: FlowKind;
  readonly amount: Minor;
  /** Fecha efectiva: un gasto atrasado vence hoy. */
  readonly effectiveDate: CivilDate;
  /** Fecha original de vencimiento. */
  readonly dueDate: CivilDate;
  readonly overdue: boolean;
  readonly source: "movement" | "transfer" | "external";
  readonly recurringRuleId?: string;
}

/** Obligación calculada por otra regla (pago previsto de tarjeta, cuota de préstamo). */
export interface ExternalObligation {
  readonly id: string;
  readonly amount: Minor;
  readonly dueDate: CivilDate;
  readonly currency: CurrencyCode;
  /** Cuenta de origen. Si no es utilizable, no reduce el disponible; sin cuenta, sale de las utilizables. */
  readonly fromAccountId?: string;
}

export interface ProjectionScope {
  readonly ledger: LedgerData;
  readonly currency: CurrencyCode;
  readonly today: CivilDate;
  readonly externalObligations?: readonly ExternalObligation[];
}

function usableAccountIds(accounts: readonly Account[], currency: CurrencyCode): Set<string> {
  return new Set(
    accounts
      .filter((account) => account.currency === currency && account.status === "active" && account.includeInAvailable)
      .map((account) => account.id),
  );
}

/**
 * R2: convierte lo no realizado en flujos con fecha efectiva.
 * - Obligación atrasada: vence hoy.
 * - Ingreso atrasado (D5): sale de la proyección (no se devuelve).
 * - Cancelados y realizados: no son flujos futuros.
 */
export function futureFlows(scope: ProjectionScope): Flow[] {
  const { ledger, currency, today } = scope;
  const usable = usableAccountIds(ledger.accounts, currency);
  const flows: Flow[] = [];

  const pushObligation = (flow: Omit<Flow, "kind" | "effectiveDate" | "overdue">): void => {
    const overdue = flow.dueDate < today;
    flows.push({ ...flow, kind: "obligation", overdue, effectiveDate: overdue ? today : flow.dueDate });
  };
  const pushIncome = (flow: Omit<Flow, "kind" | "effectiveDate" | "overdue">): void => {
    if (flow.dueDate < today) return; // D5: el ingreso atrasado sale de la proyección
    flows.push({ ...flow, kind: "income", overdue: false, effectiveDate: flow.dueDate });
  };

  for (const movement of ledger.movements) {
    if (movement.source !== "account" || !movement.accountId || !usable.has(movement.accountId)) continue;
    if (movement.currency !== currency) continue;
    if (movement.status === "done" || movement.status === "cancelled") continue;
    const base = {
      id: movement.id,
      amount: movement.amount,
      dueDate: movement.dueDate,
      source: "movement" as const,
      ...(movement.recurringRuleId === undefined ? {} : { recurringRuleId: movement.recurringRuleId }),
    };
    if (movement.direction === "expense") {
      pushObligation(base); // pendientes y previstos se reservan
    } else if (movement.status === "pending") {
      pushIncome(base); // solo los confirmados; los previstos nunca (A4)
    }
  }

  for (const transfer of ledger.transfers) {
    if (transfer.status === "done" || transfer.status === "cancelled") continue;
    const fromUsable = transfer.fromAccountId !== undefined && usable.has(transfer.fromAccountId);
    const toUsable = transfer.toAccountId !== undefined && usable.has(transfer.toAccountId);
    if (fromUsable && toUsable) continue; // entre cuentas utilizables: neto cero
    const base = { id: transfer.id, dueDate: transfer.dueDate, source: "transfer" as const };
    if (fromUsable) pushObligation({ ...base, amount: transfer.amountFrom });
    if (toUsable && transfer.status === "pending") pushIncome({ ...base, amount: transfer.amountTo });
  }

  for (const external of scope.externalObligations ?? []) {
    if (external.currency !== currency) continue;
    // Una cuenta de pago no utilizable en la misma moneda no reduce el disponible. Si la cuenta
    // es de otra moneda, la obligación se reserva en la moneda de la deuda, sin convertir (P6).
    const payer = ledger.accounts.find((a) => a.id === external.fromAccountId);
    if (payer && payer.currency === currency && !usable.has(payer.id)) continue;
    pushObligation({ id: external.id, amount: external.amount, dueDate: external.dueDate, source: "external" });
  }

  return flows.sort((a, b) => (a.effectiveDate < b.effectiveDate ? -1 : a.effectiveDate > b.effectiveDate ? 1 : 0));
}

export interface ProjectionPoint {
  readonly date: CivilDate;
  readonly value: Minor;
}

/** R3: SP(d) para cada día de [hoy, hoy + días], ambos incluidos. */
export function projectedSeries(scope: ProjectionScope, days: number): ProjectionPoint[] {
  const flows = futureFlows(scope);
  let value = usableBalance(scope.ledger, scope.currency, scope.today);
  const series: ProjectionPoint[] = [];
  let index = 0;
  for (let offset = 0; offset <= days; offset += 1) {
    const date = addDays(scope.today, offset);
    while (index < flows.length && (flows[index]?.effectiveDate ?? "") <= date) {
      const flow = flows[index];
      if (flow) value += flow.kind === "income" ? flow.amount : -flow.amount;
      index += 1;
    }
    series.push({ date, value });
  }
  return series;
}

/** Punto más bajo de una serie (el primero si hay empate). */
export function minimumPoint(series: readonly ProjectionPoint[]): ProjectionPoint {
  const first = series[0];
  if (!first) throw new RangeError("Serie vacía");
  return series.reduce((lowest, point) => (point.value < lowest.value ? point : lowest), first);
}
