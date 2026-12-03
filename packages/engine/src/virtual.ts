/**
 * R13 · Ocurrencias en memoria más allá de las guardadas (hallazgo M2).
 *
 * Las reglas recurrentes guardan sus ocurrencias como movimientos para los próximos 12 meses.
 * Más allá, el motor las calcula en memoria con la misma función `occurrences`, así las
 * proyecciones de largo plazo (un préstamo a 36 meses, un sueldo de 2 años) aparecen completas.
 *
 * - Solo se calculan las ocurrencias posteriores a `generatedUntil`: lo anterior ya está guardado,
 *   y una ocurrencia cancelada o editada nunca se vuelve a crear.
 * - Si la generación se atrasó (la app no se abrió en semanas), las que faltan desde
 *   `generatedUntil` también se calculan, así el disponible nunca queda optimista por un hueco.
 * - Nunca duplica una ocurrencia guardada (misma regla y misma fecha nominal).
 * - Son flujos futuros: no tocan saldos reales ni Análisis de lo ya realizado.
 */
import type { CurrencyCode } from "./currency.ts";
import { addDays, maxDate, minDate, type CivilDate } from "./dates.ts";
import type { Minor } from "./money.ts";
import { occurrences, type RecurrenceRule } from "./recurrence.ts";
import type { Direction, IncomeClass, Movement, Transfer } from "./types.ts";

export interface RecurringTemplate {
  readonly id: string;
  readonly rule: RecurrenceRule;
  readonly direction: Direction;
  /** Importe total de cada ocurrencia (en un préstamo, la cuota completa). */
  readonly amount: Minor;
  readonly currency: CurrencyCode;
  readonly source: "account" | "card";
  readonly accountId?: string;
  readonly cardId?: string;
  /** Estado con que nacen las ocurrencias: confirmado o previsto. */
  readonly initialStatus: "pending" | "planned";
  readonly incomeClass?: IncomeClass;
  /** Regla de pago de préstamo (R16): capital (transferencia), interés y comisión (gastos). */
  readonly loan?: { readonly liabilityId: string; readonly principal: Minor; readonly interest: Minor; readonly fee: Minor };
  /** Última fecha nominal ya guardada como movimiento (generated_until). */
  readonly generatedUntil?: CivilDate;
}

export interface VirtualItems {
  readonly movements: Movement[];
  readonly transfers: Transfer[];
}

/** Id estable de una ocurrencia calculada en memoria (no se guarda). */
export const virtualId = (ruleId: string, occurrenceDate: CivilDate, part = ""): string =>
  `virtual:${ruleId}:${occurrenceDate}${part ? `:${part}` : ""}`;

export function virtualOccurrences(input: {
  readonly templates: readonly RecurringTemplate[];
  readonly stored: readonly Movement[];
  readonly today: CivilDate;
  readonly until: CivilDate;
}): VirtualItems {
  const storedKeys = new Set(
    input.stored
      .filter((m) => m.recurringRuleId !== undefined && m.occurrenceDate !== undefined)
      .map((m) => `${m.recurringRuleId}|${m.occurrenceDate}`),
  );
  const movements: Movement[] = [];
  const transfers: Transfer[] = [];

  for (const template of input.templates) {
    const from = template.generatedUntil === undefined
      ? input.today
      : minDate(input.today, addDays(template.generatedUntil, 1));
    const start = template.generatedUntil === undefined ? from : maxDate(from, addDays(template.generatedUntil, 1));
    for (const occurrence of occurrences(template.rule, start, input.until)) {
      if (storedKeys.has(`${template.id}|${occurrence.occurrenceDate}`)) continue;
      const common = {
        status: template.initialStatus,
        currency: template.currency,
        dueDate: occurrence.dueDate,
        affectsBalance: true,
        recurringRuleId: template.id,
        occurrenceDate: occurrence.occurrenceDate,
      } as const;
      if (template.loan) {
        const { liabilityId, principal, interest, fee } = template.loan;
        if (principal + interest + fee !== template.amount) {
          throw new RangeError(`Regla ${template.id}: capital + interés + comisión debe sumar la cuota`);
        }
        if (!template.accountId) throw new RangeError(`Regla ${template.id}: la cuota sale de una cuenta`);
        if (principal > 0n) {
          transfers.push({
            id: virtualId(template.id, occurrence.occurrenceDate, "capital"),
            kind: "loan_principal",
            status: template.initialStatus,
            fromAccountId: template.accountId,
            toLiabilityId: liabilityId,
            amountFrom: principal,
            amountTo: principal,
            dueDate: occurrence.dueDate,
          });
        }
        for (const [part, amount, chargeKind] of [["interes", interest, "interest"], ["comision", fee, "fee"]] as const) {
          if (amount <= 0n) continue;
          movements.push({
            ...common,
            id: virtualId(template.id, occurrence.occurrenceDate, part),
            direction: "expense",
            amount,
            source: "account",
            accountId: template.accountId,
            liabilityId,
            chargeKind,
          });
        }
        continue;
      }
      movements.push({
        ...common,
        id: virtualId(template.id, occurrence.occurrenceDate),
        direction: template.direction,
        amount: template.amount,
        source: template.source,
        ...(template.accountId === undefined ? {} : { accountId: template.accountId }),
        ...(template.cardId === undefined ? {} : { cardId: template.cardId }),
        ...(template.incomeClass === undefined ? {} : { incomeClass: template.incomeClass }),
      });
    }
  }
  return { movements, transfers };
}
