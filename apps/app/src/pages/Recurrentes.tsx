import { useMemo, useState } from "react";
import { Link } from "react-router";
import { dividirRegla, finalizarRegla, fotoRegla, generarOcurrencias, leerImporte, occurrenceId, pausarRegla, reactivarRegla, restaurarRegla, type Fields } from "@fincal/data";
import { Cabecera } from "../components/Cabecera.tsx";
import { CategoriaIcono } from "../components/CategoriaIcono.tsx";
import { Aviso, Segmentado } from "../components/Formulario.tsx";
import { Icon } from "../components/Icon.tsx";
import { useRecurrentes, proximaOcurrencia, type Regla } from "../lib/recurrentes.ts";
import { useFuente } from "../lib/calculo.ts";
import { useDatos } from "../lib/datos.tsx";
import { useAviso } from "../lib/aviso.tsx";
import { usePregunta } from "../lib/pregunta.tsx";
import { useNuevoMovimiento } from "../lib/formulario.tsx";
import { masUsadas } from "../lib/categorias.ts";
import { dinero, fecha as fechaCorta } from "../lib/formato.ts";

const conSigno = (r: Pick<Regla, "tipo" | "monto" | "moneda">) => dinero(r.tipo === "expense" ? -r.monto : r.monto, r.moneda, { signo: r.tipo === "income" });

function Hoja({ titulo, onCerrar, children }: { titulo: string; onCerrar: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6">
      <button type="button" aria-label="Cerrar" onClick={onCerrar} className="absolute inset-0 cursor-default border-0 bg-black/60" />
      <section role="dialog" aria-modal="true" aria-label={titulo}
        className="relative flex max-h-[calc(100dvh-24px)] w-full flex-col gap-4 overflow-y-auto rounded-t-[20px] border-t border-border bg-surface px-4 pt-2 pb-[max(24px,env(safe-area-inset-bottom))] [animation:fincal-sheet_.3s_var(--ease-fincal)_both] md:max-w-md md:rounded-[20px] md:border md:p-6">
        <span aria-hidden="true" className="mx-auto mb-1 block h-1 w-10 rounded-full bg-border-strong md:hidden" />
        {children}
      </section>
    </div>
  );
}

function Tarjeta({ r, onElegir }: { r: Regla; onElegir: () => void }) {
  const apagada = r.grupo !== "activa";
  return (
    <button type="button" onClick={onElegir}
      className="press flex w-full cursor-pointer items-center gap-3 rounded-card border border-border bg-card p-3 text-left text-text hover:border-border-strong">
      <CategoriaIcono icono={r.categoria?.icono ?? "otros"} color={r.categoria?.color ?? "#8A938E"} apagado={apagada} />
      <span className="flex min-w-0 flex-1 flex-col gap-px">
        <span className="flex items-center gap-1.5">
          <span className={`truncate text-[15px] font-semibold ${apagada ? "text-muted" : ""}`}>{r.nombre}</span>
          {r.principal && <span className="rounded-full border border-income/40 px-2 text-[11px] leading-[18px] font-semibold text-income">Principal</span>}
          {typeof r.fila.liability_id === "string" && <span className="rounded-full border border-info/40 px-2 text-[11px] leading-[18px] font-semibold text-info">Préstamo</span>}
        </span>
        <span className={`text-[13px] ${apagada ? "text-muted" : ""}`}>
          <span className={`num font-semibold ${apagada ? "" : r.tipo === "income" ? "text-income" : "text-expense"}`}>{conSigno(r)}</span> · {r.frecuencia}
        </span>
        <span className="truncate text-xs text-muted">
          {r.grupo === "activa" ? `Próximo: ${r.proxima ? fechaCorta(r.proxima) : "—"}${r.cuenta ? ` · ${r.cuenta}` : ""}`
            : r.grupo === "pausada" ? "Pausada" : `Terminó${typeof r.fila.end_date === "string" ? ` el ${fechaCorta(r.fila.end_date)}` : ""}`}
        </span>
      </span>
      <span aria-hidden="true" className="text-xl text-muted">›</span>
    </button>
  );
}

type Frecuencia = "mensual" | "quincenal" | "semanal";
const frecDe = (f: unknown): Frecuencia => (f === "semimonthly" ? "quincenal" : f === "weekly" ? "semanal" : "mensual");

function Editor({ r, hoy, onCerrar }: { r: Regla; hoy: string; onCerrar: () => void }) {
  const { fuente } = useFuente();
  const { cambio } = useDatos();
  const avisar = useAviso();
  const preguntar = usePregunta();
  const cuentas = (fuente?.list("accounts") ?? []).filter((c) => c.status !== "archived");
  const [nombre, setNombre] = useState(r.nombre);
  const [texto, setTexto] = useState((Number(r.monto) / 100).toFixed(2));
  const [frec, setFrec] = useState<Frecuencia>(frecDe(r.fila.frequency));
  const [dia, setDia] = useState(String(r.fila.by_month_day ?? Number(String(r.fila.start_date).slice(8, 10))));
  const [categoria, setCategoria] = useState<string | null>(r.categoria?.id ?? null);
  const [cuenta, setCuenta] = useState(String(r.fila.account_id ?? ""));
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const cats = useMemo(() => masUsadas(fuente, r.tipo).slice(0, 8), [fuente, r.tipo]);

  const guardar = async () => {
    if (!fuente) return;
    const importe = leerImporte(texto);
    const d = Number(dia);
    if (importe === null) return setError("Escribe un importe mayor que cero.");
    if (!nombre.trim()) return setError("Ponle un nombre, por ejemplo «Alquiler».");
    if (frec === "mensual" && !(Number.isInteger(d) && d >= 1 && d <= 31)) return setError("El día del mes va del 1 al 31.");
    const cambios: Fields = {};
    if (nombre.trim() !== r.nombre) cambios.name = nombre.trim();
    if (importe !== r.monto) cambios.amount_minor = Number(importe);
    if (categoria !== (r.categoria?.id ?? null)) cambios.category_id = categoria;
    if (cuenta !== String(r.fila.account_id ?? "")) cambios.account_id = cuenta;
    const frecuencia = frec === "quincenal" ? "semimonthly" : frec === "semanal" ? "weekly" : "monthly";
    const calendario = frecuencia !== r.fila.frequency || (frec === "mensual" && d !== Number(r.fila.by_month_day ?? 0));
    if (calendario) Object.assign(cambios, { frequency: frecuencia, interval: 1, by_month_day: frec === "mensual" ? d : null, semimonthly_days: frec === "quincenal" ? [15, 31] : null });
    if (Object.keys(cambios).length === 0) return onCerrar();

    setGuardando(true);
    try {
      await generarOcurrencias(fuente, hoy);
      const desde = await proximaOcurrencia(fuente, r.id, hoy);
      let alcance: "solo" | "siguientes" | null = "siguientes";
      if (desde && !calendario) {
        alcance = await preguntar({
          titulo: "¿Qué pagos cambian?",
          descripcion: `${r.nombre} se repite ${r.frecuencia}.`,
          solo: `Solo el del ${fechaCorta(desde)}. Los demás siguen igual.`,
          siguientes: `Desde el ${fechaCorta(desde)}. Los pagos ya hechos no cambian.`,
        });
        if (alcance === null) return setGuardando(false);
      }
      const foto = fotoRegla(fuente, r.id);
      let nueva: string | null = null;
      if (alcance === "solo" && desde) {
        const id = await occurrenceId(r.id, desde);
        await fuente.upsert("movements", id, {
          ...(cambios.amount_minor !== undefined ? { amount_minor: cambios.amount_minor } : {}),
          ...(cambios.name !== undefined ? { description: cambios.name } : {}),
          ...(cambios.category_id !== undefined ? { category_id: cambios.category_id } : {}),
          ...(cambios.account_id !== undefined ? { account_id: cambios.account_id } : {}),
          is_exception: true,
        });
      } else if (desde) {
        // Con otro día o frecuencia, la regla nueva empieza el 1 del mes del próximo pago (así ese
        // mes también tiene su pago); semanal, el mismo día de la semana del próximo pago.
        const inicio = frec === "semanal" ? desde : `${desde.slice(0, 8)}01`;
        nueva = await dividirRegla(fuente, r.id, desde, calendario ? { ...cambios, start_date: inicio } : cambios, hoy);
      } else {
        await fuente.upsert("recurring_rules", r.id, cambios);
      }
      cambio();
      onCerrar();
      avisar({ texto: alcance === "solo" ? "Cambiado solo ese pago" : "Cambios guardados", detalle: nombre.trim(),
        deshacer: async () => { await restaurarRegla(fuente, foto, nueva ? [nueva] : []); cambio(); } });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setGuardando(false);
    }
  };

  return (
    <Hoja titulo={`Editar ${r.nombre}`} onCerrar={onCerrar}>
      <div className="flex items-center justify-between">
        <h2 className="m-0 text-lg font-semibold">Editar {r.tipo === "expense" ? "gasto" : "ingreso"} fijo</h2>
        <button type="button" onClick={onCerrar} aria-label="Cerrar" className="press flex size-11 cursor-pointer items-center justify-center rounded-full border border-border bg-transparent text-muted"><Icon name="cerrar" size={14} /></button>
      </div>
      <label className="flex flex-col gap-1 text-xs text-muted">Nombre
        <input value={nombre} maxLength={60} onChange={(e) => setNombre(e.target.value)} className="min-h-11 rounded-control border border-border bg-card px-3 text-base text-text outline-none focus:border-income" />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">Importe
        <input value={texto} inputMode="decimal" onChange={(e) => setTexto(e.target.value)} className="num min-h-11 rounded-control border border-border bg-card px-3 text-base text-text outline-none focus:border-income" />
      </label>
      <div className="flex flex-col gap-1.5">
        <span className="text-xs text-muted">Frecuencia</span>
        <Segmentado etiqueta="Frecuencia" valor={frec} onChange={setFrec} opciones={[{ valor: "mensual", texto: "Mensual" }, { valor: "quincenal", texto: "Quincenal" }, { valor: "semanal", texto: "Semanal" }] as const} />
        {frec === "mensual" && (
          <label className="flex items-center gap-2 text-sm text-muted">Cada mes el día
            <input value={dia} inputMode="numeric" maxLength={2} onChange={(e) => setDia(e.target.value.replace(/\D/g, ""))} aria-label="Día del mes"
              className="num min-h-11 w-16 rounded-control border border-border bg-card px-3 text-center text-base text-text outline-none focus:border-income" />
            <span className="text-xs">(31 = último día)</span>
          </label>
        )}
        {frec === "quincenal" && <span className="text-xs text-muted">Los días 15 y fin de mes.</span>}
        {frec === "semanal" && <span className="text-xs text-muted">El mismo día de la semana del próximo pago.</span>}
      </div>
      <fieldset className="m-0 border-0 p-0">
        <legend className="mb-1.5 p-0 text-xs text-muted">Categoría</legend>
        <div className="flex flex-wrap gap-2">
          {cats.map((c) => (
            <button key={c.id} type="button" aria-pressed={categoria === c.id} onClick={() => setCategoria(categoria === c.id ? null : c.id)}
              className={`press min-h-11 cursor-pointer rounded-full border px-3.5 text-sm ${categoria === c.id ? "border-income bg-income/10 font-medium text-text" : "border-border bg-transparent text-soft"}`}>{c.nombre}</button>
          ))}
        </div>
      </fieldset>
      {cuentas.length > 1 && (
        <fieldset className="m-0 border-0 p-0">
          <legend className="mb-1.5 p-0 text-xs text-muted">Cuenta</legend>
          <div className="flex flex-wrap gap-2">
            {cuentas.map((c) => (
              <button key={c.id} type="button" aria-pressed={cuenta === c.id} onClick={() => setCuenta(c.id)}
                className={`press min-h-11 cursor-pointer rounded-full border px-3.5 text-sm ${cuenta === c.id ? "border-income bg-income/10 font-medium text-text" : "border-border bg-transparent text-soft"}`}>{String(c.name)}</button>
            ))}
          </div>
        </fieldset>
      )}
      <p className="m-0 text-xs text-muted">Si cambias la frecuencia o el día, el cambio aplica desde el próximo pago. Los pagos ya hechos no cambian.</p>
      {error && <Aviso>{error}</Aviso>}
      <button type="button" onClick={() => void guardar()} disabled={guardando}
        className="press min-h-[52px] cursor-pointer rounded-control border-0 bg-primary font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-60">{guardando ? "Guardando…" : "Guardar cambios"}</button>
    </Hoja>
  );
}

function Detalle({ r, hoy, onCerrar, onEditar }: { r: Regla; hoy: string; onCerrar: () => void; onEditar: () => void }) {
  const { fuente } = useFuente();
  const { cambio } = useDatos();
  const avisar = useAviso();
  const hacer = async (op: "pausar" | "reactivar" | "finalizar") => {
    if (!fuente) return;
    await generarOcurrencias(fuente, hoy);
    const foto = fotoRegla(fuente, r.id);
    if (op === "pausar") await pausarRegla(fuente, r.id, hoy);
    else if (op === "reactivar") await reactivarRegla(fuente, r.id, hoy);
    else await finalizarRegla(fuente, r.id, hoy);
    cambio();
    onCerrar();
    avisar({ texto: op === "pausar" ? "Pausada: no se generan pagos" : op === "reactivar" ? "Reactivada desde hoy" : "Finalizada", detalle: r.nombre,
      deshacer: async () => { await restaurarRegla(fuente, foto); cambio(); } });
  };
  return (
    <Hoja titulo={r.nombre} onCerrar={onCerrar}>
      <div className="flex items-center gap-3">
        <CategoriaIcono icono={r.categoria?.icono ?? "otros"} color={r.categoria?.color ?? "#8A938E"} tam={44} apagado={r.grupo !== "activa"} />
        <div className="min-w-0 flex-1"><div className="text-xs text-muted">{r.grupo === "activa" ? "Activa" : r.grupo === "pausada" ? "Pausada" : "Finalizada"}</div><h2 className="m-0 truncate text-xl font-semibold">{r.nombre}</h2></div>
        <button type="button" onClick={onCerrar} aria-label="Cerrar" className="press flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-transparent text-muted"><Icon name="cerrar" size={14} /></button>
      </div>
      <div className={`num text-[32px] font-semibold tracking-tight ${r.tipo === "income" ? "text-income" : "text-expense"}`}>{conSigno(r)}</div>
      <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-card border border-border bg-card px-4 py-3.5 text-sm">
        <dt className="text-muted">Se repite</dt><dd className="m-0 text-right">{r.frecuencia}</dd>
        {r.proxima && <><dt className="text-muted">Próximo</dt><dd className="m-0 text-right">{fechaCorta(r.proxima)}</dd></>}
        {r.cuenta && <><dt className="text-muted">Cuenta</dt><dd className="m-0 text-right">{r.cuenta}</dd></>}
        <dt className="text-muted">Categoría</dt><dd className="m-0 text-right">{r.categoria?.nombre ?? "Sin categoría"}</dd>
        <dt className="text-muted">Desde</dt><dd className="m-0 text-right">{fechaCorta(String(r.fila.start_date))}</dd>
      </dl>
      {typeof r.fila.liability_id === "string" ? (
        <div className="flex flex-col gap-2">
          <p className="m-0 text-sm text-muted">Es la cuota de un préstamo: su monto, día y desglose se cambian en Préstamos, para que capital, interés y comisión sigan sumando la cuota.</p>
          <Link to="/prestamos" className="press flex min-h-11 items-center justify-center rounded-control border border-border text-sm font-medium text-text">Cambiar en Préstamos</Link>
        </div>
      ) : r.grupo !== "finalizada" && (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onEditar} className="press flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-control border border-border bg-transparent text-sm font-medium text-text"><Icon name="editar" size={16} className="text-muted" />Editar</button>
          {r.grupo === "activa"
            ? <button type="button" onClick={() => void hacer("pausar")} className="press min-h-11 cursor-pointer rounded-control border border-border bg-transparent text-sm font-medium text-text">Pausar</button>
            : <button type="button" onClick={() => void hacer("reactivar")} className="press min-h-11 cursor-pointer rounded-control border border-border bg-transparent text-sm font-medium text-income">Reactivar</button>}
          <button type="button" onClick={() => void hacer("finalizar")} className="press col-span-2 flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-control border border-border bg-transparent text-sm font-medium text-expense"><Icon name="cancelar" size={16} />Finalizar (ya no se repite)</button>
        </div>
      )}
      <p className="m-0 text-xs text-muted">Pausar quita los pagos que vienen; los atrasados siguen pendientes. Para cambiar un solo mes, tócalo en Movimientos o en el calendario.</p>
    </Hoja>
  );
}

export function Recurrentes() {
  const datos = useRecurrentes();
  const abrir = useNuevoMovimiento();
  const [sel, setSel] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  if (!datos) return <div role="status" className="p-8 text-sm text-muted">Cargando…</div>;
  const { reglas, ingresos, gastos, moneda, hoy } = datos;
  const elegida = reglas.find((r) => r.id === sel) ?? null;
  const grupos = [
    { t: "Activas", l: reglas.filter((r) => r.grupo === "activa") },
    { t: "Pausadas", l: reglas.filter((r) => r.grupo === "pausada") },
    { t: "Finalizadas", l: reglas.filter((r) => r.grupo === "finalizada") },
  ].filter((g) => g.l.length > 0);
  const queda = ingresos - gastos;

  return (
    <div className="mx-auto flex max-w-[860px] flex-col gap-4 px-4 py-5 md:px-8 md:py-8">
      <Cabecera titulo="Recurrentes">
        <button type="button" onClick={() => abrir({ repetir: "mensual" })} className="press min-h-11 cursor-pointer rounded-full border-0 bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-hover md:hidden">+ Nueva</button>
      </Cabecera>
      <section aria-label="Total mensual" className="rise num flex flex-col gap-3 rounded-card border border-border bg-card p-4">
        <div className="grid grid-cols-2 gap-2">
          <div><div className="text-xs text-muted">Ingresos fijos al mes</div><div className="text-xl font-semibold text-income">+{dinero(ingresos, moneda)}</div></div>
          <div className="border-l border-border pl-3"><div className="text-xs text-muted">Gastos fijos al mes</div><div className="text-xl font-semibold text-expense">{dinero(-gastos, moneda)}</div></div>
        </div>
        <div className="flex justify-between gap-3 border-t border-border pt-2.5 text-sm">
          <span className="text-muted">{queda >= 0n ? "Te queda al mes, antes de otros gastos" : "Te falta al mes"}</span>
          <span className={`font-semibold ${queda < 0n ? "text-expense" : ""}`}>{dinero(queda < 0n ? -queda : queda, moneda)}</span>
        </div>
      </section>
      {grupos.map((g) => (
        <section key={g.t} className="rise flex flex-col gap-2">
          <h2 className="m-0 text-xs font-medium tracking-wide text-muted uppercase">{g.t} · {g.l.length}</h2>
          {g.l.map((r) => <Tarjeta key={r.id} r={r} onElegir={() => { setSel(r.id); setEditando(false); }} />)}
        </section>
      ))}
      {reglas.length === 0 && (
        <div className="flex flex-col items-start gap-3 rounded-card border border-dashed border-border p-5 text-sm text-muted">
          Aún no tienes ingresos ni gastos fijos. Agrega tu sueldo, el alquiler o los servicios para verlos en el calendario.
          <button type="button" onClick={() => abrir({ repetir: "mensual" })} className="press min-h-11 cursor-pointer rounded-control border-0 bg-primary px-4 font-semibold text-on-primary">+ Agregar un fijo</button>
        </div>
      )}
      <button type="button" onClick={() => abrir({ repetir: "mensual" })} className="press hidden min-h-11 cursor-pointer self-start rounded-control border border-border bg-transparent px-4 text-sm font-medium text-text md:block">+ Nuevo gasto o ingreso fijo</button>
      {elegida && !editando && <Detalle r={elegida} hoy={hoy} onCerrar={() => setSel(null)} onEditar={() => setEditando(true)} />}
      {elegida && editando && <Editor r={elegida} hoy={hoy} onCerrar={() => { setEditando(false); setSel(null); }} />}
    </div>
  );
}
