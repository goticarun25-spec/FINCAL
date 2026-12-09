import { useMemo, useRef, useState } from "react";
import { addDays, daysBetween, usableBalance, type CivilDate, type CurrencyCode } from "@fincal/engine";
import type { Calculo } from "../lib/calculo.ts";
import { dinero, fecha } from "../lib/formato.ts";

/** Periodos del selector (E21: Mes al abrir). Días hacia atrás y hacia adelante de hoy. */
const PERIODOS = {
  Semana: [3, 4],
  Mes: [14, 14],
  "3M": [45, 46],
  "6M": [90, 92],
  "1A": [273, 92],
} as const;
type Periodo = keyof typeof PERIODOS;

interface Punto { readonly fecha: CivilDate; readonly valor: bigint; readonly real: boolean }

/** Saldo diario: real (R1) hasta hoy y proyectado confirmado (SP, A4) desde hoy. */
export function serieSaldo(calculo: Calculo, moneda: CurrencyCode, atras: number, adelante: number): Punto[] {
  const base = calculo.snapshot.byCurrency[moneda];
  if (!base) return [];
  const hoy = calculo.hoy;
  const apertura = calculo.input.data.accounts.filter((a) => a.currency === moneda && a.includeInAvailable && a.status === "active")
    .map((a) => a.openingDate).sort()[0];
  const puntos: Punto[] = [];
  for (let i = atras; i > 0; i -= 1) {
    const d = addDays(hoy, -i);
    if (!apertura || d < apertura) continue;
    puntos.push({ fecha: d, valor: usableBalance(calculo.input.data, moneda, d), real: true });
  }
  for (const p of base.series) {
    if (daysBetween(hoy, p.date) > adelante) break;
    puntos.push({ fecha: p.date, valor: p.value, real: p.date === hoy });
  }
  return puntos;
}

const ANCHO = 640;
const ALTO = 200;
const M = { izq: 44, der: 10, arr: 12, aba: 24 };

/** Gráfico de saldo (paso 7.3): línea sólida para lo real, punteada para lo proyectado, la reserva como franja. */
export function GraficoSaldo({ calculo, moneda }: { calculo: Calculo; moneda: CurrencyCode }) {
  const [periodo, setPeriodo] = useState<Periodo>("Mes");
  const [tabla, setTabla] = useState(false);
  const [foco, setFoco] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const base = calculo.snapshot.byCurrency[moneda];
  const [atras, adelante] = PERIODOS[periodo];
  const puntos = useMemo(() => serieSaldo(calculo, moneda, atras, adelante), [calculo, moneda, atras, adelante]);
  if (!base || puntos.length < 2) return null;

  const reserva = base.available.reserve;
  const hoy = calculo.hoy;
  const desde = puntos[0]!.fecha;
  const total = daysBetween(desde, puntos.at(-1)!.fecha) || 1;
  const valores = puntos.map((p) => Number(p.valor) / 100);
  const maximo = Math.max(...valores, Number(reserva) / 100) * 1.08 || 1;
  const minimo = Math.min(0, ...valores);
  const ancho = ANCHO - M.izq - M.der;
  const alto = ALTO - M.arr - M.aba;
  const X = (d: CivilDate) => M.izq + (ancho * daysBetween(desde, d)) / total;
  const Y = (v: number) => M.arr + alto * (1 - (v - minimo) / (maximo - minimo));
  // Escalones: el saldo cambia en el día del movimiento y se mantiene hasta el siguiente.
  const camino = (ps: Punto[]) => ps.map((p, i) => (i === 0 ? `M${X(p.fecha).toFixed(1)} ${Y(Number(p.valor) / 100).toFixed(1)}` : `H${X(p.fecha).toFixed(1)} V${Y(Number(p.valor) / 100).toFixed(1)}`)).join(" ");
  const reales = puntos.filter((p) => p.fecha <= hoy);
  const futuros = puntos.filter((p) => p.fecha >= hoy);
  const paso = (maximo - minimo) / 4;
  const marcas = [0, 1, 2, 3, 4].map((i) => minimo + paso * i);
  const corto = (v: number) => (Math.abs(v) >= 1000 ? `${Math.round(v / 100) / 10}k` : `${Math.round(v)}`);
  const etiquetasX = [desde, hoy, puntos.at(-1)!.fecha].filter((d, i, a) => a.indexOf(d) === i);
  const masBajo = futuros.reduce((m, p) => (p.valor < m.valor ? p : m), futuros[0] ?? puntos[0]!);
  const resumen = `Saldo de ${fecha(desde)} a ${fecha(puntos.at(-1)!.fecha)}: hoy ${dinero(base.available.usable, moneda)}; lo más bajo proyectado ${dinero(masBajo.valor, moneda)} el ${fecha(masBajo.fecha)}; reserva ${dinero(reserva, moneda)}.`;
  const enFoco = foco !== null ? puntos[foco] : null;
  // Solo los días en que cambia el saldo, para la tabla.
  const cambios = puntos.filter((p, i) => i === 0 || p.valor !== puntos[i - 1]!.valor || p.fecha === hoy);

  const mover = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = svg.current?.getBoundingClientRect();
    if (!r) return;
    const x = ((e.clientX - r.left) / r.width) * ANCHO;
    const dias = Math.round(((x - M.izq) / ancho) * total);
    const objetivo = addDays(desde, Math.max(0, Math.min(total, dias)));
    let i = puntos.findIndex((p) => p.fecha >= objetivo);
    if (i < 0) i = puntos.length - 1;
    setFoco(i);
  };

  return (
    <section aria-labelledby="graf" className="rise flex flex-col gap-3 rounded-card border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 id="graf" className="m-0 text-base font-semibold">Tu saldo</h2>
        <button type="button" onClick={() => setTabla(!tabla)} aria-pressed={tabla} className="min-h-11 cursor-pointer border-0 bg-transparent p-0 text-[13px] text-info">{tabla ? "Ver el gráfico" : "Ver como tabla"}</button>
      </div>
      <div role="radiogroup" aria-label="Periodo del gráfico" className="grid grid-cols-5 gap-0.5 rounded-[10px] border border-border bg-surface p-[3px]">
        {(Object.keys(PERIODOS) as Periodo[]).map((p) => (
          <button key={p} type="button" role="radio" aria-checked={periodo === p} onClick={() => { setPeriodo(p); setFoco(null); }}
            className={`press min-h-11 cursor-pointer rounded-control border-0 text-sm ${periodo === p ? "bg-border font-semibold text-text" : "bg-transparent text-muted"}`}>{p}</button>
        ))}
      </div>
      {tabla ? (
        <div className="max-h-72 overflow-y-auto">
          <table className="num w-full border-collapse text-sm">
            <caption className="sr-only">{resumen}</caption>
            <thead><tr className="text-xs text-muted"><th scope="col" className="pb-1 text-left font-medium">Día</th><th scope="col" className="pb-1 text-right font-medium">Saldo</th><th scope="col" className="pb-1 text-right font-medium">Tipo</th></tr></thead>
            <tbody>
              {cambios.map((p) => (
                <tr key={p.fecha} className="border-t border-border">
                  <th scope="row" className="py-1.5 text-left font-normal">{fecha(p.fecha)}{p.fecha === hoy ? " (hoy)" : ""}</th>
                  <td className={`py-1.5 text-right ${p.valor < reserva ? "text-warning" : ""}`}>{dinero(p.valor, moneda)}</td>
                  <td className="py-1.5 text-right text-xs text-muted">{p.fecha < hoy ? "real" : p.fecha === hoy ? "hoy" : "proyectado"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative">
          <svg ref={svg} role="img" aria-label={resumen} viewBox={`0 0 ${ANCHO} ${ALTO}`} className="block h-auto w-full touch-none select-none"
            onPointerMove={mover} onPointerDown={mover} onPointerLeave={() => setFoco(null)}>
            <rect x={M.izq} y={Y(Number(reserva) / 100)} width={ancho} height={Math.max(0, Y(minimo) - Y(Number(reserva) / 100))} className="fill-muted/12" />
            <line x1={M.izq} x2={M.izq + ancho} y1={Y(Number(reserva) / 100)} y2={Y(Number(reserva) / 100)} className="stroke-muted" strokeDasharray="2 3" />
            {marcas.map((v) => (
              <text key={v} x={M.izq - 6} y={Y(v) + 4} textAnchor="end" className="fill-muted text-[10px]">{corto(v)}</text>
            ))}
            {minimo < 0 && <line x1={M.izq} x2={M.izq + ancho} y1={Y(0)} y2={Y(0)} className="stroke-expense" strokeWidth={1} />}
            <text x={M.izq + ancho - 2} y={Y(Number(reserva) / 100) - 4} textAnchor="end" className="fill-muted text-[10px]">Reserva</text>
            {etiquetasX.map((d) => (
              <text key={d} x={X(d)} y={ALTO - 6} textAnchor={d === desde ? "start" : d === hoy ? "middle" : "end"} className={d === hoy ? "fill-info text-[10px]" : "fill-muted text-[10px]"}>{d === hoy ? "Hoy" : fecha(d)}</text>
            ))}
            <line x1={X(hoy)} x2={X(hoy)} y1={M.arr} y2={M.arr + alto} className="stroke-info" strokeWidth={1} />
            {reales.length > 1 && <path d={camino(reales)} fill="none" className="stroke-income" strokeWidth={2} />}
            {futuros.length > 1 && <path d={camino(futuros)} fill="none" className="stroke-income" strokeWidth={2} strokeDasharray="5 4" />}
            {enFoco && (
              <g>
                <line x1={X(enFoco.fecha)} x2={X(enFoco.fecha)} y1={M.arr} y2={M.arr + alto} className="stroke-border-strong" />
                <circle cx={X(enFoco.fecha)} cy={Y(Number(enFoco.valor) / 100)} r={4} className="fill-income stroke-card" strokeWidth={2} />
              </g>
            )}
          </svg>
          {enFoco && (
            <div aria-live="polite" className="num pointer-events-none absolute top-0 rounded-control border border-border bg-surface px-2.5 py-1.5 text-xs shadow-[0_8px_24px_rgba(0,0,0,.35)]"
              style={{ left: `${Math.min(70, Math.max(0, (X(enFoco.fecha) / ANCHO) * 100 - 15))}%` }}>
              <div className="text-muted">{fecha(enFoco.fecha)} · {enFoco.fecha < calculo.hoy ? "real" : enFoco.fecha === calculo.hoy ? "hoy" : "proyectado"}</div>
              <div className="font-semibold">{dinero(enFoco.valor, moneda)}</div>
            </div>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" aria-hidden="true">
        <span className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-income" />Real</span>
        <span className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-income" />Proyectado</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm bg-muted/12" />Reserva {dinero(reserva, moneda)}</span>
      </div>
    </section>
  );
}
