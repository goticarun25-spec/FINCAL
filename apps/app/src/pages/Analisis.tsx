import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import type { CivilDate, CurrencyCode } from "@fincal/engine";
import { Cabecera } from "../components/Cabecera.tsx";
import { Pagina } from "../components/Pagina.tsx";
import { Hoja } from "../components/Hoja.tsx";
import { Segmentado } from "../components/Formulario.tsx";
import { useCalculo, useFuente } from "../lib/calculo.ts";
import { categorias } from "../lib/categorias.ts";
import { aParametros, analizar, barrasPorMes, deParametros, gastosPorCategoria, indicadores, interesesPorOrigen, periodoAnterior, PERIODOS, rangoDe, saldoDelPeriodo, type FiltroAnalisis, type PeriodoRapido } from "../lib/analisis.ts";
import { BarrasPorMes, GastosPorCategoria, InteresesYComisiones, SaldoDelPeriodo, TarjetaIndicadores, Comparacion } from "../components/GraficosAnalisis.tsx";
import { dinero, fecha } from "../lib/formato.ts";
import { descargar } from "../lib/csv.ts";
import { csvMovimientos, nombreCsv } from "../lib/exportar.ts";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export function nombrePeriodo(desde: CivilDate, hasta: CivilDate): string {
  const mes = (d: CivilDate) => `${MESES[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
  const finDeMes = (d: CivilDate) => Number(d.slice(8)) === new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)), 0)).getUTCDate();
  if (desde.slice(8) === "01" && finDeMes(hasta)) {
    if (desde.slice(0, 7) === hasta.slice(0, 7)) return mes(desde);
    if (desde.slice(5) === "01-01" && hasta.slice(5) === "12-31" && desde.slice(0, 4) === hasta.slice(0, 4)) return `año ${desde.slice(0, 4)}`;
    return `${mes(desde)} a ${mes(hasta)}`;
  }
  return `${fecha(desde)} al ${fecha(hasta)}`;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function Chip({ activo, children, onClick }: { activo: boolean; children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={activo} onClick={onClick}
      className={`press min-h-11 shrink-0 cursor-pointer rounded-full border px-3.5 text-sm ${activo ? "border-income bg-income/10 font-medium text-text" : "border-border bg-transparent text-soft"}`}>{children}</button>
  );
}

function Cifra({ titulo, valor, sub, color = "" }: { titulo: string; valor: string; sub: string; color?: string }) {
  return (
    <div className="num flex min-w-0 flex-col gap-0.5 rounded-card border border-border bg-card px-3.5 py-3">
      <span className="text-xs text-muted">{titulo}</span>
      <span className={`text-xl font-semibold ${color}`}>{valor}</span>
      <span className="text-xs text-muted">{sub}</span>
    </div>
  );
}

/** Análisis (fase 8): filtros fijos arriba y totales de R14 para cualquier periodo, cuenta y categoría. */
export function Analisis() {
  const calculo = useCalculo();
  const { fuente } = useFuente();
  const [params, setParams] = useSearchParams();
  const [otras, setOtras] = useState(false);
  const [verCategorias, setVerCategorias] = useState(false);
  const [exportar, setExportar] = useState(false);
  const base = calculo?.input.options.baseCurrency ?? "PEN";
  const hoy = calculo?.hoy ?? "2026-01-01";
  const desdeUrl = deParametros(params, base);
  const filtro: FiltroAnalisis = desdeUrl ?? { ...rangoDe("este-mes", hoy), moneda: base, cuentas: null, categorias: null };
  // Comparar con el periodo anterior (por omisión) o con el mismo periodo del año pasado (8.4).
  const anual = params.get("comparar") === "anio";
  const poner = (f: FiltroAnalisis, comparaAnio = anual) => setParams(`${aParametros(f)}${comparaAnio ? "&comparar=anio" : ""}`, { replace: true });
  const rangoAnt = periodoAnterior(filtro, anual);
  // El periodo rápido se deduce de las fechas, así que también se ve bien al volver desde Movimientos.
  const periodo: PeriodoRapido = otras ? "otras" : PERIODOS.find((p) => p.valor !== "otras" && rangoDe(p.valor, hoy).desde === filtro.desde && rangoDe(p.valor, hoy).hasta === filtro.hasta)?.valor ?? "otras";

  const cats = useMemo(() => categorias(fuente).filter((c) => c.tipo === "expense" || c.tipo === "income"), [fuente]);
  const categoriaDe = useMemo(() => new Map((fuente?.list("movements") ?? []).map((m) => [m.id, typeof m.category_id === "string" ? m.category_id : null])), [fuente, calculo]);
  const resultado = useMemo(() => (calculo ? analizar(calculo, categoriaDe, filtro) : null), [calculo, categoriaDe, filtro.desde, filtro.hasta, filtro.moneda, filtro.cuentas?.join(), filtro.categorias?.join()]);
  const anterior = useMemo(() => (calculo ? analizar(calculo, categoriaDe, { ...filtro, ...rangoAnt }) : null), [calculo, categoriaDe, anual, filtro.desde, filtro.hasta, filtro.moneda, filtro.cuentas?.join(), filtro.categorias?.join()]);

  const clave = [filtro.desde, filtro.hasta, filtro.moneda, filtro.cuentas?.join(), filtro.categorias?.join()].join("|");
  const graficos = useMemo(() => {
    if (!calculo || !resultado || !anterior) return null;
    return {
      meses: barrasPorMes(calculo, resultado, filtro),
      porCategoria: gastosPorCategoria(resultado.filas, anterior.filas),
      saldo: filtro.categorias ? [] : saldoDelPeriodo(calculo, resultado, filtro),
      intereses: interesesPorOrigen(resultado.filas),
      indicadores: indicadores(calculo, categoriaDe, resultado, filtro),
    };
  }, [resultado, anterior, clave, anual]);
  const infoCats = useMemo(() => new Map(cats.map((c) => [c.id, { nombre: c.nombre, color: c.color }])), [cats]);

  if (!calculo || !resultado || !anterior || !graficos) return <div role="status" className="p-8 text-sm text-muted">Calculando…</div>;
  const m: CurrencyCode = filtro.moneda;
  const t = resultado.totales;
  const monedas = [...new Set(calculo.input.data.accounts.map((a) => a.currency))];
  const cuentas = calculo.input.data.accounts.filter((a) => a.currency === m && a.status !== "archived");
  const ahorro = t.income - t.expenses;
  const dif = t.expenses - anterior.totales.expenses;
  const nombreAnt = nombrePeriodo(rangoAnt.desde, rangoAnt.hasta);
  const unMes = filtro.desde.slice(0, 7) === filtro.hasta.slice(0, 7);
  const anioPasado = Number(filtro.desde.slice(0, 4)) - 1;
  const elegirPeriodo = (p: PeriodoRapido) => {
    setOtras(p === "otras");
    if (p !== "otras") poner({ ...filtro, ...rangoDe(p, hoy) });
  };
  const nCats = filtro.categorias?.length ?? 0;

  return (
    <Pagina>
      <Cabecera titulo="Análisis" subtitulo={`${cap(nombrePeriodo(filtro.desde, filtro.hasta))}, comparado con ${nombreAnt}`} />

      <section aria-label="Filtros" className="rise flex flex-col gap-2">
        <div role="group" aria-label="Periodo" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {PERIODOS.map((p) => <Chip key={p.valor} activo={periodo === p.valor} onClick={() => elegirPeriodo(p.valor)}>{p.texto}</Chip>)}
        </div>
        {periodo === "otras" && (
          <div className="grid max-w-md grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-xs text-muted">Desde
              <input type="date" value={filtro.desde} max={filtro.hasta} onChange={(e) => e.target.value && poner({ ...filtro, desde: e.target.value })}
                className="min-h-11 rounded-control border border-border bg-card px-3 text-base text-text outline-none [color-scheme:dark] focus:border-income" /></label>
            <label className="flex flex-col gap-1 text-xs text-muted">Hasta
              <input type="date" value={filtro.hasta} min={filtro.desde} onChange={(e) => e.target.value && poner({ ...filtro, hasta: e.target.value })}
                className="min-h-11 rounded-control border border-border bg-card px-3 text-base text-text outline-none [color-scheme:dark] focus:border-income" /></label>
          </div>
        )}
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {cuentas.length > 1 && (
            <div role="group" aria-label="Cuentas" className="flex gap-2">
              <Chip activo={filtro.cuentas === null} onClick={() => poner({ ...filtro, cuentas: null })}>Cuentas utilizables</Chip>
              {cuentas.map((c) => <Chip key={c.id} activo={filtro.cuentas?.length === 1 && filtro.cuentas[0] === c.id} onClick={() => poner({ ...filtro, cuentas: [c.id] })}>{calculo.nombres.get(c.id) || "Cuenta"}</Chip>)}
            </div>
          )}
          <Chip activo={nCats > 0} onClick={() => setVerCategorias(true)}>{nCats === 0 ? "Todas las categorías" : nCats === 1 ? cats.find((c) => c.id === filtro.categorias![0])?.nombre ?? "1 categoría" : `${nCats} categorías`} ▾</Chip>
        </div>
        {monedas.length > 1 && (
          <div className="max-w-xs"><Segmentado etiqueta="Moneda" valor={m} onChange={(v) => poner({ ...filtro, moneda: v, cuentas: null })}
            opciones={monedas.map((x) => ({ valor: x, texto: x === "USD" ? "Dólares (US$)" : "Soles (S/)" }))} /></div>
        )}
      </section>

      <section aria-label="Totales del periodo" className="rise grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Cifra titulo="Ingresos" valor={dinero(t.income, m)} color="text-income"
          sub={t.extraordinaryIncome > 0n ? `${dinero(t.ordinaryIncome, m)} ordinarios · ${dinero(t.extraordinaryIncome, m)} extra` : "todos ordinarios"} />
        <Cifra titulo="Gastos" valor={dinero(t.expenses, m)} color="text-expense"
          sub={dif === 0n ? `igual que ${nombreAnt}` : `${dif > 0n ? "+" : "−"}${dinero(dif > 0n ? dif : -dif, m)} frente a ${nombreAnt}`} />
        <Cifra titulo="Ahorro del periodo" valor={dinero(ahorro, m)} color={ahorro < 0n ? "text-expense" : ""}
          sub={t.income > 0n ? `${(Number((ahorro * 1000n) / t.income) / 10).toFixed(1)} % de tus ingresos` : "sin ingresos en el periodo"} />
        <Cifra titulo="Diferencias de conciliación" valor={dinero(t.reconciliationDifferences, m)} color="text-muted"
          sub={filtro.categorias ? "no aplica con categorías" : "no se suman a los gastos"} />
      </section>

      <div className="rise grid grid-cols-2 gap-2 sm:max-w-md">
        <Link to={`/movimientos?${aParametros(filtro)}`} className="press flex min-h-11 items-center justify-center rounded-control border border-border text-sm font-medium text-text">Ver estos movimientos ({resultado.filas.length})</Link>
        <button type="button" onClick={() => setExportar(true)} className="press min-h-11 cursor-pointer rounded-control border-0 bg-primary text-sm font-semibold text-on-primary hover:bg-primary-hover">Exportar CSV</button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start">
        <BarrasPorMes meses={graficos.meses} moneda={m} />
        <GastosPorCategoria porCategoria={graficos.porCategoria} total={t.expenses} moneda={m} cats={infoCats} filtro={filtro} nombreAnterior={nombreAnt} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start">
        <SaldoDelPeriodo puntos={graficos.saldo} moneda={m} />
        <div className="flex min-w-0 flex-col gap-4">
          <Comparacion actual={t.expenses} anterior={anterior.totales.expenses} porCategoria={graficos.porCategoria} moneda={m} cats={infoCats}
            nombreActual={nombrePeriodo(filtro.desde, filtro.hasta)} nombreAnterior={nombreAnt}>
            <Segmentado etiqueta="Comparar con" valor={anual ? "anio" : "anterior"} onChange={(v) => poner(filtro, v === "anio")}
              opciones={[{ valor: "anterior", texto: unMes ? "Mes anterior" : "Periodo anterior" }, { valor: "anio", texto: `${unMes ? "Mismo mes" : "Mismo periodo"} de ${anioPasado}` }]} />
          </Comparacion>
          <TarjetaIndicadores datos={graficos.indicadores} ingresos={t.income} gastos={t.expenses} moneda={m} nombres={calculo.nombres} cats={infoCats} />
          <InteresesYComisiones datos={graficos.intereses} moneda={m} periodo={nombrePeriodo(filtro.desde, filtro.hasta)} />
        </div>
      </div>

      {exportar && (
        <Hoja titulo="Exportar movimientos" onCerrar={() => setExportar(false)}>
          <p className="m-0 text-sm text-muted">Un archivo CSV con los movimientos de este filtro, para abrir en Excel o Google Sheets.</p>
          <dl className="num m-0 flex flex-col rounded-card border border-border bg-card px-3.5">
            <div className="flex justify-between gap-2 py-2.5 text-sm"><dt>Periodo</dt><dd className="m-0 font-semibold">{fecha(filtro.desde)} al {fecha(filtro.hasta)}</dd></div>
            <div className="flex justify-between gap-2 border-t border-border py-2.5 text-sm"><dt>Cuentas y categorías</dt><dd className="m-0 text-right font-semibold">{filtro.cuentas ? filtro.cuentas.map((c) => calculo.nombres.get(c) || "Cuenta").join(", ") : "Utilizables"} · {filtro.categorias ? filtro.categorias.map((c) => cats.find((x) => x.id === c)?.nombre ?? "").join(", ") : "Todas"}</dd></div>
            <div className="flex flex-wrap justify-between gap-x-2 gap-y-0.5 border-t border-border py-2.5 text-sm"><dt>Filas</dt>
              <dd className="m-0 text-right"><span className="font-semibold">{resultado.filas.length} {resultado.filas.length === 1 ? "movimiento" : "movimientos"}</span>
                <span className="block text-xs text-muted">Ingresos {dinero(t.income, m)} · Gastos {dinero(t.expenses, m)}</span></dd></div>
          </dl>
          <p className="m-0 text-xs text-muted">Columnas: fecha, descripción, categoría, tipo, monto, moneda, cuenta o tarjeta y estado. Montos con punto decimal (1500.00) y fechas como {filtro.desde}. Las compras en cuotas incluyen sus intereses, igual que el total de gastos.</p>
          <button type="button" onClick={() => {
            const nombre = (id: string | null) => (id ? cats.find((c) => c.id === id)?.nombre ?? "" : "Sin categoría");
            descargar(nombreCsv(filtro), csvMovimientos(resultado.filas, filtro, nombre), "text/csv;charset=utf-8");
            setExportar(false);
          }} className="press min-h-[52px] cursor-pointer rounded-control border-0 bg-primary font-semibold text-on-primary hover:bg-primary-hover">Descargar CSV</button>
        </Hoja>
      )}

      {verCategorias && (
        <Hoja titulo="Categorías" onCerrar={() => setVerCategorias(false)}>
          <div className="flex flex-wrap gap-2">
            <Chip activo={nCats === 0} onClick={() => poner({ ...filtro, categorias: null })}>Todas</Chip>
            {cats.map((c) => {
              const activa = filtro.categorias?.includes(c.id) ?? false;
              return <Chip key={c.id} activo={activa} onClick={() => {
                const s = new Set(filtro.categorias ?? []);
                if (activa) s.delete(c.id); else s.add(c.id);
                poner({ ...filtro, categorias: s.size ? [...s] : null });
              }}>{c.nombre}</Chip>;
            })}
          </div>
          <button type="button" onClick={() => setVerCategorias(false)} className="press min-h-[52px] cursor-pointer rounded-control border-0 bg-primary font-semibold text-on-primary hover:bg-primary-hover">Ver resultados</button>
        </Hoja>
      )}
    </Pagina>
  );
}
