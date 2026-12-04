import { useMemo } from "react";
import { canArchiveCard, cardMode, cardSchedule, dayOnOrAfter, type CivilDate, type CurrencyCode } from "@fincal/engine";
import { engineInput } from "@fincal/data";
import { hoyDe, useFuente } from "./calculo.ts";
import { categorias } from "./categorias.ts";

export interface Cargo {
  readonly id: string;
  readonly nombre: string;
  readonly fecha: CivilDate;
  readonly monto: bigint;
  readonly devolucion: boolean;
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
  /** Últimas compras y devoluciones (las más recientes primero). */
  readonly cargos: readonly Cargo[];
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
        cargos: movs.filter((m) => m.card_id === c.id && m.status !== "cancelled")
          .map((m) => ({
            id: m.id,
            nombre: String(m.description ?? "") || cats.get(String(m.category_id)) || (m.direction === "income" ? "Devolución" : "Compra"),
            fecha: String(m.status === "done" && typeof m.done_date === "string" ? m.done_date : m.due_date),
            monto: BigInt(Number(m.amount_minor ?? 0)), devolucion: m.direction === "income",
            cuotas: planes.get(m.id) ?? null, incluida: m.affects_balance === false,
          }))
          .sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 5),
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
