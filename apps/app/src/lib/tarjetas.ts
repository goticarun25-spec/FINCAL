import { useMemo } from "react";
import { addDays, canArchiveCard, cardMode, cardSchedule, dayAfter, dayOnOrAfter, type CivilDate, type CurrencyCode } from "@fincal/engine";
import { engineInput } from "@fincal/data";
import { hoyDe, useFuente } from "./calculo.ts";
import { categorias } from "./categorias.ts";

export interface Cargo {
  readonly id: string;
  readonly nombre: string;
  readonly fecha: CivilDate;
  readonly monto: bigint;
  /** compra y disposición suben la deuda; devolución y pago la bajan. */
  readonly tipo: "compra" | "devolucion" | "pago" | "disposicion";
  readonly pendiente: boolean;
  readonly cuotas: number | null;
  readonly incluida: boolean;
}

export interface TarjetaVista {
  readonly id: string;
  readonly fila: Record<string, unknown> & { id: string };
  readonly nombre: string;
  readonly moneda: CurrencyCode;
  readonly deuda: bigint;
  readonly aFavor: bigint;
  readonly limite: bigint | null;
  readonly disponible: bigint | null;
  /** Uso del límite en porcentaje entero (0–100+), solo con límite. */
  readonly uso: number | null;
  readonly proximoPago: { fecha: CivilDate; monto: bigint } | null;
  readonly sinFecha: bigint;
  readonly cierre: CivilDate | null;
  readonly modo: ReturnType<typeof cardMode>;
  readonly archivada: boolean;
  readonly puedeArchivar: boolean;
  readonly tieneMovimientos: boolean;
  /** Últimas compras, devoluciones, pagos y disposiciones (las más recientes primero). */
  readonly cargos: readonly Cargo[];
  /** B de R7: positivo es deuda, negativo saldo a favor. */
  readonly balance: bigint;
  readonly vencimientos: readonly Vencimiento[];
}

/** Un vencimiento de la tarjeta (R8) con el mínimo que anotó el usuario, si lo hay. */
export interface Vencimiento {
  readonly fecha: CivilDate;
  readonly cargado: bigint;
  readonly pagado: bigint;
  readonly pendiente: bigint;
  readonly estado: "paid" | "pending" | "overdue" | "future";
  readonly minimo: bigint | null;
  readonly estadoId: string | null;
  /** Fecha de cierre del ciclo que vence en `fecha`. */
  readonly cierre: CivilDate;
}

/** Último cierre antes de un vencimiento (sin día de cierre, el día anterior). */
export function cierreDe(diaCierre: number | undefined, vence: CivilDate): CivilDate {
  if (!diaCierre) return addDays(vence, -1);
  let c = dayOnOrAfter(diaCierre, addDays(vence, -62));
  for (;;) { const n = dayAfter(diaCierre, c); if (n >= vence) return c; c = n; }
}

/** Tarjetas de crédito con las cifras del motor (R7, R8, R9). */
export function useTarjetas() {
  const { fuente, userId, version, demo } = useFuente();
  return useMemo(() => {
    if (!fuente || !userId) return null;
    const input = engineInput(fuente, userId);
    const hoy = hoyDe(input, demo);
    const movs = fuente.list("movements");
    const cats = new Map(categorias(fuente).map((c) => [c.id, c.nombre]));
    const transferencias = fuente.list("transfers").filter((t) => t.status !== "cancelled");
    const cuentasNombre = new Map(fuente.list("accounts").map((a) => [a.id, String(a.name ?? "")]));
    const estados = fuente.list("card_statements");
    const planes = new Map(fuente.list("card_installment_plans").map((p) => [String(p.purchase_movement_id), Number(p.n_installments)]));
    const tarjetas: TarjetaVista[] = input.data.cards.map((c) => {
      const s = cardSchedule(c, input.data, hoy, 400);
      const proximo = s.projectedPayments.find((p) => p.dueDate >= hoy) ?? s.projectedPayments[0] ?? null;
      const fila = fuente.get("credit_cards", c.id)!;
      return {
        id: c.id, fila: { ...fila, id: c.id }, nombre: c.name, moneda: c.currency,
        deuda: s.summary.debt, aFavor: s.summary.creditInFavor,
        limite: c.creditLimit ?? null, disponible: s.summary.creditAvailable ?? null,
        uso: s.summary.utilizationBp === undefined ? null : Number(s.summary.utilizationBp) / 100,
        proximoPago: proximo ? { fecha: proximo.dueDate, monto: proximo.amount } : null,
        sinFecha: s.undatedDebt,
        cierre: c.closingDay ? dayOnOrAfter(c.closingDay, hoy) : null,
        modo: s.mode, archivada: c.status === "archived",
        puedeArchivar: canArchiveCard(c, input.data, hoy),
        tieneMovimientos: movs.some((m) => m.card_id === c.id),
        balance: s.summary.balance,
        vencimientos: s.statements
          .filter((v) => v.status !== "paid" || v.dueDate >= hoy)
          .slice(0, 4)
          .map((v) => {
            const e = estados.find((x) => x.card_id === c.id && x.due_date === v.dueDate);
            return {
              fecha: v.dueDate, cargado: v.charged, pagado: v.paid, pendiente: v.remaining, estado: v.status,
              minimo: e && typeof e.bank_minimum_minor === "number" ? BigInt(e.bank_minimum_minor) : null,
              estadoId: e?.id ?? null, cierre: cierreDe(c.closingDay, v.dueDate),
            };
          }),
        cargos: [
          ...movs.filter((m) => m.card_id === c.id && m.status !== "cancelled").map((m) => ({
            id: m.id,
            nombre: String(m.description ?? "") || cats.get(String(m.category_id)) || (m.direction === "income" ? "Devolución" : "Compra"),
            fecha: String(m.status === "done" && typeof m.done_date === "string" ? m.done_date : m.due_date),
            monto: BigInt(Number(m.amount_minor ?? 0)), tipo: (m.direction === "income" ? "devolucion" : "compra") as Cargo["tipo"],
            pendiente: m.status !== "done", cuotas: planes.get(m.id) ?? null, incluida: m.affects_balance === false,
          })),
          ...transferencias.filter((t) => (t.kind === "card_payment" && t.to_card_id === c.id) || (t.kind === "card_cash_advance" && t.from_card_id === c.id)).map((t) => ({
            id: t.id,
            nombre: t.kind === "card_payment" ? `Pago desde ${cuentasNombre.get(String(t.from_account_id)) ?? "una cuenta"}` : `Efectivo a ${cuentasNombre.get(String(t.to_account_id)) ?? "una cuenta"}`,
            fecha: String(t.status === "done" && typeof t.done_date === "string" ? t.done_date : t.due_date),
            monto: BigInt(Number(t.kind === "card_payment" ? t.amount_to_minor : t.amount_from_minor) || 0),
            tipo: (t.kind === "card_payment" ? "pago" : "disposicion") as Cargo["tipo"], pendiente: t.status !== "done", cuotas: null, incluida: false,
          })),
        ].sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 6),
      };
    });
    const activas = tarjetas.filter((t) => !t.archivada);
    const monedas = [...new Set(activas.map((t) => t.moneda))];
    const porMoneda = monedas.map((m) => {
      const de = activas.filter((t) => t.moneda === m);
      const pagos = de.flatMap((t) => (t.proximoPago ? [{ ...t.proximoPago, tarjeta: t.nombre }] : [])).sort((a, b) => a.fecha.localeCompare(b.fecha));
      const conLimite = de.filter((t) => t.disponible !== null);
      return {
        moneda: m,
        deuda: de.reduce((s, t) => s + t.deuda, 0n),
        proximo: pagos[0] ?? null,
        // Una tarjeta pasada de su límite aporta 0, no un número negativo.
        disponible: conLimite.length ? conLimite.reduce((s, t) => s + ((t.disponible ?? 0n) > 0n ? t.disponible! : 0n), 0n) : null,
        exceso: conLimite.reduce((s, t) => s + (t.deuda > t.limite! ? t.deuda - t.limite! : 0n), 0n),
        limite: conLimite.reduce((s, t) => s + (t.limite ?? 0n), 0n),
        sinFecha: de.reduce((s, t) => s + t.sinFecha, 0n),
      };
    });
    return { hoy, tarjetas: activas, archivadas: tarjetas.filter((t) => t.archivada), porMoneda, activo: input.cardsEnabled, base: input.options.baseCurrency as CurrencyCode };
  }, [fuente, userId, version, demo]);
}
