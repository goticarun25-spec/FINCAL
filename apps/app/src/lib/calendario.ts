import { useMemo } from "react";
import {
  addDays, cardSchedule, computeSnapshot, dayOfWeek, endOfMonth, virtualOccurrences,
  type CivilDate, type CurrencyCode, type DayPanel, type Minor, type Movement,
} from "@fincal/engine";
import { engineInput } from "@fincal/data";
import { hoyDe, useFuente } from "./calculo.ts";

export type Estado = "done" | "pending" | "planned";

export interface ItemDia {
  readonly id: string;
  readonly nombre: string;
  readonly monto: Minor;
  readonly tipo: "income" | "expense" | "transfer";
  readonly estado: Estado;
  readonly atrasado: boolean;
  readonly recurrente: boolean;
  /** Compra o devolución con tarjeta: no cambia el saldo de las cuentas (R9). */
  readonly tarjeta?: string;
}

export interface DatosCalendario {
  readonly hoy: CivilDate;
  readonly moneda: CurrencyCode;
  readonly dias: ReadonlyMap<CivilDate, DayPanel>;
  readonly items: ReadonlyMap<CivilDate, readonly ItemDia[]>;
  /** Primer mes con datos (para no navegar a meses vacíos). */
  readonly desdeMes: string;
}

/** Lunes de la semana de una fecha. */
export function lunes(fecha: CivilDate): CivilDate {
  return addDays(fecha, -((dayOfWeek(fecha) + 6) % 7));
}

/** Fechas de la cuadrícula de un mes: de lunes a domingo, semanas completas. */
export function cuadriculaMes(mes: string): CivilDate[] {
  const desde = lunes(`${mes}-01`);
  const fin = endOfMonth(`${mes}-01`);
  const hasta = addDays(lunes(fin), 6);
  const fechas: CivilDate[] = [];
  for (let d = desde; d <= hasta; d = addDays(d, 1)) fechas.push(d);
  return fechas;
}

/**
 * Calendario de un rango de fechas con el mismo cálculo central que Inicio (I11): los saldos de
 * cada día vienen de computeSnapshot; los movimientos de cada día, de la base local y de las
 * ocurrencias de las reglas recurrentes calculadas en memoria.
 */
export function useCalendario(desde: CivilDate, hasta: CivilDate): DatosCalendario | null {
  const { fuente, userId, version, demo } = useFuente();
  return useMemo(() => {
    if (!fuente || !userId) return null;
    const input = engineInput(fuente, userId);
    const hoy = hoyDe(input, demo);
    const moneda = input.options.baseCurrency;
    const fin = hasta > hoy ? hasta : hoy;
    const snapshot = computeSnapshot(input.data, hoy, { ...input.options, calendarFrom: desde, calendarTo: fin });
    const base = snapshot.byCurrency[moneda];
    const dias = new Map<CivilDate, DayPanel>((base?.days ?? []).map((d) => [d.date, d]));

    const nombres = new Map<string, string>();
    for (const r of fuente.list("recurring_rules")) nombres.set(r.id, String(r.name ?? ""));
    const virtuales = virtualOccurrences({ templates: input.data.recurring ?? [], stored: input.data.movements, today: hoy, until: fin }).movements;
    const todos: Movement[] = [...input.data.movements, ...virtuales].filter((m) => m.currency === moneda && m.status !== "cancelled");
    const porId = new Map(todos.map((m) => [m.id, m]));
    const tarjetas = new Map(fuente.list("credit_cards").map((c) => [c.id, String(c.name ?? "")]));
    const prestamos = new Map(fuente.list("liabilities").map((c) => [c.id, String(c.name ?? "")]));
    const descripcion = new Map(fuente.list("movements").map((m) => [m.id, String(m.description ?? "")]));
    const item = (m: Movement, atrasado: boolean): ItemDia => ({
      id: m.id,
      nombre: descripcion.get(m.id) || (m.recurringRuleId ? nombres.get(m.recurringRuleId) : "") || (m.direction === "income" ? "Ingreso" : "Gasto"),
      monto: m.amount,
      tipo: m.direction,
      estado: m.status === "done" ? "done" : m.status === "planned" ? "planned" : "pending",
      atrasado,
      recurrente: m.recurringRuleId !== undefined,
      ...(m.source === "card" ? { tarjeta: tarjetas.get(m.cardId ?? "") ?? "Tarjeta" } : {}),
    });

    const items = new Map<CivilDate, ItemDia[]>();
    const vistos = new Set<string>();
    const agregar = (fecha: CivilDate, i: ItemDia) => {
      if (fecha < desde || fecha > fin || vistos.has(i.id)) return;
      vistos.add(i.id);
      const lista = items.get(fecha) ?? [];
      lista.push(i);
      items.set(fecha, lista);
    };
    // Realizados: en su fecha real.
    for (const m of todos) if (m.status === "done" && m.doneDate) agregar(m.doneDate, item(m, false));
    // Desde hoy: los flujos del motor (con su fecha efectiva: lo atrasado vence hoy).
    for (const d of base?.days ?? []) {
      if (d.date < hoy) continue;
      for (const id of d.flowIds) {
        const m = porId.get(id);
        if (m && m.status !== "done") agregar(d.date, item(m, m.dueDate < hoy));
      }
    }
    // Previstos (estimaciones): no forman parte del saldo confirmado, se muestran en su fecha.
    for (const m of todos) if (m.status === "planned" && m.dueDate >= hoy) agregar(m.dueDate, item(m, false));

    // Transferencias entre cuentas (R10): hechas en su fecha real; pendientes en su vencimiento
    // (las atrasadas, hoy). No son ingreso ni gasto.
    const cuentas = new Map(fuente.list("accounts").map((c) => [c.id, String(c.name ?? "")]));
    for (const t of fuente.list("transfers")) {
      if (t.status === "cancelled" || !["internal", "card_payment", "card_cash_advance", "loan_disbursement", "loan_principal"].includes(String(t.kind)) || t.currency_from !== moneda) continue;
      const hecha = t.status === "done";
      const vence = String(t.due_date);
      const fecha = hecha && typeof t.done_date === "string" ? t.done_date : vence < hoy ? hoy : vence;
      agregar(fecha, {
        id: t.id,
        nombre: `${t.kind === "card_cash_advance" ? tarjetas.get(String(t.from_card_id)) ?? "" : t.kind === "loan_disbursement" ? prestamos.get(String(t.from_liability_id)) ?? "" : cuentas.get(String(t.from_account_id)) ?? ""} → ${t.kind === "card_payment" ? tarjetas.get(String(t.to_card_id)) ?? "" : t.kind === "loan_principal" ? `${prestamos.get(String(t.to_liability_id)) ?? ""} (capital)` : cuentas.get(String(t.to_account_id)) ?? ""}`,
        monto: BigInt(Number(t.amount_from_minor ?? 0)), tipo: "transfer",
        estado: hecha ? "done" : t.status === "planned" ? "planned" : "pending", atrasado: !hecha && vence < hoy, recurrente: false,
      });
    }

    // Pagos previstos de tarjeta (R9): flujos del motor que aún no son un pago programado.
    for (const d of base?.days ?? []) {
      if (d.date < hoy) continue;
      for (const id of d.flowIds) {
        const [tarjeta, vence] = id.split(":");
        if (!vence || !tarjetas.has(tarjeta!) || porId.has(id)) continue;
        const c = input.data.cards.find((x) => x.id === tarjeta);
        if (!c) continue;
        const pago = cardSchedule(c, input.data, hoy, 400).projectedPayments.find((p) => p.id === id);
        if (pago) agregar(d.date, { id, nombre: `Pago de ${tarjetas.get(tarjeta!)} (previsto)`, monto: pago.amount, tipo: "transfer", estado: "pending", atrasado: false, recurrente: false });
      }
    }

    const aperturas = input.data.accounts.filter((a) => a.currency === moneda).map((a) => a.openingDate).sort();
    return { hoy, moneda, dias, items, desdeMes: (aperturas[0] ?? hoy).slice(0, 7) };
  }, [fuente, userId, version, demo, desde, hasta]);
}
