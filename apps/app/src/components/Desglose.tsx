import { Link } from "react-router";
import { addDays, type CurrencyCode } from "@fincal/engine";
import { Hoja } from "./Hoja.tsx";
import { Icon } from "./Icon.tsx";
import type { Calculo } from "../lib/calculo.ts";
import { dinero, fecha } from "../lib/formato.ts";

function Paso({ signo, titulo, monto, color = "", children }: { signo: string; titulo: string; monto: string; color?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-t border-border py-3">
      <div className="num flex justify-between gap-3 text-[15px]">
        <span><span aria-hidden="true" className="inline-block w-[18px] text-muted">{signo}</span>{titulo}</span>
        <strong className={`font-semibold ${color}`}>{monto}</strong>
      </div>
      {children}
    </div>
  );
}

function Sub({ filas }: { filas: { id: string; a: string; b: string }[] }) {
  return (
    <ul className="num m-0 ml-[18px] flex list-none flex-col gap-0.5 p-0 text-[13px] text-muted">
      {filas.map((f) => <li key={f.id} className="flex justify-between gap-3"><span className="min-w-0 truncate">{f.a}</span><span className="shrink-0">{f.b}</span></li>)}
    </ul>
  );
}

/**
 * «¿De dónde sale?» (paso 7.2, O3): D = U − C − Q explicado con los datos del motor, qué lo
 * limita (horizonte o la ventana de 92 días, B1) y el sueldo no recibido (R6.3).
 */
export function Desglose({ calculo, moneda, onCerrar }: { calculo: Calculo; moneda: CurrencyCode; onCerrar: () => void }) {
  const base = calculo.snapshot.byCurrency[moneda];
  if (!base) return null;
  const a = base.available;
  const $ = (v: bigint, c = true) => dinero(v, moneda, { centimos: c });
  const nombre = (id: string) => {
    const p = id.split(":");
    return calculo.nombres.get(id.startsWith("virtual:") ? p[1]! : id) || calculo.nombres.get(p[0] ?? "") || "Pago";
  };
  const principal = calculo.input.options.primaryIncomeRuleIds[0];
  const sueldo = (principal && calculo.nombres.get(principal)?.toLowerCase()) || "ingreso principal";
  const finHorizonte = a.horizon.reason === "next-primary-income" ? `Pagos hasta tu ${sueldo} del ${fecha(addDays(a.horizon.end, 1))}`
    : a.horizon.reason === "primary-income-expected-today" ? `Pagos hasta que llegue tu ${sueldo} de hoy`
    : a.horizon.reason === "primary-income-missing" ? `Pagos hasta tu próximo ${sueldo}`
    : `Pagos hasta el ${fecha(a.horizon.end)}`;
  const cuentas = base.accounts.filter((x) => x.account.includeInAvailable && x.account.status === "active" && x.balance !== null);
  const pagos = [...a.committedFlows].sort((x, y) => x.dueDate.localeCompare(y.dueDate));
  const sinLimite = a.usable - a.committed - a.undatedDebt - a.reserve;
  const limitado = a.limitedBy === "projection";
  // Lo que pesa el día más bajo de la ventana (B1): los pagos de ese día.
  const delDiaBajo = base.flows.filter((f) => f.kind === "obligation" && f.effectiveDate === a.lowestProjection.date).map((f) => nombre(f.id));

  return (
    <Hoja titulo={`¿De dónde sale ${dinero(a.available, moneda)}?`} onCerrar={onCerrar}>
      <p className="m-0 text-sm text-muted">Lo que tienes hoy, menos lo que ya debes pagar antes de tu próximo ingreso, menos tu reserva.</p>
      {a.horizon.reason === "primary-income-missing" && (
        <div className="num rounded-card border border-expense/30 bg-expense/8 px-3.5 py-3 text-sm">
          Tu {sueldo} del {a.horizon.missingPrimaryDates.map((d) => fecha(d)).join(", ")} no llegó: FINCAL aparta los pagos hasta el siguiente. Si ya lo cobraste, márcalo como cobrado.
        </div>
      )}
      <div>
        <Paso signo="" titulo="Saldo real" monto={$(a.usable)}>
          <Sub filas={cuentas.map((x) => ({ id: x.account.id, a: calculo.nombres.get(x.account.id) || "Cuenta", b: $(x.balance!) }))} />
        </Paso>
        <Paso signo="−" titulo={finHorizonte} monto={$(a.committed)}>
          {pagos.length > 0 ? <Sub filas={pagos.map((f) => ({ id: f.id, a: `${nombre(f.id)} · ${fecha(f.dueDate)}`, b: dinero(f.amount, moneda) }))} />
            : <span className="ml-[18px] text-[13px] text-muted">No vence nada antes.</span>}
        </Paso>
        {a.undatedDebt > 0n && (
          <Paso signo="−" titulo="Deuda de tarjeta sin fecha de pago" monto={$(a.undatedDebt)}>
            <Link to="/tarjetas" className="ml-[18px] flex min-h-11 items-center text-[13px] text-info">Agrégale su día de pago</Link>
          </Paso>
        )}
        <Paso signo="−" titulo={`Reserva de seguridad${base.reserve.provisional ? " (provisional)" : ""}`} monto={$(a.reserve)}>
          <Link to="/ajustes" className="ml-[18px] flex min-h-11 items-center text-[13px] text-info">Cambiar la reserva</Link>
        </Paso>
        {limitado && <Paso signo="=" titulo="Alcanzaría para" monto={$(sinLimite > 0n ? sinLimite : 0n)} color="text-muted" />}
      </div>
      {limitado && (
        <div className="num flex flex-col gap-1 rounded-card border border-warning/30 bg-warning/8 px-3.5 py-3">
          <span className="text-xs font-semibold text-warning">Limitado por: {delDiaBajo.length ? `${[...new Set(delDiaBajo)].join(" y ")} del ${fecha(a.lowestProjection.date)}` : `el ${fecha(a.lowestProjection.date)}`}</span>
          <span className="text-sm">Aunque recibas tus ingresos confirmados, el {fecha(a.lowestProjection.date)} tu saldo quedaría en {dinero(a.lowestProjection.value, moneda)}. Por eso hoy puedes gastar {dinero(a.available, moneda)}{sinLimite > a.available ? `, no ${dinero(sinLimite, moneda)}` : ""}.</span>
          <Link to={`/calendario?fecha=${a.lowestProjection.date}`} className="flex min-h-11 items-center text-[13px] text-info">Ver el {fecha(a.lowestProjection.date)} en el calendario</Link>
        </div>
      )}
      <div className="num flex justify-between border-t border-border pt-3 text-base font-semibold">
        <span>Puedes gastar hoy</span><span className={a.available > 0n ? "text-income" : "text-warning"}>{$(a.available)}</span>
      </div>
      {a.shortfall > 0n && <p className="num m-0 -mt-2 text-sm text-warning">Te faltan {dinero(a.shortfall, moneda)} para cubrir todo lo apartado.</p>}
      {base.borrowedInAvailable > 0n && <p className="num m-0 text-xs text-muted">{dinero(base.borrowedInAvailable, moneda)} de esto es dinero prestado (un préstamo o efectivo de tarjeta de los últimos 30 días).</p>}
      <p className="num m-0 flex items-start gap-2 text-xs text-muted">
        <Icon name="info" size={16} className="shrink-0 text-info" />
        <span>Ningún ingreso futuro suma aquí, ni siquiera el sueldo: solo marca hasta dónde se apartan los pagos. También revisamos los próximos 92 días: lo más bajo será {dinero(a.lowestProjection.value, moneda)} el {fecha(a.lowestProjection.date)}{a.lowestProjection.value >= a.reserve ? ", sobre tu reserva" : ", bajo tu reserva"}.</span>
      </p>
    </Hoja>
  );
}
