import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { isAcceptableCardName, type CivilDate } from "@fincal/engine";
import { leerImporte, uuidv7 } from "@fincal/data";
import { Cabecera } from "../components/Cabecera.tsx";
import { Aviso, Segmentado } from "../components/Formulario.tsx";
import { Icon } from "../components/Icon.tsx";
import { Hoja } from "../components/Hoja.tsx";
import { useTarjetas, type TarjetaVista } from "../lib/tarjetas.ts";
import { ActualizarDeuda, Disposicion, EstadoDeCuenta, PagarTarjeta, vencimientoActual } from "../components/AccionesTarjeta.tsx";

type Accion = "pagar" | "deuda" | "efectivo" | "estado";
const ESTADO_VENC = { paid: ["Pagado", "text-income"], pending: ["Por pagar", "text-warning"], overdue: ["Atrasado", "text-expense"], future: ["Próximo", "text-muted"] } as const;
import { useFuente } from "../lib/calculo.ts";
import { useDatos } from "../lib/datos.tsx";
import { useAviso } from "../lib/aviso.tsx";
import { useNuevoMovimiento } from "../lib/formulario.tsx";
import { dinero, fecha as fechaCorta } from "../lib/formato.ts";

const claseEntrada = "min-h-11 rounded-control border border-border bg-card px-3 text-base text-text outline-none focus:border-income";
const dias = (de: CivilDate, a: CivilDate) => Math.round((Date.parse(a) - Date.parse(de)) / 86_400_000);
const NO_PEDIMOS = "FINCAL nunca te pedirá el número de tu tarjeta, el código de seguridad ni tus claves bancarias.";

export function IconoTarjeta({ tam = 36 }: { tam?: number }) {
  return (
    <span aria-hidden="true" className="flex shrink-0 items-center justify-center rounded-[10px] border border-info/25 bg-info/12 text-info" style={{ width: tam, height: tam }}>
      <Icon name="tarjetas" size={16} />
    </span>
  );
}

function Uso({ t }: { t: TarjetaVista }) {
  if (t.uso === null || t.limite === null) return null;
  const pct = Math.min(100, Math.max(0, t.uso));
  const color = pct >= 90 ? "bg-expense" : pct >= 70 ? "bg-warning" : "bg-info";
  const exceso = t.deuda - t.limite;
  return (
    <div className="flex w-full flex-col gap-1.5">
      <div role="img" aria-label={`Usas ${dinero(t.deuda, t.moneda)} de un límite de ${dinero(t.limite, t.moneda)} (${Math.round(t.uso)} %)`} className="h-2 overflow-hidden rounded-full bg-border">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <div className="num flex justify-between gap-3 text-xs text-muted"><span>{Math.round(t.uso)} % usado</span>
        {exceso > 0n ? <span className="text-expense">Pasaste el límite por {dinero(exceso, t.moneda)}</span> : <span>Disponible {dinero(t.disponible ?? 0n, t.moneda)}</span>}</div>
    </div>
  );
}

function Datos({ t, hoy }: { t: TarjetaVista; hoy: CivilDate }) {
  const celda = (titulo: string, valor: string, sub?: string, color = "") => (
    <div className="flex flex-col"><dt className="text-xs text-muted">{titulo}</dt><dd className={`m-0 ${color}`}>{valor}</dd>{sub && <dd className="m-0 text-xs text-muted">{sub}</dd>}</div>
  );
  return (
    <dl className="num m-0 grid w-full grid-cols-3 gap-2 border-t border-border pt-3 text-sm">
      {celda("Límite", t.limite !== null ? dinero(t.limite, t.moneda) : "—")}
      {t.proximoPago ? celda("Pagar", dinero(t.proximoPago.monto, t.moneda), `hasta ${fechaCorta(t.proximoPago.fecha)}`, "text-warning") : celda("Pagar", "—")}
      {t.cierre ? celda("Cierre", fechaCorta(t.cierre), `en ${dias(hoy, t.cierre)} días`) : celda("Cierre", "—")}
    </dl>
  );
}

/** Agregar o editar una tarjeta: solo nombre, deuda y moneda son obligatorios (D10). */
function EditorTarjeta({ t, hoy, onCerrar }: { t: TarjetaVista | null; hoy: CivilDate; onCerrar: () => void }) {
  const { fuente } = useFuente();
  const { cambio } = useDatos();
  const avisar = useAviso();
  const f = t?.fila;
  const cuentas = (fuente?.list("accounts") ?? []).filter((c) => c.status !== "archived");
  const n = (v: unknown) => (typeof v === "number" ? String(v) : "");
  const m = (v: unknown) => (typeof v === "number" ? (v / 100).toFixed(2) : "");
  const [nombre, setNombre] = useState(String(f?.name ?? ""));
  const [moneda, setMoneda] = useState<"PEN" | "USD">(f?.currency === "USD" ? "USD" : "PEN");
  const [deuda, setDeuda] = useState(f ? m(f.opening_debt_minor) : "");
  const [desde, setDesde] = useState(String(f?.opening_debt_date ?? hoy));
  const [mas, setMas] = useState(Boolean(f && (f.credit_limit_minor || f.closing_day || f.due_day)));
  const [limite, setLimite] = useState(m(f?.credit_limit_minor));
  const [cierre, setCierre] = useState(n(f?.closing_day));
  const [pago, setPago] = useState(n(f?.due_day));
  const [cuenta, setCuenta] = useState(String(f?.default_payment_account_id ?? ""));
  const [politica, setPolitica] = useState<"total" | "minimum" | "fixed">(f?.payment_policy === "minimum" ? "minimum" : f?.payment_policy === "fixed" ? "fixed" : "total");
  const [fijo, setFijo] = useState(m(f?.payment_fixed_minor));
  const [error, setError] = useState<string | null>(null);
  const bloquearDeuda = t?.tieneMovimientos ?? false;

  const guardar = async () => {
    if (!fuente) return;
    if (!isAcceptableCardName(nombre)) return setError(nombre.replace(/\D/g, "").length >= 12 ? "No escribas el número de la tarjeta: ponle un nombre, por ejemplo «Visa sueldo»." : "Ponle un nombre de 1 a 40 caracteres, por ejemplo «Visa sueldo».");
    const vacio = (s: string) => s.trim() === "" || /^0+([.,]0*)?$/.test(s.trim());
    const d = vacio(deuda) ? 0n : leerImporte(deuda);
    if (d === null) return setError("Escribe cuánto debes hoy, por ejemplo 1450 o 0.");
    const l = vacio(limite) ? null : leerImporte(limite);
    if (!vacio(limite) && l === null) return setError("El límite no es un importe válido.");
    const dia = (s: string) => (s.trim() === "" ? null : Number(s));
    const c = dia(cierre), p = dia(pago);
    if ((c !== null && !(c >= 1 && c <= 31)) || (p !== null && !(p >= 1 && p <= 31))) return setError("Los días de cierre y de pago van del 1 al 31.");
    const fx = politica === "fixed" ? leerImporte(fijo) : null;
    if (politica === "fixed" && fx === null) return setError("Escribe el monto fijo que pagas cada mes.");
    const id = t?.id ?? uuidv7(Date.now());
    const campos = {
      name: nombre.trim(), currency: moneda,
      ...(bloquearDeuda ? {} : { opening_debt_minor: Number(d), opening_debt_date: desde }),
      credit_limit_minor: l === null ? null : Number(l), closing_day: c, due_day: p,
      default_payment_account_id: cuenta || null, payment_policy: politica, payment_fixed_minor: fx === null ? null : Number(fx),
    };
    const previo = f ? Object.fromEntries(Object.keys(campos).map((k) => [k, (f[k] as string | number | null | undefined) ?? null])) : null;
    await fuente.upsert("credit_cards", id, t ? campos : { ...campos, status: "active" });
    cambio();
    onCerrar();
    avisar({ texto: t ? "Tarjeta actualizada" : "Tarjeta agregada", detalle: nombre.trim(),
      deshacer: async () => { if (previo) await fuente.upsert("credit_cards", id, previo); else await fuente.remove("credit_cards", id); cambio(); } });
  };

  return (
    <Hoja titulo={t ? `Editar ${t.nombre}` : "Agregar tarjeta"} onCerrar={onCerrar}>
      <label className="flex flex-col gap-1 text-xs text-muted">Nombre
        <input value={nombre} maxLength={40} onChange={(e) => setNombre(e.target.value)} placeholder="Ej.: Visa sueldo" className={claseEntrada} />
      </label>
      <div className="flex flex-col gap-1.5"><span className="text-xs text-muted">Moneda</span>
        <Segmentado etiqueta="Moneda" valor={moneda} onChange={setMoneda} opciones={[{ valor: "PEN", texto: "Soles (S/)" }, { valor: "USD", texto: "Dólares (US$)" }] as const} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-xs text-muted">Deuda actual
          <input value={deuda} inputMode="decimal" disabled={bloquearDeuda} onChange={(e) => setDeuda(e.target.value)} placeholder="0.00" className={`num ${claseEntrada} disabled:opacity-60`} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">A la fecha
          <input type="date" value={desde} max={hoy} disabled={bloquearDeuda} onChange={(e) => e.target.value && setDesde(e.target.value)} className={`${claseEntrada} [color-scheme:dark] disabled:opacity-60`} />
        </label>
      </div>
      {bloquearDeuda && <p className="-mt-2 m-0 text-xs text-muted">Esta tarjeta ya tiene movimientos: para corregir la deuda usa «Actualizar deuda».</p>}
      {!mas ? (
        <button type="button" onClick={() => setMas(true)} className="min-h-11 cursor-pointer self-start border-0 bg-transparent p-0 text-sm text-info">+ Más datos (opcional): límite, cierre y pago</button>
      ) : (
        <div className="flex flex-col gap-3 rounded-card border border-border p-3">
          <label className="flex flex-col gap-1 text-xs text-muted">Límite de crédito
            <input value={limite} inputMode="decimal" onChange={(e) => setLimite(e.target.value)} placeholder="Opcional" className={`num ${claseEntrada}`} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-xs text-muted">Día de cierre
              <input value={cierre} inputMode="numeric" maxLength={2} onChange={(e) => setCierre(e.target.value.replace(/\D/g, ""))} placeholder="Ej.: 25" className={`num ${claseEntrada}`} />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted">Día de pago
              <input value={pago} inputMode="numeric" maxLength={2} onChange={(e) => setPago(e.target.value.replace(/\D/g, ""))} placeholder="Ej.: 5" className={`num ${claseEntrada}`} />
            </label>
          </div>
          <p className="m-0 text-xs text-muted">Con el día de pago, FINCAL ubica el pago en el calendario. Sin él, reserva toda la deuda en lo que puedes gastar.</p>
          {cuentas.length > 0 && (
            <fieldset className="m-0 border-0 p-0"><legend className="mb-1.5 p-0 text-xs text-muted">Cuenta de pago habitual</legend>
              <div className="flex flex-wrap gap-2">
                {[{ id: "", name: "Ninguna" }, ...cuentas].map((c) => (
                  <button key={c.id || "ninguna"} type="button" aria-pressed={cuenta === c.id} onClick={() => setCuenta(c.id)}
                    className={`press min-h-11 cursor-pointer rounded-full border px-3.5 text-sm ${cuenta === c.id ? "border-income bg-income/10 font-medium text-text" : "border-border bg-transparent text-soft"}`}>{String(c.name)}</button>
                ))}
              </div>
            </fieldset>
          )}
          <div className="flex flex-col gap-1.5"><span className="text-xs text-muted">¿Cuánto pagas cada mes?</span>
            <Segmentado etiqueta="Política de pago" valor={politica} onChange={setPolitica} opciones={[{ valor: "total", texto: "Todo" }, { valor: "minimum", texto: "Mínimo" }, { valor: "fixed", texto: "Fijo" }] as const} />
            {politica === "fixed" && <input value={fijo} inputMode="decimal" onChange={(e) => setFijo(e.target.value)} placeholder="Monto fijo" aria-label="Monto fijo" className={`num ${claseEntrada}`} />}
            {politica !== "total" && <span className="text-xs text-warning">Lo que no pagues pasa al siguiente mes y el banco podría cobrar intereses.</span>}
          </div>
        </div>
      )}
      {(() => { const d = leerImporte(deuda), l = leerImporte(limite); return d !== null && l !== null && l > 0n && d > l && !bloquearDeuda
        ? <Aviso tipo="info">La deuda es mayor que el límite. Si es correcto, puedes guardar igual; si no, revisa los dos montos.</Aviso> : null; })()}
      <p className="m-0 flex items-start gap-2 text-xs text-muted"><Icon name="escudo" size={16} className="shrink-0 text-income" />{NO_PEDIMOS}</p>
      {error && <Aviso>{error}</Aviso>}
      <button type="button" onClick={() => void guardar()} className="press min-h-[52px] cursor-pointer rounded-control border-0 bg-primary font-semibold text-on-primary hover:bg-primary-hover">{t ? "Guardar cambios" : "Agregar tarjeta"}</button>
    </Hoja>
  );
}

function Detalle({ t, hoy, onEditar, onCerrar, onAccion }: { t: TarjetaVista; hoy: CivilDate; onEditar: () => void; onCerrar?: () => void; onAccion: (a: Accion, fecha?: CivilDate) => void }) {
  const { fuente } = useFuente();
  const { cambio } = useDatos();
  const avisar = useAviso();
  const nuevo = useNuevoMovimiento();
  const archivar = async () => {
    if (!fuente) return;
    const estado = t.archivada ? "active" : "archived";
    await fuente.upsert("credit_cards", t.id, { status: estado });
    cambio();
    onCerrar?.();
    avisar({ texto: t.archivada ? "Tarjeta recuperada" : "Tarjeta archivada", detalle: t.nombre,
      deshacer: async () => { await fuente.upsert("credit_cards", t.id, { status: t.archivada ? "archived" : "active" }); cambio(); } });
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <IconoTarjeta tam={44} />
        <div className="min-w-0 flex-1">
          <div className="text-xs text-muted">{[t.limite !== null && `Límite ${dinero(t.limite, t.moneda)}`, t.fila.due_day && `paga el ${t.fila.due_day}`, t.fila.closing_day && `cierra el ${t.fila.closing_day}`].filter(Boolean).join(" · ") || "Solo nombre y deuda"}</div>
          <h2 className="m-0 truncate text-xl font-semibold">{t.nombre}</h2>
        </div>
        {onCerrar && <button type="button" onClick={onCerrar} aria-label="Cerrar" className="press flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-transparent text-muted"><Icon name="cerrar" size={14} /></button>}
      </div>
      <div className="flex flex-col"><span className="text-xs text-muted">Deuda</span><span className="num text-[32px] leading-tight font-semibold">{dinero(t.deuda, t.moneda, { centimos: true })}</span>
        {t.aFavor > 0n && <span className="num text-sm text-income">Saldo a favor {dinero(t.aFavor, t.moneda)}</span>}</div>
      <Uso t={t} />
      <Datos t={t} hoy={hoy} />
      {t.modo === "undated" && t.deuda > 0n && <p className="m-0 text-xs text-muted">Sin día de pago, FINCAL reserva toda la deuda ({dinero(t.sinFecha, t.moneda)}) en lo que puedes gastar. <button type="button" onClick={onEditar} className="cursor-pointer border-0 bg-transparent p-0 text-info underline underline-offset-2">Completar datos</button></p>}
      {!t.archivada && (() => {
        const v = vencimientoActual(t);
        const sec = "press min-h-11 cursor-pointer rounded-control border border-border bg-transparent text-sm font-medium text-text";
        return (
          <div className="flex flex-col gap-2">
            <button type="button" onClick={() => onAccion("pagar")}
              className="press min-h-[52px] cursor-pointer rounded-control border-0 bg-primary font-semibold text-on-primary hover:bg-primary-hover">
              {v ? `Pagar ${dinero(v.pendiente, t.moneda)}` : "Pagar tarjeta"}
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => { onCerrar?.(); nuevo({ tarjeta: t.id, tipo: "expense" }); }} className={sec}>+ Compra</button>
              <button type="button" onClick={() => { onCerrar?.(); nuevo({ tarjeta: t.id, tipo: "income" }); }} className={sec}>Devolución</button>
              <button type="button" onClick={() => onAccion("deuda")} className={sec}>Actualizar deuda</button>
              <button type="button" onClick={() => onAccion("efectivo")} className={sec}>Sacar efectivo</button>
            </div>
          </div>
        );
      })()}
      {t.vencimientos.length > 0 && (
        <section aria-label="Vencimientos" className="flex flex-col gap-1.5">
          <h3 className="m-0 text-sm font-semibold">Vencimientos</h3>
          {t.vencimientos.map((v) => {
            const [etq, color] = ESTADO_VENC[v.estado];
            return (
              <button key={v.fecha} type="button" onClick={() => onAccion("estado", v.fecha)}
                className="press num flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-control border border-border bg-card px-3 py-2 text-left text-sm text-text hover:border-border-strong">
                <span className="flex flex-col"><span>Vence {fechaCorta(v.fecha)}</span>
                  <span className="text-xs text-muted"><span className={color}>{etq}</span>{v.pagado > 0n ? ` · pagaste ${dinero(v.pagado, t.moneda)}` : ""}{v.minimo !== null ? ` · mínimo ${dinero(v.minimo, t.moneda)}` : ""}</span></span>
                <span className="flex flex-col items-end"><span className="font-semibold">{dinero(v.pendiente, t.moneda)}</span><span className="text-xs text-info">Mínimo o corregir</span></span>
              </button>
            );
          })}
        </section>
      )}
      <section aria-label="Últimos cargos" className="flex flex-col gap-1.5">
        <h3 className="m-0 text-sm font-semibold">Últimos movimientos</h3>
        {t.cargos.length === 0 && <p className="m-0 text-xs text-muted">Aún no registras compras ni pagos con esta tarjeta.</p>}
        {t.cargos.map((c) => (
          <div key={c.id} className="num flex items-center justify-between gap-3 rounded-control border border-border bg-card px-3 py-2 text-sm">
            <span className="flex min-w-0 flex-col"><span className="truncate">{c.nombre}</span>
              <span className="text-xs text-muted">{fechaCorta(c.fecha)}{c.pendiente ? " · programado" : ""}{c.cuotas ? ` · ${c.cuotas} cuotas` : ""}{c.incluida ? " · ya estaba en la deuda" : ""}</span></span>
            {(() => { const baja = c.tipo === "devolucion" || c.tipo === "pago"; return <span className={baja ? "text-income" : ""}>{dinero(baja ? c.monto : -c.monto, t.moneda, { signo: baja })}</span>; })()}
          </div>
        ))}
      </section>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onEditar} className="press flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-control border border-border bg-transparent text-sm font-medium text-text"><Icon name="editar" size={16} className="text-muted" />Editar</button>
        <button type="button" onClick={() => void archivar()} disabled={!t.archivada && !t.puedeArchivar}
          className="press min-h-11 cursor-pointer rounded-control border border-border bg-transparent text-sm font-medium text-text disabled:cursor-not-allowed disabled:text-muted">{t.archivada ? "Recuperar" : "Archivar"}</button>
      </div>
      {!t.archivada && !t.puedeArchivar && <p className="m-0 text-xs text-muted">Para archivarla, su deuda y su saldo a favor tienen que estar en cero.</p>}
    </div>
  );
}

export function Tarjetas() {
  const datos = useTarjetas();
  const [hoja, setHoja] = useState<null | { tipo: "nueva" | "editar" | "detalle" | Accion; id?: string; fecha?: CivilDate }>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [verArchivadas, setVerArchivadas] = useState(false);
  // Desde el calendario: /tarjetas?pagar=<tarjeta> abre directo «Pagar».
  const [params, setParams] = useSearchParams();
  const pagar = params.get("pagar");
  useEffect(() => {
    if (!pagar || !datos) return;
    if (datos.tarjetas.some((t) => t.id === pagar)) { setSel(pagar); setHoja({ tipo: "pagar", id: pagar }); }
    setParams({}, { replace: true });
  }, [pagar, datos, setParams]);
  if (!datos) return <div role="status" className="p-8 text-sm text-muted">Cargando…</div>;
  const { tarjetas, archivadas, porMoneda, hoy, activo } = datos;
  const lista = verArchivadas ? archivadas : tarjetas;
  const todas = [...tarjetas, ...archivadas];
  const elegida = todas.find((t) => t.id === (sel ?? tarjetas[0]?.id)) ?? null;
  const enHoja = todas.find((t) => t.id === hoja?.id) ?? null;

  return (
    <div className="flex min-h-dvh">
      <div className="mx-auto flex min-w-0 max-w-[1000px] flex-1 flex-col gap-4 px-4 py-5 md:px-8 md:py-8">
        <Cabecera titulo="Tarjetas de crédito">
          <button type="button" onClick={() => setHoja({ tipo: "nueva" })} className="press min-h-11 cursor-pointer rounded-full border-0 bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-hover">+ Agregar</button>
        </Cabecera>
        {!activo && (
          <Aviso tipo="info">El módulo de tarjetas está apagado: no aparece en el menú, pero tus tarjetas y sus deudas siguen contando. <Link to="/ajustes" className="text-info underline underline-offset-2">Activarlo en Ajustes</Link></Aviso>
        )}
        {porMoneda.map((r) => (
          <section key={r.moneda} aria-label={`Resumen de tarjetas en ${r.moneda === "USD" ? "dólares" : "soles"}`} className="rise num grid grid-cols-2 gap-2 md:grid-cols-4">
            <div className="rounded-card border border-border bg-card px-4 py-3"><div className="text-xs text-muted">Deuda total</div><div className="text-xl font-semibold">{dinero(r.deuda, r.moneda, { centimos: true })}</div></div>
            <div className="rounded-card border border-border bg-card px-4 py-3"><div className="text-xs text-muted">Próximo pago</div>
              {r.proximo ? <><div className="text-xl font-semibold text-warning">{dinero(r.proximo.monto, r.moneda)}</div><div className="text-xs text-muted">{fechaCorta(r.proximo.fecha)} · {r.proximo.tarjeta}</div></> : <div className="text-xl font-semibold text-muted">—</div>}</div>
            <div className="rounded-card border border-border bg-card px-4 py-3"><div className="text-xs text-muted">Crédito disponible</div>
              {r.disponible !== null ? <><div className="text-xl font-semibold">{dinero(r.disponible, r.moneda)}</div>{r.exceso > 0n ? <div className="text-xs text-expense">pasaste el límite por {dinero(r.exceso, r.moneda)}</div> : <div className="text-xs text-muted">de {dinero(r.limite, r.moneda)} con límite</div>}</> : <div className="text-xl font-semibold text-muted">—</div>}</div>
            <div className="rounded-card border border-border bg-card px-4 py-3"><div className="text-xs text-muted">Deuda sin fecha</div><div className="text-xl font-semibold">{dinero(r.sinFecha, r.moneda)}</div><div className="text-xs text-muted">se reserva completa</div></div>
          </section>
        ))}
        <div className="rise grid gap-3 md:grid-cols-2">
          {lista.map((t) => (
            <button key={t.id} type="button" aria-pressed={elegida?.id === t.id}
              onClick={() => { setSel(t.id); setHoja({ tipo: "detalle", id: t.id }); }}
              className={`press flex w-full cursor-pointer flex-col gap-3 rounded-card border bg-card p-4 text-left text-text ${elegida?.id === t.id ? "lg:border-info lg:shadow-[inset_2px_0_0_var(--color-info)]" : ""} border-border hover:border-border-strong`}>
              <span className="flex w-full items-center justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2.5"><IconoTarjeta tam={32} /><span className="truncate font-semibold">{t.nombre}</span></span>
                <span className="flex flex-col items-end"><span className="text-xs text-muted">Deuda</span><span className="num text-lg font-semibold">{dinero(t.deuda, t.moneda)}</span></span>
              </span>
              <Uso t={t} />
              <Datos t={t} hoy={hoy} />
              {t.modo === "undated" && t.deuda > 0n && <span className="text-xs text-muted">Sin fechas, FINCAL reserva toda la deuda. <span className="text-info">Completar datos</span></span>}
            </button>
          ))}
        </div>
        {lista.length === 0 && (
          <div className="flex flex-col items-start gap-3 rounded-card border border-dashed border-border p-5 text-sm text-muted">
            {verArchivadas ? "No tienes tarjetas archivadas." : "Aún no tienes tarjetas. Agrega una con solo su nombre y cuánto debes hoy."}
            {!verArchivadas && <button type="button" onClick={() => setHoja({ tipo: "nueva" })} className="press min-h-11 cursor-pointer rounded-control border-0 bg-primary px-4 font-semibold text-on-primary">+ Agregar tarjeta</button>}
          </div>
        )}
        {(archivadas.length > 0 || verArchivadas) && (
          <button type="button" onClick={() => setVerArchivadas(!verArchivadas)} className="min-h-11 cursor-pointer self-center border-0 bg-transparent text-sm text-info">
            {verArchivadas ? "‹ Volver a mis tarjetas" : `Ver tarjetas archivadas (${archivadas.length})`}
          </button>
        )}
        <p className="m-0 flex items-start gap-2 text-xs text-muted"><Icon name="escudo" size={16} className="shrink-0 text-income" />{NO_PEDIMOS}</p>
      </div>

      <aside aria-label="Detalle de la tarjeta" className="sticky top-0 hidden h-dvh w-[380px] shrink-0 overflow-y-auto border-l border-border bg-surface p-6 lg:block">
        {elegida ? <Detalle key={elegida.id} t={elegida} hoy={hoy} onEditar={() => setHoja({ tipo: "editar", id: elegida.id })} onAccion={(a, fecha) => setHoja({ tipo: a, id: elegida.id, ...(fecha ? { fecha } : {}) })} />
          : <p className="m-0 text-sm text-muted">Agrega una tarjeta para ver su detalle.</p>}
      </aside>

      {hoja?.tipo === "detalle" && enHoja && (
        <div className="lg:hidden">
          <button type="button" aria-label="Cerrar" onClick={() => setHoja(null)} className="fixed inset-0 z-40 cursor-pointer border-0 bg-black/55" />
          <section role="dialog" aria-label={enHoja.nombre}
            className="fixed inset-x-0 bottom-0 z-50 max-h-[90dvh] overflow-y-auto rounded-t-[20px] border-t border-border bg-surface px-4 pt-4 pb-[max(24px,env(safe-area-inset-bottom))] [animation:fincal-sheet_.3s_var(--ease-fincal)_both]">
            <Detalle t={enHoja} hoy={hoy} onEditar={() => setHoja({ tipo: "editar", id: enHoja.id })} onCerrar={() => setHoja(null)} onAccion={(a, fecha) => setHoja({ tipo: a, id: enHoja.id, ...(fecha ? { fecha } : {}) })} />
          </section>
        </div>
      )}
      {hoja?.tipo === "nueva" && <EditorTarjeta t={null} hoy={hoy} onCerrar={() => setHoja(null)} />}
      {hoja?.tipo === "editar" && enHoja && <EditorTarjeta t={enHoja} hoy={hoy} onCerrar={() => setHoja(null)} />}
      {hoja?.tipo === "pagar" && enHoja && <PagarTarjeta t={enHoja} hoy={hoy} onCerrar={() => setHoja(null)} />}
      {hoja?.tipo === "deuda" && enHoja && <ActualizarDeuda t={enHoja} hoy={hoy} onCerrar={() => setHoja(null)} />}
      {hoja?.tipo === "efectivo" && enHoja && <Disposicion t={enHoja} hoy={hoy} onCerrar={() => setHoja(null)} />}
      {hoja?.tipo === "estado" && enHoja && (() => { const v = enHoja.vencimientos.find((x) => x.fecha === hoja.fecha); return v ? <EstadoDeCuenta t={enHoja} v={v} hoy={hoy} onCerrar={() => setHoja(null)} /> : null; })()}
    </div>
  );
}
