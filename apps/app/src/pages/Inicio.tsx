import { Link, Navigate } from "react-router";
import { addDays, type CurrencyCode } from "@fincal/engine";
import { Cabecera } from "../components/Cabecera.tsx";
import { Icon } from "../components/Icon.tsx";
import { Pagina } from "../components/Pagina.tsx";
import { useCalculo } from "../lib/calculo.ts";
import { useDatos } from "../lib/datos.tsx";
import { dinero, fecha } from "../lib/formato.ts";

const hoyTexto = new Intl.DateTimeFormat("es-PE", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());

function Vacio() {
  return (
    <section className="rise flex flex-col gap-4 rounded-card border border-dashed border-border bg-card p-6">
      <div className="text-sm text-muted">Puedes gastar hoy</div>
      <div className="num -mt-3 text-[32px] font-semibold text-reserve">S/ —</div>
      <p className="m-0 text-sm text-soft">Configura tu primera cuenta y tus pagos fijos, y FINCAL te dirá cuánto puedes gastar sin poner en riesgo lo que ya debes pagar.</p>
      <Link to="/bienvenida" className="press flex min-h-12 items-center justify-center rounded-[10px] bg-primary font-semibold text-on-primary hover:bg-primary-hover">Configurar FINCAL</Link>
    </section>
  );
}

export function Inicio() {
  const { listo, sincronizadoAlgunaVez, demo } = useDatos();
  const calculo = useCalculo();

  if (!demo && listo && sincronizadoAlgunaVez && calculo && !calculo.input.onboardingDone) return <Navigate to="/bienvenida" replace />;

  const base = calculo?.base;
  const moneda: CurrencyCode = calculo?.input.options.baseCurrency ?? "PEN";
  const a = base?.available;
  const enRiesgo = a ? a.shortfall > 0n || a.available === 0n : false;
  const riesgo = base?.nextRiskDay && calculo && base.nextRiskDay.date <= addDays(calculo.hoy, 30) ? base.nextRiskDay : null;

  const proximos = (tipo: "obligation" | "income") =>
    (base?.flows ?? [])
      .filter((f) => f.kind === tipo && calculo && f.effectiveDate <= addDays(calculo.hoy, 30))
      .slice(0, 5)
      .map((f) => ({ ...f, nombre: calculo?.nombres.get(f.recurringRuleId ?? f.id) || (tipo === "income" ? "Ingreso" : "Pago") }));

  return (
    <Pagina>
      <Cabecera titulo="Hola" subtitulo={hoyTexto.charAt(0).toUpperCase() + hoyTexto.slice(1)} />
      {!a ? <Vacio /> : (
        <section aria-labelledby="disp"
          className={`rise flex flex-col gap-5 rounded-card border bg-hero p-6 text-[#f1f5f2] md:p-7 ${enRiesgo
            ? "border-[#e8b44c]/35 shadow-[0_0_20px_-6px_rgba(232,180,76,.14)]"
            : "border-[#36d996]/22 shadow-[0_0_20px_-6px_rgba(54,217,150,.12)]"}`}>
          <div className="flex items-start gap-4">
            <span aria-hidden="true" className={`flex size-12 shrink-0 items-center justify-center rounded-[10px] border ${enRiesgo ? "border-[#e8b44c]/25 bg-[#e8b44c]/12 text-[#e8b44c]" : "border-[#36d996]/20 bg-[#36d996]/10 text-[#36d996]"}`}>
              <Icon name="billetera" size={24} />
            </span>
            <div>
              <h2 id="disp" className="m-0 text-sm font-medium text-[#a9c2b6]">Puedes gastar hoy</h2>
              <div className={`num text-[32px] font-semibold leading-tight tracking-tight md:text-[40px] ${enRiesgo ? "" : "text-[#36d996]"}`}>{dinero(a.available, moneda, { centimos: true })}</div>
            </div>
          </div>
          {a.usable > 0n && (
            <div role="img" aria-label={`Disponible ${dinero(a.available, moneda)}, comprometido ${dinero(a.committed, moneda)}, reserva ${dinero(a.reserve, moneda)}`}
              className="flex h-2.5 gap-[3px] overflow-hidden rounded-full">
              {a.available > 0n && <div className="bg-[#36d996]" style={{ flex: Number(a.available) }} />}
              {a.committed > 0n && <div className="bg-[#e8b44c]" style={{ flex: Number(a.committed) }} />}
              {a.reserve > 0n && <div className="bg-[#4a5650]" style={{ flex: Number(a.reserve) }} />}
            </div>
          )}
          <dl className="num m-0 grid grid-cols-2 gap-4 border-t border-white/10 pt-4 text-sm md:grid-cols-4">
            <div><dt className="text-xs text-[#a9c2b6]">Saldo real</dt><dd className="m-0 font-medium">{dinero(a.usable, moneda, { centimos: true })}</dd></div>
            <div><dt className="text-xs text-[#a9c2b6]">− Comprometido</dt><dd className="m-0 font-medium">{dinero(a.committed, moneda, { centimos: true })}</dd></div>
            <div><dt className="text-xs text-[#a9c2b6]">− Reserva</dt><dd className="m-0 font-medium">{dinero(a.reserve, moneda, { centimos: true })}</dd></div>
            <div><dt className="text-xs text-[#a9c2b6]">= Disponible</dt><dd className={`m-0 font-semibold ${enRiesgo ? "" : "text-[#36d996]"}`}>{dinero(a.available, moneda, { centimos: true })}</dd></div>
          </dl>
          {riesgo ? (
            <p className="num m-0 rounded-control bg-[#e8b44c]/10 px-3.5 py-2.5 text-sm text-[#e8b44c]">
              Próximo día de riesgo: {fecha(riesgo.date)} · saldo proyectado {dinero(riesgo.projected, moneda)}
            </p>
          ) : (
            <p className="m-0 flex items-center gap-1.5 text-sm text-[#a9c2b6]"><Icon name="check" size={14} strokeWidth={2.4} className="text-[#36d996]" />Sin días de riesgo en los próximos 30 días</p>
          )}
        </section>
      )}

      {a && (
        <div className="grid gap-4 md:grid-cols-2">
          {(["obligation", "income"] as const).map((tipo) => {
            const lista = proximos(tipo);
            return (
              <section key={tipo} className="rise rounded-card border border-border bg-card px-3 pt-4 pb-2">
                <h2 className="m-0 px-2 pb-2 text-base font-semibold">{tipo === "obligation" ? "Próximos pagos" : "Próximos ingresos"}</h2>
                {lista.length === 0 ? <p className="m-0 px-2 pb-3 text-sm text-muted">Nada en los próximos 30 días.</p> : (
                  <ul className="m-0 list-none p-0">
                    {lista.map((f) => (
                      <li key={f.id} className="grid grid-cols-[1fr_auto] rounded-control px-2 py-2.5 hover:bg-hover">
                        <span className="text-sm font-medium">{f.nombre}</span>
                        <span className={`num text-sm font-medium ${tipo === "income" ? "text-income" : "text-expense"}`}>{dinero(tipo === "income" ? f.amount : -f.amount, moneda, { signo: tipo === "income" })}</span>
                        <span className="text-xs text-muted">{fecha(f.effectiveDate)}{f.overdue ? " · atrasado" : ""}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </Pagina>
  );
}
