import { useMemo, useState } from "react";
import { computeSnapshot, reconcileAccount, reverseReconciliation, type CivilDate } from "@fincal/engine";
import { leerImporte, toTransfer, uuidv7 } from "@fincal/data";
import { Cabecera } from "../components/Cabecera.tsx";
import { Aviso, Segmentado } from "../components/Formulario.tsx";
import { Icon } from "../components/Icon.tsx";
import { TIPOS, useCuentas, type CuentaVista } from "../lib/cuentas.ts";
import { useFuente } from "../lib/calculo.ts";
import { useDatos } from "../lib/datos.tsx";
import { useAviso } from "../lib/aviso.tsx";
import { dinero, fecha as fechaCorta } from "../lib/formato.ts";

type Datos = NonNullable<ReturnType<typeof useCuentas>>;

function Hoja({ titulo, onCerrar, children }: { titulo: string; onCerrar: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6">
      <button type="button" aria-label="Cerrar" onClick={onCerrar} className="absolute inset-0 cursor-default border-0 bg-black/60" />
      <section role="dialog" aria-modal="true" aria-label={titulo}
        className="relative flex max-h-[calc(100dvh-24px)] w-full flex-col gap-4 overflow-y-auto rounded-t-[20px] border-t border-border bg-surface px-4 pt-3 pb-[max(24px,env(safe-area-inset-bottom))] [animation:fincal-sheet_.3s_var(--ease-fincal)_both] md:max-w-md md:rounded-[20px] md:border md:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="m-0 text-lg font-semibold">{titulo}</h2>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="press flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-transparent text-muted"><Icon name="cerrar" size={14} /></button>
        </div>
        {children}
      </section>
    </div>
  );
}

function Pildora({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={activo} onClick={onClick}
      className={`press min-h-11 cursor-pointer rounded-full border px-3.5 text-sm ${activo ? "border-income bg-income/10 font-medium text-text" : "border-border bg-transparent text-soft"}`}>{children}</button>
  );
}

const Campo = ({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) => (
  <label className="flex flex-col gap-1 text-xs text-muted">{etiqueta}{children}</label>
);
const claseEntrada = "min-h-11 rounded-control border border-border bg-card px-3 text-base text-text outline-none focus:border-income";

// ---------------------------------------------------------------- Crear o editar una cuenta
function EditorCuenta({ cuenta, hoy, onCerrar }: { cuenta: CuentaVista | null; hoy: CivilDate; onCerrar: () => void }) {
  const { fuente } = useFuente();
  const { cambio } = useDatos();
  const avisar = useAviso();
  const f = cuenta?.fila;
  const [nombre, setNombre] = useState(String(f?.name ?? ""));
  const [tipo, setTipo] = useState(String(f?.kind ?? "banco"));
  const [moneda, setMoneda] = useState<"PEN" | "USD">(f?.currency === "USD" ? "USD" : "PEN");
  const [saldo, setSaldo] = useState(f ? (Number(f.opening_balance_minor ?? 0) / 100).toFixed(2) : "");
  const [desde, setDesde] = useState(String(f?.opening_date ?? hoy));
  const [paraGastar, setParaGastar] = useState(f ? f.include_in_available !== false : true);
  const [error, setError] = useState<string | null>(null);
  const tieneMovimientos = cuenta !== null && (fuente?.list("movements").some((m) => m.account_id === cuenta.id) ?? false);

  const guardar = async () => {
    if (!fuente) return;
    if (!nombre.trim()) return setError("Ponle un nombre, por ejemplo «Cuenta sueldo» o «Efectivo».");
    const s = saldo.trim() === "" || /^0+([.,]0*)?$/.test(saldo.trim()) ? 0n : leerImporte(saldo);
    if (s === null) return setError("Escribe el saldo inicial, por ejemplo 1500 o 0.");
    const id = cuenta?.id ?? uuidv7(Date.now());
    const campos = { name: nombre.trim(), kind: tipo, currency: moneda, opening_balance_minor: Number(s), opening_date: desde, include_in_available: paraGastar };
    const previo = f ? Object.fromEntries(Object.keys(campos).map((k) => [k, (f[k] as string | number | boolean | undefined) ?? null])) : null;
    await fuente.upsert("accounts", id, campos);
    cambio();
    onCerrar();
    avisar({ texto: cuenta ? "Cuenta actualizada" : "Cuenta creada", detalle: nombre.trim(),
      deshacer: async () => { if (previo) await fuente.upsert("accounts", id, previo); else await fuente.remove("accounts", id); cambio(); } });
  };

  return (
    <Hoja titulo={cuenta ? `Editar ${cuenta.nombre}` : "Nueva cuenta"} onCerrar={onCerrar}>
      <Campo etiqueta="Nombre"><input value={nombre} maxLength={40} onChange={(e) => setNombre(e.target.value)} placeholder="Ej.: Cuenta sueldo" className={claseEntrada} /></Campo>
      <fieldset className="m-0 border-0 p-0"><legend className="mb-1.5 p-0 text-xs text-muted">Tipo</legend>
        <div className="flex flex-wrap gap-2">{Object.entries(TIPOS).map(([k, t]) => <Pildora key={k} activo={tipo === k} onClick={() => { setTipo(k); if (k === "ahorro") setParaGastar(false); }}>{t}</Pildora>)}</div>
      </fieldset>
      <div className="flex flex-col gap-1.5"><span className="text-xs text-muted">Moneda</span>
        <Segmentado etiqueta="Moneda" valor={moneda} onChange={setMoneda} opciones={[{ valor: "PEN", texto: "Soles (S/)" }, { valor: "USD", texto: "Dólares (US$)" }] as const} />
        {tieneMovimientos && moneda !== f?.currency && <span className="text-xs text-warning">Esta cuenta ya tiene movimientos: cambiar la moneda no convierte los importes.</span>}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Campo etiqueta="Saldo inicial"><input value={saldo} inputMode="decimal" onChange={(e) => setSaldo(e.target.value)} placeholder="0.00" className={`num ${claseEntrada}`} /></Campo>
        <Campo etiqueta="A la fecha"><input type="date" value={desde} max={hoy} onChange={(e) => e.target.value && setDesde(e.target.value)} className={`${claseEntrada} [color-scheme:dark]`} /></Campo>
      </div>
      <button type="button" role="switch" aria-checked={paraGastar} onClick={() => setParaGastar(!paraGastar)}
        className="press flex min-h-14 cursor-pointer items-center justify-between gap-3 rounded-card border border-border bg-card px-3.5 text-left text-text">
        <span className="flex flex-col"><span className="text-sm font-medium">Cuenta para gastar</span><span className="text-xs text-muted">Su saldo entra en «Puedes gastar hoy». El ahorro normalmente no.</span></span>
        <span aria-hidden="true" className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 ${paraGastar ? "bg-primary" : "bg-border-strong"}`}><span className={`size-5 rounded-full bg-white transition-transform ${paraGastar ? "translate-x-5" : ""}`} /></span>
      </button>
      {error && <Aviso>{error}</Aviso>}
      <button type="button" onClick={() => void guardar()} className="press min-h-[52px] cursor-pointer rounded-control border-0 bg-primary font-semibold text-on-primary hover:bg-primary-hover">{cuenta ? "Guardar cambios" : "Crear cuenta"}</button>
    </Hoja>
  );
}

// ---------------------------------------------------------------- Transferir
function Transferir({ datos, inicial, onCerrar }: { datos: Datos; inicial?: string; onCerrar: () => void }) {
  const { fuente } = useFuente();
  const { cambio } = useDatos();
  const avisar = useAviso();
  const { cuentas, hoy, input, base } = datos;
  const [desde, setDesde] = useState(inicial ?? cuentas.find((c) => c.paraGastar)?.id ?? cuentas[0]?.id ?? "");
  const [hacia, setHacia] = useState(cuentas.find((c) => c.id !== (inicial ?? cuentas[0]?.id))?.id ?? "");
  const [texto, setTexto] = useState("");
  const [cuando, setCuando] = useState<CivilDate>(hoy);
  const [otra, setOtra] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const origen = cuentas.find((c) => c.id === desde);
  const destino = cuentas.find((c) => c.id === hacia);
  const importe = leerImporte(texto);
  const fila = () => ({
    kind: "internal", status: cuando <= hoy ? "done" : "pending", from_account_id: desde, to_account_id: hacia,
    amount_from_minor: Number(importe ?? 0n), amount_to_minor: Number(importe ?? 0n), currency_from: origen?.moneda ?? base, currency_to: destino?.moneda ?? base,
    due_date: cuando, ...(cuando <= hoy ? { done_date: cuando } : {}),
  });
  const despues = useMemo(() => {
    if (importe === null || !origen || !destino || origen.id === destino.id) return null;
    const t = toTransfer({ ...fila(), id: "nueva" });
    return computeSnapshot({ ...input.data, transfers: [...input.data.transfers, t] }, hoy, input.options).byCurrency[base]?.available.available ?? null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [importe, desde, hacia, cuando]);

  const guardar = async () => {
    if (!fuente) return;
    if (!origen || !destino) return setError("Elige la cuenta de origen y la de destino.");
    if (origen.id === destino.id) return setError("El origen y el destino tienen que ser cuentas distintas.");
    if (origen.moneda !== destino.moneda) return setError("Por ahora, las transferencias son entre cuentas de la misma moneda.");
    if (importe === null) return setError("Escribe un importe mayor que cero.");
    const id = uuidv7(Date.now());
    await fuente.upsert("transfers", id, fila());
    cambio();
    onCerrar();
    avisar({ texto: "Transferencia guardada", detalle: `${origen.nombre} → ${destino.nombre} ${dinero(importe, origen.moneda)}`,
      deshacer: async () => { await fuente.upsert("transfers", id, { status: "cancelled" }); cambio(); } });
  };
  const elegir = (etiqueta: string, valor: string, set: (v: string) => void) => (
    <fieldset className="m-0 border-0 p-0"><legend className="mb-1.5 p-0 text-xs text-muted">{etiqueta}</legend>
      <div className="flex flex-wrap gap-2">{cuentas.map((c) => <Pildora key={c.id} activo={valor === c.id} onClick={() => set(c.id)}>{c.nombre} <span className="num text-muted">· {dinero(c.saldo, c.moneda)}</span></Pildora>)}</div>
    </fieldset>
  );

  return (
    <Hoja titulo="Transferir" onCerrar={onCerrar}>
      <label className="flex flex-col items-center gap-1">
        <span className="text-xs text-muted">Importe</span>
        <input value={texto} inputMode="decimal" autoFocus placeholder="0.00" onChange={(e) => { setTexto(e.target.value); setError(null); }} aria-label="Importe"
          className="num w-full border-0 bg-transparent text-center text-[40px] leading-tight font-semibold text-text outline-none placeholder:text-border-strong" />
      </label>
      {elegir("Desde", desde, setDesde)}
      <button type="button" onClick={() => { setDesde(hacia); setHacia(desde); }} aria-label="Intercambiar origen y destino"
        className="press flex size-11 cursor-pointer items-center justify-center self-center rounded-full border border-border bg-surface text-info">⇅</button>
      {elegir("Hacia", hacia, setHacia)}
      <div className="flex flex-wrap gap-2">
        <Pildora activo={!otra && cuando === hoy} onClick={() => { setOtra(false); setCuando(hoy); }}>Hoy</Pildora>
        <Pildora activo={otra} onClick={() => setOtra(true)}>Otra fecha</Pildora>
      </div>
      {otra && <input type="date" aria-label="Fecha de la transferencia" value={cuando} onChange={(e) => e.target.value && setCuando(e.target.value)} className={`${claseEntrada} [color-scheme:dark]`} />}
      <div className="flex gap-2.5 rounded-card border border-info/30 bg-info/8 p-3 text-[13px] leading-snug">
        <Icon name="info" size={18} className="shrink-0 text-info" />
        <span>No es un ingreso ni un gasto.{" "}
          {despues !== null && datos.disponible !== null && despues !== datos.disponible
            ? <>«Puedes gastar hoy» pasa de <span className="num">{dinero(datos.disponible, base)}</span> a <strong className="num font-semibold">{dinero(despues, base)}</strong>.</>
            : "Entre cuentas para gastar, «Puedes gastar hoy» no cambia."}
        </span>
      </div>
      {error && <Aviso>{error}</Aviso>}
      <button type="button" onClick={() => void guardar()} className="press min-h-[52px] cursor-pointer rounded-control border-0 bg-primary font-semibold text-on-primary hover:bg-primary-hover">
        {importe !== null && origen ? `Transferir ${dinero(importe, origen.moneda)}` : "Transferir"}
      </button>
    </Hoja>
  );
}

// ---------------------------------------------------------------- Conciliar
function Conciliar({ datos, cuenta, onCerrar }: { datos: Datos; cuenta: CuentaVista; onCerrar: () => void }) {
  const { fuente } = useFuente();
  const { cambio } = useDatos();
  const avisar = useAviso();
  const { hoy, input } = datos;
  const [texto, setTexto] = useState("");
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const banco = texto.trim().startsWith("-") ? (() => { const v = leerImporte(texto.trim().slice(1)); return v === null ? null : -v; })() : leerImporte(texto) ?? (/^0+([.,]0*)?$/.test(texto.trim()) ? 0n : null);
  const delta = banco === null ? null : banco - cuenta.saldo;

  const guardar = async () => {
    if (!fuente) return;
    if (banco === null) return setError("Escribe el saldo que muestra tu banco, por ejemplo 4232.50.");
    if (delta === 0n) { onCerrar(); avisar({ texto: "Coincide con tu banco", detalle: cuenta.nombre }); return; }
    const cuentaMotor = input.data.accounts.find((a) => a.id === cuenta.id)!;
    const ajuste = reconcileAccount({ id: uuidv7(Date.now()), account: cuentaMotor, data: input.data, date: hoy, statedBalance: banco, ...(motivo.trim() ? { reason: motivo.trim() } : {}) });
    await fuente.upsert("balance_adjustments", ajuste.id, {
      target_kind: "account", account_id: cuenta.id, date: ajuste.date, previous_minor: Number(ajuste.previous), new_minor: Number(ajuste.next), delta_minor: Number(ajuste.delta),
      ...(ajuste.reason ? { reason: ajuste.reason } : {}),
    });
    cambio();
    onCerrar();
    avisar({ texto: "Saldo conciliado", detalle: `${cuenta.nombre} ${dinero(ajuste.delta, cuenta.moneda, { signo: ajuste.delta > 0n })}`,
      deshacer: async () => {
        // Una conciliación no se borra: se revierte con otra (T10).
        const r = reverseReconciliation(ajuste, uuidv7(Date.now()), hoy, ajuste.next);
        await fuente.upsert("balance_adjustments", r.id, { target_kind: "account", account_id: cuenta.id, date: r.date, previous_minor: Number(r.previous), new_minor: Number(r.next), delta_minor: Number(r.delta), reason: "Deshecha" });
        cambio();
      } });
  };

  return (
    <Hoja titulo={`Conciliar ${cuenta.nombre}`} onCerrar={onCerrar}>
      <p className="m-0 text-sm text-muted">Escribe el saldo que muestra tu banco hoy (o el efectivo que contaste). FINCAL guarda la diferencia como un ajuste, sin inventar un gasto.</p>
      <div className="num flex justify-between rounded-card border border-border bg-card px-4 py-3.5 text-sm"><span className="text-muted">Según FINCAL, hoy</span><span className="font-semibold">{dinero(cuenta.saldo, cuenta.moneda, { centimos: true })}</span></div>
      <Campo etiqueta="Saldo en tu banco"><input value={texto} inputMode="decimal" autoFocus onChange={(e) => { setTexto(e.target.value); setError(null); }} placeholder="0.00" className={`num ${claseEntrada} text-xl font-semibold`} /></Campo>
      {delta !== null && delta !== 0n && (
        <div className="num flex flex-col gap-1.5 rounded-card border border-warning/30 bg-warning/8 px-4 py-3.5">
          <div className="flex items-baseline justify-between"><span className="text-sm">Diferencia</span><span className="text-xl font-semibold text-warning">{dinero(delta, cuenta.moneda, { signo: delta > 0n, centimos: true })}</span></div>
          <span className="text-[13px] leading-snug text-muted">Tu saldo pasa a {dinero(banco!, cuenta.moneda, { centimos: true })}. No aparece como gasto ni ingreso en Análisis. Si sabes qué fue, por ejemplo una comisión, mejor regístralo como movimiento.</span>
        </div>
      )}
      {delta === 0n && <Aviso tipo="ok">Coincide con tu banco. No hace falta ajustar nada.</Aviso>}
      <Campo etiqueta="Motivo (opcional)"><input value={motivo} maxLength={200} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: no sé de dónde salió" className={claseEntrada} /></Campo>
      {error && <Aviso>{error}</Aviso>}
      <button type="button" onClick={() => void guardar()} className="press min-h-[52px] cursor-pointer rounded-control border-0 bg-primary font-semibold text-on-primary hover:bg-primary-hover">
        {delta !== null && delta !== 0n ? `Guardar ajuste de ${dinero(delta, cuenta.moneda, { signo: delta > 0n, centimos: true })}` : "Conciliar"}
      </button>
    </Hoja>
  );
}

// ---------------------------------------------------------------- Detalle de una cuenta
function DetalleCuenta({ cuenta, onCerrar, onEditar, onConciliar, onTransferir }: { cuenta: CuentaVista; onCerrar: () => void; onEditar: () => void; onConciliar: () => void; onTransferir: () => void }) {
  const { fuente } = useFuente();
  const { cambio } = useDatos();
  const avisar = useAviso();
  const archivar = async () => {
    if (!fuente) return;
    const estado = cuenta.archivada ? "active" : "archived";
    await fuente.upsert("accounts", cuenta.id, { status: estado });
    cambio();
    onCerrar();
    avisar({ texto: cuenta.archivada ? "Cuenta recuperada" : "Cuenta archivada", detalle: cuenta.nombre,
      deshacer: async () => { await fuente.upsert("accounts", cuenta.id, { status: cuenta.archivada ? "archived" : "active" }); cambio(); } });
  };
  return (
    <Hoja titulo={cuenta.nombre} onCerrar={onCerrar}>
      <div className="flex flex-col"><span className="text-xs text-muted">{TIPOS[cuenta.tipo] ?? "Cuenta"} · {cuenta.moneda === "USD" ? "dólares" : "soles"} · {cuenta.paraGastar ? "cuenta para gastar" : "no cuenta para gastar"}</span>
        <span className="num text-[32px] font-semibold tracking-tight">{dinero(cuenta.saldo, cuenta.moneda, { centimos: true })}</span></div>
      {!cuenta.archivada && (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onTransferir} className="press min-h-11 cursor-pointer rounded-control border border-border bg-transparent text-sm font-medium text-text">Transferir</button>
          <button type="button" onClick={onConciliar} className="press min-h-11 cursor-pointer rounded-control border border-border bg-transparent text-sm font-medium text-text">Conciliar</button>
          <button type="button" onClick={onEditar} className="press min-h-11 cursor-pointer rounded-control border border-border bg-transparent text-sm font-medium text-text">Editar</button>
          <button type="button" onClick={() => void archivar()} disabled={!cuenta.puedeArchivar}
            className="press min-h-11 cursor-pointer rounded-control border border-border bg-transparent text-sm font-medium text-text disabled:cursor-not-allowed disabled:text-muted">Archivar</button>
        </div>
      )}
      {!cuenta.archivada && !cuenta.puedeArchivar && <p className="m-0 text-xs text-muted">Para archivarla, su saldo tiene que quedar en cero: transfiérelo a otra cuenta o concilia.</p>}
      {cuenta.archivada && <button type="button" onClick={() => void archivar()} className="press min-h-11 cursor-pointer rounded-control border border-border bg-transparent text-sm font-medium text-text">Recuperar cuenta</button>}
      <section className="flex flex-col gap-2">
        <h3 className="m-0 text-xs font-medium tracking-wide text-muted uppercase">Conciliaciones</h3>
        {cuenta.conciliaciones.length === 0 && <p className="m-0 text-sm text-muted">Aún no conciliaste esta cuenta con tu banco.</p>}
        {cuenta.conciliaciones.map((c) => (
          <div key={c.id} className="num flex items-center justify-between gap-3 rounded-card border border-border bg-card px-3.5 py-2.5 text-sm">
            <span className="flex flex-col"><span>{fechaCorta(c.fecha)}</span><span className="text-xs text-muted">{c.motivo || `${dinero(c.antes, cuenta.moneda)} → ${dinero(c.despues, cuenta.moneda)}`}</span></span>
            <span className={c.delta < 0n ? "text-warning" : "text-income"}>{dinero(c.delta, cuenta.moneda, { signo: c.delta > 0n, centimos: true })}</span>
          </div>
        ))}
      </section>
    </Hoja>
  );
}

// ---------------------------------------------------------------- Pantalla
export function Cuentas() {
  const datos = useCuentas();
  const [hoja, setHoja] = useState<null | { tipo: "nueva" | "editar" | "detalle" | "conciliar" | "transferir"; id?: string }>(null);
  const [verArchivadas, setVerArchivadas] = useState(false);
  if (!datos) return <div role="status" className="p-8 text-sm text-muted">Cargando…</div>;
  const { cuentas, archivadas, base, hoy } = datos;
  const lista = verArchivadas ? archivadas : cuentas;
  const sel = [...cuentas, ...archivadas].find((c) => c.id === hoja?.id) ?? null;
  const ultima = (c: CuentaVista) => c.conciliaciones[0] ? `Conciliada el ${fechaCorta(c.conciliaciones[0].fecha)}` : "Sin conciliar";

  return (
    <div className="mx-auto flex max-w-[860px] flex-col gap-4 px-4 py-5 md:px-8 md:py-8">
      <Cabecera titulo="Cuentas">
        <button type="button" onClick={() => setHoja({ tipo: "nueva" })} className="press min-h-11 cursor-pointer rounded-full border-0 bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-hover">+ Nueva</button>
      </Cabecera>
      <section aria-label="Resumen de cuentas" className="rise num flex flex-col gap-3 rounded-card border border-border bg-card p-4">
        <div><div className="text-xs text-muted">Saldo real (cuentas para gastar)</div><div className="text-[32px] leading-tight font-semibold tracking-tight">{dinero(datos.paraGastar, base, { centimos: true })}</div></div>
        {datos.aparte !== 0n && <div className="flex justify-between border-t border-border pt-2.5 text-sm"><span className="text-muted">Ahorro aparte</span><span>{dinero(datos.aparte, base)}</span></div>}
      </section>
      {cuentas.length > 0 && (
        <div className="rise grid grid-cols-2 gap-2">
          <button type="button" disabled={cuentas.length < 2} onClick={() => setHoja({ tipo: "transferir" })}
            className="press flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-control border border-border bg-transparent text-sm font-medium text-text disabled:cursor-not-allowed disabled:text-muted">⇄ Transferir</button>
          <button type="button" onClick={() => setHoja(cuentas.length === 1 ? { tipo: "conciliar", id: cuentas[0]!.id } : { tipo: "detalle", id: cuentas[0]!.id })}
            className="press flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-control border border-border bg-transparent text-sm font-medium text-text">⚖ Conciliar</button>
        </div>
      )}
      {cuentas.length === 1 && <p className="-mt-2 m-0 text-xs text-muted">Para transferir necesitas al menos dos cuentas, por ejemplo tu cuenta y tu efectivo.</p>}
      <div className="rise flex flex-col gap-2">
        {lista.map((c) => (
          <button key={c.id} type="button" onClick={() => setHoja({ tipo: "detalle", id: c.id })}
            className="press flex w-full cursor-pointer flex-col gap-2.5 rounded-card border border-border bg-card p-3.5 text-left text-text hover:border-border-strong">
            <span className="flex w-full items-center gap-3">
              <span className="flex min-w-0 flex-1 flex-col"><span className="text-[15px] font-semibold">{c.nombre}</span><span className="text-xs text-muted">{TIPOS[c.tipo] ?? "Cuenta"} · {c.moneda === "USD" ? "dólares" : "soles"}</span></span>
              <span className="num text-lg font-semibold">{dinero(c.saldo, c.moneda)}</span>
            </span>
            <span className="flex w-full items-center justify-between border-t border-border pt-2 text-xs text-muted">
              <span>{ultima(c)}</span>
              <span className={c.paraGastar ? "text-income" : ""}>{c.paraGastar ? "✓ Cuenta para gastar" : "No cuenta para gastar"}</span>
            </span>
          </button>
        ))}
        {lista.length === 0 && <p className="m-0 rounded-card border border-dashed border-border p-5 text-sm text-muted">{verArchivadas ? "No tienes cuentas archivadas." : "Aún no tienes cuentas. Crea la primera con «+ Nueva»."}</p>}
      </div>
      {(archivadas.length > 0 || verArchivadas) && (
        <button type="button" onClick={() => setVerArchivadas(!verArchivadas)} className="min-h-11 cursor-pointer self-center border-0 bg-transparent text-sm text-info">
          {verArchivadas ? "‹ Volver a mis cuentas" : `Ver cuentas archivadas (${archivadas.length})`}
        </button>
      )}

      {hoja?.tipo === "nueva" && <EditorCuenta cuenta={null} hoy={hoy} onCerrar={() => setHoja(null)} />}
      {hoja?.tipo === "editar" && sel && <EditorCuenta cuenta={sel} hoy={hoy} onCerrar={() => setHoja(null)} />}
      {hoja?.tipo === "detalle" && sel && <DetalleCuenta cuenta={sel} onCerrar={() => setHoja(null)} onEditar={() => setHoja({ tipo: "editar", id: sel.id })}
        onConciliar={() => setHoja({ tipo: "conciliar", id: sel.id })} onTransferir={() => setHoja({ tipo: "transferir", id: sel.id })} />}
      {hoja?.tipo === "conciliar" && sel && <Conciliar datos={datos} cuenta={sel} onCerrar={() => setHoja(null)} />}
      {hoja?.tipo === "transferir" && <Transferir datos={datos} {...(hoja.id ? { inicial: hoja.id } : {})} onCerrar={() => setHoja(null)} />}
    </div>
  );
}

