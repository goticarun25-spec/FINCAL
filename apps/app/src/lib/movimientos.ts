import { useMemo } from "react";
import { endOfMonth, virtualOccurrences, type CivilDate, type CurrencyCode } from "@fincal/engine";
import { engineInput, occurrenceId, type Repository } from "@fincal/data";
import { hoyDe, useFuente } from "./calculo.ts";
import { categorias, type Categoria } from "./categorias.ts";

export type Fila = Record<string, unknown> & { id: string };

/** «Categoría» visual de las transferencias (no es una categoría guardada). */
const TRANSFERENCIA: Categoria = { id: "transferencia", nombre: "Transferencia", tipo: "expense", icono: "transferencia", color: "#579BE8" };

/** Un movimiento tal como lo muestra la lista (guardado o calculado de una regla). */
export interface Item {
  readonly id: string;
  /** Tabla donde vive: un movimiento o una transferencia entre cuentas (R10). */
  readonly tabla: "movements" | "transfers";
  /** false: ocurrencia calculada en memoria; se guarda al actuar sobre ella. */
  readonly guardado: boolean;
  readonly fila: Fila;
  readonly nombre: string;
  readonly tipo: "income" | "expense" | "transfer";
  readonly estado: "done" | "pending" | "planned";
  readonly monto: bigint;
  readonly moneda: CurrencyCode;
  /** Fecha en que se muestra: la real si está realizado, si no el vencimiento. */
  readonly fecha: CivilDate;
  readonly vence: CivilDate;
  readonly atrasado: boolean;
  readonly reglaId: string | null;
  readonly cuenta: string;
  /** Tarjeta con la que se compró (o a la que volvió una devolución); null si fue de una cuenta. */
  readonly tarjeta: string | null;
  /** Número de cuotas si la compra va en cuotas. */
  readonly cuotas: number | null;
  readonly categoria: Categoria | undefined;
}

export interface DatosMovimientos {
  readonly hoy: CivilDate;
  readonly items: readonly Item[];
}

/** Todos los movimientos no cancelados hasta fin del mes `hasta`, con las ocurrencias de reglas. */
export function useMovimientos(hasta: string): DatosMovimientos | null {
  const { fuente, userId, version, demo } = useFuente();
  return useMemo(() => {
    if (!fuente || !userId) return null;
    const input = engineInput(fuente, userId);
    const hoy = hoyDe(input, demo);
    const fin = endOfMonth(`${hasta}-01`);
    const cats = new Map(categorias(fuente).map((c) => [c.id, c]));
    const cuentas = new Map(fuente.list("accounts").map((c) => [c.id, String(c.name ?? "")]));
    const reglas = new Map(fuente.list("recurring_rules").map((r) => [r.id, r]));
    const tarjetas = new Map(fuente.list("credit_cards").map((c) => [c.id, String(c.name ?? "")]));
    const prestamos = new Map(fuente.list("liabilities").map((c) => [c.id, String(c.name ?? "")]));
    const planes = new Map(fuente.list("card_installment_plans").map((p) => [String(p.purchase_movement_id), Number(p.n_installments)]));
    const items: Item[] = [];

    const agregar = (f: Fila, guardado: boolean) => {
      const estado = f.status === "done" ? "done" : f.status === "planned" ? "planned" : "pending";
      const vence = String(f.due_date);
      const fecha = estado === "done" && typeof f.done_date === "string" ? f.done_date : vence;
      const regla = typeof f.recurring_rule_id === "string" ? f.recurring_rule_id : null;
      const cat = typeof f.category_id === "string" ? cats.get(f.category_id) : undefined;
      items.push({
        id: f.id, tabla: "movements", guardado, fila: f,
        nombre: String(f.description ?? "") || (regla ? String(reglas.get(regla)?.name ?? "") : "") || cat?.nombre || (f.direction === "income" ? "Ingreso" : "Gasto"),
        tipo: f.direction === "income" ? "income" : "expense",
        estado, monto: BigInt(Number(f.amount_minor ?? 0)), moneda: String(f.currency ?? "PEN") as CurrencyCode,
        fecha, vence, atrasado: estado !== "done" && vence < hoy, reglaId: regla,
        cuenta: cuentas.get(String(f.account_id)) ?? "", categoria: cat,
        tarjeta: f.source === "card" ? tarjetas.get(String(f.card_id)) ?? "Tarjeta" : null,
        cuotas: planes.get(f.id) ?? null,
      });
    };
    for (const m of fuente.list("movements")) if (m.status !== "cancelled") agregar(m, true);
    // Ocurrencias que aún no están guardadas (demostración, o más allá de los 12 meses).
    const virtuales = virtualOccurrences({ templates: input.data.recurring ?? [], stored: input.data.movements, today: hoy, until: fin }).movements;
    for (const v of virtuales) {
      const r = v.recurringRuleId ? reglas.get(v.recurringRuleId) : undefined;
      agregar({
        id: v.id, direction: v.direction, status: v.status, amount_minor: Number(v.amount), currency: v.currency,
        source: v.source, account_id: v.accountId, card_id: v.cardId, due_date: v.dueDate, recurring_rule_id: v.recurringRuleId,
        occurrence_date: v.occurrenceDate, description: r?.name, category_id: r?.category_id,
      }, false);
    }
    // Transferencias entre cuentas, pagos de tarjeta y disposiciones: no son ingreso ni gasto (R10).
    for (const t of fuente.list("transfers")) {
      if (t.status === "cancelled" || !["internal", "card_payment", "card_cash_advance", "loan_disbursement", "loan_principal"].includes(String(t.kind))) continue;
      const estado = t.status === "done" ? "done" : t.status === "planned" ? "planned" : "pending";
      const vence = String(t.due_date);
      const de = t.kind === "card_cash_advance" ? tarjetas.get(String(t.from_card_id)) ?? ""
        : t.kind === "loan_disbursement" ? prestamos.get(String(t.from_liability_id)) ?? "" : cuentas.get(String(t.from_account_id)) ?? "";
      const a = t.kind === "card_payment" ? tarjetas.get(String(t.to_card_id)) ?? ""
        : t.kind === "loan_principal" ? `${prestamos.get(String(t.to_liability_id)) ?? ""} (capital)` : cuentas.get(String(t.to_account_id)) ?? "";
      items.push({
        id: t.id, tabla: "transfers", guardado: true, fila: t, nombre: `${de} → ${a}`, tipo: "transfer", estado,
        monto: BigInt(Number(t.amount_from_minor ?? 0)), moneda: String(t.currency_from ?? "PEN") as CurrencyCode,
        fecha: estado === "done" && typeof t.done_date === "string" ? t.done_date : vence, vence,
        atrasado: estado !== "done" && vence < hoy, reglaId: null, cuenta: de, tarjeta: null, cuotas: null, categoria: TRANSFERENCIA,
      });
    }
    items.sort((a, b) => b.fecha.localeCompare(a.fecha) || a.nombre.localeCompare(b.nombre));
    return { hoy, items };
  }, [fuente, userId, version, demo, hasta]);
}

/** Guarda una ocurrencia calculada para poder pagarla, editarla o cancelarla. Devuelve su id. */
export async function asegurarGuardado(fuente: Repository, item: Item): Promise<string> {
  if (item.guardado) return item.id;
  const regla = String(item.fila.recurring_rule_id);
  const fecha = String(item.fila.occurrence_date);
  const id = await occurrenceId(regla, fecha);
  if (!fuente.has("movements", id)) {
    const { id: _virtual, ...campos } = item.fila;
    const limpio = Object.fromEntries(Object.entries(campos).filter(([, v]) => v !== undefined && v !== null)) as Record<string, string | number>;
    await fuente.upsert("movements", id, limpio);
  }
  return id;
}

/** Campos que cambia cada acción, y los que hay que devolver para deshacerla. */
export function camposPrevios(fila: Fila, campos: readonly string[]): Record<string, string | number | boolean | null> {
  return Object.fromEntries(campos.map((c) => [c, (fila[c] as string | number | boolean | undefined) ?? null]));
}
