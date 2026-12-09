import { TarjetaInstalar } from "../components/Instalar.tsx";
import { useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router";
import { Desglose } from "../components/Desglose.tsx";
import { GraficoSaldo } from "../components/GraficoSaldo.tsx";
import { addDays, endOfMonth, type CurrencyCode } from "@fincal/engine";
import { Cabecera } from "../components/Cabecera.tsx";
import { Icon } from "../components/Icon.tsx";
import { Pagina } from "../components/Pagina.tsx";
import { useCalculo } from "../lib/calculo.ts";
import { useDatos } from "../lib/datos.tsx";
import { useTarjetas } from "../lib/tarjetas.ts";
import { usePrestamos } from "../lib/prestamos.ts";
import { dinero, fecha } from "../lib/formato.ts";
import { type AlertaVista } from "../lib/alertas.ts";
import { useAlertas } from "../lib/useAlertas.ts";

const hoyTexto = new Intl.DateTimeFormat("es-PE", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());

const COLOR_ALERTA = { critical: "border-l-expense text-expense", warning: "border-l-warning text-warning", info: "border-l-info text-info" } as const;
const ETIQUETA_ALERTA = { critical: "Urgente", warning: "Atención", info: "Aviso" } as const;

export function TarjetaAlerta({ a, children }: { a: AlertaVista; children?: React.ReactNode }) {
  return (
    <article className={`num flex flex-col gap-2 rounded-card border border-l-[3px] border-border bg-card px-3.5 py-3 ${COLOR_ALERTA[a.gravedad].split(" ")[0]}`}>
      <div className="flex flex-col">
        <span className={`text-xs font-semibold ${COLOR_ALERTA[a.gravedad].split(" ")[1]}`}>{ETIQUETA_ALERTA[a.gravedad]}</span>
        <h3 className="m-0 text-sm font-semibold">{a.titulo}</h3>
        <p className="m-0 mt-0.5 text-xs text-muted">{a.detalle}</p>
      </div>
      <div className="flex justify-end gap-1">
        {children}
        <Link to={a.accion.ruta} className="press flex min-h-11 items-center rounded-control border border-border px-3.5 text-[13px] font-medium text-text hover:border-border-strong">{a.accion.texto}</Link>
      </div>
    </article>
  );
}

/** Una cifra del resumen del mes (sección «Inicio» de la especificación). */
function Cifra({ titulo, valor, sub, color = "", cursiva = false, ruta }: { titulo: string; valor: string; sub: string; color?: string; cursiva?: boolean; ruta?: string }) {
  const clase = "num flex min-w-0 flex-col gap-0.5 rounded-card border border-border bg-card px-3.5 py-3 text-text";
  const cuerpo = <><span className="text-xs text-muted">{titulo}</span><span className={`text-xl font-semibold ${color} ${cursiva ? "italic" : ""}`}>{valor}</span><span className="text-xs text-muted">{sub}</span></>;
  return ruta ? <Link to={ruta} className={`press ${clase} hover:border-border-strong`}>{cuerpo}</Link> : <div className={clase}>{cuerpo}</div>;
}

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
  const tarjetas = useTarjetas();
  const prestamos = usePrestamos();
  // «¿De dónde sale?» también se abre desde una alerta (/?desglose=1).
  const [params, setParams] = useSearchParams();
  const [desglose, setDesglose] = useState(params.get("desglose") === "1");
  const cerrarDesglose = () => { setDesglose(false); if (params.has("desglose")) setParams({}, { replace: true }); };
  // Todos los hooks antes del return anticipado: si no, React falla al pasar a la bienvenida
  // (error #300, lo encontró la prueba integral con una cuenta nueva).
  const todasAlertas = useAlertas();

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
      .map((f) => ({ ...f, nombre: calculo?.nombres.get(f.recurringRuleId ?? f.id) || calculo?.nombres.get(f.id.split(":")[0] ?? "") || (tipo === "income" ? "Ingreso" : "Pago") }));

  // Deudas (E11): se muestran aparte; nunca se restan del saldo real.
  const deudaTarjetas = tarjetas?.porMoneda.find((r) => r.moneda === moneda) ?? null;
  const capitalPrestamos = prestamos?.porMoneda.find((r) => r.moneda === moneda)?.capital ?? 0n;
  const hayTarjetas = (deudaTarjetas?.deuda ?? 0n) > 0n;
  const moduloTarjetas = tarjetas?.activo ?? false;
  const deTarjetas = (a?.committedFlows ?? []).filter((f) => calculo?.input.data.cards.some((c) => f.id.startsWith(`${c.id}:`))).reduce((s, f) => s + f.amount, 0n);
  const reglaPrincipal = a?.horizon.reason === "next-primary-income" ? calculo?.input.options.primaryIncomeRuleIds[0] : undefined;
  const nombrePrincipal = reglaPrincipal ? calculo?.nombres.get(reglaPrincipal) : undefined;
  const prestado = base?.borrowedInAvailable ?? 0n;

  // Resumen del mes: lo realizado y lo que falta hasta fin de mes.
  const finMes = calculo ? endOfMonth(calculo.hoy) : "";
  const delMes = (tipo: "obligation" | "income") => (base?.flows ?? []).filter((f) => f.kind === tipo && f.effectiveDate <= finMes);
  const porCobrar = delMes("income");
  const porPagar = delMes("obligation").reduce((s, f) => s + f.amount, 0n);
  const nCuentas = calculo?.input.data.accounts.filter((c) => c.currency === moneda && c.status !== "archived" && c.includeInAvailable).length ?? 0;
  // La parte de tarjetas del comprometido lleva otro tono en la barra (sección «Cambios en Inicio»).
  const tarjetasEnBarra = deTarjetas + (a?.undatedDebt ?? 0n);
  // En Inicio el faltante ya se ve en «Puedes gastar hoy»; el resto, hasta 3 (sección «Inicio»).
  const alertas = todasAlertas.visibles.filter((x) => !x.clave.startsWith("shortfall:"));

  return (
    <Pagina>
      <Cabecera titulo="Hola" subtitulo={hoyTexto.charAt(0).toUpperCase() + hoyTexto.slice(1)}>
        <Link to="/alertas" aria-label={`Alertas${todasAlertas.visibles.length ? `: ${todasAlertas.visibles.length} ${todasAlertas.visibles.length === 1 ? "nueva" : "nuevas"}` : ""}`}
          className="press relative flex size-11 items-center justify-center rounded-full border border-border text-text md:hidden">
          <Icon name="campana" size={18} />
          {todasAlertas.visibles.length > 0 && <span aria-hidden="true" className="num absolute -top-0.5 -right-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-info px-1 text-[11px] font-semibold text-bg">{todasAlertas.visibles.length}</span>}
        </Link>
      </Cabecera>
      <TarjetaInstalar />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      {!a ? <Vacio /> : (
        <section aria-labelledby="disp"
          className={`rise flex flex-col gap-5 rounded-card border p-6 text-[#f1f5f2] md:p-7 ${enRiesgo
            ? "border-[#e8b44c]/35 bg-[#2B2312] text-[#F6EBD5] shadow-[0_0_20px_-6px_rgba(232,180,76,.14)]"
            : "border-[#36d996]/22 bg-hero shadow-[0_0_20px_-6px_rgba(54,217,150,.12)]"}`}>
          <div className="flex items-start gap-4">
            <span aria-hidden="true" className={`flex size-12 shrink-0 items-center justify-center rounded-[10px] border ${enRiesgo ? "border-[#e8b44c]/25 bg-[#e8b44c]/12 text-[#e8b44c]" : "border-[#36d996]/20 bg-[#36d996]/10 text-[#36d996]"}`}>
              <Icon name="billetera" size={24} />
            </span>
            <div>
              <h2 id="disp" className={`m-0 text-sm font-medium ${enRiesgo ? "text-[#D9C7A2]" : "text-[#a9c2b6]"}`}>Puedes gastar hoy</h2>
              <div className={`num text-[32px] font-semibold leading-tight tracking-tight md:text-[40px] ${enRiesgo ? "text-[#F2C96B]" : "text-[#36d996]"}`}>{dinero(a.available, moneda, { centimos: true })}</div>
              {a.shortfall > 0n && (
                <p className="num m-0 mt-1 text-sm font-semibold">
                  Te faltan {dinero(a.shortfall, moneda)}{a.limitedBy === "horizon" && a.horizon.reason === "next-primary-income"
                    ? ` para lo que vence antes de ${nombrePrincipal ? `tu ${nombrePrincipal.toLowerCase()}` : "tu próximo ingreso"} del ${fecha(addDays(a.horizon.end, 1))}`
                    : ` para cubrir lo que vence (el ${fecha(a.lowestProjection.date)} tu saldo no alcanza)`}
                </p>
              )}
            </div>
          </div>
          {a.usable > 0n && (
            <div role="img" aria-label={`Disponible ${dinero(a.available, moneda)}, pagos apartados ${dinero(a.committed + a.undatedDebt, moneda)}${tarjetasEnBarra > 0n ? ` (${dinero(tarjetasEnBarra, moneda)} de tarjetas)` : ""}, reserva ${dinero(a.reserve, moneda)}`}
              className="flex h-2.5 gap-[3px] overflow-hidden rounded-full">
              {a.available > 0n && <div className="bg-[#36d996]" style={{ flex: Number(a.available) }} />}
              {a.committed + a.undatedDebt - tarjetasEnBarra > 0n && <div className="bg-[#e8b44c]" style={{ flex: Number(a.committed + a.undatedDebt - tarjetasEnBarra) }} />}
              {tarjetasEnBarra > 0n && <div className="bg-[#b9832a]" style={{ flex: Number(tarjetasEnBarra) }} />}
              {a.reserve > 0n && <div className="bg-[#4a5650]" style={{ flex: Number(a.reserve) }} />}
            </div>
          )}
          <ul className={`num m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs ${enRiesgo ? "text-[#D9C7A2]" : "text-[#a9c2b6]"}`}>
            <li className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-[2px] bg-[#36d996]" />Disponible {dinero(a.available, moneda)}</li>
            <li className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-[2px] bg-[#e8b44c]" />{a.horizon.reason === "next-primary-income" ? "Pagos hasta el sueldo" : "Pagos apartados"} {dinero(a.committed + a.undatedDebt, moneda)}{tarjetasEnBarra > 0n && <> (incluye {dinero(tarjetasEnBarra, moneda)} de tarjetas<span aria-hidden="true" className="ml-1 inline-block size-2 rounded-[2px] bg-[#b9832a]" />)</>}</li>
            <li className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-[2px] bg-[#4a5650]" />Reserva {dinero(a.reserve, moneda)}</li>
          </ul>
          {prestado > 0n && (
            <p className="num m-0 text-xs text-[#a9c2b6]">{dinero(prestado, moneda)} de lo que puedes gastar es dinero prestado (un préstamo o efectivo de tarjeta de los últimos 30 días).</p>
          )}
          {riesgo ? (
            <p className="num m-0 rounded-control bg-[#e8b44c]/10 px-3.5 py-2.5 text-sm text-[#e8b44c]">
              Próximo día de riesgo: {fecha(riesgo.date)} · saldo proyectado {dinero(riesgo.projected, moneda)}
            </p>
          ) : (
            <p className="m-0 flex items-center gap-1.5 text-sm text-[#a9c2b6]"><Icon name="check" size={14} strokeWidth={2.4} className="text-[#36d996]" />Sin días de riesgo en los próximos 30 días</p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setDesglose(true)}
              className={`press min-h-11 cursor-pointer rounded-control border bg-transparent text-sm font-medium ${enRiesgo ? "border-[#e8b44c]/35 text-[#F6EBD5]" : "border-white/15 text-[#f1f5f2]"}`}>¿De dónde sale?</button>
            <Link to="/simulador"
              className={`press flex min-h-11 items-center justify-center gap-2 rounded-control border text-sm font-medium ${enRiesgo ? "border-[#e8b44c]/35 text-[#F6EBD5]" : "border-white/15 text-[#f1f5f2]"}`}><Icon name="simular" size={16} />Simular una compra</Link>
          </div>
        </section>
      )}

      {a && calculo && <GraficoSaldo calculo={calculo} moneda={moneda} />}
      </div>

      {a && base && (
        <section aria-label="Resumen del mes" className="rise grid grid-cols-2 gap-2 md:grid-cols-4">
          <Cifra titulo="Saldo real" valor={dinero(a.usable, moneda)} sub={`en ${nCuentas} ${nCuentas === 1 ? "cuenta" : "cuentas"}`} ruta="/cuentas" />
          <Cifra titulo="Ingresos del mes" valor={dinero(base.month.totals.income, moneda)} color="text-income"
            sub={porCobrar.length > 0 ? `${dinero(porCobrar.reduce((s, f) => s + f.amount, 0n), moneda)} por cobrar${porCobrar.length === 1 ? ` el ${fecha(porCobrar[0]!.effectiveDate)}` : ""}` : "nada por cobrar"} />
          <Cifra titulo="Gastos del mes" valor={dinero(base.month.totals.expenses, moneda)} color="text-expense" sub={porPagar > 0n ? `${dinero(porPagar, moneda)} por pagar` : "nada por pagar"} />
          <Cifra titulo={`Al ${fecha(finMes)}`} valor={dinero(base.endOfMonthProjection, moneda)} sub="proyectado" cursiva color={base.endOfMonthProjection < 0n ? "text-expense" : ""} />
        </section>
      )}

      {alertas.length > 0 && (
        <section aria-labelledby="alertas-inicio" className="rise flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <h2 id="alertas-inicio" className="m-0 text-base font-semibold">Alertas</h2>
            <Link to="/alertas" className="flex min-h-11 items-center text-[13px] text-info">Ver todas</Link>
          </div>
          <div className="grid gap-2 md:grid-cols-3">{alertas.slice(0, 3).map((x) => (
            <TarjetaAlerta key={x.clave} a={x}>{x.ocultable && <button type="button" onClick={() => todasAlertas.ocultar(x.clave)} className="press min-h-11 cursor-pointer rounded-control border-0 bg-transparent px-3 text-[13px] text-muted hover:text-text">Entendido</button>}</TarjetaAlerta>
          ))}</div>
          {alertas.length > 3 && <p className="m-0 text-xs text-muted">Y {alertas.length - 3} más en los próximos 92 días.</p>}
        </section>
      )}

      {a && moduloTarjetas && (hayTarjetas || capitalPrestamos > 0n) && (
        <div className="rise flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
            {hayTarjetas && deudaTarjetas && (
              <Link to="/tarjetas" className="press num flex flex-col gap-0.5 rounded-card border border-border bg-card px-4 py-3 text-text hover:border-border-strong">
                <span className="flex items-center gap-1.5 text-xs text-muted"><Icon name="tarjetas" size={14} />Deuda de tarjetas</span>
                <span className="text-xl font-semibold">{dinero(deudaTarjetas.deuda, moneda)}</span>
                {deudaTarjetas.proximo && <span className="text-xs text-warning">{dinero(deudaTarjetas.proximo.monto, moneda)} vence el {fecha(deudaTarjetas.proximo.fecha)}</span>}
              </Link>
            )}
            {capitalPrestamos > 0n && (
              <Link to="/prestamos" className="press num flex flex-col gap-0.5 rounded-card border border-border bg-card px-4 py-3 text-text hover:border-border-strong">
                <span className="flex items-center gap-1.5 text-xs text-muted"><Icon name="billetera" size={14} />Préstamos (capital)</span>
                <span className="text-xl font-semibold">{dinero(capitalPrestamos, moneda)}</span>
                <span className="text-xs text-muted">solo la cuota se aparta</span>
              </Link>
            )}
            <div className="num flex flex-col gap-0.5 rounded-card border border-border bg-card px-4 py-3">
              <span className="text-xs text-muted">Saldo real</span>
              <span className="text-xl font-semibold">{dinero(a.usable, moneda)}</span>
              <span className="text-xs text-muted">en tus cuentas</span>
            </div>
          </div>
          <p className="num m-0 text-center text-xs text-muted">Saldo neto: {dinero(a.usable - (deudaTarjetas?.deuda ?? 0n) - capitalPrestamos, moneda)} (lo que tienes menos lo que debes{hayTarjetas && capitalPrestamos > 0n ? " en tarjetas y préstamos" : hayTarjetas ? " en tarjetas" : " en préstamos"})</p>
          {(deudaTarjetas?.sinFecha ?? 0n) > 0n && (
            <p className="num m-0 text-xs text-muted">La deuda de tarjeta sin fecha de pago ({dinero(deudaTarjetas!.sinFecha, moneda)}) se reserva completa. <Link to="/tarjetas" className="text-info underline underline-offset-2">Agrégale su día de pago</Link> para ubicarla en el calendario.</p>
          )}
        </div>
      )}
      {a && !moduloTarjetas && hayTarjetas && (
        <Link to="/tarjetas" className="rise num flex min-h-12 items-center justify-between gap-3 rounded-card border border-warning/30 bg-warning/8 px-4 py-3 text-sm text-text">
          <span>Tienes {dinero(deudaTarjetas!.deuda, moneda)} por pagar en tarjetas.</span><span className="shrink-0 text-info">Ver y pagar ›</span>
        </Link>
      )}
      {a && !moduloTarjetas && !hayTarjetas && capitalPrestamos > 0n && (
        <Link to="/prestamos" className="rise num flex min-h-12 items-center justify-between gap-3 rounded-card border border-border bg-card px-4 py-3 text-sm text-text">
          <span>Préstamos: debes {dinero(capitalPrestamos, moneda)} de capital.</span><span className="shrink-0 text-info">Ver ›</span>
        </Link>
      )}

      {a && (
        <div className="grid gap-4 md:grid-cols-2">
          {(["obligation", "income"] as const).map((tipo) => {
            const lista = proximos(tipo);
            return (
              <section key={tipo} className="rise rounded-card border border-border bg-card px-3 pt-4 pb-2">
                <div className="flex items-center justify-between px-2">
                  <h2 className="m-0 text-base font-semibold">{tipo === "obligation" ? "Próximos pagos" : "Próximos ingresos"}</h2>
                  <Link to="/calendario?vista=agenda" className="flex min-h-11 items-center text-[13px] text-info">Ver todos</Link>
                </div>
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
      {desglose && calculo && <Desglose calculo={calculo} moneda={moneda} onCerrar={cerrarDesglose} />}
    </Pagina>
  );
}
