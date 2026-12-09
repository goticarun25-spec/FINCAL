import { useSearchParams } from "react-router";
import { MovimientosDelFiltro } from "../components/MovimientosDelFiltro.tsx";
import { deParametros } from "../lib/analisis.ts";
import { useMemo, useState } from "react";
import { addDays, type CivilDate } from "@fincal/engine";
import { Cabecera } from "../components/Cabecera.tsx";
import { Segmentado } from "../components/Formulario.tsx";
import { Icon } from "../components/Icon.tsx";
import { CategoriaIcono } from "../components/CategoriaIcono.tsx";
import { DetalleMovimiento, ESTADOS, MarcaEstado } from "../components/DetalleMovimiento.tsx";
import { useMovimientos, type Item } from "../lib/movimientos.ts";
import { useCalculo, useFuente } from "../lib/calculo.ts";
import { categorias } from "../lib/categorias.ts";
import { dinero } from "../lib/formato.ts";
import { useNuevoMovimiento } from "../lib/formulario.tsx";

type Pestana = "pagar" | "historial";
type Tipo = "todos" | "expense" | "income";
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const nombreMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const titulo = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const mover = (m: string, n: number) => {
  const t = Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1 + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
};
const diaLargo = (f: CivilDate, hoy: CivilDate) => {
  const d = new Date(`${f}T12:00:00Z`);
  const texto = `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`;
  return f === hoy ? `Hoy · ${texto}` : f === addDays(hoy, -1) ? `Ayer · ${texto}` : titulo(texto);
};
const conSigno = (i: Item) => dinero(i.tipo === "expense" ? -i.monto : i.monto, i.moneda, { signo: i.tipo === "income" });
const suma = (lista: readonly Item[]) => lista.reduce((t, i) => t + (i.tipo === "income" ? i.monto : i.tipo === "expense" ? -i.monto : 0n), 0n);

function Fila({ item, hoy, activo, onElegir }: { item: Item; hoy: CivilDate; activo: boolean; onElegir: () => void }) {
  const [etiqueta, color] = ESTADOS[item.tipo][item.estado];
  const fecha = new Date(`${item.vence}T12:00:00Z`);
  const cuando = item.estado === "done" ? (item.tarjeta ? `${item.tarjeta}${item.cuotas ? ` · ${item.cuotas} cuotas` : ""}` : item.cuenta)
    : item.atrasado ? `venció ${fecha.getUTCDate()} ${MESES[fecha.getUTCMonth()]!.slice(0, 3)}`
    : item.vence === hoy ? "hoy" : `${DIAS[fecha.getUTCDay()]!.slice(0, 3)} ${fecha.getUTCDate()} ${MESES[fecha.getUTCMonth()]!.slice(0, 3)}`;
  return (
    <button type="button" onClick={onElegir} aria-pressed={activo}
      className={`press flex w-full cursor-pointer items-center gap-3 rounded-card border px-3 py-2.5 text-left text-text ${activo ? "border-info bg-card shadow-[inset_2px_0_0_var(--color-info)]" : "border-border bg-card hover:border-border-strong"}`}>
      <CategoriaIcono icono={item.categoria?.icono ?? "otros"} color={item.categoria?.color ?? "#8A938E"} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{item.nombre}</span>
        <span className="flex items-center gap-1.5 text-xs text-muted">
          <MarcaEstado item={item} /><span className={item.atrasado ? "text-warning" : color}>{item.atrasado ? "Atrasado" : etiqueta}</span>
          {cuando && <span className="truncate">· {cuando}</span>}{item.reglaId && <span>· se repite</span>}
        </span>
      </span>
      <span className={`num text-sm font-semibold whitespace-nowrap ${color}`}>{conSigno(item)}</span>
    </button>
  );
}

function Grupo({ titulo: t, total, children }: { titulo: string; total?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="m-0 flex items-center justify-between text-xs font-medium tracking-wide text-muted uppercase">
        <span>{t}</span>{total && <span className="num normal-case tracking-normal">{total}</span>}
      </h2>
      {children}
    </section>
  );
}

/** Lista de opciones en una hoja (cuenta o categoría), en vez de un menú del sistema. */
function Elegir({ titulo: t, opciones, valor, onElegir, onCerrar }: {
  titulo: string; opciones: { valor: string | null; texto: string }[]; valor: string | null; onElegir: (v: string | null) => void; onCerrar: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center">
      <button type="button" aria-label="Cerrar" onClick={onCerrar} className="absolute inset-0 cursor-default border-0 bg-black/60" />
      <section role="dialog" aria-label={t} className="relative flex max-h-[80dvh] w-full flex-col gap-1 overflow-y-auto rounded-t-[20px] border-t border-border bg-surface p-4 [animation:fincal-sheet_.3s_var(--ease-fincal)_both] md:max-w-sm md:rounded-[20px] md:border">
        <h2 className="m-0 mb-2 text-base font-semibold">{t}</h2>
        {opciones.map((o) => (
          <button key={o.valor ?? "todas"} type="button" role="radio" aria-checked={valor === o.valor} onClick={() => { onElegir(o.valor); onCerrar(); }}
            className={`press flex min-h-12 cursor-pointer items-center justify-between rounded-control border-0 px-3 text-left text-base ${valor === o.valor ? "bg-card font-semibold text-text" : "bg-transparent text-soft hover:bg-hover"}`}>
            {o.texto}{valor === o.valor && <Icon name="check" size={18} className="text-income" />}
          </button>
        ))}
      </section>
    </div>
  );
}

function Chip({ activo, children, onClick }: { activo: boolean; children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={activo} onClick={onClick}
      className={`press min-h-11 shrink-0 cursor-pointer rounded-full border px-3.5 text-sm whitespace-nowrap ${activo ? "border-text bg-text font-semibold text-bg" : "border-border bg-transparent text-text"}`}>
      {children}
    </button>
  );
}

export function Movimientos() {
  // Con un filtro de Análisis en la dirección se muestra esa vista (mismas filas, misma suma).
  const [params] = useSearchParams();
  const calculoBase = useCalculo();
  const filtroAnalisis = calculoBase ? deParametros(params, calculoBase.input.options.baseCurrency) : null;
  if (filtroAnalisis) return <MovimientosDelFiltro filtro={filtroAnalisis} />;
  return <MovimientosDelMes />;
}

function MovimientosDelMes() {
  const mesHoy = new Date().toISOString().slice(0, 7);
  const [mesElegido, setMes] = useState<string | null>(null);
  const [pestana, setPestana] = useState<Pestana>("pagar");
  const [tipo, setTipo] = useState<Tipo>("todos");
  const [cuenta, setCuenta] = useState<string | null>(null);
  const [categoria, setCategoria] = useState<string | null>(null);
  const [buscar, setBuscar] = useState("");
  const [verBuscar, setVerBuscar] = useState(false);
  const [elegir, setElegir] = useState<"cuenta" | "categoria" | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [hoja, setHoja] = useState(false);
  const { fuente } = useFuente();
  const abrir = useNuevoMovimiento();

  const calculo = useCalculo();
  const mesReal = calculo ? calculo.hoy.slice(0, 7) : mesHoy;
  const mes = mesElegido ?? mesReal;
  const datos = useMovimientos(mes);

  const cuentas = useMemo(() => (fuente?.list("accounts") ?? []).map((c) => ({ valor: c.id as string | null, texto: String(c.name ?? "") })), [fuente]);
  const cats = useMemo(() => categorias(fuente).filter((c) => tipo === "todos" || c.tipo === tipo), [fuente, tipo]);

  const vista = useMemo(() => {
    if (!datos) return null;
    const { hoy, items } = datos;
    const q = buscar.trim().toLowerCase();
    const filtro = (i: Item) => (tipo === "todos" || i.tipo === tipo) && (!cuenta || i.fila.account_id === cuenta || i.fila.from_account_id === cuenta || i.fila.to_account_id === cuenta)
      && (!categoria || i.categoria?.id === categoria) && (!q || i.nombre.toLowerCase().includes(q));
    const delMes = (f: CivilDate) => f.slice(0, 7) === mes;
    const hechos = items.filter((i) => i.estado === "done" && delMes(i.fecha));
    const porPagar = items.filter((i) => i.estado !== "done" && (delMes(i.vence) || (i.atrasado && mes === hoy.slice(0, 7))));
    const resumen = {
      cobrado: hechos.filter((i) => i.tipo === "income").reduce((t, i) => t + i.monto, 0n),
      gastado: hechos.filter((i) => i.tipo === "expense").reduce((t, i) => t + i.monto, 0n),
      pagar: porPagar.filter((i) => i.tipo === "expense" && i.estado === "pending").reduce((t, i) => t + i.monto, 0n),
      cobrar: porPagar.filter((i) => i.tipo === "income" && i.estado === "pending").reduce((t, i) => t + i.monto, 0n),
    };
    const pendientes = porPagar.filter(filtro).sort((a, b) => a.vence.localeCompare(b.vence));
    const semana = addDays(hoy, 6);
    const gruposPagar = [
      { t: "Atrasados", l: pendientes.filter((i) => i.atrasado) },
      { t: "Esta semana", l: pendientes.filter((i) => !i.atrasado && i.vence <= semana) },
      { t: mes === hoy.slice(0, 7) ? `Más adelante en ${MESES[Number(mes.slice(5, 7)) - 1]}` : titulo(nombreMes(mes)), l: pendientes.filter((i) => !i.atrasado && i.vence > semana) },
    ].filter((g) => g.l.length > 0);
    const historial = hechos.filter(filtro);
    const dias = [...new Set(historial.map((i) => i.fecha))].sort().reverse().map((f) => ({ f, l: historial.filter((i) => i.fecha === f) }));
    return { hoy, resumen, gruposPagar, dias, cuentaPagar: pendientes.length, todos: [...pendientes, ...historial] };
  }, [datos, tipo, cuenta, categoria, buscar, mes]);

  if (!datos || !vista) return <div role="status" className="p-8 text-sm text-muted">Cargando movimientos…</div>;
  const { hoy, resumen } = vista;
  const seleccionado = vista.todos.find((i) => i.id === sel) ?? null;
  const moneda = datos.items[0]?.moneda ?? "PEN";
  const elegirItem = (i: Item) => { setSel(i.id); setHoja(true); };
  const vacio = pestana === "pagar" ? vista.gruposPagar.length === 0 : vista.dias.length === 0;
  const hayFiltro = tipo !== "todos" || cuenta !== null || categoria !== null || buscar !== "";

  return (
    <div className="flex min-h-dvh">
      <div className="mx-auto flex min-w-0 max-w-[1100px] flex-1 flex-col gap-4 px-4 py-5 md:px-8 md:py-8">
        <Cabecera titulo="Movimientos">
          <button type="button" onClick={() => setVerBuscar(!verBuscar)} aria-label="Buscar movimientos" aria-expanded={verBuscar}
            className="press flex size-11 cursor-pointer items-center justify-center rounded-full border border-border bg-transparent text-muted md:hidden"><Icon name="buscar" size={18} /></button>
        </Cabecera>

        <div className="rise flex items-center gap-1.5">
          <button type="button" onClick={() => setMes(mover(mes, -1))} aria-label="Mes anterior" className="press flex size-11 cursor-pointer items-center justify-center rounded-control border border-border bg-transparent text-text">‹</button>
          <span className="min-w-36 text-center font-medium">{titulo(nombreMes(mes))}</span>
          <button type="button" onClick={() => setMes(mover(mes, 1))} aria-label="Mes siguiente" className="press flex size-11 cursor-pointer items-center justify-center rounded-control border border-border bg-transparent text-text">›</button>
          {mes !== mesReal && <button type="button" onClick={() => setMes(null)} className="press ml-1 min-h-11 cursor-pointer rounded-full border border-border bg-transparent px-4 text-sm text-text">Este mes</button>}
        </div>

        <section aria-label="Resumen del mes" className="rise num grid grid-cols-2 gap-2 md:grid-cols-4">
          {[["Cobrado", `+${dinero(resumen.cobrado, moneda)}`, "text-income"], ["Gastado", dinero(-resumen.gastado, moneda), "text-expense"],
            ["Por pagar", dinero(-resumen.pagar, moneda), "text-warning"], ["Por cobrar", `+${dinero(resumen.cobrar, moneda)}`, "text-info"]].map(([t, v, c]) => (
            <div key={t} className="rounded-card border border-border bg-card px-4 py-3">
              <div className="text-xs text-muted">{t}</div><div className={`text-lg font-semibold ${c}`}>{v}</div>
            </div>
          ))}
        </section>

        <div className="rise flex flex-col gap-3 md:flex-row md:items-center">
          <div className="md:w-72"><Segmentado etiqueta="Qué movimientos ver" valor={pestana} onChange={setPestana}
            opciones={[{ valor: "pagar", texto: `Por pagar · ${vista.cuentaPagar}` }, { valor: "historial", texto: "Historial" }] as const} /></div>
          <label className={`${verBuscar ? "flex" : "hidden"} min-h-11 flex-1 items-center gap-2 rounded-control border border-border bg-card px-3 md:flex`}>
            <Icon name="buscar" size={16} className="text-muted" />
            <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar por descripción" aria-label="Buscar por descripción"
              className="flex-1 border-0 bg-transparent text-base text-text outline-none placeholder:text-muted" />
          </label>
        </div>
        <div role="group" aria-label="Filtros" className="-mr-4 flex gap-2 overflow-x-auto pr-4 [mask-image:linear-gradient(to_right,#000_85%,transparent)] [scrollbar-width:none] md:mr-0 md:flex-wrap md:[mask-image:none]">
          <Chip activo={tipo === "todos"} onClick={() => { setTipo("todos"); }}>Todos</Chip>
          <Chip activo={tipo === "expense"} onClick={() => { setTipo("expense"); setCategoria(null); }}>Gastos</Chip>
          <Chip activo={tipo === "income"} onClick={() => { setTipo("income"); setCategoria(null); }}>Ingresos</Chip>
          {cuentas.length > 1 && <Chip activo={cuenta !== null} onClick={() => setElegir("cuenta")}>{cuenta ? cuentas.find((c) => c.valor === cuenta)?.texto : "Cuenta"} ▾</Chip>}
          <Chip activo={categoria !== null} onClick={() => setElegir("categoria")}>{categoria ? cats.find((c) => c.id === categoria)?.nombre ?? "Categoría" : "Categoría"} ▾</Chip>
        </div>

        <div className="rise flex flex-col gap-5">
          {pestana === "pagar" && vista.gruposPagar.map((g) => (
            <Grupo key={g.t} titulo={g.t} total={dinero(suma(g.l), moneda, { signo: suma(g.l) > 0n })}>
              {g.l.map((i) => <Fila key={i.id} item={i} hoy={hoy} activo={i.id === sel} onElegir={() => elegirItem(i)} />)}
            </Grupo>
          ))}
          {pestana === "historial" && vista.dias.map((d) => (
            <Grupo key={d.f} titulo={diaLargo(d.f, hoy)} total={dinero(suma(d.l), moneda, { signo: suma(d.l) > 0n })}>
              {d.l.map((i) => <Fila key={i.id} item={i} hoy={hoy} activo={i.id === sel} onElegir={() => elegirItem(i)} />)}
            </Grupo>
          ))}
          {vacio && (
            <div className="flex flex-col items-start gap-3 rounded-card border border-dashed border-border p-5 text-sm text-muted">
              {hayFiltro ? "Ningún movimiento coincide con los filtros."
                : pestana === "pagar" ? `No tienes nada por pagar ni por cobrar en ${nombreMes(mes)}.`
                : `Aún no hay movimientos registrados en ${nombreMes(mes)}.`}
              {!hayFiltro && <button type="button" onClick={() => abrir()} className="press min-h-11 cursor-pointer rounded-control border-0 bg-primary px-4 font-semibold text-on-primary">+ Registrar un movimiento</button>}
            </div>
          )}
        </div>
      </div>

      <aside aria-label="Detalle del movimiento" className="sticky top-0 hidden h-dvh w-[360px] shrink-0 overflow-y-auto border-l border-border bg-surface p-6 lg:block">
        {seleccionado ? <DetalleMovimiento key={seleccionado.id} item={seleccionado} hoy={hoy} />
          : <p className="m-0 text-sm text-muted">Elige un movimiento para ver su detalle, marcarlo como pagado, editarlo o cancelarlo.</p>}
      </aside>

      {hoja && seleccionado && (
        <div className="lg:hidden">
          <button type="button" aria-label="Cerrar" onClick={() => setHoja(false)} className="fixed inset-0 z-40 cursor-pointer border-0 bg-black/55" />
          <section role="dialog" aria-label={seleccionado.nombre}
            className="fixed inset-x-0 bottom-0 z-50 max-h-[90dvh] overflow-y-auto rounded-t-[20px] border-t border-border bg-surface px-4 pt-2 pb-[max(24px,env(safe-area-inset-bottom))] [animation:fincal-sheet_.3s_var(--ease-fincal)_both]">
            <span aria-hidden="true" className="mx-auto mb-3 block h-1 w-10 rounded-full bg-border-strong" />
            <DetalleMovimiento key={seleccionado.id} item={seleccionado} hoy={hoy} onCerrar={() => setHoja(false)} />
          </section>
        </div>
      )}

      {elegir === "cuenta" && <Elegir titulo="Cuenta" valor={cuenta} onElegir={setCuenta} onCerrar={() => setElegir(null)}
        opciones={[{ valor: null, texto: "Todas las cuentas" }, ...cuentas]} />}
      {elegir === "categoria" && <Elegir titulo="Categoría" valor={categoria} onElegir={setCategoria} onCerrar={() => setElegir(null)}
        opciones={[{ valor: null, texto: "Todas las categorías" }, ...cats.map((c) => ({ valor: c.id as string | null, texto: c.nombre }))]} />}
    </div>
  );
}
