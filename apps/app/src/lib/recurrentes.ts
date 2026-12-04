import { useMemo } from "react";
import { occurrences, type CivilDate, type CurrencyCode } from "@fincal/engine";
import { occurrenceId, toTemplate, unAnoDespues, type Repository } from "@fincal/data";
import { hoyDe, useFuente } from "./calculo.ts";
import { engineInput } from "@fincal/data";
import { categorias, type Categoria } from "./categorias.ts";

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
type Fila = Record<string, unknown> & { id: string };

/** «cada mes el día 5», «cada quincena (15 y fin de mes)», «cada semana, los jueves». */
export function frecuencia(r: Fila): string {
  const n = Number(r.interval ?? 1);
  const dia = (d: number) => (d >= 31 ? "el último día" : `el día ${d}`);
  const inicio = new Date(`${String(r.start_date)}T12:00:00Z`);
  const md = Number(r.by_month_day ?? inicio.getUTCDate());
  switch (r.frequency) {
    case "monthly": return n === 1 ? `cada mes ${dia(md)}` : `cada ${n} meses ${dia(md)}`;
    case "bimonthly": return `cada 2 meses ${dia(md)}`;
    case "quarterly": return `cada 3 meses ${dia(md)}`;
    case "semiannual": return `cada 6 meses ${dia(md)}`;
    case "annual": return `cada año el ${inicio.getUTCDate()} de ${MESES[inicio.getUTCMonth()]}`;
    case "semimonthly": {
      const d = Array.isArray(r.semimonthly_days) ? r.semimonthly_days.map(Number) : [15, 31];
      return `cada quincena (${d[0]} y ${d[1]! >= 31 ? "fin de mes" : d[1]})`;
    }
    case "weekly": return `${n === 1 ? "cada semana" : `cada ${n} semanas`}, los ${DIAS[inicio.getUTCDay()]}`;
    case "daily": return n === 1 ? "cada día" : `cada ${n} días`;
    default: return n === 1 ? "cada día" : `cada ${n} días`;
  }
}

/** Veces por mes, como fracción, para el total mensual equivalente. */
function porMes(r: Fila): [bigint, bigint] {
  const n = BigInt(Number(r.interval ?? 1));
  switch (r.frequency) {
    case "monthly": return [1n, n];
    case "bimonthly": return [1n, 2n];
    case "quarterly": return [1n, 3n];
    case "semiannual": return [1n, 6n];
    case "annual": return [1n, 12n];
    case "semimonthly": return [2n, 1n];
    case "weekly": return [52n, 12n * n];
    default: return [365n, 12n * n];
  }
}

export interface Regla {
  readonly id: string;
  readonly fila: Fila;
  readonly nombre: string;
  readonly tipo: "income" | "expense";
  readonly monto: bigint;
  readonly moneda: CurrencyCode;
  readonly frecuencia: string;
  readonly proxima: CivilDate | null;
  readonly cuenta: string;
  readonly categoria: Categoria | undefined;
  readonly grupo: "activa" | "pausada" | "finalizada";
  readonly principal: boolean;
}

export function useRecurrentes() {
  const { fuente, userId, version, demo } = useFuente();
  return useMemo(() => {
    if (!fuente || !userId) return null;
    const input = engineInput(fuente, userId);
    const hoy = hoyDe(input, demo);
    const cats = new Map(categorias(fuente).map((c) => [c.id, c]));
    const cuentas = new Map(fuente.list("accounts").map((c) => [c.id, String(c.name ?? "")]));
    const todas = fuente.list("recurring_rules");
    const reemplazadas = new Set(todas.map((r) => r.previous_rule_id).filter((x): x is string => typeof x === "string"));
    const movs = fuente.list("movements");
    const reglas: Regla[] = [];
    for (const r of todas) {
      if (r.liability_id) continue;
      const terminada = r.status === "cancelled" || (typeof r.end_date === "string" && r.end_date < hoy);
      if (terminada && reemplazadas.has(r.id)) continue;
      const grupo = terminada ? "finalizada" : r.status === "paused" ? "pausada" : "activa";
      reglas.push({
        id: r.id, fila: r, nombre: String(r.name ?? ""), tipo: r.direction === "income" ? "income" : "expense",
        monto: BigInt(Number(r.amount_minor ?? 0)), moneda: String(r.currency ?? "PEN") as CurrencyCode,
        frecuencia: frecuencia(r), proxima: grupo === "activa" ? proxima(fuente, r, movs, hoy) : null,
        cuenta: cuentas.get(String(r.account_id)) ?? "", categoria: typeof r.category_id === "string" ? cats.get(r.category_id) : undefined,
        grupo, principal: r.is_primary_income === true,
      });
    }
    reglas.sort((a, b) => (a.proxima ?? "9999").localeCompare(b.proxima ?? "9999") || a.nombre.localeCompare(b.nombre));
    const total = (t: "income" | "expense") => reglas.filter((r) => r.grupo === "activa" && r.tipo === t)
      .reduce((s, r) => { const [a, b] = porMes(r.fila); return s + (r.monto * a) / b; }, 0n);
    return { hoy, reglas, ingresos: total("income"), gastos: total("expense"), moneda: (input.options.baseCurrency as CurrencyCode) };
  }, [fuente, userId, version, demo]);
}

/** Próximo pago no hecho: el pendiente más antiguo (aunque esté atrasado) o el siguiente por venir. */
function proxima(_fuente: Repository, r: Fila, movs: readonly Fila[], hoy: CivilDate): CivilDate | null {
  const propias = movs.filter((m) => m.recurring_rule_id === r.id);
  const pendientes = propias.filter((m) => m.status === "pending" || m.status === "planned").map((m) => String(m.due_date)).sort();
  if (pendientes[0]) return pendientes[0];
  const usadas = new Set(propias.map((m) => String(m.occurrence_date)));
  const siguiente = occurrences(toTemplate(r as Parameters<typeof toTemplate>[0]).rule, hoy, unAnoDespues(hoy)).find((o) => !usadas.has(o.occurrenceDate));
  return siguiente?.dueDate ?? null;
}

/** Fecha nominal (occurrence_date) del próximo pago no hecho, para «desde cuándo» cambia. */
export async function proximaOcurrencia(fuente: Repository, reglaId: string, hoy: CivilDate): Promise<CivilDate | null> {
  const r = fuente.get("recurring_rules", reglaId);
  if (!r) return null;
  const propias = fuente.list("movements").filter((m) => m.recurring_rule_id === reglaId);
  const pend = propias.filter((m) => m.status === "pending" || m.status === "planned").map((m) => String(m.occurrence_date)).sort();
  if (pend[0]) return pend[0];
  for (const o of occurrences(toTemplate({ ...r, id: reglaId }).rule, hoy, unAnoDespues(hoy))) {
    if (!fuente.has("movements", await occurrenceId(reglaId, o.occurrenceDate))) return o.occurrenceDate;
  }
  return null;
}
