import { useState } from "react";
import { addDays, dayAfter, dayOnOrAfter, isAcceptableCardName, reconcileLoan, type CivilDate } from "@fincal/engine";
import { generarOcurrencias, leerImporte, uuidv7 } from "@fincal/data";
import { Cabecera } from "../components/Cabecera.tsx";
import { Aviso, Segmentado } from "../components/Formulario.tsx";
import { Hoja } from "../components/Hoja.tsx";
import { Icon } from "../components/Icon.tsx";
import { usePrestamos, type PrestamoVista } from "../lib/prestamos.ts";
import { useFuente } from "../lib/calculo.ts";
import { useDatos } from "../lib/datos.tsx";
import { useAviso } from "../lib/aviso.tsx";
import { dinero, fecha as fechaCorta } from "../lib/formato.ts";

const claseEntrada = "min-h-11 rounded-control border border-border bg-card px-3 text-base text-text outline-none focus:border-income";
const CATEGORIA_INTERESES = "0fca0000-0000-4000-8000-00000000010c";
const cero = (s: string) => /^0+([.,]0*)?$/.test(s.trim());
const importe = (s: string) => (s.trim() === "" ? null : cero(s) ? 0n : leerImporte(s));

function Pildora({ activo, children, onClick }: { activo: boolean; children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={activo} onClick={onClick}
      className={`press min-h-11 cursor-pointer rounded-full border px-3.5 text-sm ${activo ? "border-income bg-income/10 font-medium text-text" : "border-border bg-transparent text-soft"}`}>{children}</button>
  );
}

function Campo({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return <label className="flex flex-col gap-1 text-xs text-muted">{etiqueta}{children}</label>;
}

/** Registrar un préstamo (A5, R16): capital recibido + regla de la cuota. */
function NuevoPrestamo({ hoy, onCerrar }: { hoy: CivilDate; onCerrar: () => void }) {
  const { fuente } = useFuente();
  const { cambio } = useDatos();
  const avisar = useAviso();
  const cuentas = (fuente?.list("accounts") ?? []).filter((a) => a.status !== "archived");
  const [nombre, setNombre] = useState("");
  const [moneda, setMoneda] = useState<"PEN" | "USD">("PEN");
  const [modo, setModo] = useState<"nuevo" | "pagando">("nuevo");
  const [monto, setMonto] = useState("");
  const [fecha, setFecha] = useState<CivilDate>(hoy);
  const enMoneda = cuentas.filter((c) => c.currency === moneda);
  const [llega, setLlega] = useState(enMoneda[0]?.id ?? "");
  const [paga, setPaga] = useState(enMoneda[0]?.id ?? "");
  const [cuota, setCuota] = useState("");
  const [dia, setDia] = useState("");
  const [faltan, setFaltan] = useState("");
  const [desglose, setDesglose] = useState(false);
  const [capital, setCapital] = useState("");
  const [interes, setInteres] = useState("");
  const [comision, setComision] = useState("");
  const [error, setError] = useState<string | null>(null);

  const guardar = async () => {
    if (!fuente) return;
    if (!isAcceptableCardName(nombre)) return setError("Ponle un nombre de 1 a 40 caracteres, por ejemplo «Préstamo auto». Sin el número del crédito.");
    const k = importe(monto);
    if (k === null || k <= 0n) return setError(modo === "nuevo" ? "Escribe cuánto recibiste." : "Escribe cuánto capital debes hoy según tu banco.");
    const c = importe(cuota);
    if (c === null || c <= 0n) return setError("Escribe el monto de la cuota.");
    const d = Number(dia);
    if (!(d >= 1 && d <= 31)) return setError("El día de pago va del 1 al 31.");
    const n = faltan.trim() === "" ? null : Number(faltan);
    if (n !== null && !(Number.isInteger(n) && n >= 1 && n <= 600)) return setError("Las cuotas que faltan van de 1 a 600.");
    const cuentaPago = paga || enMoneda[0]?.id;
    const cuentaLlega = modo === "nuevo" ? llega || enMoneda[0]?.id : cuentaPago;
    if (!cuentaPago || !cuentaLlega) return setError(`Necesitas una cuenta en ${moneda === "USD" ? "dólares" : "soles"}. Créala en Cuentas.`);
    let partes: { capital: bigint; interes: bigint | null; comision: bigint | null } = { capital: c, interes: null, comision: null };
    if (desglose) {
      const kp = importe(capital) ?? 0n, ip = importe(interes) ?? 0n, cp = importe(comision) ?? 0n;
      if (kp + ip + cp !== c) return setError(`Capital + interés + comisión deben sumar la cuota (${dinero(c, moneda, { centimos: true })}).`);
      partes = { capital: kp, interes: ip, comision: cp };
    }
    const recibido = modo === "nuevo" ? fecha : hoy;
    // Primera cuota: el día de pago después de recibirlo, y nunca antes de hoy.
    const a = dayAfter(d, recibido), b = dayOnOrAfter(d, hoy);
    const inicio = a > b ? a : b;
    let fin: CivilDate | null = null;
    if (n !== null) { fin = inicio; for (let i = 1; i < n; i += 1) fin = dayAfter(d, fin); }

    const id = uuidv7(Date.now());
    const regla = uuidv7(Date.now() + 1);
    const desembolso = uuidv7(Date.now() + 2);
    await fuente.upsert("liabilities", id, { name: nombre.trim(), currency: moneda, principal_minor: Number(k), received_date: recibido, account_id: cuentaLlega, status: "active" });
    if (modo === "nuevo") {
      await fuente.upsert("transfers", desembolso, {
        kind: "loan_disbursement", status: recibido <= hoy ? "done" : "pending", from_liability_id: id, to_account_id: cuentaLlega,
        amount_from_minor: Number(k), amount_to_minor: Number(k), currency_from: moneda, currency_to: moneda, due_date: recibido,
        ...(recibido <= hoy ? { done_date: recibido } : {}),
      });
    }
    await fuente.upsert("recurring_rules", regla, {
      name: `Cuota ${nombre.trim()}`, direction: "expense", amount_minor: Number(c), currency: moneda, source: "account", account_id: cuentaPago,
      liability_id: id, principal_minor: Number(partes.capital), interest_minor: partes.interes === null ? null : Number(partes.interes),
      fee_minor: partes.comision === null ? null : Number(partes.comision), category_id: CATEGORIA_INTERESES,
      frequency: "monthly", interval: 1, by_month_day: d, weekend_policy: "keep", start_date: inicio, ...(fin ? { end_date: fin } : {}),
      status: "active", initial_status: "pending",
    });
    await generarOcurrencias(fuente, hoy, regla);
    cambio();
    onCerrar();
    avisar({ texto: "Préstamo registrado", detalle: `${nombre.trim()} · cuota ${dinero(c, moneda)} el día ${d}`,
      deshacer: async () => {
        for (const t of fuente.list("transfers")) if (t.to_liability_id === id || t.from_liability_id === id) await fuente.remove("transfers", t.id);
        for (const m of fuente.list("movements")) if (m.liability_id === id) await fuente.remove("movements", m.id);
        await fuente.remove("recurring_rules", regla);
        await fuente.remove("liabilities", id);
        cambio();
      } });
  };

  const elegirCuenta = (etiqueta: string, valor: string, set: (v: string) => void) => enMoneda.length > 0 && (
    <fieldset className="m-0 border-0 p-0"><legend className="mb-1.5 p-0 text-xs text-muted">{etiqueta}</legend>
      <div className="flex flex-wrap gap-2">{enMoneda.map((c) => <Pildora key={c.id} activo={(valor || enMoneda[0]?.id) === c.id} onClick={() => set(c.id)}>{String(c.name)}</Pildora>)}</div>
    </fieldset>
  );

  return (
    <Hoja titulo="Agregar préstamo" onCerrar={onCerrar}>
      <Campo etiqueta="Nombre"><input value={nombre} maxLength={40} onChange={(e) => setNombre(e.target.value)} placeholder="Ej.: Préstamo auto" className={claseEntrada} /></Campo>
      <Segmentado etiqueta="Moneda" valor={moneda} onChange={(v) => { setMoneda(v); setLlega(""); setPaga(""); }} opciones={[{ valor: "PEN", texto: "Soles (S/)" }, { valor: "USD", texto: "Dólares (US$)" }] as const} />
      <Segmentado etiqueta="¿Cómo lo registras?" valor={modo} onChange={setModo} opciones={[{ valor: "nuevo", texto: "Lo acabo de recibir" }, { valor: "pagando", texto: "Ya lo estoy pagando" }] as const} />
      {modo === "nuevo" ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Campo etiqueta="Monto recibido"><input value={monto} inputMode="decimal" onChange={(e) => setMonto(e.target.value)} placeholder="0.00" className={`num ${claseEntrada}`} /></Campo>
            <Campo etiqueta="Fecha"><input type="date" value={fecha} max={hoy} onChange={(e) => e.target.value && setFecha(e.target.value)} className={`${claseEntrada} [color-scheme:dark]`} /></Campo>
          </div>
          {elegirCuenta("Llegó a", llega, setLlega)}
          <p className="-mt-1 m-0 text-xs text-muted">El dinero recibido no es un ingreso: sube tu cuenta y la deuda a la vez.</p>
        </>
      ) : (
        <Campo etiqueta="Capital que debes hoy (según tu banco)"><input value={monto} inputMode="decimal" onChange={(e) => setMonto(e.target.value)} placeholder="0.00" className={`num ${claseEntrada}`} /></Campo>
      )}
      <div className="grid grid-cols-3 gap-2">
        <Campo etiqueta="Cuota"><input value={cuota} inputMode="decimal" onChange={(e) => setCuota(e.target.value)} placeholder="0.00" className={`num ${claseEntrada}`} /></Campo>
        <Campo etiqueta="Día de pago"><input value={dia} inputMode="numeric" maxLength={2} onChange={(e) => setDia(e.target.value.replace(/\D/g, ""))} placeholder="Ej.: 14" className={`num ${claseEntrada}`} /></Campo>
        <Campo etiqueta="Cuotas que faltan"><input value={faltan} inputMode="numeric" maxLength={3} onChange={(e) => setFaltan(e.target.value.replace(/\D/g, ""))} placeholder="Opcional" className={`num ${claseEntrada}`} /></Campo>
      </div>
      {elegirCuenta("Pagar desde", paga, setPaga)}
      {!desglose ? (
        <button type="button" onClick={() => setDesglose(true)} className="min-h-11 cursor-pointer self-start border-0 bg-transparent p-0 text-sm text-info">+ Desglose de la cuota (opcional)</button>
      ) : (
        <div className="flex flex-col gap-2 rounded-card border border-border p-3">
          <div className="grid grid-cols-3 gap-2">
            <Campo etiqueta="Capital"><input value={capital} inputMode="decimal" onChange={(e) => setCapital(e.target.value)} placeholder="0.00" className={`num ${claseEntrada}`} /></Campo>
            <Campo etiqueta="Interés"><input value={interes} inputMode="decimal" onChange={(e) => setInteres(e.target.value)} placeholder="0.00" className={`num ${claseEntrada}`} /></Campo>
            <Campo etiqueta="Comisión"><input value={comision} inputMode="decimal" onChange={(e) => setComision(e.target.value)} placeholder="0.00" className={`num ${claseEntrada}`} /></Campo>
          </div>
          <p className="m-0 text-xs text-muted">Cópialo del cronograma de tu banco. FINCAL no calcula intereses. Solo interés y comisión son gasto; el capital baja tu deuda.</p>
        </div>
      )}
      {!desglose && <p className="-mt-1 m-0 text-xs text-muted">Sin desglose, FINCAL trata la cuota como capital hasta que concilies con tu banco.</p>}
      {error && <Aviso>{error}</Aviso>}
      <button type="button" onClick={() => void guardar()} className="press min-h-[52px] cursor-pointer rounded-control border-0 bg-primary font-semibold text-on-primary hover:bg-primary-hover">Agregar préstamo</button>
    </Hoja>
  );
}

/**
 * Cambiar la cuota (R16): la regla actual termina antes de la primera cuota sin pagar, esas cuotas
 * se cancelan y una regla nueva (previous_rule_id) las genera con el nuevo monto y desglose. Las
 * cuotas pagadas no cambian. Así capital + interés + comisión siempre suman la cuota.
 */
function CambiarCuota({ p, hoy, onCerrar }: { p: PrestamoVista; hoy: CivilDate; onCerrar: () => void }) {
  const { fuente } = useFuente();
  const { cambio } = useDatos();
  const avisar = useAviso();
  const r = p.regla!;
  const m = (v: unknown) => (typeof v === "number" ? (v / 100).toFixed(2) : "");
  const conDesglose = r.interest_minor !== null && r.interest_minor !== undefined;
  const cuentas = (fuente?.list("accounts") ?? []).filter((a) => a.status !== "archived" && a.currency === p.moneda);
  const [cuota, setCuota] = useState(m(r.amount_minor));
  const [dia, setDia] = useState(String(r.by_month_day ?? ""));
  const [cuenta, setCuenta] = useState(String(r.account_id ?? ""));
  const [desglose, setDesglose] = useState(conDesglose);
  const [capital, setCapital] = useState(conDesglose ? m(r.principal_minor) : "");
  const [interes, setInteres] = useState(conDesglose ? m(r.interest_minor) : "");
  const [comision, setComision] = useState(conDesglose ? m(r.fee_minor) : "");
  const [error, setError] = useState<string | null>(null);

  const guardar = async () => {
    if (!fuente) return;
    const c = importe(cuota);
    if (c === null || c <= 0n) return setError("Escribe el monto de la cuota.");
    const d = Number(dia);
    if (!(d >= 1 && d <= 31)) return setError("El día de pago va del 1 al 31.");
    let partes: { capital: bigint; interes: bigint | null; comision: bigint | null } = { capital: c, interes: null, comision: null };
    if (desglose) {
      const kp = importe(capital) ?? 0n, ip = importe(interes) ?? 0n, cp = importe(comision) ?? 0n;
      if (kp + ip + cp !== c) return setError(`Capital + interés + comisión deben sumar la cuota (${dinero(c, p.moneda, { centimos: true })}).`);
      partes = { capital: kp, interes: ip, comision: cp };
    }
    const pendiente = p.proxima;
    const desde = pendiente ? pendiente.fecha : dayOnOrAfter(Number(r.by_month_day ?? d), hoy);
    const inicio = dayOnOrAfter(d, desde);
    // Cuotas que faltaban: las pendientes guardadas y las que la regla aún no generó.
    let fin: CivilDate | null = null;
    if (typeof r.end_date === "string" && p.restantes) { fin = inicio; for (let i = 1; i < p.restantes; i += 1) fin = dayAfter(d, fin); }

    const previoRegla = { end_date: (r.end_date as string | null | undefined) ?? null, status: String(r.status) };
    const cancelados: { tabla: "movements" | "transfers"; id: string; status: string }[] = [];
    for (const t of ["movements", "transfers"] as const) {
      for (const f of fuente.list(t)) {
        const delPrestamo = t === "movements" ? f.liability_id === p.id && f.source === "account" : f.kind === "loan_principal" && f.to_liability_id === p.id;
        if (!delPrestamo || f.status === "done" || f.status === "cancelled" || String(f.due_date) < desde) continue;
        cancelados.push({ tabla: t, id: f.id, status: String(f.status) });
        await fuente.upsert(t, f.id, { status: "cancelled", ...(t === "movements" ? { is_exception: true } : {}) });
      }
    }
    const finViejo = addDays(desde, -1);
    await fuente.upsert("recurring_rules", r.id, finViejo >= String(r.start_date) ? { end_date: finViejo } : { status: "cancelled" });
    const nueva = uuidv7(Date.now());
    await fuente.upsert("recurring_rules", nueva, {
      name: String(r.name), direction: "expense", amount_minor: Number(c), currency: p.moneda, source: "account", account_id: cuenta || String(r.account_id),
      liability_id: p.id, principal_minor: Number(partes.capital), interest_minor: partes.interes === null ? null : Number(partes.interes),
      fee_minor: partes.comision === null ? null : Number(partes.comision), category_id: String(r.category_id ?? CATEGORIA_INTERESES),
      frequency: "monthly", interval: 1, by_month_day: d, weekend_policy: String(r.weekend_policy ?? "keep"), start_date: inicio, ...(fin ? { end_date: fin } : {}),
      status: "active", initial_status: "pending", previous_rule_id: r.id,
    });
    await generarOcurrencias(fuente, hoy, nueva);
    cambio();
    onCerrar();
    avisar({ texto: "Cuota cambiada desde la próxima", detalle: `${p.nombre} · ${dinero(c, p.moneda)} el día ${d}`,
      deshacer: async () => {
        for (const t of ["movements", "transfers"] as const) {
          for (const f of fuente.list(t)) {
            const deNueva = t === "movements" ? f.liability_id === p.id && f.source === "account" && !cancelados.some((x) => x.id === f.id) && f.status !== "done"
              : f.kind === "loan_principal" && f.to_liability_id === p.id && !cancelados.some((x) => x.id === f.id) && f.status !== "done";
            if (deNueva && String(f.due_date) >= desde) await fuente.remove(t, f.id);
          }
        }
        await fuente.remove("recurring_rules", nueva);
        await fuente.upsert("recurring_rules", r.id, previoRegla);
        for (const x of cancelados) await fuente.upsert(x.tabla, x.id, { status: x.status });
        cambio();
      } });
  };

  return (
    <Hoja titulo={`Cambiar cuota de ${p.nombre}`} onCerrar={onCerrar}>
      <p className="m-0 text-sm text-muted">Cambia desde la próxima cuota{p.proxima ? ` (${fechaCorta(p.proxima.fecha)})` : ""}. Las cuotas que ya pagaste no cambian.</p>
      <div className="grid grid-cols-2 gap-2">
        <Campo etiqueta="Cuota"><input value={cuota} inputMode="decimal" onChange={(e) => { setCuota(e.target.value); setError(null); }} className={`num ${claseEntrada}`} /></Campo>
        <Campo etiqueta="Día de pago"><input value={dia} inputMode="numeric" maxLength={2} onChange={(e) => setDia(e.target.value.replace(/\D/g, ""))} className={`num ${claseEntrada}`} /></Campo>
      </div>
      {cuentas.length > 1 && (
        <fieldset className="m-0 border-0 p-0"><legend className="mb-1.5 p-0 text-xs text-muted">Pagar desde</legend>
          <div className="flex flex-wrap gap-2">{cuentas.map((a) => <Pildora key={a.id} activo={(cuenta || String(r.account_id)) === a.id} onClick={() => setCuenta(a.id)}>{String(a.name)}</Pildora>)}</div>
        </fieldset>
      )}
      <Segmentado etiqueta="Desglose" valor={desglose ? "si" : "no"} onChange={(v) => setDesglose(v === "si")} opciones={[{ valor: "no", texto: "Solo el total" }, { valor: "si", texto: "Con desglose" }] as const} />
      {desglose && (
        <div className="grid grid-cols-3 gap-2">
          <Campo etiqueta="Capital"><input value={capital} inputMode="decimal" onChange={(e) => setCapital(e.target.value)} placeholder="0.00" className={`num ${claseEntrada}`} /></Campo>
          <Campo etiqueta="Interés"><input value={interes} inputMode="decimal" onChange={(e) => setInteres(e.target.value)} placeholder="0.00" className={`num ${claseEntrada}`} /></Campo>
          <Campo etiqueta="Comisión"><input value={comision} inputMode="decimal" onChange={(e) => setComision(e.target.value)} placeholder="0.00" className={`num ${claseEntrada}`} /></Campo>
        </div>
      )}
      {error && <Aviso>{error}</Aviso>}
      <button type="button" onClick={() => void guardar()} className="press min-h-[52px] cursor-pointer rounded-control border-0 bg-primary font-semibold text-on-primary hover:bg-primary-hover">Guardar cuota</button>
    </Hoja>
  );
}

/** Conciliar con el capital que indica el banco (R16): intereses reales + ajuste de capital. */
function Conciliar({ p, hoy, onCerrar }: { p: PrestamoVista; hoy: CivilDate; onCerrar: () => void }) {
  const { fuente } = useFuente();
  const { cambio } = useDatos();
  const avisar = useAviso();
  const datos = usePrestamos();
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const banco = importe(texto);

  const guardar = async () => {
    if (!fuente || !datos) return;
    if (banco === null) return setError("Escribe el capital que te queda según tu banco.");
    const r = reconcileLoan({ liability: p.motor, data: datos.input.data, date: hoy, bankCapital: banco, interestMovementId: uuidv7(Date.now()), adjustmentId: uuidv7(Date.now() + 1) });
    const a = r.capitalAdjustment;
    if (r.interestMovement) {
      const m = r.interestMovement;
      await fuente.upsert("movements", m.id, {
        direction: "expense", status: "done", description: `${p.nombre} · intereses según conciliación`, amount_minor: Number(m.amount), currency: p.moneda,
        source: "liability", liability_id: p.id, charge_kind: "interest", category_id: CATEGORIA_INTERESES, due_date: hoy, done_date: hoy, done_at: new Date().toISOString(),
      });
    }
    const fila = { target_kind: "liability", liability_id: p.id, date: hoy };
    await fuente.upsert("balance_adjustments", a.id, { ...fila, previous_minor: Number(a.previous), new_minor: Number(a.next), delta_minor: Number(a.delta), reason: a.reason ?? "Conciliación del préstamo" });
    cambio();
    onCerrar();
    avisar({ texto: "Préstamo conciliado", detalle: `${p.nombre} · capital ${dinero(banco, p.moneda)}`,
      deshacer: async () => {
        if (r.interestMovement) await fuente.upsert("movements", r.interestMovement.id, { status: "cancelled" });
        await fuente.upsert("balance_adjustments", uuidv7(Date.now()), { ...fila, previous_minor: Number(a.next), new_minor: Number(a.previous), delta_minor: Number(-a.delta), reason: "Deshecho" });
        cambio();
      } });
  };

  return (
    <Hoja titulo={`Conciliar ${p.nombre}`} onCerrar={onCerrar}>
      <p className="m-0 text-sm text-muted">Escribe el capital que te queda según tu banco. Si pagaste cuotas sin desglose, la diferencia son los intereses y comisiones reales de esas cuotas.</p>
      <div className="num flex justify-between rounded-card border border-border bg-card px-4 py-3.5 text-sm"><span className="text-muted">Según FINCAL{p.resumen.capitalIsProvisional ? " (estimado)" : ""}</span><span className="font-semibold">{dinero(p.resumen.capital, p.moneda, { centimos: true })}</span></div>
      <Campo etiqueta="Capital según tu banco"><input value={texto} inputMode="decimal" autoFocus onChange={(e) => { setTexto(e.target.value); setError(null); }} placeholder="0.00" className={`num ${claseEntrada} text-xl font-semibold`} /></Campo>
      {error && <Aviso>{error}</Aviso>}
      <button type="button" onClick={() => void guardar()} className="press min-h-[52px] cursor-pointer rounded-control border-0 bg-primary font-semibold text-on-primary hover:bg-primary-hover">Conciliar</button>
    </Hoja>
  );
}

function Prestamo({ p, hoy, onConciliar, onCambiar }: { p: PrestamoVista; hoy: CivilDate; onConciliar: () => void; onCambiar: () => void }) {
  const { fuente } = useFuente();
  const { cambio } = useDatos();
  const avisar = useAviso();
  const r = p.resumen;
  const pagado = p.recibido - r.capital;
  const pct = p.recibido > 0n ? Math.max(0, Math.min(100, Number((pagado * 100n) / p.recibido))) : 0;
  const q = p.proxima;

  // Fecha en que se pagó la cuota: hoy por defecto, nunca en el futuro (paso 7.6).
  const [pagadaEl, setPagadaEl] = useState<CivilDate>(hoy);
  const pagarCuota = async () => {
    if (!fuente || !q) return;
    const dia = pagadaEl <= hoy ? pagadaEl : hoy;
    const previos = q.filas.map((f) => ({ ...f, previo: { status: String(fuente.get(f.tabla, f.id)?.status ?? "pending"), done_date: null } }));
    for (const f of q.filas) await fuente.upsert(f.tabla, f.id, { status: "done", done_date: dia, ...(f.tabla === "movements" ? { done_at: new Date().toISOString() } : {}) });
    cambio();
    setPagadaEl(hoy);
    avisar({ texto: `Cuota pagada el ${fechaCorta(dia)}`, detalle: `${p.nombre} ${dinero(-q.total, p.moneda)}`,
      deshacer: async () => { for (const f of previos) await fuente.upsert(f.tabla, f.id, { ...f.previo, ...(f.tabla === "movements" ? { done_at: null } : {}) }); cambio(); } });
  };
  const cerrar = async () => {
    if (!fuente) return;
    await fuente.upsert("liabilities", p.id, { status: "closed" });
    if (p.regla && p.regla.status === "active") await fuente.upsert("recurring_rules", p.regla.id, { status: "cancelled" });
    cambio();
    avisar({ texto: "Préstamo cerrado", detalle: p.nombre, deshacer: async () => {
      await fuente.upsert("liabilities", p.id, { status: "active" });
      if (p.regla && p.regla.status === "active") await fuente.upsert("recurring_rules", p.regla.id, { status: "active" });
      cambio();
    } });
  };

  return (
    <section aria-label={p.nombre} className="rise flex flex-col gap-4 rounded-card border border-border bg-card p-4 md:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-[10px] border border-info/25 bg-info/12 text-info"><Icon name="billetera" size={16} /></span>
          <div className="min-w-0"><h2 className="m-0 truncate text-base font-semibold">{p.nombre}</h2>
            <div className="text-xs text-muted">{p.regla ? `Cuota de ${dinero(BigInt(Number(p.regla.amount_minor ?? 0)), p.moneda)} el día ${p.regla.by_month_day} · desde ${p.cuentaPago}` : "Sin cuota programada"}</div></div>
        </div>
        <div className="flex flex-col items-end"><span className="text-xs text-muted">{r.capitalIsProvisional ? "Capital estimado" : "Capital pendiente"}</span>
          <span className="num text-xl font-semibold">{dinero(r.capital, p.moneda, { centimos: true })}</span></div>
      </div>
      <div className="flex flex-col gap-1.5">
        <div role="img" aria-label={`Pagaste ${pct} % del capital`} className="h-2 overflow-hidden rounded-full bg-border"><div className="h-full rounded-full bg-income" style={{ width: `${pct}%` }} /></div>
        <div className="num flex justify-between gap-3 text-xs text-muted"><span>Pagaste {dinero(pagado > 0n ? pagado : 0n, p.moneda)} de {dinero(p.recibido, p.moneda)}</span>{p.restantes !== null && <span>Faltan {p.restantes} cuotas</span>}</div>
      </div>
      <dl className="num m-0 grid grid-cols-3 gap-2 border-t border-border pt-3 text-sm">
        <div><dt className="text-xs text-muted">Intereses pagados</dt><dd className="m-0">{dinero(r.interestPaid + r.chargesFromReconciliation, p.moneda)}</dd></div>
        <div><dt className="text-xs text-muted">Comisiones</dt><dd className="m-0">{dinero(r.feesPaid, p.moneda)}</dd></div>
        <div><dt className="text-xs text-muted">Próxima cuota</dt><dd className="m-0 text-warning">{q ? dinero(q.total, p.moneda) : "—"}</dd>{q && <dd className="m-0 text-xs text-muted">{q.fecha < hoy ? "atrasada · " : ""}{fechaCorta(q.fecha)}</dd>}</div>
      </dl>
      {q && (
        <p className="m-0 text-xs text-muted">{q.sinDesglose ? "Sin desglose: se cuenta como capital hasta que concilies."
          : `Capital ${dinero(q.capital, p.moneda)} · interés ${dinero(q.interes, p.moneda)}${q.comision > 0n ? ` · comisión ${dinero(q.comision, p.moneda)}` : ""}. Solo el interés y la comisión son gasto.`}</p>
      )}
      {(r.capitalIsProvisional || p.conciliar) && (
        <Aviso tipo="info">{r.capital <= 0n && r.futureInstallments > 0n ? "El capital calculado llegó a cero pero quedan cuotas: concilia con tu banco." : "Tienes cuotas pagadas sin desglose: el capital es estimado. Concilia con tu banco para conocer los intereses reales."}</Aviso>
      )}
      {q && (
        <label className="flex items-center justify-between gap-3 text-xs text-muted">Fecha de pago
          <input type="date" value={pagadaEl} max={hoy} onChange={(e) => e.target.value && setPagadaEl(e.target.value)}
            className="min-h-11 rounded-control border border-border bg-card px-3 text-sm text-text outline-none [color-scheme:dark] focus:border-income" />
        </label>
      )}
      <div className="grid grid-cols-2 gap-2">
        {q ? <button type="button" onClick={() => void pagarCuota()} className="press min-h-11 cursor-pointer rounded-control border-0 bg-primary text-sm font-semibold text-on-primary hover:bg-primary-hover">Pagar cuota {dinero(q.total, p.moneda)}</button>
          : <button type="button" disabled={r.capital > 0n} onClick={() => void cerrar()} className="press min-h-11 cursor-pointer rounded-control border border-border bg-transparent text-sm font-medium text-text disabled:cursor-not-allowed disabled:text-muted">Cerrar préstamo</button>}
        <button type="button" onClick={onConciliar} className="press min-h-11 cursor-pointer rounded-control border border-border bg-transparent text-sm font-medium text-text">Conciliar con el banco</button>
        {p.regla && p.regla.status === "active" && <button type="button" onClick={onCambiar} className="press col-span-2 min-h-11 cursor-pointer rounded-control border border-border bg-transparent text-sm font-medium text-text">Cambiar cuota</button>}
      </div>
      {p.pendientes.length > 1 && (
        <details className="text-sm">
          <summary className="min-h-11 cursor-pointer py-2 text-info">Próximas cuotas ({p.pendientes.length}{p.restantes !== null && p.restantes > p.pendientes.length ? ` de ${p.restantes}` : ""})</summary>
          <table className="num w-full border-collapse text-sm">
            <thead><tr className="text-xs text-muted"><th scope="col" className="pb-1 text-left font-medium">Fecha</th><th scope="col" className="pb-1 text-right font-medium">Cuota</th><th scope="col" className="pb-1 text-right font-medium">Capital</th><th scope="col" className="pb-1 text-right font-medium">Interés y comisión</th></tr></thead>
            <tbody>
              {p.pendientes.map((c) => (
                <tr key={c.grupo} className="border-t border-border">
                  <th scope="row" className={`py-1.5 text-left font-normal ${c.fecha < hoy ? "text-expense" : ""}`}>{fechaCorta(c.fecha)}{c.fecha < hoy ? " · atrasada" : ""}</th>
                  <td className="py-1.5 text-right">{dinero(c.total, p.moneda)}</td>
                  <td className="py-1.5 text-right">{c.sinDesglose ? "—" : dinero(c.capital, p.moneda)}</td>
                  <td className="py-1.5 text-right">{c.sinDesglose ? "sin desglose" : dinero(c.interes + c.comision, p.moneda)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {p.restantes !== null && p.restantes > p.pendientes.length && <p className="m-0 mt-1 text-xs text-muted">Las demás se agregan cada mes, hasta 12 meses adelante.</p>}
        </details>
      )}
      {p.pagadas.length > 0 && (
        <details className="text-sm">
          <summary className="min-h-11 cursor-pointer py-2 text-info">Cuotas pagadas ({p.pagadas.length})</summary>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {p.pagadas.map((c) => <li key={c.grupo} className="num flex justify-between rounded-control border border-border px-3 py-2"><span>{fechaCorta(c.fecha)}</span><span>{dinero(c.total, p.moneda)}{c.sinDesglose ? " · sin desglose" : ` · interés ${dinero(c.interes, p.moneda)}`}</span></li>)}
          </ul>
        </details>
      )}
    </section>
  );
}

export function Prestamos() {
  const datos = usePrestamos();
  const [hoja, setHoja] = useState<null | { tipo: "nuevo" } | { tipo: "conciliar" | "cambiar"; id: string }>(null);
  if (!datos) return <div role="status" className="p-8 text-sm text-muted">Cargando…</div>;
  const { prestamos, cerrados, porMoneda, hoy } = datos;
  const conciliando = hoja?.tipo === "conciliar" ? prestamos.find((p) => p.id === hoja.id) : undefined;
  const cambiando = hoja?.tipo === "cambiar" ? prestamos.find((p) => p.id === hoja.id && p.regla) : undefined;
  return (
    <div className="mx-auto flex w-full max-w-[1000px] flex-col gap-4 px-4 py-5 md:px-8 md:py-8">
      <Cabecera titulo="Préstamos">
        <button type="button" onClick={() => setHoja({ tipo: "nuevo" })} className="press min-h-11 cursor-pointer rounded-full border-0 bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-hover">+ Agregar</button>
      </Cabecera>
      {porMoneda.map((r) => (
        <section key={r.moneda} aria-label={`Resumen de préstamos en ${r.moneda === "USD" ? "dólares" : "soles"}`} className="rise num grid grid-cols-3 gap-2">
          <div className="rounded-card border border-border bg-card px-4 py-3"><div className="text-xs text-muted">Capital que debes</div><div className="text-xl font-semibold">{dinero(r.capital, r.moneda, { centimos: true })}</div></div>
          <div className="rounded-card border border-border bg-card px-4 py-3"><div className="text-xs text-muted">Próximas cuotas</div><div className="text-xl font-semibold text-warning">{dinero(r.cuotaMes, r.moneda)}</div></div>
          <div className="rounded-card border border-border bg-card px-4 py-3"><div className="text-xs text-muted">Intereses y comisiones pagados</div><div className="text-xl font-semibold">{dinero(r.intereses, r.moneda)}</div></div>
        </section>
      ))}
      <div className="grid gap-3 lg:grid-cols-2">
        {prestamos.map((p) => <Prestamo key={p.id} p={p} hoy={hoy} onConciliar={() => setHoja({ tipo: "conciliar", id: p.id })} onCambiar={() => setHoja({ tipo: "cambiar", id: p.id })} />)}
      </div>
      {prestamos.length === 0 && (
        <div className="flex flex-col items-start gap-3 rounded-card border border-dashed border-border p-5 text-sm text-muted">
          Aún no tienes préstamos. Agrega uno con lo que recibiste (o lo que debes hoy) y su cuota: FINCAL aparta cada cuota en su fecha.
          <button type="button" onClick={() => setHoja({ tipo: "nuevo" })} className="press min-h-11 cursor-pointer rounded-control border-0 bg-primary px-4 font-semibold text-on-primary">+ Agregar préstamo</button>
        </div>
      )}
      {cerrados.length > 0 && <p className="m-0 text-xs text-muted">Préstamos cerrados: {cerrados.map((p) => p.nombre).join(", ")}.</p>}
      <p className="m-0 flex items-start gap-2 text-xs text-muted"><Icon name="escudo" size={16} className="shrink-0 text-income" />FINCAL nunca te pedirá el número del crédito ni tus claves bancarias.</p>
      {hoja?.tipo === "nuevo" && <NuevoPrestamo hoy={hoy} onCerrar={() => setHoja(null)} />}
      {conciliando && <Conciliar p={conciliando} hoy={hoy} onCerrar={() => setHoja(null)} />}
      {cambiando && <CambiarCuota p={cambiando} hoy={hoy} onCerrar={() => setHoja(null)} />}
    </div>
  );
}
