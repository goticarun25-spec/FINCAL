import { useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { addDays, endOfMonth, makeDateClamped, parseDate, parseDecimal, todayInTimeZone, type CurrencyCode } from "@fincal/engine";
import { uuidv7 } from "@fincal/data";
import { Aviso, Boton, BotonSecundario, Campo, Entrada, Segmentado } from "../components/Formulario.tsx";
import { Icon, type NombreIcono } from "../components/Icon.tsx";
import { useSesion } from "../lib/auth.tsx";
import { useDatos } from "../lib/datos.tsx";
import { VERSION_TERMINOS } from "../lib/config.ts";
import { dinero } from "../lib/formato.ts";

type Tipo = "income" | "expense";
type Frecuencia = "monthly" | "semimonthly";
interface Fijo { clave: number; tipo: Tipo; nombre: string; monto: string; frecuencia: Frecuencia; dia: string; dia1: string; dia2: string }

const TIPOS_CUENTA: { valor: string; texto: string; icono: NombreIcono; ayuda: string }[] = [
  { valor: "banco", texto: "Banco", icono: "cuentas", ayuda: "Cuenta de ahorro o corriente" },
  { valor: "efectivo", texto: "Efectivo", icono: "billetera", ayuda: "Lo que llevas encima" },
  { valor: "billetera", texto: "Billetera digital", icono: "tarjetas", ayuda: "Yape, Plin u otra" },
  { valor: "ahorro", texto: "Ahorros", icono: "escudo", ayuda: "No cuenta para gastar" },
];

const ZONA = (() => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Lima";
  } catch {
    return "America/Lima";
  }
})();

/** «1,500.50» o «1500,5» → céntimos. Devuelve null si no es un importe válido. */
function importe(texto: string): bigint | null {
  const limpio = texto.trim().replace(/\s/g, "").replace(/,(?=\d{3}(\D|$))/g, "").replace(",", ".");
  if (limpio === "") return null;
  try {
    const v = parseDecimal(limpio, 2);
    return v >= 0n ? v : null;
  } catch {
    return null;
  }
}

/** Primera fecha con ese día del mes, hoy o después (el día 31 se ajusta al último del mes). */
function proximaFecha(hoy: string, dia: number): string {
  const { year, month } = parseDate(hoy);
  const esteMes = makeDateClamped(year, month, dia);
  if (esteMes >= hoy) return esteMes;
  const siguiente = addDays(endOfMonth(hoy), 1);
  const p = parseDate(siguiente);
  return makeDateClamped(p.year, p.month, dia);
}

function Paso({ numero, total, titulo, ayuda, children }: { numero: number; total: number; titulo: string; ayuda: string; children: ReactNode }) {
  return (
    <section className="rise flex flex-col gap-4">
      <div className="flex items-center gap-2" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={`h-1 flex-1 rounded-full ${i < numero ? "bg-income" : "bg-border"}`} />
        ))}
      </div>
      <div>
        <div className="text-xs font-medium tracking-wide text-muted">PASO {numero} DE {total}</div>
        <h1 className="m-0 mt-1 text-2xl font-semibold">{titulo}</h1>
        <p className="m-0 mt-1 text-sm text-muted">{ayuda}</p>
      </div>
      {children}
    </section>
  );
}

function Opcion({ activo, onClick, titulo, ayuda }: { activo: boolean; onClick: () => void; titulo: string; ayuda?: string }) {
  return (
    <button type="button" role="radio" aria-checked={activo} onClick={onClick}
      className={`press flex cursor-pointer flex-col items-start gap-0.5 rounded-card bg-card px-4 py-3 text-left text-text ${activo ? "border-2 border-income" : "m-px border border-border hover:border-border-strong"}`}>
      <span className="font-medium">{titulo}</span>
      {ayuda && <span className="text-xs text-muted">{ayuda}</span>}
    </button>
  );
}

export function Bienvenida() {
  const navegar = useNavigate();
  const { session } = useSesion();
  const { repo, cambio, setDemo } = useDatos();
  const userId = session?.user.id ?? "";
  const perfil = repo?.get("profiles", userId);
  const necesitaTerminos = !perfil?.terms_accepted_at;

  const [paso, setPaso] = useState(0);
  const [acepta, setAcepta] = useState(false);
  const [moneda, setMoneda] = useState<CurrencyCode>("PEN");
  const [cuenta, setCuenta] = useState({ nombre: "Cuenta sueldo", tipo: "banco", saldo: "" });
  const [sinCuenta, setSinCuenta] = useState(false);
  const [tarjetas, setTarjetas] = useState<null | boolean>(null);
  const [tarjeta, setTarjeta] = useState({ nombre: "", deuda: "" });
  const [fijos, setFijos] = useState<Fijo[]>([
    { clave: 1, tipo: "income", nombre: "Sueldo", monto: "", frecuencia: "monthly", dia: "", dia1: "15", dia2: "31" },
    { clave: 2, tipo: "expense", nombre: "Alquiler", monto: "", frecuencia: "monthly", dia: "", dia1: "15", dia2: "31" },
    { clave: 3, tipo: "expense", nombre: "Luz, agua e internet", monto: "", frecuencia: "monthly", dia: "", dia1: "15", dia2: "31" },
  ]);
  const [reserva, setReserva] = useState<{ modo: "fixed" | "percent"; monto: string; porcentaje: string }>({ modo: "fixed", monto: "", porcentaje: "10" });
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  if (!repo) return <div role="status" className="p-8 text-sm text-muted">Abriendo tu base de datos…</div>;
  if (perfil?.onboarding_done === true) return <Navigate to="/" replace />;

  const hoy = todayInTimeZone(ZONA, new Date());
  const TOTAL = 5;
  const simbolo = moneda === "PEN" ? "S/" : "US$";
  const ingresosFijos = fijos.filter((f) => f.tipo === "income").reduce((s, f) => s + (importe(f.monto) ?? 0n), 0n);
  const sugerida = ingresosFijos > 0n ? ((ingresosFijos * 10n) / 100n / 5000n) * 5000n || 5000n : 50000n;

  const siguiente = () => {
    setError(null);
    if (paso === 0 && necesitaTerminos && !acepta) return setError("Para continuar debes aceptar los términos de uso y la política de privacidad.");
    if (paso === 2 && !sinCuenta) {
      if (!cuenta.nombre.trim()) return setError("Escribe un nombre para tu cuenta.");
      if (importe(cuenta.saldo) === null) return setError("Escribe el saldo que tiene hoy la cuenta (puede ser 0).");
    }
    if (paso === 3 && tarjetas === true && tarjeta.nombre.trim() && importe(tarjeta.deuda || "0") === null) return setError("Revisa la deuda de la tarjeta.");
    if (paso === 4) {
      for (const f of fijos) {
        if (!f.monto.trim()) continue;
        const dias = f.frecuencia === "semimonthly" ? [Number(f.dia1), Number(f.dia2)] : [Number(f.dia)];
        const diasOk = dias.every((d) => d >= 1 && d <= 31) && (dias.length === 1 || dias[0]! < dias[1]!);
        if (!f.nombre.trim() || importe(f.monto) === null || !diasOk) {
          return setError(f.frecuencia === "semimonthly"
            ? `Revisa «${f.nombre || "sin nombre"}»: nombre, monto y los dos días de pago (el primero antes que el segundo).`
            : `Revisa «${f.nombre || "sin nombre"}»: nombre, monto y día del mes (1 a 31).`);
        }
      }
    }
    setPaso(paso + 1);
  };

  const terminar = async () => {
    setError(null);
    const fijoReserva = importe(reserva.monto);
    const pct = Number(reserva.porcentaje);
    if (reserva.modo === "fixed" && reserva.monto.trim() && fijoReserva === null) return setError("Revisa el monto de la reserva.");
    if (reserva.modo === "percent" && !(pct >= 0 && pct <= 100)) return setError("El porcentaje debe estar entre 0 y 100.");
    setGuardando(true);
    try {
      const ahora = new Date().toISOString();
      await repo.upsert("profiles", userId, {
        base_currency: moneda,
        time_zone: ZONA,
        ...(necesitaTerminos ? { terms_version: VERSION_TERMINOS, terms_accepted_at: ahora } : {}),
      });
      let cuentaId: string | null = null;
      if (!sinCuenta) {
        cuentaId = uuidv7();
        await repo.upsert("accounts", cuentaId, {
          name: cuenta.nombre.trim().slice(0, 40), kind: cuenta.tipo, currency: moneda,
          opening_balance_minor: Number(importe(cuenta.saldo) ?? 0n), opening_date: hoy,
          include_in_available: cuenta.tipo !== "ahorro",
        });
      }
      if (tarjetas === true && tarjeta.nombre.trim()) {
        await repo.upsert("credit_cards", uuidv7(), {
          name: tarjeta.nombre.trim().slice(0, 40), currency: moneda,
          opening_debt_minor: Number(importe(tarjeta.deuda || "0") ?? 0n), opening_debt_date: hoy,
        });
      }
      if (cuentaId) {
        let principalAsignado = false;
        for (const f of fijos) {
          const monto = importe(f.monto);
          if (!monto || monto <= 0n) continue;
          const quincenal = f.frecuencia === "semimonthly";
          const dia = Number(f.dia);
          const d1 = Number(f.dia1);
          const d2 = Number(f.dia2);
          const inicio = quincenal ? [proximaFecha(hoy, d1), proximaFecha(hoy, d2)].sort()[0]! : proximaFecha(hoy, dia);
          const principal = f.tipo === "income" && !principalAsignado;
          if (principal) principalAsignado = true;
          await repo.upsert("recurring_rules", uuidv7(), {
            name: f.nombre.trim().slice(0, 60), direction: f.tipo, amount_minor: Number(monto), currency: moneda,
            source: "account", account_id: cuentaId, frequency: f.frecuencia, interval: 1,
            ...(quincenal ? { semimonthly_days: [d1, d2] } : { by_month_day: dia }),
            weekend_policy: "keep", start_date: inicio, status: "active", initial_status: "pending",
            is_primary_income: principal, ...(f.tipo === "income" ? { income_class: "ordinary" } : {}),
          });
        }
      }
      await repo.upsert("settings", userId, {
        cards_enabled: tarjetas === true,
        reserve_mode: reserva.modo,
        reserve_fixed_minor: reserva.modo === "fixed" ? Number(fijoReserva ?? 0n) : 0,
        reserve_percent_bp: reserva.modo === "percent" ? Math.round(pct * 100) : 0,
        reserve_floor_minor: 0,
      });
      await repo.upsert("profiles", userId, { onboarding_done: true });
      cambio();
      navegar("/", { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setGuardando(false);
    }
  };

  const navegacion = (opciones: { saltar?: () => void; final?: boolean } = {}) => (
    <div className="mt-2 flex flex-col gap-2.5">
      {error && <Aviso>{error}</Aviso>}
      {opciones.final ? <Boton type="button" onClick={terminar} cargando={guardando}>Terminar y ver cuánto puedo gastar</Boton>
        : <Boton type="button" onClick={siguiente}>Continuar</Boton>}
      <div className="flex justify-between">
        {paso > 0 ? <button type="button" onClick={() => { setError(null); setPaso(paso - 1); }} className="min-h-11 cursor-pointer border-0 bg-transparent text-sm text-muted">‹ Atrás</button> : <span />}
        {opciones.saltar && <button type="button" onClick={opciones.saltar} className="min-h-11 cursor-pointer border-0 bg-transparent text-sm text-info">Saltar este paso</button>}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-dvh justify-center px-5 py-10">
      <div className="flex w-full max-w-[440px] flex-col gap-6">
        {paso === 0 && (
          <section className="rise flex flex-col gap-5">
            <span aria-hidden="true" className="flex size-[72px] items-center justify-center self-center rounded-[20px] bg-primary text-[34px] font-semibold text-on-primary">F</span>
            <div className="text-center">
              <h1 className="m-0 text-2xl font-semibold">Bienvenido a FINCAL</h1>
              <p className="m-0 mt-2 text-soft">En 5 pasos cortos configuras tu cuenta, tus ingresos y gastos fijos y tu reserva. Puedes saltar cualquiera y completarlo después.</p>
            </div>
            {necesitaTerminos && (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-card border border-border bg-card p-4 text-sm text-soft">
                <input type="checkbox" checked={acepta} onChange={(e) => setAcepta(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-primary" />
                <span>Acepto los <Link to="/terminos" className="text-info underline underline-offset-2">términos de uso</Link> y la <Link to="/privacidad" className="text-info underline underline-offset-2">política de privacidad</Link>.</span>
              </label>
            )}
            {navegacion()}
            <div className="flex items-center gap-3 text-xs text-muted"><span className="h-px flex-1 bg-border" />o<span className="h-px flex-1 bg-border" /></div>
            <BotonSecundario onClick={() => { setDemo(true); navegar("/"); }}>Explorar con datos de demostración</BotonSecundario>
            <p className="-mt-3 m-0 text-center text-xs text-muted">No se guardan ni se mezclan con tus datos. Sales de la demostración con un toque.</p>
          </section>
        )}

        {paso === 1 && (
          <Paso numero={1} total={TOTAL} titulo="Tu moneda principal" ayuda="En ella se calcula tu reserva y el dinero que puedes gastar.">
            <div role="radiogroup" aria-label="Moneda principal" className="grid grid-cols-2 gap-2.5">
              <Opcion activo={moneda === "PEN"} onClick={() => setMoneda("PEN")} titulo="Soles (S/)" ayuda="Sol peruano" />
              <Opcion activo={moneda === "USD"} onClick={() => setMoneda("USD")} titulo="Dólares (US$)" ayuda="Dólar estadounidense" />
            </div>
            <p className="m-0 text-sm text-muted">Zona horaria detectada: <strong className="font-medium text-soft">{ZONA}</strong>. Define qué día es «hoy» en tus cálculos.</p>
            {navegacion()}
          </Paso>
        )}

        {paso === 2 && (
          <Paso numero={2} total={TOTAL} titulo="Tu primera cuenta" ayuda="La cuenta donde recibes tu sueldo o donde más usas tu dinero. Después puedes agregar otras.">
            {!sinCuenta && (
              <>
                <Campo etiqueta="Nombre" value={cuenta.nombre} maxLength={40} onChange={(e) => setCuenta({ ...cuenta, nombre: e.target.value })} />
                <div role="radiogroup" aria-label="Tipo de cuenta" className="grid grid-cols-2 gap-2.5">
                  {TIPOS_CUENTA.map((t) => {
                    const activo = cuenta.tipo === t.valor;
                    return (
                      <button key={t.valor} type="button" role="radio" aria-checked={activo} onClick={() => setCuenta({ ...cuenta, tipo: t.valor })}
                        className={`press flex cursor-pointer items-center gap-3 rounded-card bg-card px-3 py-3 text-left text-text ${activo ? "border-2 border-income" : "m-px border border-border hover:border-border-strong"}`}>
                        <span aria-hidden="true" className={`flex size-9 shrink-0 items-center justify-center rounded-[10px] ${activo ? "bg-income/15 text-income" : "bg-surface text-muted"}`}><Icon name={t.icono} size={18} /></span>
                        <span className="flex min-w-0 flex-col"><span className="text-sm font-medium">{t.texto}</span><span className="truncate text-xs text-muted">{t.ayuda}</span></span>
                      </button>
                    );
                  })}
                </div>
                <Campo etiqueta={`Saldo de hoy (${simbolo})`} inputMode="decimal" placeholder="0.00" value={cuenta.saldo} onChange={(e) => setCuenta({ ...cuenta, saldo: e.target.value })} />
                <p className="-mt-2 m-0 text-xs text-muted">Escríbelo como aparece hoy en tu banco o tu billetera. Nunca te pediremos claves ni números de cuenta.</p>
              </>
            )}
            {sinCuenta && <Aviso tipo="info">Sin una cuenta no podremos calcular cuánto puedes gastar ni guardar tus ingresos y gastos fijos. Puedes agregarla después en Cuentas.</Aviso>}
            {navegacion(sinCuenta ? {} : { saltar: () => { setSinCuenta(true); setPaso(3); } })}
          </Paso>
        )}

        {paso === 3 && (
          <Paso numero={3} total={TOTAL} titulo="¿Usas tarjetas de crédito?" ayuda="Si dices que sí, activamos el módulo de tarjetas. Se puede cambiar en Ajustes.">
            <div role="radiogroup" aria-label="Tarjetas de crédito" className="grid grid-cols-2 gap-2.5">
              <Opcion activo={tarjetas === true} onClick={() => setTarjetas(true)} titulo="Sí, uso tarjetas" />
              <Opcion activo={tarjetas === false} onClick={() => setTarjetas(false)} titulo="No" />
            </div>
            {tarjetas === true && (
              <>
                <Campo etiqueta="Nombre de la tarjeta (opcional)" placeholder="Tarjeta principal" maxLength={40} value={tarjeta.nombre} onChange={(e) => setTarjeta({ ...tarjeta, nombre: e.target.value })} />
                <Campo etiqueta={`¿Cuánto debes hoy? (${simbolo})`} inputMode="decimal" placeholder="0.00" value={tarjeta.deuda} onChange={(e) => setTarjeta({ ...tarjeta, deuda: e.target.value })} />
                <p className="-mt-2 m-0 flex items-center gap-2 text-xs text-muted"><Icon name="escudo" size={14} />FINCAL nunca te pedirá el número de tu tarjeta, el código de seguridad ni tus claves.</p>
              </>
            )}
            {navegacion({ saltar: () => { setTarjetas(null); setPaso(4); } })}
          </Paso>
        )}

        {paso === 4 && (
          <Paso numero={4} total={TOTAL} titulo="Ingresos y gastos fijos" ayuda="Lo que se repite cada mes. Con esto FINCAL sabe qué dinero ya está comprometido. Deja en blanco lo que no tengas.">
            {sinCuenta ? <Aviso tipo="info">Necesitas una cuenta para guardar tus ingresos y gastos fijos. Puedes agregarlos después en Recurrentes.</Aviso> : (
              <div className="flex flex-col gap-3">
                {fijos.map((f, i) => {
                  const cambiar = (cambios: Partial<Fijo>) => setFijos(fijos.map((x) => (x.clave === f.clave ? { ...x, ...cambios } : x)));
                  return (
                    <div key={f.clave} className="flex flex-col gap-3 rounded-card border border-border bg-card p-3.5">
                      <div className="flex items-center gap-2">
                        <div className="flex-1">
                          <Segmentado etiqueta="Tipo" valor={f.tipo} onChange={(tipo) => cambiar({ tipo })}
                            opciones={[{ valor: "income", texto: "Ingreso" }, { valor: "expense", texto: "Gasto" }] as const}
                            tono={(v) => (v === "income" ? "text-income" : "text-expense")} />
                        </div>
                        <button type="button" aria-label={`Quitar ${f.nombre || "este"}`} onClick={() => setFijos(fijos.filter((x) => x.clave !== f.clave))}
                          className="press flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border border-border bg-transparent text-muted hover:text-text"><Icon name="cerrar" size={16} /></button>
                      </div>
                      <Entrada etiqueta="Nombre" value={f.nombre} maxLength={60} placeholder="Por ejemplo: Sueldo" onChange={(e) => cambiar({ nombre: e.target.value })} />
                      <div className="flex flex-col gap-1">
                        <span className="text-xs text-muted">¿Cada cuánto?</span>
                        <Segmentado etiqueta="Frecuencia" valor={f.frecuencia} onChange={(frecuencia) => cambiar({ frecuencia })}
                          opciones={[{ valor: "monthly", texto: "Mensual" }, { valor: "semimonthly", texto: "Quincenal" }] as const} />
                      </div>
                      {f.frecuencia === "monthly" ? (
                        <div className="grid grid-cols-2 gap-2.5">
                          <Entrada etiqueta={`Monto (${simbolo})`} inputMode="decimal" placeholder="0.00" value={f.monto} className="num" onChange={(e) => cambiar({ monto: e.target.value })} />
                          <Entrada etiqueta="Día del mes" inputMode="numeric" placeholder="1 a 31" value={f.dia} className="num" onChange={(e) => cambiar({ dia: e.target.value.replace(/\D/g, "").slice(0, 2) })} />
                        </div>
                      ) : (
                        <div className="flex flex-col gap-2.5">
                          <Entrada etiqueta={`Monto de cada quincena (${simbolo})`} inputMode="decimal" placeholder="0.00" value={f.monto} className="num" onChange={(e) => cambiar({ monto: e.target.value })} />
                          <div className="grid grid-cols-2 gap-2.5">
                            <Entrada etiqueta="Primer pago (día)" inputMode="numeric" value={f.dia1} className="num" onChange={(e) => cambiar({ dia1: e.target.value.replace(/\D/g, "").slice(0, 2) })} />
                            <Entrada etiqueta="Segundo pago (día)" inputMode="numeric" value={f.dia2} className="num" onChange={(e) => cambiar({ dia2: e.target.value.replace(/\D/g, "").slice(0, 2) })} />
                          </div>
                          <span className="text-xs text-muted">El 31 significa «fin de mes»: en meses más cortos se usa el último día.</span>
                        </div>
                      )}
                      {f.tipo === "income" && fijos.findIndex((x) => x.tipo === "income") === i && (
                        <span className="flex items-center gap-1.5 text-xs text-muted"><Icon name="check" size={12} strokeWidth={2.6} className="text-income" />Ingreso principal: FINCAL calcula lo comprometido hasta que llegue.</span>
                      )}
                    </div>
                  );
                })}
                <BotonSecundario onClick={() => setFijos([...fijos, { clave: Date.now(), tipo: "expense", nombre: "", monto: "", frecuencia: "monthly", dia: "", dia1: "15", dia2: "31" }])}>+ Agregar otro</BotonSecundario>
              </div>
            )}
            {navegacion({ saltar: () => setPaso(5) })}
          </Paso>
        )}

        {paso === 5 && (
          <Paso numero={5} total={TOTAL} titulo="Tu reserva de seguridad" ayuda="Un colchón que FINCAL nunca te ofrece como dinero disponible. Te avisa si un gasto te haría tocarlo.">
            <div role="radiogroup" aria-label="Tipo de reserva" className="grid grid-cols-2 gap-2.5">
              <Opcion activo={reserva.modo === "fixed"} onClick={() => setReserva({ ...reserva, modo: "fixed" })} titulo="Monto fijo" />
              <Opcion activo={reserva.modo === "percent"} onClick={() => setReserva({ ...reserva, modo: "percent" })} titulo="Porcentaje" ayuda="de tus ingresos del mes" />
            </div>
            {reserva.modo === "fixed" ? (
              <>
                <Campo etiqueta={`Monto (${simbolo})`} inputMode="decimal" placeholder={String(Number(sugerida) / 100)} value={reserva.monto} onChange={(e) => setReserva({ ...reserva, monto: e.target.value })} />
                <button type="button" onClick={() => setReserva({ ...reserva, monto: String(Number(sugerida) / 100) })}
                  className="-mt-2 cursor-pointer self-start border-0 bg-transparent p-0 text-sm text-info">Usar la sugerencia: {dinero(sugerida, moneda)}</button>
              </>
            ) : (
              <Campo etiqueta="Porcentaje (%)" inputMode="decimal" value={reserva.porcentaje} onChange={(e) => setReserva({ ...reserva, porcentaje: e.target.value })} />
            )}
            {navegacion({ final: true, saltar: () => { setReserva({ modo: "fixed", monto: "0", porcentaje: "0" }); } })}
          </Paso>
        )}
      </div>
    </div>
  );
}
