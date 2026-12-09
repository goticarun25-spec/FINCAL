import { addDays, analysisScope, analysisTotals, endOfMonth, scopedLedger, type AnalysisTotals, type CivilDate, type CurrencyCode, type LedgerData } from "@fincal/engine";
import type { Calculo } from "./calculo.ts";

/** Periodos rápidos de Análisis (E26: este mes al abrir). */
export type PeriodoRapido = "este-mes" | "mes-anterior" | "3m" | "6m" | "anio" | "otras";
export const PERIODOS: readonly { valor: PeriodoRapido; texto: string }[] = [
  { valor: "este-mes", texto: "Este mes" },
  { valor: "mes-anterior", texto: "Mes anterior" },
  { valor: "3m", texto: "3 meses" },
  { valor: "6m", texto: "6 meses" },
  { valor: "anio", texto: "Este año" },
  { valor: "otras", texto: "Otras fechas" },
];

export interface FiltroAnalisis {
  readonly desde: CivilDate;
  readonly hasta: CivilDate;
  readonly moneda: CurrencyCode;
  /** null = las cuentas utilizables (igual que Inicio). */
  readonly cuentas: readonly string[] | null;
  /** null = todas las categorías. */
  readonly categorias: readonly string[] | null;
}

const inicioMes = (d: CivilDate) => `${d.slice(0, 7)}-01`;
export function mesesAtras(d: CivilDate, n: number): CivilDate {
  let [y, m] = d.slice(0, 7).split("-").map(Number) as [number, number];
  m -= n;
  while (m < 1) { m += 12; y -= 1; }
  return `${y}-${String(m).padStart(2, "0")}-01`;
}

export function rangoDe(p: PeriodoRapido, hoy: CivilDate): { desde: CivilDate; hasta: CivilDate } {
  switch (p) {
    case "mes-anterior": { const d = mesesAtras(hoy, 1); return { desde: d, hasta: endOfMonth(d) }; }
    case "3m": return { desde: mesesAtras(hoy, 2), hasta: endOfMonth(hoy) };
    case "6m": return { desde: mesesAtras(hoy, 5), hasta: endOfMonth(hoy) };
    case "anio": return { desde: `${hoy.slice(0, 4)}-01-01`, hasta: `${hoy.slice(0, 4)}-12-31` };
    default: return { desde: inicioMes(hoy), hasta: endOfMonth(hoy) };
  }
}

/** El periodo anterior de la misma duración en meses (para comparar, E26). */
export function periodoAnterior(f: { desde: CivilDate; hasta: CivilDate }, igualMesAnioPasado = false): { desde: CivilDate; hasta: CivilDate } {
  if (igualMesAnioPasado) {
    const y = (s: CivilDate) => `${Number(s.slice(0, 4)) - 1}${s.slice(4)}`;
    return { desde: y(f.desde), hasta: f.hasta.slice(5) === "02-29" ? `${Number(f.hasta.slice(0, 4)) - 1}-02-28` : y(f.hasta) };
  }
  const esMeses = f.desde.slice(8) === "01" && f.hasta === endOfMonth(f.hasta);
  if (esMeses) {
    const n = (Number(f.hasta.slice(0, 4)) - Number(f.desde.slice(0, 4))) * 12 + Number(f.hasta.slice(5, 7)) - Number(f.desde.slice(5, 7)) + 1;
    const desde = mesesAtras(f.desde, n);
    return { desde, hasta: addDays(f.desde, -1) };
  }
  const dias = Math.round((Date.parse(f.hasta) - Date.parse(f.desde)) / 86_400_000) + 1;
  return { desde: addDays(f.desde, -dias), hasta: addDays(f.desde, -1) };
}

/** Una fila de Análisis: un movimiento realizado y cuánto aporta a ingresos o gastos (R14). */
export interface FilaAnalisis {
  readonly id: string;
  readonly fecha: CivilDate;
  readonly nombre: string;
  readonly categoria: string | null;
  readonly tipo: "ingreso" | "gasto" | "devolucion";
  readonly clase: "ordinary" | "extraordinary" | null;
  /** Importe con el que cuenta: gastos incluyen los intereses de una compra en cuotas (T − P). */
  readonly monto: bigint;
  readonly medio: string;
  readonly recurrente: boolean;
}

export interface ResultadoAnalisis {
  readonly filas: readonly FilaAnalisis[];
  readonly totales: AnalysisTotals;
  readonly ledger: LedgerData;
}

/**
 * Las filas y los totales de un filtro salen del mismo libro filtrado y de analysisTotals (R14):
 * por eso Análisis y Movimientos muestran la misma suma para cualquier filtro (criterio de la fase).
 */
export function analizar(calculo: Calculo, categoriaDe: ReadonlyMap<string, string | null>, f: FiltroAnalisis): ResultadoAnalisis {
  const data = calculo.input.data;
  const alcance = analysisScope(data, f.moneda, f.cuentas ?? undefined);
  const base = scopedLedger(data, alcance);
  const cats = f.categorias ? new Set(f.categorias) : null;
  const ledger: LedgerData = cats ? { ...base, movements: base.movements.filter((m) => cats.has(categoriaDe.get(m.id) ?? "")) } : base;
  const totales = analysisTotals({ ledger, plans: data.plans, cards: data.cards, currency: f.moneda, from: f.desde, to: f.hasta });
  const cuentas = new Map(data.accounts.map((a) => [a.id, calculo.nombres.get(a.id) || "Cuenta"]));
  const tarjetas = new Map(data.cards.map((c) => [c.id, c.name]));
  const prestamos = new Map(data.liabilities.map((l) => [l.id, l.name]));
  const filas: FilaAnalisis[] = [];
  for (const m of ledger.movements) {
    if (m.status !== "done" || m.currency !== f.moneda || !m.doneDate || m.doneDate < f.desde || m.doneDate > f.hasta) continue;
    const plan = data.plans.find((p) => p.purchaseMovementId === m.id);
    const tipo = m.direction === "income" ? (m.source === "account" ? "ingreso" : "devolucion") : "gasto";
    filas.push({
      id: m.id, fecha: m.doneDate, nombre: calculo.nombres.get(m.id) || "", categoria: categoriaDe.get(m.id) ?? null, tipo,
      clase: tipo === "ingreso" ? m.incomeClass ?? "ordinary" : null,
      monto: m.amount + (plan ? plan.total - plan.principal : 0n),
      medio: m.source === "card" ? tarjetas.get(m.cardId ?? "") ?? "Tarjeta" : m.source === "liability" ? prestamos.get(m.liabilityId ?? "") ?? "Préstamo" : cuentas.get(m.accountId ?? "") ?? "",
      recurrente: m.recurringRuleId !== undefined,
    });
  }
  filas.sort((a, b) => b.fecha.localeCompare(a.fecha));
  return { filas, totales, ledger };
}

/** Parámetros de dirección compartidos por Análisis y Movimientos. */
export function aParametros(f: FiltroAnalisis): string {
  const p = new URLSearchParams({ desde: f.desde, hasta: f.hasta, moneda: f.moneda });
  if (f.cuentas) p.set("cuentas", f.cuentas.join(","));
  if (f.categorias) p.set("categorias", f.categorias.join(","));
  return p.toString();
}

export function deParametros(p: URLSearchParams, monedaBase: CurrencyCode): FiltroAnalisis | null {
  const desde = p.get("desde"), hasta = p.get("hasta");
  const fecha = /^\d{4}-\d{2}-\d{2}$/;
  if (!desde || !hasta || !fecha.test(desde) || !fecha.test(hasta) || desde > hasta) return null;
  const lista = (k: string) => (p.get(k) ? p.get(k)!.split(",").filter(Boolean) : null);
  return { desde, hasta, moneda: (p.get("moneda") as CurrencyCode | null) ?? monedaBase, cuentas: lista("cuentas"), categorias: lista("categorias") };
}
