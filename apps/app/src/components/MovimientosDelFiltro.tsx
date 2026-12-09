import { useMemo } from "react";
import { Link } from "react-router";
import { Cabecera } from "./Cabecera.tsx";
import { Pagina } from "./Pagina.tsx";
import { useCalculo, useFuente } from "../lib/calculo.ts";
import { categorias } from "../lib/categorias.ts";
import { aParametros, analizar, type FiltroAnalisis } from "../lib/analisis.ts";
import { dinero, fecha } from "../lib/formato.ts";
import { nombrePeriodo } from "../pages/Analisis.tsx";

/**
 * Movimientos con el filtro de Análisis (?desde&hasta&cuentas&categorias): las mismas filas y la
 * misma suma, porque salen de la misma función (criterio de la fase 8).
 */
export function MovimientosDelFiltro({ filtro }: { filtro: FiltroAnalisis }) {
  const calculo = useCalculo();
  const { fuente } = useFuente();
  const cats = useMemo(() => new Map(categorias(fuente).map((c) => [c.id, c.nombre])), [fuente]);
  const categoriaDe = useMemo(() => new Map((fuente?.list("movements") ?? []).map((m) => [m.id, typeof m.category_id === "string" ? m.category_id : null])), [fuente, calculo]);
  const r = useMemo(() => (calculo ? analizar(calculo, categoriaDe, filtro) : null), [calculo, categoriaDe, filtro]);
  if (!calculo || !r) return <div role="status" className="p-8 text-sm text-muted">Calculando…</div>;
  const m = filtro.moneda;
  const periodo = nombrePeriodo(filtro.desde, filtro.hasta);
  return (
    <Pagina>
      <Cabecera titulo="Movimientos" subtitulo={`Filtro de Análisis: ${periodo}${filtro.categorias ? ` · ${filtro.categorias.map((c) => cats.get(c) ?? "").join(", ")}` : ""}${filtro.cuentas ? ` · ${filtro.cuentas.map((c) => calculo.nombres.get(c) ?? "").join(", ")}` : ""}`} />
      <section aria-label="Totales del filtro" className="rise num grid grid-cols-2 gap-2 sm:max-w-md">
        <div className="rounded-card border border-border bg-card px-3.5 py-3"><div className="text-xs text-muted">Ingresos</div><div className="text-lg font-semibold text-income">{dinero(r.totales.income, m)}</div></div>
        <div className="rounded-card border border-border bg-card px-3.5 py-3"><div className="text-xs text-muted">Gastos</div><div className="text-lg font-semibold text-expense">{dinero(r.totales.expenses, m)}</div></div>
      </section>
      <div className="flex flex-wrap gap-2">
        <Link to={`/analisis?${aParametros(filtro)}`} className="press flex min-h-11 items-center rounded-control border border-border px-4 text-sm font-medium text-text">‹ Volver a Análisis</Link>
        <Link to="/movimientos" className="press flex min-h-11 items-center rounded-control border border-border px-4 text-sm font-medium text-text">Quitar el filtro</Link>
      </div>
      <section aria-label={`Movimientos (${r.filas.length})`} className="rise flex flex-col">
        {r.filas.length === 0 && <p className="m-0 rounded-card border border-dashed border-border p-4 text-sm text-muted">Ningún movimiento realizado en este filtro.</p>}
        <ul className="m-0 flex list-none flex-col p-0">
          {r.filas.map((f) => (
            <li key={f.id} className="num grid grid-cols-[1fr_auto] gap-x-3 border-b border-border px-1 py-2.5">
              <span className="min-w-0 truncate text-sm font-medium">{f.nombre || (f.categoria ? cats.get(f.categoria) : "") || (f.tipo === "ingreso" ? "Ingreso" : "Gasto")}</span>
              <span className={`text-sm font-semibold ${f.tipo === "gasto" ? "text-expense" : "text-income"}`}>{f.tipo === "gasto" ? "−" : "+"}{dinero(f.monto, m)}</span>
              <span className="min-w-0 truncate text-xs text-muted">{fecha(f.fecha)} · {f.categoria ? cats.get(f.categoria) ?? "Sin categoría" : "Sin categoría"} · {f.medio}{f.tipo === "devolucion" ? " · devolución" : ""}{f.clase === "extraordinary" ? " · extra" : ""}</span>
            </li>
          ))}
        </ul>
      </section>
    </Pagina>
  );
}
