import { useState } from "react";
import { Link } from "react-router";
import type { CivilDate, CurrencyCode, MonthTotals } from "@fincal/engine";
import { aParametros, CARGOS, MUESTRA_MINIMA, OTRAS, paraDona, SIN_CATEGORIA, type FiltroAnalisis, type Indicadores, type PorCategoria } from "../lib/analisis.ts";
import { dinero, fecha } from "../lib/formato.ts";

const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MESES_LARGOS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const mesCorto = (m: string) => MESES_CORTOS[Number(m.slice(5, 7)) - 1]!;
const mesLargo = (m: string) => `${MESES_LARGOS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const num = (v: bigint) => Number(v) / 100;
const corto = (v: number) => (Math.abs(v) >= 1000 ? `${Math.round(v / 100) / 10}k` : `${Math.round(v)}`);
const pct = (parte: bigint, total: bigint) => (total > 0n ? `${Math.round(Number((parte * 1000n) / total) / 10)} %` : "—");
/** Puntos básicos a un decimal, redondeando la mitad hacia arriba con enteros (4615 → «46.2»). */
const porcentaje = (pb: bigint) => { const d = (pb + 5n) / 10n; return `${d / 10n}.${d % 10n}`; };
const diferencia = (d: bigint, m: CurrencyCode) => (d === 0n ? "=" : `${d > 0n ? "+" : "−"}${dinero(d > 0n ? d : -d, m)}`);

export interface InfoCategoria { readonly nombre: string; readonly color: string }
export function infoCategoria(id: string, cats: ReadonlyMap<string, InfoCategoria>): InfoCategoria {
  if (id === OTRAS) return { nombre: "Otras", color: "#6B7A72" };
  if (id === CARGOS) return { nombre: "Intereses y comisiones", color: "#A0796B" };
  if (id === SIN_CATEGORIA) return { nombre: "Sin categoría", color: "#8A938E" };
  return cats.get(id) ?? { nombre: "Categoría", color: "#8A938E" };
}

/** Tarjeta de gráfico con «Ver como tabla» (criterio de accesibilidad de la fase 8). */
function TarjetaGrafico({ id, titulo, tabla, children, verTabla }: { id: string; titulo: string; tabla: boolean; children: React.ReactNode; verTabla?: (v: boolean) => void }) {
  return (
    <section aria-labelledby={id} className="rise flex min-w-0 flex-col gap-2.5 rounded-card border border-border bg-card p-3.5">
      <div className="flex items-center justify-between gap-2">
        <h2 id={id} className="m-0 text-base font-semibold">{titulo}</h2>
        {verTabla && <button type="button" aria-pressed={tabla} onClick={() => verTabla(!tabla)} className="min-h-11 cursor-pointer border-0 bg-transparent p-0 text-[13px] text-info">{tabla ? "Ver el gráfico" : "Ver como tabla"}</button>}
      </div>
      {children}
    </section>
  );
}

function Leyenda({ items }: { items: readonly { texto: string; clase: string }[] }) {
  return (
    <div aria-hidden="true" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
      {items.map((i) => <span key={i.texto} className="flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-[3px] ${i.clase}`} />{i.texto}</span>)}
    </div>
  );
}

/** Barras de ingresos y gastos por mes (R14 mes a mes). */
export function BarrasPorMes({ meses, moneda }: { meses: readonly MonthTotals[]; moneda: CurrencyCode }) {
  const [tabla, setTabla] = useState(false);
  const W = 640, H = 210, pl = 40, pb = 24, pt = 10;
  const iw = W - pl - 6, ih = H - pb - pt;
  const maximo = Math.max(1, ...meses.flatMap((m) => [num(m.income), num(m.expenses)])) * 1.1;
  const minimo = Math.min(0, ...meses.map((m) => num(m.expenses)));
  const Y = (v: number) => pt + ih * (1 - (v - minimo) / (maximo - minimo));
  const gw = iw / Math.max(1, meses.length);
  const bw = Math.min(28, gw * 0.32);
  const marcas = [0, 0.5, 1].map((k) => minimo + (maximo / 1.1 - minimo) * k);
  const ultimo = meses.at(-1);
  const resumen = meses.length === 0 ? "Sin meses." : `Ingresos y gastos de ${mesLargo(meses[0]!.month)} a ${mesLargo(ultimo!.month)}. ${meses.map((m) => `${mesLargo(m.month)}: ingresos ${dinero(m.income, moneda)}, gastos ${dinero(m.expenses, moneda)}`).join("; ")}.`;
  return (
    <TarjetaGrafico id="g-barras" titulo="Ingresos y gastos por mes" tabla={tabla} verTabla={setTabla}>
      {tabla ? (
        <table className="num w-full border-collapse text-sm">
          <caption className="sr-only">Ingresos y gastos por mes</caption>
          <thead><tr className="text-xs text-muted"><th scope="col" className="pb-1 text-left font-medium">Mes</th><th scope="col" className="pb-1 text-right font-medium">Ingresos</th><th scope="col" className="pb-1 text-right font-medium">Gastos</th><th scope="col" className="pb-1 text-right font-medium">Ahorro</th></tr></thead>
          <tbody>{meses.map((m) => (
            <tr key={m.month} className="border-t border-border">
              <th scope="row" className="py-1.5 text-left font-normal">{mesLargo(m.month)}</th>
              <td className="py-1.5 text-right">{dinero(m.income, moneda)}</td>
              <td className="py-1.5 text-right">{dinero(m.expenses, moneda)}</td>
              <td className={`py-1.5 text-right ${m.income - m.expenses < 0n ? "text-expense" : ""}`}>{dinero(m.income - m.expenses, moneda)}</td>
            </tr>))}</tbody>
        </table>
      ) : (
        <>
          <svg role="img" aria-label={resumen} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full">
            {marcas.map((v) => (
              <g key={v}><line x1={pl} x2={W - 6} y1={Y(v)} y2={Y(v)} className="stroke-border" /><text x={pl - 6} y={Y(v) + 4} textAnchor="end" className="fill-muted text-[11px]">{corto(v)}</text></g>
            ))}
            {meses.map((m, i) => {
              const x0 = pl + gw * i + gw / 2 - bw - 1;
              const barra = (v: number, x: number, clase: string) => {
                const y = Y(Math.max(0, v)), h = Math.abs(Y(v) - Y(0));
                return <rect x={x} y={v >= 0 ? y : Y(0)} width={bw} height={Math.max(h, v === 0 ? 0 : 1)} rx={2} className={clase} />;
              };
              return (
                <g key={m.month}>
                  {barra(num(m.income), x0, "fill-income")}
                  {barra(num(m.expenses), x0 + bw + 2, "fill-expense")}
                  <text x={pl + gw * i + gw / 2} y={H - 6} textAnchor="middle" className="fill-muted text-[11px]">{mesCorto(m.month)}</text>
                </g>
              );
            })}
          </svg>
          <Leyenda items={[{ texto: "Ingresos", clase: "bg-income" }, { texto: "Gastos", clase: "bg-expense" }]} />
        </>
      )}
    </TarjetaGrafico>
  );
}

/** Dona de gastos por categoría (E27: 6 más grandes + «Otras») y la lista completa con la diferencia. */
export function GastosPorCategoria({ porCategoria, total, moneda, cats, filtro, nombreAnterior }: {
  porCategoria: readonly PorCategoria[]; total: bigint; moneda: CurrencyCode; cats: ReadonlyMap<string, InfoCategoria>; filtro: FiltroAnalisis; nombreAnterior: string;
}) {
  const [tabla, setTabla] = useState(false);
  const dona = paraDona(porCategoria);
  const enDona = new Set(dona.map((c) => c.id));
  const totalDona = dona.reduce((s, c) => s + c.monto, 0n);
  const r = 52, tam = 150, cx = tam / 2, circ = 2 * Math.PI * r;
  let acumulado = 0;
  const resumen = dona.length === 0 ? "Sin gastos en el periodo." : `Gastos por categoría: ${dona.map((c) => `${infoCategoria(c.id, cats).nombre} ${pct(c.monto, totalDona)}`).join(", ")}.`;
  const enlace = (id: string) => (id.startsWith("__") ? null : `/movimientos?${aParametros({ ...filtro, categorias: [id] })}`);

  if (total <= 0n && dona.length === 0) {
    return <TarjetaGrafico id="g-cats" titulo="Gastos por categoría" tabla={false}><p className="m-0 text-sm text-muted">No hay gastos en este periodo.</p></TarjetaGrafico>;
  }
  return (
    <TarjetaGrafico id="g-cats" titulo="Gastos por categoría" tabla={tabla} verTabla={setTabla}>
      {tabla ? (
        <table className="num w-full border-collapse text-sm">
          <caption className="sr-only">Gastos por categoría y diferencia con {nombreAnterior}</caption>
          <thead><tr className="text-xs text-muted"><th scope="col" className="pb-1 text-left font-medium">Categoría</th><th scope="col" className="pb-1 text-right font-medium">Gasto</th><th scope="col" className="pb-1 text-right font-medium">%</th><th scope="col" className="pb-1 text-right font-medium">Diferencia</th></tr></thead>
          <tbody>{porCategoria.map((c) => (
            <tr key={c.id} className="border-t border-border">
              <th scope="row" className="py-1.5 text-left font-normal">{infoCategoria(c.id, cats).nombre}</th>
              <td className="py-1.5 text-right">{dinero(c.monto, moneda)}</td>
              <td className="py-1.5 text-right text-muted">{pct(c.monto, total)}</td>
              <td className="py-1.5 text-right">{diferencia(c.monto - c.anterior, moneda)}</td>
            </tr>))}</tbody>
        </table>
      ) : (
        <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-center">
          <svg role="img" aria-label={resumen} viewBox={`0 0 ${tam} ${tam}`} width={tam} height={tam} className="shrink-0">
            {dona.map((c) => {
              const largo = (circ * Number(c.monto)) / Number(totalDona || 1n);
              const el = <circle key={c.id} cx={cx} cy={cx} r={r} fill="none" stroke={infoCategoria(c.id, cats).color} strokeWidth={20}
                strokeDasharray={`${Math.max(0, largo - (dona.length > 1 ? 1.5 : 0)).toFixed(1)} ${circ.toFixed(1)}`} strokeDashoffset={(-acumulado).toFixed(1)} transform={`rotate(-90 ${cx} ${cx})`} />;
              acumulado += largo;
              return el;
            })}
            <text x={cx} y={cx - 2} textAnchor="middle" className="fill-text text-[15px] font-semibold">{dinero(total, moneda)}</text>
            <text x={cx} y={cx + 14} textAnchor="middle" className="fill-muted text-[10px]">gastos</text>
          </svg>
          <ul aria-label="Lista de categorías" className="m-0 flex w-full min-w-0 list-none flex-col p-0">
            {porCategoria.map((c) => {
              const info = infoCategoria(c.id, cats);
              const color = enDona.has(c.id) ? info.color : infoCategoria(OTRAS, cats).color;
              const d = c.monto - c.anterior;
              const contenido = (
                <>
                  <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: color }} />
                  <span className="min-w-0 flex-1 truncate text-sm">{info.nombre}</span>
                  <span className="text-xs text-muted">{pct(c.monto, total)}</span>
                  <span className="min-w-[72px] text-right text-sm font-semibold">{dinero(c.monto, moneda)}</span>
                  <span className={`min-w-[64px] text-right text-xs ${d === 0n ? "text-muted" : d > 0n ? "text-expense" : "text-income"}`}>{diferencia(d, moneda)}</span>
                </>
              );
              const url = enlace(c.id);
              return (
                <li key={c.id}>
                  {url ? <Link to={url} className="press num flex min-h-11 items-center gap-2.5 rounded-control px-1.5 text-text hover:bg-surface">{contenido}</Link>
                    : <div className="num flex min-h-11 items-center gap-2.5 px-1.5">{contenido}</div>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <p className="m-0 text-xs text-muted">La última columna es la diferencia con {nombreAnterior}.</p>
    </TarjetaGrafico>
  );
}

/** Línea del saldo real de las cuentas del filtro durante el periodo. */
export function SaldoDelPeriodo({ puntos, moneda }: { puntos: readonly { fecha: CivilDate; valor: bigint }[]; moneda: CurrencyCode }) {
  const [tabla, setTabla] = useState(false);
  if (puntos.length < 2) return null;
  const W = 640, H = 170, pl = 44, pb = 22, pt = 10;
  const iw = W - pl - 6, ih = H - pb - pt;
  const vals = puntos.map((p) => num(p.valor));
  const maximo = Math.max(...vals, 1) * 1.08, minimo = Math.min(0, ...vals);
  const X = (i: number) => pl + (iw * i) / (puntos.length - 1);
  const Y = (v: number) => pt + ih * (1 - (v - minimo) / (maximo - minimo));
  const camino = puntos.map((p, i) => `${i === 0 ? "M" : "L"}${X(i).toFixed(1)} ${Y(num(p.valor)).toFixed(1)}`).join(" ");
  const primero = puntos[0]!, ultimo = puntos.at(-1)!;
  const bajo = puntos.reduce((m, p) => (p.valor < m.valor ? p : m), primero);
  const resumen = `Saldo del ${fecha(primero.fecha)} al ${fecha(ultimo.fecha)}: empezó en ${dinero(primero.valor, moneda)} y terminó en ${dinero(ultimo.valor, moneda)}; lo más bajo fue ${dinero(bajo.valor, moneda)} el ${fecha(bajo.fecha)}.`;
  const cambios = puntos.filter((p, i) => i === 0 || i === puntos.length - 1 || p.valor !== puntos[i - 1]!.valor);
  return (
    <TarjetaGrafico id="g-saldo" titulo="Saldo durante el periodo" tabla={tabla} verTabla={setTabla}>
      {tabla ? (
        <div className="max-h-72 overflow-y-auto">
          <table className="num w-full border-collapse text-sm">
            <caption className="sr-only">{resumen}</caption>
            <thead><tr className="text-xs text-muted"><th scope="col" className="pb-1 text-left font-medium">Día</th><th scope="col" className="pb-1 text-right font-medium">Saldo</th></tr></thead>
            <tbody>{cambios.map((p) => <tr key={p.fecha} className="border-t border-border"><th scope="row" className="py-1.5 text-left font-normal">{fecha(p.fecha)}</th><td className="py-1.5 text-right">{dinero(p.valor, moneda)}</td></tr>)}</tbody>
          </table>
        </div>
      ) : (
        <svg role="img" aria-label={resumen} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full">
          {[minimo, (minimo + maximo / 1.08) / 2, maximo / 1.08].map((v) => (
            <g key={v}><line x1={pl} x2={W - 6} y1={Y(v)} y2={Y(v)} className="stroke-border" /><text x={pl - 6} y={Y(v) + 4} textAnchor="end" className="fill-muted text-[11px]">{corto(v)}</text></g>
          ))}
          {minimo < 0 && <line x1={pl} x2={W - 6} y1={Y(0)} y2={Y(0)} className="stroke-expense" />}
          <path d={camino} fill="none" className="stroke-income" strokeWidth={2} />
          <text x={pl} y={H - 6} className="fill-muted text-[11px]">{fecha(primero.fecha)}</text>
          <text x={W - 6} y={H - 6} textAnchor="end" className="fill-muted text-[11px]">{fecha(ultimo.fecha)}</text>
        </svg>
      )}
      <p className="m-0 text-xs text-muted">Saldo real hasta hoy. Lo que viene está en Inicio.</p>
    </TarjetaGrafico>
  );
}

export function InteresesYComisiones({ datos, moneda, periodo }: { datos: { tarjeta: bigint; prestamo: bigint; cuenta: bigint; total: bigint }; moneda: CurrencyCode; periodo: string }) {
  const partes = [["Tarjetas", datos.tarjeta], ["Préstamos", datos.prestamo], ["Cuentas", datos.cuenta]] as const;
  return (
    <TarjetaGrafico id="g-intereses" titulo="Intereses y comisiones" tabla={false}>
      <div className="num flex justify-between gap-2 text-sm"><span className="text-muted">Pagados en {periodo}</span><strong>{dinero(datos.total, moneda)}</strong></div>
      <p className="m-0 text-xs text-muted">{datos.total === 0n ? "No pagaste intereses ni comisiones en este periodo." : `${partes.filter(([, v]) => v > 0n).map(([t, v]) => `${t} ${dinero(v, moneda)}`).join(" · ")}. Ya están dentro de los gastos.`}</p>
    </TarjetaGrafico>
  );
}

function Indicador({ titulo, valor, children }: { titulo: string; valor: string; children: React.ReactNode }) {
  return (
    <div className="num flex flex-col gap-0.5 border-t border-border py-2.5 first:border-t-0 first:pt-0">
      <div className="flex justify-between gap-2 text-sm"><span>{titulo}</span><strong className="font-semibold">{valor}</strong></div>
      <div className="text-xs text-muted">{children}</div>
    </div>
  );
}

/** Indicadores del periodo (paso 8.3). */
export function TarjetaIndicadores({ datos, ingresos, gastos, moneda, nombres, cats }: {
  datos: Indicadores; ingresos: bigint; gastos: bigint; moneda: CurrencyCode; nombres: ReadonlyMap<string, string>; cats: ReadonlyMap<string, InfoCategoria>;
}) {
  const c = datos.comprometido;
  const inus = datos.inusuales;
  const totalInus = inus.reduce((s, x) => s + x.fila.monto, 0n);
  return (
    <TarjetaGrafico id="g-indicadores" titulo="Indicadores" tabla={false}>
      <div className="flex flex-col">
        <Indicador titulo="Comprometido en gastos fijos" valor={c.kind === "ratio" ? `${porcentaje(c.basisPoints)} %` : "—"}>
          {c.kind === "ratio"
            ? `${dinero(c.recurringExpenses, moneda)} de gastos fijos ÷ ${dinero(c.recurringIncome, moneda)} de ingresos fijos del periodo (lo recurrente, pagado o por pagar).`
            : `Sin ingresos fijos en el periodo no se puede calcular. Gastos fijos: ${dinero(c.recurringExpenses, moneda)}.`}
        </Indicador>
        <Indicador titulo="Ahorro del periodo" valor={dinero(datos.ahorro, moneda)}>
          {dinero(ingresos, moneda)} de ingresos − {dinero(gastos, moneda)} de gastos.
          {datos.ahorroEstimado !== null && ` Al cierre, con lo confirmado que falta: ${dinero(datos.ahorroEstimado, moneda)}.`}
        </Indicador>
        <Indicador titulo="Gastos fuera de lo común" valor={inus.length === 0 ? "Ninguno" : `${inus.length} · ${dinero(totalInus, moneda)}`}>
          {inus.length === 0
            ? `No recurrentes y más altos que el 90 % de su categoría en el último año. Hacen falta al menos ${MUESTRA_MINIMA} gastos en una categoría para comparar.`
            : <>
                No recurrentes y más altos que el 90 % de su categoría en el último año:
                <ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0">
                  {inus.map((x) => (
                    <li key={x.fila.id}>{nombres.get(x.fila.id) || infoCategoria(x.fila.categoria!, cats).nombre} {dinero(x.fila.monto, moneda)} ({fecha(x.fila.fecha)}) · lo usual en {infoCategoria(x.fila.categoria!, cats).nombre} llega a {dinero(x.umbral, moneda)}</li>
                  ))}
                </ul>
              </>}
        </Indicador>
      </div>
    </TarjetaGrafico>
  );
}

/** Cambio relativo a un decimal; null si antes no hubo nada con qué comparar. */
export function cambioPorcentual(actual: bigint, anterior: bigint): string | null {
  if (anterior <= 0n) return null;
  const d = actual - anterior;
  const abs = d < 0n ? -d : d;
  const pm = (abs * 2000n / anterior + 1n) / 2n; // por mil, redondeado
  return `${d < 0n ? "−" : "+"}${pm / 10n}.${pm % 10n} %`;
}

/** Comparación de gastos, en total y por categoría (paso 8.4). */
export function Comparacion({ actual, anterior, porCategoria, moneda, cats, nombreActual, nombreAnterior, children }: {
  actual: bigint; anterior: bigint; porCategoria: readonly PorCategoria[]; moneda: CurrencyCode; cats: ReadonlyMap<string, InfoCategoria>;
  nombreActual: string; nombreAnterior: string; children: React.ReactNode;
}) {
  const d = actual - anterior;
  const pct = cambioPorcentual(actual, anterior);
  const cambios = porCategoria.map((c) => ({ nombre: infoCategoria(c.id, cats).nombre, d: c.monto - c.anterior })).filter((c) => c.d !== 0n);
  const subieron = cambios.filter((c) => c.d > 0n).sort((a, b) => (a.d > b.d ? -1 : 1));
  const bajaron = cambios.filter((c) => c.d < 0n).sort((a, b) => (a.d < b.d ? -1 : 1));
  const lista = (xs: typeof cambios) => {
    const t = xs.slice(0, 4).map((c) => `${c.nombre} (${diferencia(c.d, moneda)})`);
    const resto = xs.length > 4 ? ` y ${xs.length - 4} más` : "";
    return t.length <= 1 ? t.join("") + resto : `${t.slice(0, -1).join(", ")}${resto ? `, ${t.at(-1)}${resto}` : ` y ${t.at(-1)}`}`;
  };
  const frases = [
    subieron.length ? `${subieron.length === 1 ? "Subió" : "Subieron"} ${lista(subieron)}.` : "",
    bajaron.length ? `${bajaron.length === 1 ? "Bajó" : "Bajaron"} ${lista(bajaron)}.` : "",
  ].filter(Boolean).join(" ");
  return (
    <TarjetaGrafico id="g-compara" titulo={`Comparado con ${nombreAnterior}`} tabla={false}>
      <div className="num flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
        <span className="text-sm text-muted">Gastos: {nombreAnterior} {dinero(anterior, moneda)} → {nombreActual} {dinero(actual, moneda)}</span>
        <strong className={`text-base ${d > 0n ? "text-expense" : d < 0n ? "text-income" : "text-muted"}`}>{d === 0n ? "Igual" : `${diferencia(d, moneda)}${pct ? ` (${pct})` : ""}`}</strong>
      </div>
      <p className="num m-0 text-[13px] text-muted">{anterior === 0n && actual > 0n ? `En ${nombreAnterior} no registraste gastos.` : frases || "Ninguna categoría cambió."}</p>
      {children}
    </TarjetaGrafico>
  );
}
