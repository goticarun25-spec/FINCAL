import { useState } from "react";
import { type CivilDate } from "@fincal/engine";
import { leerImporte, uuidv7 } from "@fincal/data";
import { Hoja } from "./Hoja.tsx";
import { Aviso } from "./Formulario.tsx";
import { useFuente } from "../lib/calculo.ts";
import { useDatos } from "../lib/datos.tsx";
import { useAviso } from "../lib/aviso.tsx";
import { dinero, fecha as fechaCorta } from "../lib/formato.ts";
import type { TarjetaVista, Vencimiento } from "../lib/tarjetas.ts";

const claseEntrada = "min-h-11 rounded-control border border-border bg-card px-3 text-base text-text outline-none focus:border-income";
/** «Intereses y comisiones» (categoría del sistema). */
const CATEGORIA_COMISIONES = "0fca0000-0000-4000-8000-00000000010c";

function Pildora({ activo, children, onClick }: { activo: boolean; children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={activo} onClick={onClick}
      className={`press min-h-11 cursor-pointer rounded-full border px-3.5 text-sm ${activo ? "border-income bg-income/10 font-medium text-text" : "border-border bg-transparent text-soft"}`}>{children}</button>
  );
}

const Guardar = ({ texto, onClick }: { texto: string; onClick: () => void }) => (
  <button type="button" onClick={onClick} className="press min-h-[52px] cursor-pointer rounded-control border-0 bg-primary font-semibold text-on-primary hover:bg-primary-hover">{texto}</button>
);

/** Cuentas activas en la moneda de la tarjeta, con la habitual primero. */
function useCuentasDe(t: TarjetaVista) {
  const { fuente } = useFuente();
  const lista = (fuente?.list("accounts") ?? []).filter((a) => a.status !== "archived" && a.currency === t.moneda)
    .map((a) => ({ id: a.id, nombre: String(a.name ?? "") }));
  const habitual = typeof t.fila.default_payment_account_id === "string" ? t.fila.default_payment_account_id : null;
  return lista.sort((a, b) => Number(b.id === habitual) - Number(a.id === habitual));
}

/** El vencimiento que toca pagar ahora: el atrasado o el próximo con saldo. */
export function vencimientoActual(t: TarjetaVista): Vencimiento | null {
  return t.vencimientos.find((v) => v.pendiente > 0n && (v.estado === "overdue" || v.estado === "pending"))
    ?? t.vencimientos.find((v) => v.pendiente > 0n) ?? null;
}

/** Pagar la tarjeta desde una cuenta (R10): transferencia, no es gasto. */
export function PagarTarjeta({ t, hoy, onCerrar }: { t: TarjetaVista; hoy: CivilDate; onCerrar: () => void }) {
  const { fuente } = useFuente();
  const { cambio } = useDatos();
  const avisar = useAviso();
  const cuentas = useCuentasDe(t);
  const v = vencimientoActual(t);
  const opciones = [
    ...(v ? [{ id: "estado", texto: `${v.estado === "overdue" ? "Atrasado" : `Vence ${fechaCorta(v.fecha)}`}`, monto: v.pendiente }] : []),
    ...(v?.minimo != null && v.minimo > 0n && v.minimo < v.pendiente ? [{ id: "minimo", texto: "Mínimo del banco", monto: v.minimo }] : []),
    ...(t.deuda > 0n && t.deuda !== v?.pendiente ? [{ id: "deuda", texto: "Toda la deuda", monto: t.deuda }] : []),
  ];
  const [opcion, setOpcion] = useState(opciones[0]?.id ?? "otro");
  const [otro, setOtro] = useState("");
  const [cuenta, setCuenta] = useState(cuentas[0]?.id ?? "");
  const programable = v !== null && v.fecha > hoy;
  const [cuando, setCuando] = useState<"hoy" | "vence">("hoy");
  const [error, setError] = useState<string | null>(null);
  const monto = opcion === "otro" ? leerImporte(otro) : opciones.find((o) => o.id === opcion)?.monto ?? null;
  const fecha = cuando === "vence" && v ? v.fecha : hoy;
  const exceso = monto !== null ? monto - t.deuda : 0n;

  const guardar = async () => {
    if (!fuente) return;
    if (!cuenta) return setError(`Necesitas una cuenta en ${t.moneda === "USD" ? "dólares" : "soles"} para pagarla. Créala en Cuentas.`);
    if (monto === null || monto <= 0n) return setError("Escribe cuánto vas a pagar, por ejemplo 500.");
    const id = uuidv7(Date.now());
    const hecho = fecha <= hoy;
    await fuente.upsert("transfers", id, {
      kind: "card_payment", status: hecho ? "done" : "pending", from_account_id: cuenta, to_card_id: t.id,
      amount_from_minor: Number(monto), amount_to_minor: Number(monto), currency_from: t.moneda, currency_to: t.moneda,
      due_date: fecha, ...(hecho ? { done_date: fecha } : {}),
    });
    cambio();
    onCerrar();
    avisar({ texto: hecho ? "Pago registrado" : `Pago programado para el ${fechaCorta(fecha)}`, detalle: `${t.nombre} ${dinero(monto, t.moneda)}`,
      deshacer: async () => { await fuente.upsert("transfers", id, { status: "cancelled" }); cambio(); } });
  };

  return (
    <Hoja titulo={`Pagar ${t.nombre}`} onCerrar={onCerrar}>
      <div className="num flex justify-between rounded-card border border-border bg-card px-4 py-3.5 text-sm"><span className="text-muted">Deuda hoy</span><span className="font-semibold">{dinero(t.deuda, t.moneda, { centimos: true })}</span></div>
      <fieldset className="m-0 border-0 p-0"><legend className="mb-1.5 p-0 text-xs text-muted">¿Cuánto pagas?</legend>
        <div className="flex flex-col gap-2">
          {opciones.map((o) => (
            <button key={o.id} type="button" aria-pressed={opcion === o.id} onClick={() => { setOpcion(o.id); setError(null); }}
              className={`press num flex min-h-12 cursor-pointer items-center justify-between rounded-control border px-3.5 text-left text-sm text-text ${opcion === o.id ? "border-income bg-income/10" : "border-border bg-transparent"}`}>
              <span>{o.texto}</span><strong className="font-semibold">{dinero(o.monto, t.moneda, { centimos: true })}</strong>
            </button>
          ))}
          <button type="button" aria-pressed={opcion === "otro"} onClick={() => setOpcion("otro")}
            className={`press flex min-h-12 cursor-pointer items-center rounded-control border px-3.5 text-left text-sm text-text ${opcion === "otro" ? "border-income bg-income/10" : "border-border bg-transparent"}`}>Otro monto</button>
          {opcion === "otro" && <input aria-label="Monto a pagar" value={otro} inputMode="decimal" autoFocus onChange={(e) => { setOtro(e.target.value); setError(null); }} placeholder="0.00" className={`num ${claseEntrada}`} />}
        </div>
      </fieldset>
      {exceso > 0n && <Aviso tipo="info">Pagas {dinero(exceso, t.moneda)} más de lo que debes: quedará como saldo a favor en la tarjeta.</Aviso>}
      {v?.minimo != null && opcion === "minimo" && <span className="text-xs text-warning">Lo que no pagues pasa al siguiente mes y el banco podría cobrar intereses.</span>}
      {cuentas.length > 0 ? (
        <fieldset className="m-0 border-0 p-0"><legend className="mb-1.5 p-0 text-xs text-muted">Desde</legend>
          <div className="flex flex-wrap gap-2">{cuentas.map((c) => <Pildora key={c.id} activo={cuenta === c.id} onClick={() => setCuenta(c.id)}>{c.nombre}</Pildora>)}</div>
        </fieldset>
      ) : <Aviso>No tienes cuentas en {t.moneda === "USD" ? "dólares" : "soles"}. Crea una en Cuentas para registrar el pago.</Aviso>}
      {programable && (
        <fieldset className="m-0 border-0 p-0"><legend className="mb-1.5 p-0 text-xs text-muted">¿Cuándo?</legend>
          <div className="flex flex-wrap gap-2">
            <Pildora activo={cuando === "hoy"} onClick={() => setCuando("hoy")}>Hoy, ya lo pagué</Pildora>
            <Pildora activo={cuando === "vence"} onClick={() => setCuando("vence")}>Programar para el {fechaCorta(v!.fecha)}</Pildora>
          </div>
        </fieldset>
      )}
      <p className="m-0 text-xs text-muted">El pago no es un gasto: baja tu cuenta y la deuda a la vez. Lo que puedes gastar hoy no cambia, porque ya estaba apartado.</p>
      {error && <Aviso>{error}</Aviso>}
      <Guardar texto={cuando === "vence" && programable ? "Programar pago" : "Registrar pago"} onClick={() => void guardar()} />
    </Hoja>
  );
}

/** «Actualizar deuda» (P9): ajuste que no es gasto ni pago; se deshace con otro ajuste. */
export function ActualizarDeuda({ t, hoy, onCerrar }: { t: TarjetaVista; hoy: CivilDate; onCerrar: () => void }) {
  const { fuente } = useFuente();
  const { cambio } = useDatos();
  const avisar = useAviso();
  const [texto, setTexto] = useState("");
  const [motivo, setMotivo] = useState("");
  const [aFavor, setAFavor] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const leida = /^0+([.,]0*)?$/.test(texto.trim()) ? 0n : leerImporte(texto);
  // Saldo a favor (R7): el banco te debe; se guarda como deuda negativa.
  const nueva = leida === null ? null : aFavor ? -leida : leida;
  const delta = nueva === null ? null : nueva - t.balance;

  const guardar = async () => {
    if (!fuente) return;
    if (nueva === null) return setError("Escribe la deuda que muestra tu banco hoy, por ejemplo 1250.40 o 0.");
    if (delta === 0n) { onCerrar(); avisar({ texto: "Coincide con tu banco", detalle: t.nombre }); return; }
    const id = uuidv7(Date.now());
    await fuente.upsert("balance_adjustments", id, {
      target_kind: "card", card_id: t.id, date: hoy, previous_minor: Number(t.balance), new_minor: Number(nueva), delta_minor: Number(delta),
      // La base exige un motivo cuando el saldo nuevo es negativo (saldo a favor).
      ...(motivo.trim() ? { reason: motivo.trim() } : nueva < 0n ? { reason: "Saldo a favor según el banco" } : {}),
    });
    cambio();
    onCerrar();
    avisar({ texto: "Deuda actualizada", detalle: `${t.nombre} ${dinero(delta!, t.moneda, { signo: delta! > 0n })}`,
      deshacer: async () => {
        await fuente.upsert("balance_adjustments", uuidv7(Date.now()), {
          target_kind: "card", card_id: t.id, date: hoy, previous_minor: Number(nueva), new_minor: Number(t.balance), delta_minor: Number(-delta!), reason: "Deshecho",
        });
        cambio();
      } });
  };

  return (
    <Hoja titulo={`Actualizar deuda de ${t.nombre}`} onCerrar={onCerrar}>
      <p className="m-0 text-sm text-muted">Escribe lo que debes hoy según tu banco. FINCAL guarda la diferencia como un ajuste: no es gasto ni pago.</p>
      <div className="num flex justify-between rounded-card border border-border bg-card px-4 py-3.5 text-sm"><span className="text-muted">Según FINCAL, hoy</span><span className="font-semibold">{dinero(t.balance, t.moneda, { centimos: true })}</span></div>
      <div className="flex flex-wrap gap-2">
        <Pildora activo={!aFavor} onClick={() => setAFavor(false)}>Debo</Pildora>
        <Pildora activo={aFavor} onClick={() => setAFavor(true)}>Tengo saldo a favor</Pildora>
      </div>
      <label className="flex flex-col gap-1 text-xs text-muted">{aFavor ? "Saldo a favor según tu banco" : "Deuda según tu banco"}
        <input value={texto} inputMode="decimal" autoFocus onChange={(e) => { setTexto(e.target.value); setError(null); }} placeholder="0.00" className={`num ${claseEntrada} text-xl font-semibold`} />
      </label>
      {delta !== null && delta !== 0n && (
        <div className="num rounded-card border border-warning/30 bg-warning/8 px-4 py-3 text-sm">Diferencia: <strong>{dinero(delta, t.moneda, { signo: delta > 0n, centimos: true })}</strong> · la deuda {delta > 0n ? "sube" : "baja"}.</div>
      )}
      <label className="flex flex-col gap-1 text-xs text-muted">Motivo (opcional)
        <input value={motivo} maxLength={200} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: intereses del mes" className={claseEntrada} />
      </label>
      {error && <Aviso>{error}</Aviso>}
      <Guardar texto="Guardar deuda" onClick={() => void guardar()} />
    </Hoja>
  );
}

/** Estado de cuenta de un vencimiento: mínimo del banco (P4) y corrección con su total. */
export function EstadoDeCuenta({ t, v, hoy, onCerrar }: { t: TarjetaVista; v: Vencimiento; hoy: CivilDate; onCerrar: () => void }) {
  const { fuente } = useFuente();
  const { cambio } = useDatos();
  const avisar = useAviso();
  const [minimo, setMinimo] = useState(v.minimo !== null ? (Number(v.minimo) / 100).toFixed(2) : "");
  const [total, setTotal] = useState("");
  const [error, setError] = useState<string | null>(null);
  const m = minimo.trim() === "" ? null : /^0+([.,]0*)?$/.test(minimo.trim()) ? 0n : leerImporte(minimo);
  const tot = total.trim() === "" ? null : /^0+([.,]0*)?$/.test(total.trim()) ? 0n : leerImporte(total);
  const delta = tot === null ? 0n : tot - v.cargado;

  const guardar = async () => {
    if (!fuente) return;
    if (minimo.trim() !== "" && m === null) return setError("El mínimo no es un importe válido.");
    if (total.trim() !== "" && tot === null) return setError("El total no es un importe válido.");
    const deshacer: (() => Promise<void>)[] = [];
    let estadoId = v.estadoId;
    if (m !== null && m !== v.minimo) {
      const id = estadoId ?? uuidv7(Date.now());
      const previo = v.minimo;
      await fuente.upsert("card_statements", id, { card_id: t.id, cycle_close: v.cierre, due_date: v.fecha, bank_minimum_minor: Number(m) });
      estadoId = id;
      deshacer.push(async () => { await fuente.upsert("card_statements", id, { bank_minimum_minor: previo === null ? null : Number(previo) }); });
    }
    if (tot !== null && delta !== 0n) {
      const id = uuidv7(Date.now() + 1);
      const fila = { target_kind: "card", card_id: t.id, date: hoy, statement_due_date: v.fecha, ...(estadoId ? { statement_id: estadoId } : {}) };
      await fuente.upsert("balance_adjustments", id, { ...fila, previous_minor: Number(t.balance), new_minor: Number(t.balance + delta), delta_minor: Number(delta), reason: `Estado del ${v.fecha} según el banco` });
      deshacer.push(async () => {
        await fuente.upsert("balance_adjustments", uuidv7(Date.now()), { ...fila, previous_minor: Number(t.balance + delta), new_minor: Number(t.balance), delta_minor: Number(-delta), reason: "Deshecho" });
      });
    }
    cambio();
    onCerrar();
    if (deshacer.length > 0) avisar({ texto: "Estado de cuenta guardado", detalle: `${t.nombre} · vence ${fechaCorta(v.fecha)}`, deshacer: async () => { for (const d of deshacer.reverse()) await d(); cambio(); } });
  };

  return (
    <Hoja titulo={`Estado que vence el ${fechaCorta(v.fecha)}`} onCerrar={onCerrar}>
      <div className="num flex justify-between rounded-card border border-border bg-card px-4 py-3.5 text-sm"><span className="text-muted">Según FINCAL</span><span className="font-semibold">{dinero(v.cargado, t.moneda, { centimos: true })}</span></div>
      <label className="flex flex-col gap-1 text-xs text-muted">Pago mínimo del banco (opcional)
        <input value={minimo} inputMode="decimal" onChange={(e) => { setMinimo(e.target.value); setError(null); }} placeholder="0.00" className={`num ${claseEntrada}`} />
      </label>
      {t.fila.payment_policy === "minimum" ? <p className="-mt-2 m-0 text-xs text-muted">Como pagas el mínimo, FINCAL aparta este monto para el {fechaCorta(v.fecha)}.</p>
        : <p className="-mt-2 m-0 text-xs text-muted">Se muestra como opción al pagar. FINCAL sigue apartando el total.</p>}
      <label className="flex flex-col gap-1 text-xs text-muted">Total del estado según el banco (opcional)
        <input value={total} inputMode="decimal" onChange={(e) => { setTotal(e.target.value); setError(null); }} placeholder={(Number(v.cargado) / 100).toFixed(2)} className={`num ${claseEntrada}`} />
      </label>
      {tot !== null && delta !== 0n && <p className="-mt-2 m-0 text-xs text-warning">Se corrige con un ajuste de {dinero(delta, t.moneda, { signo: delta > 0n, centimos: true })} en este estado (no es gasto).</p>}
      {error && <Aviso>{error}</Aviso>}
      <Guardar texto="Guardar" onClick={() => void guardar()} />
    </Hoja>
  );
}

/** Disposición de efectivo (A5): de la tarjeta a una cuenta; la comisión, si la hay, es gasto. */
export function Disposicion({ t, hoy, onCerrar }: { t: TarjetaVista; hoy: CivilDate; onCerrar: () => void }) {
  const { fuente } = useFuente();
  const { cambio } = useDatos();
  const avisar = useAviso();
  const cuentas = useCuentasDe(t);
  const [texto, setTexto] = useState("");
  const [comision, setComision] = useState("");
  const [cuenta, setCuenta] = useState(cuentas[0]?.id ?? "");
  const [dia, setDia] = useState<CivilDate>(hoy);
  const [error, setError] = useState<string | null>(null);
  const monto = leerImporte(texto);
  const fee = comision.trim() === "" ? null : leerImporte(comision);
  const cuando = dia <= hoy ? dia : hoy;

  const guardar = async () => {
    if (!fuente) return;
    if (!cuenta) return setError("Necesitas una cuenta en la moneda de la tarjeta.");
    if (monto === null) return setError("Escribe cuánto efectivo sacaste.");
    if (comision.trim() !== "" && fee === null) return setError("La comisión no es un importe válido.");
    const id = uuidv7(Date.now());
    await fuente.upsert("transfers", id, {
      kind: "card_cash_advance", status: "done", from_card_id: t.id, to_account_id: cuenta,
      amount_from_minor: Number(monto), amount_to_minor: Number(monto), currency_from: t.moneda, currency_to: t.moneda, due_date: cuando, done_date: cuando,
    });
    const feeId = fee ? uuidv7(Date.now() + 1) : null;
    if (feeId && fee) {
      await fuente.upsert("movements", feeId, {
        direction: "expense", status: "done", description: "Comisión por disposición de efectivo", amount_minor: Number(fee), currency: t.moneda,
        source: "card", card_id: t.id, charge_kind: "fee", category_id: CATEGORIA_COMISIONES, due_date: cuando, done_date: cuando, done_at: new Date().toISOString(),
      });
    }
    cambio();
    onCerrar();
    avisar({ texto: "Disposición registrada", detalle: `${t.nombre} → ${cuentas.find((c) => c.id === cuenta)?.nombre ?? ""} ${dinero(monto, t.moneda)}`,
      deshacer: async () => { await fuente.upsert("transfers", id, { status: "cancelled" }); if (feeId) await fuente.upsert("movements", feeId, { status: "cancelled" }); cambio(); } });
  };

  return (
    <Hoja titulo={`Efectivo de ${t.nombre}`} onCerrar={onCerrar}>
      <p className="m-0 text-sm text-muted">Sacar efectivo con la tarjeta sube su deuda y el saldo de tu cuenta. No es un ingreso. Suele cobrar comisión e intereses desde el primer día.</p>
      <label className="flex flex-col gap-1 text-xs text-muted">Monto
        <input value={texto} inputMode="decimal" autoFocus onChange={(e) => { setTexto(e.target.value); setError(null); }} placeholder="0.00" className={`num ${claseEntrada} text-xl font-semibold`} />
      </label>
      {cuentas.length > 0 && (
        <fieldset className="m-0 border-0 p-0"><legend className="mb-1.5 p-0 text-xs text-muted">Va a</legend>
          <div className="flex flex-wrap gap-2">{cuentas.map((c) => <Pildora key={c.id} activo={cuenta === c.id} onClick={() => setCuenta(c.id)}>{c.nombre}</Pildora>)}</div>
        </fieldset>
      )}
      <label className="flex flex-col gap-1 text-xs text-muted">Fecha
        <input type="date" value={dia} max={hoy} onChange={(e) => e.target.value && setDia(e.target.value)} className={`${claseEntrada} [color-scheme:dark]`} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">Comisión (opcional)
        <input value={comision} inputMode="decimal" onChange={(e) => setComision(e.target.value)} placeholder="0.00" className={`num ${claseEntrada}`} />
      </label>
      {fee && <p className="-mt-2 m-0 text-xs text-muted">La comisión cuenta como gasto de «Intereses y comisiones» y sube la deuda.</p>}
      {error && <Aviso>{error}</Aviso>}
      <Guardar texto="Registrar disposición" onClick={() => void guardar()} />
    </Hoja>
  );
}
