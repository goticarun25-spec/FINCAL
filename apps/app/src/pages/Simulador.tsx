import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { addDays, daysBetween, endOfMonth, simulatePurchase, simulationSeries, whenCould, type CivilDate, type CurrencyCode, type ProjectionPoint, type PurchaseSource } from "@fincal/engine";
import { leerImporte } from "@fincal/data";
import { Cabecera } from "../components/Cabecera.tsx";
import { Pagina } from "../components/Pagina.tsx";
import { Icon } from "../components/Icon.tsx";
import { useCalculo } from "../lib/calculo.ts";
import { dinero, fecha } from "../lib/formato.ts";

const claseEntrada = "min-h-11 rounded-control border border-border bg-card px-3 text-base text-text outline-none focus:border-income";

function Pildora({ activo, children, onClick }: { activo: boolean; children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={activo} onClick={onClick}
      className={`press min-h-11 cursor-pointer rounded-full border px-3.5 text-sm ${activo ? "border-income bg-income/10 font-medium text-text" : "border-border bg-transparent text-soft"}`}>{children}</button>
  );
}

/** Dos líneas de SP: ahora y con la compra (sección «Simulador» de la especificación). */
function DosLineas({ antes, despues, reserva, moneda, resumen }: { antes: readonly ProjectionPoint[]; despues: readonly ProjectionPoint[]; reserva: bigint; moneda: CurrencyCode; resumen: string }) {
  const W = 640, H = 210, M = { i: 44, d: 10, a: 12, b: 24 };
  const desde = antes[0]!.date, hasta = antes.at(-1)!.date;
  const total = daysBetween(desde, hasta) || 1;
  const vals = [...antes, ...despues].map((p) => Number(p.value) / 100);
  const max = Math.max(...vals, Number(reserva) / 100) * 1.08 || 1;
  const min = Math.min(0, ...vals);
  const iw = W - M.i - M.d, ih = H - M.a - M.b;
  const X = (d: CivilDate) => M.i + (iw * daysBetween(desde, d)) / total;
  const Y = (v: number) => M.a + ih * (1 - (v - min) / (max - min));
  const camino = (ps: readonly ProjectionPoint[]) => ps.map((p, i) => (i === 0 ? `M${X(p.date).toFixed(1)} ${Y(Number(p.value) / 100).toFixed(1)}` : `H${X(p.date).toFixed(1)} V${Y(Number(p.value) / 100).toFixed(1)}`)).join(" ");
  const q = Number(reserva) / 100;
  return (
    <div className="flex flex-col gap-2">
      <svg role="img" aria-label={resumen} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full">
        <rect x={M.i} y={Y(q)} width={iw} height={Math.max(0, Y(min) - Y(q))} className="fill-muted/12" />
        <line x1={M.i} x2={M.i + iw} y1={Y(q)} y2={Y(q)} className="stroke-muted" strokeDasharray="2 3" />
        {[0, 1, 2, 3, 4].map((k) => { const v = min + ((max - min) / 4) * k; return <text key={k} x={M.i - 6} y={Y(v) + 4} textAnchor="end" className="fill-muted text-[10px]">{Math.abs(v) >= 1000 ? `${Math.round(v / 100) / 10}k` : Math.round(v)}</text>; })}
        {min < 0 && <line x1={M.i} x2={M.i + iw} y1={Y(0)} y2={Y(0)} className="stroke-expense" />}
        <text x={M.i} y={H - 6} className="fill-muted text-[10px]">{fecha(desde)}</text>
        <text x={M.i + iw} y={H - 6} textAnchor="end" className="fill-muted text-[10px]">{fecha(hasta)}</text>
        <path d={camino(antes)} fill="none" className="stroke-muted" strokeWidth={1.6} />
        <path d={camino(despues)} fill="none" className="stroke-warning" strokeWidth={2.2} />
      </svg>
      <div aria-hidden="true" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-muted" />Ahora</span>
        <span className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-warning" />Con la compra</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm bg-muted/12" />Reserva {dinero(reserva, moneda)}</span>
      </div>
    </div>
  );
}

/** Simulador (R12, paso 7.4): una compra ficticia, antes y después, y «¿cuándo podría?». No guarda nada. */
export function Simulador() {
  const calculo = useCalculo();
  const [params] = useSearchParams();
  const fechaUrl = /^\d{4}-\d{2}-\d{2}$/.test(params.get("fecha") ?? "") ? params.get("fecha")! : null;
  const [texto, setTexto] = useState("");
  const [otra, setOtra] = useState<CivilDate | null>(fechaUrl);
  const [medio, setMedio] = useState<string | null>(null);

  const opciones = useMemo(() => {
    if (!calculo) return [];
    const { data, cardsEnabled } = { data: calculo.input.data, cardsEnabled: calculo.input.cardsEnabled };
    return [
      ...data.accounts.filter((a) => a.status === "active" && a.includeInAvailable).map((a) => ({ id: a.id, nombre: calculo.nombres.get(a.id) || "Cuenta", tarjeta: false })),
      ...(cardsEnabled ? data.cards.filter((c) => c.status === "active").map((c) => ({ id: c.id, nombre: c.name, tarjeta: true })) : []),
    ];
  }, [calculo]);

  const hoy = calculo?.hoy ?? "";
  const dia = otra && otra >= hoy ? otra : hoy;
  const elegido = opciones.find((o) => o.id === medio) ?? opciones[0];
  const importe = leerImporte(texto);

  const resultado = useMemo(() => {
    if (!calculo || !elegido || importe === null || importe <= 0n) return null;
    const source: PurchaseSource = elegido.tarjeta ? { cardId: elegido.id } : { accountId: elegido.id };
    const opts = { ...calculo.input.options };
    const sim = simulatePurchase(calculo.input.data, hoy, opts, { amount: importe, date: dia, source });
    const cuando = whenCould(calculo.input.data, hoy, opts, { amount: importe, source });
    const series = simulationSeries(calculo.input.data, hoy, opts, { amount: importe, date: dia, source });
    // El gráfico llega a fin de mes o 2 semanas después de la compra (lo que sea más tarde).
    const fin = [endOfMonth(hoy), addDays(dia, 14)].sort().at(-1)!;
    const corte = (s: readonly ProjectionPoint[]) => s.filter((p) => p.date <= fin);
    const primerBajo = series.after.find((p, i) => p.value < series.reserve && series.before[i]!.value >= series.reserve);
    return { sim, cuando, antes: corte(series.before), despues: corte(series.after), reserva: series.reserve, primerBajo };
  }, [calculo, elegido, importe, dia, hoy]);

  if (!calculo) return <div role="status" className="p-8 text-sm text-muted">Calculando…</div>;
  const m = resultado?.sim.currency ?? calculo.input.options.baseCurrency;
  const $ = (v: bigint) => dinero(v, m);

  return (
    <Pagina>
      <Cabecera titulo="Simular una compra" subtitulo="Prueba una compra antes de hacerla. No se guarda nada." />
      <div className="grid items-start gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
        <section aria-label="La compra" className="rise flex flex-col gap-4 rounded-card border border-border bg-card p-4 md:p-5">
          <label className="flex flex-col gap-1 text-xs text-muted">¿Cuánto cuesta?
            <input value={texto} inputMode="decimal" autoFocus onChange={(e) => setTexto(e.target.value)} placeholder="0.00" className={`num ${claseEntrada} text-2xl font-semibold`} />
          </label>
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0"><legend className="mb-1.5 p-0 text-xs text-muted">¿Cuándo?</legend>
            <div className="flex flex-wrap gap-2">
              <Pildora activo={dia === hoy && otra === null} onClick={() => setOtra(null)}>Hoy</Pildora>
              <Pildora activo={otra !== null} onClick={() => setOtra(otra ?? addDays(hoy, 7))}>Otra fecha</Pildora>
            </div>
            {otra !== null && <input type="date" aria-label="Fecha de la compra" value={dia} min={hoy} max={addDays(hoy, 92)} onChange={(e) => e.target.value && setOtra(e.target.value)} className={`${claseEntrada} [color-scheme:dark]`} />}
          </fieldset>
          {opciones.length > 1 && (
            <fieldset className="m-0 border-0 p-0"><legend className="mb-1.5 p-0 text-xs text-muted">Pagar con</legend>
              <div className="flex flex-wrap gap-2">
                {opciones.map((o) => (
                  <Pildora key={o.id} activo={elegido?.id === o.id} onClick={() => setMedio(o.id)}>
                    <span className="flex items-center gap-1.5">{o.tarjeta && <Icon name="tarjetas" size={14} className="text-info" />}{o.nombre}</span>
                  </Pildora>
                ))}
              </div>
            </fieldset>
          )}
          {resultado && (
            <section aria-label="¿Puedo hacerlo?" className="num flex flex-col gap-2">
              {dia === hoy ? (
                <div className={`rounded-card border px-3.5 py-3 ${resultado.sim.canToday ? "border-income/30 bg-income/8" : "border-warning/30 bg-warning/8"}`}>
                  <div className="text-xs text-muted">Con el dinero que ya tienes</div>
                  <div className={`text-base font-semibold ${resultado.sim.canToday ? "text-income" : "text-warning"}`}>
                    {resultado.sim.blockedBy.includes("exceeds-credit") ? "Supera el crédito disponible de la tarjeta" : resultado.sim.canToday ? "Puedes hacerlo hoy" : "No te alcanza sin bajar de la reserva"}
                  </div>
                  {resultado.sim.canToday && <div className="text-xs text-muted">Te quedarían {$(resultado.sim.after.available)} para gastar.</div>}
                </div>
              ) : (
                <div className={`rounded-card border px-3.5 py-3 ${resultado.sim.after.daysBelowReserve > resultado.sim.before.daysBelowReserve ? "border-warning/30 bg-warning/8" : "border-income/30 bg-income/8"}`}>
                  <div className="text-xs text-muted">Comprando el {fecha(dia)}</div>
                  <div className="text-base font-semibold">{resultado.sim.after.daysBelowReserve > resultado.sim.before.daysBelowReserve ? "Tu saldo bajaría de la reserva" : "Tu saldo no baja de la reserva"}</div>
                </div>
              )}
              <div className="rounded-card border border-info/30 bg-info/8 px-3.5 py-3">
                <div className="text-xs text-muted">Si recibes tus ingresos confirmados</div>
                <div className="text-base font-semibold">{resultado.cuando.date === null ? "No en los próximos 90 días" : resultado.cuando.date === hoy ? "Puedes hacerlo hoy" : `Desde el ${fecha(resultado.cuando.date)}`}</div>
              </div>
            </section>
          )}
          {!resultado && <p className="m-0 text-sm text-muted">Escribe cuánto cuesta y verás cómo quedaría tu saldo.</p>}
        </section>

        {resultado && (
          <div className="flex flex-col gap-4">
            <section aria-labelledby="gsim" className="rise flex flex-col gap-3 rounded-card border border-border bg-card p-4">
              <h2 id="gsim" className="m-0 text-base font-semibold">Tu saldo hasta el {fecha(resultado.antes.at(-1)!.date)}</h2>
              <DosLineas antes={resultado.antes} despues={resultado.despues} reserva={resultado.reserva} moneda={m}
                resumen={`Saldo proyectado. Ahora lo más bajo es ${$(resultado.sim.before.lowest)} el ${fecha(resultado.sim.before.lowestDate)}; con la compra, ${$(resultado.sim.after.lowest)} el ${fecha(resultado.sim.after.lowestDate)}.`} />
              <p className="num m-0 text-sm">{resultado.primerBajo
                ? `Con esta compra, tu saldo baja de la reserva el ${fecha(resultado.primerBajo.date)}.`
                : "Con esta compra, tu saldo no baja de la reserva en los próximos 92 días."}</p>
            </section>
            <section aria-labelledby="cmp" className="rise flex flex-col gap-2 rounded-card border border-border bg-card p-4">
              <h2 id="cmp" className="m-0 text-base font-semibold">Antes y después</h2>
              <table className="num w-full border-collapse text-sm">
                <thead><tr className="text-xs text-muted"><th scope="col" className="pb-1.5 text-left font-medium"><span className="sr-only">Cifra</span></th><th scope="col" className="pb-1.5 text-right font-medium">Ahora</th><th scope="col" className="pb-1.5 text-right font-medium">Con la compra</th></tr></thead>
                <tbody>
                  {[
                    ["Puedes gastar hoy", $(resultado.sim.before.available), $(resultado.sim.after.available), resultado.sim.after.available < resultado.sim.before.available],
                    ["Te faltarían", resultado.sim.before.shortfall > 0n ? $(resultado.sim.before.shortfall) : "—", resultado.sim.after.shortfall > 0n ? $(resultado.sim.after.shortfall) : "—", resultado.sim.after.shortfall > 0n],
                    ["Saldo más bajo", `${$(resultado.sim.before.lowest)} · ${fecha(resultado.sim.before.lowestDate)}`, `${$(resultado.sim.after.lowest)} · ${fecha(resultado.sim.after.lowestDate)}`, resultado.sim.after.lowest < resultado.reserva],
                    [`Al ${fecha(endOfMonth(hoy))}`, $(resultado.sim.before.endOfMonth), $(resultado.sim.after.endOfMonth), false],
                    ["Días bajo la reserva", String(resultado.sim.before.daysBelowReserve), String(resultado.sim.after.daysBelowReserve), resultado.sim.after.daysBelowReserve > resultado.sim.before.daysBelowReserve],
                  ].map(([t, a, b, aviso]) => (
                    <tr key={String(t)} className="border-t border-border">
                      <th scope="row" className="py-2 text-left font-normal text-muted">{t}</th>
                      <td className="py-2 text-right">{a}</td>
                      <td className={`py-2 text-right font-semibold ${aviso ? "text-warning" : ""}`}>{b}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        )}
      </div>
      <p className="m-0 text-xs text-muted">Es una simulación con lo que ya registraste: no se guarda nada. FINCAL no es asesoría financiera. <Link to="/" className="text-info underline underline-offset-2">Volver a Inicio</Link></p>
    </Pagina>
  );
}
