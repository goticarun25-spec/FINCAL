import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { addDays, type CivilDate, type CurrencyCode, type DayPanel } from "@fincal/engine";
import { EstadoSync } from "../components/Cabecera.tsx";
import { Segmentado } from "../components/Formulario.tsx";
import { Icon } from "../components/Icon.tsx";
import { cuadriculaMes, lunes, useCalendario, type ItemDia } from "../lib/calendario.ts";
import { dinero } from "../lib/formato.ts";
import { useNuevoMovimiento } from "../lib/formulario.tsx";
import { useMovimientos, type Item } from "../lib/movimientos.ts";
import { useAcciones } from "../lib/acciones.ts";
import { DetalleMovimiento, ESTADOS } from "../components/DetalleMovimiento.tsx";

/** Lo que una fila del calendario puede hacer: abrir su detalle y arrastrarse a otro día. */
const Acciones = createContext<{ item: (id: string) => Item | undefined; abrir: (id: string) => void }>({ item: () => undefined, abrir: () => {} });

type Vista = "mes" | "semana" | "dia" | "agenda";
const VISTAS = [
  { valor: "mes", texto: "Mes" },
  { valor: "semana", texto: "Semana" },
  { valor: "dia", texto: "Día" },
  { valor: "agenda", texto: "Agenda" },
] as const;

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const CORTOS = ["LUN", "MAR", "MIÉ", "JUE", "VIE", "SÁB", "DOM"];

const partes = (f: CivilDate) => ({ y: Number(f.slice(0, 4)), m: Number(f.slice(5, 7)), d: Number(f.slice(8, 10)) });
const diaSemana = (f: CivilDate) => DIAS[new Date(`${f}T12:00:00Z`).getUTCDay()]!;
const nombreMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`;
const titulo = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const largo = (f: CivilDate) => `${diaSemana(f)} ${partes(f).d} de ${MESES[partes(f).m - 1]}`;
const mesDe = (f: CivilDate) => f.slice(0, 7);
const mover = (mes: string, n: number) => {
  const { y, m } = partes(`${mes}-01`);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
};

/** Marca de un movimiento: triángulo = entra dinero, círculo = sale; contorno punteado = previsto. */
function Marca({ item, tam = 7 }: { item: ItemDia; tam?: number }) {
  if (item.tipo === "transfer") {
    return <span aria-hidden="true" className="shrink-0 rotate-45" style={{ width: tam - 1, height: tam - 1, background: item.estado === "done" ? "var(--color-muted)" : "var(--color-info)" }} />;
  }
  const color = item.tipo === "income"
    ? item.estado === "pending" ? "var(--color-info)" : "var(--color-income)"
    : item.estado === "pending" ? "var(--color-warning)" : "var(--color-expense)";
  if (item.tipo === "income") {
    return <span aria-hidden="true" style={{ width: tam + 2, height: tam + 1, clipPath: "polygon(50% 0,100% 100%,0 100%)", background: color, opacity: item.estado === "planned" ? 0.5 : 1 }} />;
  }
  return (
    <span aria-hidden="true" className="shrink-0 rounded-full"
      style={{ width: tam, height: tam, ...(item.estado === "planned" ? { border: `1px dashed ${color}` } : { background: color }) }} />
  );
}

const ESTADO = { done: "Realizado", pending: "Pendiente", planned: "Previsto" } as const;

function Fila({ item, moneda, queda }: { item: ItemDia; moneda: CurrencyCode; queda?: bigint }) {
  const ingreso = item.tipo === "income";
  const previsto = item.estado === "planned";
  const ctx = useContext(Acciones);
  const completo = ctx.item(item.id);
  const color = ESTADOS[item.tipo][item.estado][1];
  const contenido = (
    <>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-surface"><Marca item={item} tam={9} /></span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={`truncate text-sm font-medium ${previsto ? "italic" : ""}`}>{item.nombre}</span>
        <span className="text-xs text-muted"><span className={item.atrasado ? "text-warning" : color}>{item.atrasado ? "Atrasado" : ESTADOS[item.tipo][item.estado][0]}</span>{item.recurrente ? " · se repite" : ""}{item.tarjeta ? ` · con ${item.tarjeta}` : ""}</span>
      </span>
      <span className="flex flex-col items-end">
        <span className={`num text-sm font-semibold ${color} ${previsto ? "italic" : ""}`}>
          {item.tipo === "transfer" ? dinero(item.monto, moneda) : dinero(ingreso ? item.monto : -item.monto, moneda, { signo: ingreso })}
        </span>
        {queda !== undefined && <span className="num text-xs text-muted">queda {dinero(queda, moneda)}</span>}
      </span>
    </>
  );
  const clase = "flex w-full items-center gap-3 rounded-card border border-border bg-card px-3 py-2.5 text-left text-text";
  // Pago previsto de tarjeta (id «tarjeta:fecha»): abre «Pagar» en Tarjetas; no se arrastra.
  if (!completo && item.id.includes(":") && !item.id.startsWith("virtual:")) {
    return <button type="button" onClick={() => ctx.abrir(item.id)} className={`press cursor-pointer hover:border-border-strong ${clase}`}>{contenido}</button>;
  }
  if (!completo) return <div className={clase}>{contenido}</div>;
  const mover = item.estado !== "done";
  return (
    <button type="button" onClick={() => ctx.abrir(item.id)} draggable={mover}
      onDragStart={(e) => { e.dataTransfer.setData("text/plain", item.id); e.dataTransfer.effectAllowed = "move"; }}
      title={mover ? "Toca para ver acciones o arrástralo a otro día" : undefined}
      className={`press cursor-pointer hover:border-border-strong ${mover ? "md:cursor-grab" : ""} ${clase}`}>{contenido}</button>
  );
}

function Resumen({ dia, moneda }: { dia: DayPanel | undefined; moneda: CurrencyCode }) {
  if (!dia) return <p className="m-0 text-sm text-muted">Sin datos para este día.</p>;
  return (
    <dl className="num m-0 flex flex-col gap-2 rounded-card border border-border bg-card p-4 text-sm">
      <div className="flex justify-between"><dt className="text-muted">Saldo inicial</dt><dd className="m-0">{dinero(dia.opening + dia.newAccounts, moneda)}</dd></div>
      <div className="flex justify-between"><dt className="text-muted">Ingresos</dt><dd className="m-0 text-income">{dinero(dia.inflows, moneda, { signo: true })}</dd></div>
      <div className="flex justify-between"><dt className="text-muted">Gastos</dt><dd className="m-0 text-expense">{dinero(-dia.outflows, moneda)}</dd></div>
      <div className="mt-0.5 flex justify-between border-t border-border pt-2.5 text-base font-semibold"><dt>Saldo final</dt><dd className="m-0">{dinero(dia.closing, moneda)}</dd></div>
    </dl>
  );
}

function PanelDia({ fecha, hoy, dia, items, moneda, onCerrar }: {
  fecha: CivilDate; hoy: CivilDate; dia: DayPanel | undefined; items: readonly ItemDia[]; moneda: CurrencyCode; onCerrar?: () => void;
}) {
  const abrirNuevo = useNuevoMovimiento();
  const abrirDia = (f: CivilDate) => abrirNuevo({ fecha: f });
  const grupos = (["done", "pending", "planned"] as const).map((e) => ({ e, lista: items.filter((i) => i.estado === e) })).filter((g) => g.lista.length > 0);
  const distancia = Math.round((Date.parse(fecha) - Date.parse(hoy)) / 86_400_000);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs text-muted">{distancia === 0 ? "Hoy" : distancia === 1 ? "Mañana" : distancia > 1 ? `Dentro de ${distancia} días` : `Hace ${-distancia} días`}</div>
          <h2 className="m-0 text-xl font-semibold">{titulo(largo(fecha))}</h2>
        </div>
        {onCerrar && (
          <button type="button" onClick={onCerrar} aria-label="Cerrar"
            className="press flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-transparent text-muted"><Icon name="cerrar" size={16} /></button>
        )}
      </div>
      <Resumen dia={dia} moneda={moneda} />
      {grupos.map((g) => (
        <section key={g.e} className="flex flex-col gap-2">
          <h3 className="m-0 text-xs font-medium tracking-wide text-muted">{ESTADO[g.e].toUpperCase()}S · {g.lista.length}</h3>
          {g.lista.map((i) => <Fila key={i.id} item={i} moneda={moneda} />)}
        </section>
      ))}
      {grupos.length === 0 && <p className="m-0 rounded-card border border-dashed border-border p-4 text-sm text-muted">Sin movimientos este día. El saldo no cambia.</p>}
      {items.some((i) => i.estado !== "done") && <p className="m-0 hidden text-xs text-muted md:block">Toca un movimiento para pagarlo o editarlo, o arrástralo a otro día del mes.</p>}
      <button type="button" onClick={() => { onCerrar?.(); abrirDia(fecha); }}
        className="press min-h-11 cursor-pointer rounded-control border border-border bg-transparent text-sm font-medium text-text">+ Movimiento este día</button>
      {fecha >= hoy && (
        <Link to={`/simulador?fecha=${fecha}`} className="press flex min-h-11 items-center justify-center gap-2 rounded-control border border-border text-sm font-medium text-text">
          <Icon name="simular" size={16} className="text-muted" />Simular una compra este día</Link>
      )}
    </div>
  );
}

function Leyenda() {
  const muestra = (tipo: "income" | "expense" | "transfer", estado: "done" | "pending" | "planned") => ({ id: "", nombre: "", monto: 0n, tipo, estado, atrasado: false, recurrente: false });
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-muted md:justify-start">
      <span className="flex items-center gap-1.5"><Marca item={muestra("income", "done")} />Ingreso</span>
      <span className="flex items-center gap-1.5"><Marca item={muestra("expense", "done")} />Gasto</span>
      <span className="flex items-center gap-1.5"><Marca item={muestra("income", "pending")} />Cobro pendiente</span>
      <span className="flex items-center gap-1.5"><Marca item={muestra("expense", "pending")} />Pago pendiente</span>
      <span className="flex items-center gap-1.5"><Marca item={muestra("expense", "planned")} />Previsto</span>
      <span className="flex items-center gap-1.5"><Marca item={muestra("transfer", "done")} />Transferencia</span>
      <span className="hidden items-center gap-1.5 md:flex"><span className="h-2.5 w-3.5 rounded-[3px] bg-warning/15" />Bajo la reserva</span>
      <span className="hidden items-center gap-1.5 md:flex"><span className="h-2.5 w-3.5 rounded-[3px] border border-expense" />Saldo negativo</span>
    </div>
  );
}

export function Calendario() {
  const abrir = useNuevoMovimiento();
  // /calendario?fecha=2026-12-05&vista=dia (sección 3): abrir un día o una vista desde Inicio o Alertas.
  const [params] = useSearchParams();
  const fechaUrl = /^\d{4}-\d{2}-\d{2}$/.test(params.get("fecha") ?? "") ? params.get("fecha")! : null;
  const vistaUrl = params.get("vista");
  const [vista, setVista] = useState<Vista>(vistaUrl === "semana" || vistaUrl === "dia" || vistaUrl === "agenda" ? vistaUrl : "mes");
  const [sel, setSel] = useState<CivilDate | null>(fechaUrl);
  const [mes, setMes] = useState<string | null>(fechaUrl ? mesDe(fechaUrl) : null);
  const [hoja, setHoja] = useState(fechaUrl !== null);

  // Rango de datos que necesita la vista.
  const base = sel ?? new Date().toISOString().slice(0, 10);
  const mesVista = mes ?? mesDe(base);
  const grilla = cuadriculaMes(mesVista);
  const semanaDesde = lunes(base);
  const desde = [grilla[0]!, semanaDesde].sort()[0]!;
  const hasta = [grilla[grilla.length - 1]!, addDays(semanaDesde, 6), addDays(base, 62)].sort().at(-1)!;
  const cal = useCalendario(desde, hasta);
  const movs = useMovimientos(hasta.slice(0, 7));
  const acc = useAcciones();
  const [detalle, setDetalle] = useState<string | null>(null);
  const [destino, setDestino] = useState<CivilDate | null>(null);
  const porId = useMemo(() => new Map((movs?.items ?? []).map((i) => [i.id, i])), [movs]);
  const navegar = useNavigate();
  const acciones = useMemo(() => ({ item: (id: string) => porId.get(id), abrir: (id: string) => {
    // Pago previsto de tarjeta («tarjeta:fecha», R9): no es un movimiento guardado; se paga en Tarjetas.
    const [tarjeta, vence] = id.split(":");
    if (!porId.has(id) && vence && !id.startsWith("virtual:")) { navegar(`/tarjetas?pagar=${tarjeta}`); return; }
    setDetalle(id); setHoja(true);
  } }), [porId, navegar]);

  useEffect(() => {
    if (cal && sel === null) {
      setSel(cal.hoy);
      setMes(mesDe(cal.hoy));
    }
  }, [cal, sel]);

  if (!cal || !sel || !mes) return <div role="status" className="p-8 text-sm text-muted">Calculando tu calendario…</div>;
  const { hoy, moneda, dias, items } = cal;
  const itemDetalle = detalle ? porId.get(detalle) ?? null : null;

  const elegir = (f: CivilDate) => {
    setDetalle(null);
    setSel(f);
    setMes(mesDe(f));
    setHoja(true);
  };
  const irHoy = () => {
    setSel(hoy);
    setMes(mesDe(hoy));
  };
  const paso = (n: number) => {
    if (vista === "mes") setMes(mover(mes, n));
    else if (vista === "semana") elegir(addDays(sel, 7 * n));
    else if (vista === "dia") elegir(addDays(sel, n));
  };
  const encabezado = vista === "mes" ? titulo(nombreMes(mes))
    : vista === "semana" ? `${partes(lunes(sel)).d} ${MESES[partes(lunes(sel)).m - 1]!.slice(0, 3)} – ${partes(addDays(lunes(sel), 6)).d} ${MESES[partes(addDays(lunes(sel), 6)).m - 1]!.slice(0, 3)}`
    : vista === "dia" ? titulo(largo(sel)) : "Agenda";

  const celda = (f: CivilDate) => {
    const d = dias.get(f);
    const lista = items.get(f) ?? [];
    const fuera = mesDe(f) !== mes;
    const esHoy = f === hoy;
    const activo = f === sel;
    const fondo = destino === f ? "border-income" : d?.risk === "critical" ? "border-expense" : activo ? "border-info" : esHoy ? "border-info/50" : "border-border";
    const anterior = dias.get(addDays(f, -1));
    const igual = d !== undefined && anterior !== undefined && d.closing === anterior.closing && lista.length === 0;
    return (
      <button key={f} type="button" onClick={() => elegir(f)} aria-pressed={activo}
        onDragOver={(e) => { e.preventDefault(); if (destino !== f) setDestino(f); }}
        onDragLeave={() => setDestino((x) => (x === f ? null : x))}
        onDrop={(e) => {
          e.preventDefault();
          setDestino(null);
          const it = porId.get(e.dataTransfer.getData("text/plain"));
          if (it && it.estado !== "done" && it.vence !== f) void acc.reprogramar(it, f);
        }}
        data-fecha={f} data-cierre={d ? String(d.closing) : undefined} data-riesgo={d?.risk}
        className={`press flex min-h-12 cursor-pointer flex-col items-center justify-center gap-1 rounded-[10px] border p-1 text-text md:h-[104px] md:items-stretch md:justify-between md:p-2.5 md:text-left
          ${fondo} ${activo ? "bg-card shadow-[0_0_0_1px_var(--color-info)]" : d?.risk === "warning" ? "bg-warning/10" : fuera ? "bg-transparent" : "bg-surface"}`}>
        <span className="flex w-full items-center justify-center md:justify-between">
          <span className="sr-only">{diaSemana(f)} </span>
          <span className={`num min-w-[22px] text-center text-sm leading-[22px] ${esHoy ? "rounded-full bg-info px-1.5 font-semibold text-bg" : fuera || f < hoy ? "text-muted" : "font-medium"}`}>{partes(f).d}</span>
          <span className="sr-only"> de {MESES[partes(f).m - 1]}{esHoy ? ", hoy" : ""}</span>
          <span aria-hidden="true" className="hidden gap-[3px] md:flex">{lista.slice(0, 4).map((i) => <Marca key={i.id} item={i} />)}</span>
        </span>
        <span aria-hidden="true" className="flex h-1.5 gap-[3px] md:hidden">{lista.slice(0, 3).map((i) => <Marca key={i.id} item={i} tam={6} />)}</span>
        {d && <span className={`num hidden text-xs md:block ${fuera || f < hoy || igual ? "text-muted" : f > hoy ? "italic text-soft" : ""} ${igual && f > hoy ? "italic" : ""}`}><span className="sr-only">, saldo </span>{dinero(d.closing, moneda)}</span>}
        {d && <span className="sr-only md:hidden">, saldo {dinero(d.closing, moneda)}</span>}
        {lista.length > 0 && <span className="sr-only">, {lista.length} {lista.length === 1 ? "movimiento" : "movimientos"}</span>}
      </button>
    );
  };

  const semana = Array.from({ length: 7 }, (_, i) => addDays(lunes(sel), i));
  const agenda = [...items.keys()].filter((f) => f >= hoy).sort();
  let queda = dias.get(sel) ? dias.get(sel)!.opening + dias.get(sel)!.newAccounts : 0n;

  return (
    <Acciones.Provider value={acciones}>
    <div className="flex min-h-dvh">
      <div className="mx-auto flex min-w-0 max-w-[1100px] flex-1 flex-col gap-4 px-4 py-5 md:px-8 md:py-8">
        <header className="rise flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            {vista !== "agenda" && <button type="button" onClick={() => paso(-1)} aria-label="Anterior" className="press flex size-11 cursor-pointer items-center justify-center rounded-control border border-border bg-transparent text-text">‹</button>}
            <h1 className="m-0 min-w-0 px-1 text-xl font-semibold md:text-2xl">{encabezado}</h1>
            {vista !== "agenda" && <button type="button" onClick={() => paso(1)} aria-label="Siguiente" className="press flex size-11 cursor-pointer items-center justify-center rounded-control border border-border bg-transparent text-text">›</button>}
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden md:block"><EstadoSync /></span>
            <button type="button" onClick={irHoy} className="press min-h-11 cursor-pointer rounded-full border border-border bg-transparent px-4 text-sm font-medium text-text">Hoy</button>
            <button type="button" onClick={() => abrir({ fecha: sel })} className="press hidden min-h-11 cursor-pointer items-center rounded-control border-0 bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-hover md:flex">+ Movimiento</button>
          </div>
        </header>
        <div className="rise max-w-md"><Segmentado etiqueta="Vista" opciones={VISTAS} valor={vista} onChange={(v) => { setVista(v); setHoja(false); }} /></div>

        {vista === "mes" && (
          <>
            <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-muted md:gap-1.5 md:text-left">
              {CORTOS.map((c) => <span key={c} className="md:px-2.5">{c}</span>)}
            </div>
            <div role="group" aria-label={`Días de ${encabezado}`} className="rise grid grid-cols-7 gap-1 md:gap-1.5">{grilla.map(celda)}</div>
            <Leyenda />
            <p className="m-0 hidden text-xs text-muted md:block">La cifra de cada día es el saldo proyectado al cierre. ▲ entra dinero · ● sale dinero.</p>
            <section className="rise flex flex-col gap-2 lg:hidden">
              <h2 className="m-0 text-sm font-semibold">Hoy · {largo(hoy)}</h2>
              {(items.get(hoy) ?? []).map((i) => <Fila key={i.id} item={i} moneda={moneda} />)}
              {(items.get(hoy) ?? []).length === 0 && <p className="m-0 text-sm text-muted">Sin movimientos hoy.</p>}
            </section>
          </>
        )}

        {vista === "semana" && (
          <div className="rise grid gap-2 md:grid-cols-7">
            {semana.map((f) => {
              const d = dias.get(f);
              const lista = items.get(f) ?? [];
              return (
                <button key={f} type="button" onClick={() => elegir(f)}
                  onDragOver={(e) => { e.preventDefault(); if (destino !== f) setDestino(f); }}
                  onDragLeave={() => setDestino((x) => (x === f ? null : x))}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDestino(null);
                    const it = porId.get(e.dataTransfer.getData("text/plain"));
                    if (it && it.estado !== "done" && it.vence !== f) void acc.reprogramar(it, f);
                  }}
                  className={`press flex cursor-pointer gap-3 rounded-card border p-3 text-left text-text md:min-h-[360px] md:flex-col ${destino === f ? "border-income" : f === sel ? "border-info bg-card" : "border-border bg-surface"}`}>
                  <span className="flex w-12 flex-col md:w-auto md:flex-row md:items-baseline md:justify-between">
                    <span className="text-xs text-muted">{CORTOS[(new Date(`${f}T12:00:00Z`).getUTCDay() + 6) % 7]}</span>
                    <span className={`text-lg font-semibold ${f === hoy ? "text-info" : ""}`}>{partes(f).d}</span>
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                    {lista.map((i) => (
                      <span key={i.id} draggable={i.estado !== "done" && porId.has(i.id)}
                        onDragStart={(e) => { e.dataTransfer.setData("text/plain", i.id); e.dataTransfer.effectAllowed = "move"; }}
                        className={`flex items-center gap-1.5 truncate text-xs ${i.estado === "planned" ? "italic" : ""} ${i.estado !== "done" ? "md:cursor-grab" : ""}`}>
                        <Marca item={i} />{i.nombre}
                      </span>
                    ))}
                    {lista.length === 0 && <span className="text-xs text-muted">Sin movimientos</span>}
                  </span>
                  {d && <span className="num text-xs text-muted">{dinero(d.closing, moneda)}</span>}
                </button>
              );
            })}
          </div>
        )}

        {vista === "dia" && (
          <section className="rise flex max-w-2xl flex-col gap-2">
            <div className="num flex justify-between rounded-card border border-border bg-card px-4 py-3 text-sm"><span className="text-muted">Saldo inicial</span><span>{dinero(queda, moneda)}</span></div>
            {(items.get(sel) ?? []).map((i) => {
              if (i.estado !== "planned" && i.tipo !== "transfer") queda += i.tipo === "income" ? i.monto : -i.monto;
              return <Fila key={i.id} item={i} moneda={moneda} queda={queda} />;
            })}
            {(items.get(sel) ?? []).length === 0 && <p className="m-0 rounded-card border border-dashed border-border p-4 text-sm text-muted">Sin movimientos este día.</p>}
            {dias.get(sel) && <div className="num flex justify-between rounded-card border border-border bg-card px-4 py-3 font-semibold"><span>Saldo final</span><span>{dinero(dias.get(sel)!.closing, moneda)}</span></div>}
          </section>
        )}

        {vista === "agenda" && (
          <section className="rise flex max-w-2xl flex-col gap-3">
            {agenda.map((f) => (
              <div key={f} className="flex flex-col gap-2">
                <button type="button" onClick={() => elegir(f)} className="flex cursor-pointer items-baseline justify-between border-0 bg-transparent p-0 text-left text-text">
                  <span className="text-sm font-semibold">{titulo(largo(f))}{f === hoy && <span className="ml-1.5 text-xs font-medium text-info">Hoy</span>}</span>
                  {dias.get(f) && <span className="num text-xs text-muted">cierre {dinero(dias.get(f)!.closing, moneda)}</span>}
                </button>
                {(items.get(f) ?? []).map((i) => <Fila key={i.id} item={i} moneda={moneda} />)}
              </div>
            ))}
            {agenda.length === 0 && <p className="m-0 text-sm text-muted">No hay movimientos en los próximos dos meses.</p>}
          </section>
        )}
      </div>

      {vista !== "dia" && (
        <aside aria-label="Detalle del día" className="sticky top-0 hidden h-dvh w-[360px] shrink-0 overflow-y-auto border-l border-border bg-surface p-6 lg:block">
          {itemDetalle ? (
            <div className="flex flex-col gap-3">
              <button type="button" onClick={() => setDetalle(null)} className="press min-h-11 cursor-pointer self-start border-0 bg-transparent p-0 text-sm text-info">‹ Volver al {largo(sel)}</button>
              <DetalleMovimiento key={itemDetalle.id} item={itemDetalle} hoy={hoy} onCerrar={() => setDetalle(null)} />
            </div>
          ) : <PanelDia fecha={sel} hoy={hoy} dia={dias.get(sel)} items={items.get(sel) ?? []} moneda={moneda} />}
        </aside>
      )}

      {hoja && vista !== "dia" && (
        <div className="lg:hidden">
          <button type="button" aria-label="Cerrar" onClick={() => setHoja(false)} className="fixed inset-0 z-40 cursor-pointer border-0 bg-black/55" />
          <section role="dialog" aria-label={largo(sel)}
            className="fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] overflow-y-auto rounded-t-[20px] border-t border-border bg-surface px-4 pt-2 pb-[max(24px,env(safe-area-inset-bottom))] [animation:fincal-sheet_.3s_var(--ease-fincal)_both]">
            <span aria-hidden="true" className="mx-auto mb-3 block h-1 w-10 rounded-full bg-border-strong" />
            {itemDetalle
              ? <DetalleMovimiento key={itemDetalle.id} item={itemDetalle} hoy={hoy} onCerrar={() => setDetalle(null)} />
              : <PanelDia fecha={sel} hoy={hoy} dia={dias.get(sel)} items={items.get(sel) ?? []} moneda={moneda} onCerrar={() => setHoja(false)} />}
          </section>
        </div>
      )}

      {vista === "dia" && itemDetalle && (
        <div>
          <button type="button" aria-label="Cerrar" onClick={() => setDetalle(null)} className="fixed inset-0 z-40 cursor-pointer border-0 bg-black/55" />
          <section role="dialog" aria-label={itemDetalle.nombre}
            className="fixed inset-x-0 bottom-0 z-50 max-h-[90dvh] overflow-y-auto rounded-t-[20px] border-t border-border bg-surface px-4 pt-4 pb-[max(24px,env(safe-area-inset-bottom))] [animation:fincal-sheet_.3s_var(--ease-fincal)_both] md:inset-x-auto md:top-1/2 md:left-1/2 md:w-[400px] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-[20px] md:border">
            <DetalleMovimiento key={itemDetalle.id} item={itemDetalle} hoy={hoy} onCerrar={() => setDetalle(null)} />
          </section>
        </div>
      )}
    </div>
    </Acciones.Provider>
  );
}

