import { addDays, analysisScope, analysisTotals, committedRatio, endOfMonth, estimatedSavings, monthlySeries, realBalance, scopedLedger, virtualOccurrences, type AnalysisTotals, type CivilDate, type CurrencyCode, type CommittedRatio, type LedgerData, type MonthTotals } from "@fincal/engine";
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
  /** Parte del monto que son intereses o comisiones (cargo de interés o T − P de unas cuotas). */
  readonly interes: bigint;
  readonly origen: "cuenta" | "tarjeta" | "prestamo";
}

export interface ResultadoAnalisis {
  readonly filas: readonly FilaAnalisis[];
  readonly totales: AnalysisTotals;
  readonly ledger: LedgerData;
  /** El libro con el filtro de cuentas pero sin el de categorías (para los indicadores). */
  readonly base: LedgerData;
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
    const interesPlan = plan ? plan.total - plan.principal : 0n;
    const esCargo = m.direction === "expense" && (m.chargeKind === "interest" || m.chargeKind === "fee");
    const tipo = m.direction === "income" ? (m.source === "account" ? "ingreso" : "devolucion") : "gasto";
    filas.push({
      id: m.id, fecha: m.doneDate, nombre: calculo.nombres.get(m.id) || "", categoria: categoriaDe.get(m.id) ?? null, tipo,
      clase: tipo === "ingreso" ? m.incomeClass ?? "ordinary" : null,
      monto: m.amount + (plan ? plan.total - plan.principal : 0n),
      medio: m.source === "card" ? tarjetas.get(m.cardId ?? "") ?? "Tarjeta" : m.source === "liability" ? prestamos.get(m.liabilityId ?? "") ?? "Préstamo" : cuentas.get(m.accountId ?? "") ?? "",
      recurrente: m.recurringRuleId !== undefined,
      interes: (esCargo ? m.amount : 0n) + interesPlan,
      origen: m.source === "card" ? "tarjeta" : m.source === "liability" ? "prestamo" : "cuenta",
    });
  }
  filas.sort((a, b) => b.fecha.localeCompare(a.fecha));
  return { filas, totales, ledger, base };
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

// ---------------------------------------------------------------------------
// Gráficos (paso 8.2): todo sale de las mismas filas o del mismo libro filtrado.
// ---------------------------------------------------------------------------

export const SIN_CATEGORIA = "__sin";
export const CARGOS = "__cargos";
export const OTRAS = "__otras";

export interface PorCategoria {
  readonly id: string;
  readonly monto: bigint;
  /** Lo del periodo anterior (para la columna de diferencia). */
  readonly anterior: bigint;
}

/** Gastos netos por categoría (gastos − devoluciones). Suma exactamente totales.expenses. */
export function gastosPorCategoria(filas: readonly FilaAnalisis[], anteriores: readonly FilaAnalisis[]): PorCategoria[] {
  const sumar = (fs: readonly FilaAnalisis[]) => {
    const m = new Map<string, bigint>();
    for (const f of fs) {
      if (f.tipo === "ingreso") continue;
      const id = f.categoria ?? (f.interes > 0n && f.interes === f.monto ? CARGOS : SIN_CATEGORIA);
      m.set(id, (m.get(id) ?? 0n) + (f.tipo === "gasto" ? f.monto : -f.monto));
    }
    return m;
  };
  const ahora = sumar(filas), antes = sumar(anteriores);
  // También las que solo tuvieron gastos antes: así la diferencia muestra lo que dejó de gastarse.
  const ids = new Set([...ahora.keys(), ...antes.keys()]);
  return [...ids].map((id) => ({ id, monto: ahora.get(id) ?? 0n, anterior: antes.get(id) ?? 0n })).filter((c) => c.monto !== 0n || c.anterior !== 0n)
    .sort((a, b) => (a.monto === b.monto ? a.id.localeCompare(b.id) : a.monto > b.monto ? -1 : 1));
}

/** E27: la dona muestra las 6 categorías más grandes y junta el resto en «Otras». */
export function paraDona(cats: readonly PorCategoria[], n = 6): PorCategoria[] {
  const positivas = cats.filter((c) => c.monto > 0n);
  if (positivas.length <= n + 1) return positivas;
  const resto = positivas.slice(n);
  return [...positivas.slice(0, n), { id: OTRAS, monto: resto.reduce((s, c) => s + c.monto, 0n), anterior: resto.reduce((s, c) => s + c.anterior, 0n) }];
}

/** Meses de las barras: los del periodo si abarca dos o más; si no, los 6 meses que terminan en él. */
export function mesesDeBarras(f: { desde: CivilDate; hasta: CivilDate }): { desde: string; hasta: string } {
  const hasta = f.hasta.slice(0, 7);
  const desde = f.desde.slice(0, 7);
  return { desde: desde === hasta ? mesesAtras(f.hasta, 5).slice(0, 7) : desde, hasta };
}

export function barrasPorMes(calculo: Calculo, r: ResultadoAnalisis, f: FiltroAnalisis): MonthTotals[] {
  const { desde, hasta } = mesesDeBarras(f);
  return monthlySeries({ ledger: r.ledger, plans: calculo.input.data.plans, cards: calculo.input.data.cards, currency: f.moneda, fromMonth: desde, toMonth: hasta });
}

/** Intereses y comisiones del periodo, separados por origen (ya están dentro de los gastos). */
export function interesesPorOrigen(filas: readonly FilaAnalisis[]): { tarjeta: bigint; prestamo: bigint; cuenta: bigint; total: bigint } {
  const t = { tarjeta: 0n, prestamo: 0n, cuenta: 0n };
  for (const f of filas) if (f.tipo === "gasto") t[f.origen] += f.interes;
  return { ...t, total: t.tarjeta + t.prestamo + t.cuenta };
}

/**
 * Saldo real de las cuentas del filtro durante el periodo (hasta hoy; lo que viene es proyección y
 * está en Inicio). Un punto por día; por semana si el periodo pasa de 92 días.
 */
export function saldoDelPeriodo(calculo: Calculo, r: ResultadoAnalisis, f: FiltroAnalisis): { fecha: CivilDate; valor: bigint }[] {
  const fin = f.hasta < calculo.hoy ? f.hasta : calculo.hoy;
  const cuentas = r.ledger.accounts.filter((a) => a.currency === f.moneda && a.status !== "archived" && (f.cuentas ? true : a.includeInAvailable));
  // Antes de abrir la primera cuenta no hay saldo que mostrar.
  const apertura = cuentas.map((a) => a.openingDate).sort()[0];
  if (!apertura) return [];
  const inicio = apertura > f.desde ? apertura : f.desde;
  if (fin < inicio) return [];
  const dias = Math.round((Date.parse(fin) - Date.parse(inicio)) / 86_400_000);
  const paso = dias > 92 ? 7 : 1;
  const puntos: { fecha: CivilDate; valor: bigint }[] = [];
  const valor = (d: CivilDate) => cuentas.reduce((s, a) => s + (realBalance(a, r.ledger, d) ?? 0n), 0n);
  for (let i = 0; i <= dias; i += paso) { const d = addDays(inicio, i); puntos.push({ fecha: d, valor: valor(d) }); }
  if (puntos.at(-1)?.fecha !== fin) puntos.push({ fecha: fin, valor: valor(fin) });
  return puntos;
}

// ---------------------------------------------------------------------------
// Indicadores (paso 8.3)
// ---------------------------------------------------------------------------

export interface GastoInusual { readonly fila: FilaAnalisis; readonly umbral: bigint }

export interface Indicadores {
  /** % comprometido: gastos recurrentes ÷ ingresos recurrentes del periodo (sin filtro de categorías). */
  readonly comprometido: CommittedRatio;
  readonly ahorro: bigint;
  /** Ahorro al cierre contando lo confirmado y pendiente; solo si el periodo incluye hoy. */
  readonly ahorroEstimado: bigint | null;
  readonly inusuales: readonly GastoInusual[];
}

/** Mínimo de gastos previos de una categoría para poder decir que uno es «fuera de lo común». */
export const MUESTRA_MINIMA = 5;

/** Percentil 90 por rango más cercano (sin interpolar: el umbral es un gasto que existió). */
export function percentil90(montos: readonly bigint[]): bigint {
  const orden = [...montos].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return orden[Math.max(0, Math.ceil(0.9 * orden.length) - 1)]!;
}

/**
 * Gastos fuera de lo común: no recurrentes y por encima del percentil 90 de los gastos no
 * recurrentes de su categoría en los 12 meses que terminan con el periodo. Hacen falta al menos
 * MUESTRA_MINIMA gastos en esa categoría; con menos no hay con qué comparar.
 */
export function gastosInusuales(calculo: Calculo, categoriaDe: ReadonlyMap<string, string | null>, r: ResultadoAnalisis, f: FiltroAnalisis): GastoInusual[] {
  const historia = analizar(calculo, categoriaDe, { ...f, desde: mesesAtras(f.hasta, 11), cuentas: f.cuentas, categorias: f.categorias });
  const porCategoria = new Map<string, bigint[]>();
  for (const h of historia.filas) {
    if (h.tipo !== "gasto" || h.recurrente || !h.categoria) continue;
    porCategoria.set(h.categoria, [...(porCategoria.get(h.categoria) ?? []), h.monto]);
  }
  const umbrales = new Map([...porCategoria].filter(([, v]) => v.length >= MUESTRA_MINIMA).map(([k, v]) => [k, percentil90(v)]));
  return r.filas.filter((x) => x.tipo === "gasto" && !x.recurrente && x.categoria && umbrales.has(x.categoria) && x.monto > umbrales.get(x.categoria)!)
    .map((fila) => ({ fila, umbral: umbrales.get(fila.categoria!)! }))
    .sort((a, b) => (a.fila.monto > b.fila.monto ? -1 : a.fila.monto < b.fila.monto ? 1 : 0));
}

export function indicadores(calculo: Calculo, categoriaDe: ReadonlyMap<string, string | null>, r: ResultadoAnalisis, f: FiltroAnalisis): Indicadores {
  const data = calculo.input.data;
  const enCurso = f.desde <= calculo.hoy && calculo.hoy <= f.hasta;
  // Las ocurrencias recurrentes que aún no se guardaron también son gastos e ingresos fijos.
  const cuentas = new Set(r.base.accounts.map((a) => a.id));
  const virtuales = virtualOccurrences({ templates: data.recurring ?? [], stored: data.movements, today: calculo.hoy, until: f.hasta }).movements
    .filter((m) => m.source !== "account" || cuentas.has(m.accountId ?? ""));
  const conFijos: LedgerData = { ...r.base, movements: [...r.base.movements, ...virtuales] };
  return {
    comprometido: committedRatio({ ledger: conFijos, currency: f.moneda, from: f.desde, to: f.hasta }),
    ahorro: r.totales.income - r.totales.expenses,
    ahorroEstimado: enCurso && !f.categorias
      ? estimatedSavings({ ledger: conFijos, plans: data.plans, cards: data.cards, currency: f.moneda, today: calculo.hoy, from: f.desde, to: f.hasta }).savings
      : null,
    inusuales: gastosInusuales(calculo, categoriaDe, r, f),
  };
}
