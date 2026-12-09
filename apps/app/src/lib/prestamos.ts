import { useMemo } from "react";
import { loanSummary, needsLoanReconciliation, occurrences, type CivilDate, type CurrencyCode, type Liability, type LoanSummary } from "@fincal/engine";
import { toTemplate } from "@fincal/data";
import { useCalculo, useFuente } from "./calculo.ts";

/** Una cuota guardada: el grupo de capital (transferencia) + interés + comisión (R16). */
export interface Cuota {
  readonly grupo: string;
  readonly fecha: CivilDate;
  readonly total: bigint;
  readonly capital: bigint;
  readonly interes: bigint;
  readonly comision: bigint;
  /** Sin desglose: todo se trata como capital hasta conciliar. */
  readonly sinDesglose: boolean;
  readonly estado: "done" | "pending" | "planned";
  readonly filas: readonly { tabla: "movements" | "transfers"; id: string }[];
}

export interface PrestamoVista {
  readonly id: string;
  readonly fila: Record<string, unknown> & { id: string };
  readonly nombre: string;
  readonly moneda: CurrencyCode;
  readonly recibido: bigint;
  readonly resumen: LoanSummary;
  readonly cerrado: boolean;
  readonly conciliar: boolean;
  readonly regla: (Record<string, unknown> & { id: string }) | null;
  readonly proxima: Cuota | null;
  readonly pagadas: readonly Cuota[];
  /** Cuotas guardadas sin pagar (hasta 12 meses), en orden. */
  readonly pendientes: readonly Cuota[];
  /** Cuotas que faltan hasta la fecha de fin de la regla; null si no tiene fin. */
  readonly restantes: number | null;
  readonly cuentaPago: string;
  readonly motor: Liability;
}

export function usePrestamos() {
  const { fuente } = useFuente();
  const calculo = useCalculo();
  return useMemo(() => {
    if (!fuente || !calculo) return null;
    const { input, hoy } = calculo;
    const cuentas = new Map(fuente.list("accounts").map((a) => [a.id, String(a.name ?? "")]));
    const reglas = fuente.list("recurring_rules").filter((r) => typeof r.liability_id === "string" && r.status !== "cancelled");
    const prestamos: PrestamoVista[] = input.data.liabilities.map((l) => {
      const fila = fuente.get("liabilities", l.id)!;
      const grupos = new Map<string, { fecha: CivilDate; capital: bigint; interes: bigint; comision: bigint; sinDesglose: boolean; estado: string; filas: { tabla: "movements" | "transfers"; id: string }[] }>();
      const g = (id: string, fecha: string, estado: string) => {
        const x = grupos.get(id) ?? { fecha, capital: 0n, interes: 0n, comision: 0n, sinDesglose: false, estado, filas: [] };
        grupos.set(id, x);
        return x;
      };
      for (const t of fuente.list("transfers")) {
        if (t.kind !== "loan_principal" || t.to_liability_id !== l.id || t.status === "cancelled" || typeof t.group_id !== "string") continue;
        const x = g(t.group_id, String(t.due_date), String(t.status));
        x.capital += BigInt(Number(t.amount_to_minor ?? 0));
        x.sinDesglose = t.undivided === true;
        x.filas.push({ tabla: "transfers", id: t.id });
      }
      for (const m of fuente.list("movements")) {
        if (m.liability_id !== l.id || m.source !== "account" || m.status === "cancelled" || typeof m.group_id !== "string") continue;
        const x = g(m.group_id, String(m.due_date), String(m.status));
        if (m.charge_kind === "fee") x.comision += BigInt(Number(m.amount_minor ?? 0));
        else x.interes += BigInt(Number(m.amount_minor ?? 0));
        x.filas.push({ tabla: "movements", id: m.id });
      }
      const cuotas: Cuota[] = [...grupos.entries()].map(([grupo, x]) => ({
        grupo, fecha: x.fecha, capital: x.capital, interes: x.interes, comision: x.comision, sinDesglose: x.sinDesglose,
        total: x.capital + x.interes + x.comision, estado: (x.estado === "done" ? "done" : x.estado === "planned" ? "planned" : "pending") as Cuota["estado"], filas: x.filas,
      })).sort((a, b) => a.fecha.localeCompare(b.fecha));
      const regla = reglas.find((r) => r.liability_id === l.id && r.status === "active") ?? reglas.find((r) => r.liability_id === l.id) ?? null;
      let restantes: number | null = null;
      if (regla && typeof regla.end_date === "string") {
        const pendientes = cuotas.filter((c) => c.estado !== "done").length;
        const hasta = typeof regla.generated_until === "string" ? regla.generated_until : hoy;
        const masAlla = regla.end_date > hasta ? occurrences(toTemplate(regla).rule, hasta < hoy ? hoy : hasta, regla.end_date).filter((o) => o.occurrenceDate > hasta).length : 0;
        restantes = pendientes + masAlla;
      }
      return {
        id: l.id, fila: { ...fila, id: l.id }, nombre: l.name, moneda: l.currency, recibido: l.principal,
        resumen: loanSummary(l, input.data, hoy), cerrado: l.status === "closed",
        conciliar: needsLoanReconciliation(l, input.data, hoy),
        regla, proxima: cuotas.find((c) => c.estado !== "done") ?? null,
        pagadas: cuotas.filter((c) => c.estado === "done").reverse().slice(0, 6),
        pendientes: cuotas.filter((c) => c.estado !== "done"),
        restantes, cuentaPago: cuentas.get(String(regla?.account_id ?? l.accountId)) ?? "", motor: l,
      };
    });
    const activos = prestamos.filter((p) => !p.cerrado);
    const monedas = [...new Set(activos.map((p) => p.moneda))];
    const porMoneda = monedas.map((m) => ({
      moneda: m,
      capital: activos.filter((p) => p.moneda === m).reduce((s, p) => s + p.resumen.capital, 0n),
      cuotaMes: activos.filter((p) => p.moneda === m && p.proxima).reduce((s, p) => s + p.proxima!.total, 0n),
      intereses: prestamos.filter((p) => p.moneda === m).reduce((s, p) => s + p.resumen.interestPaid + p.resumen.feesPaid + p.resumen.chargesFromReconciliation, 0n),
    }));
    return { hoy, prestamos: activos, cerrados: prestamos.filter((p) => p.cerrado), porMoneda, input };
  }, [fuente, calculo]);
}
