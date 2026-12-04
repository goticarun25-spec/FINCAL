import { useState } from "react";
import type { CivilDate } from "@fincal/engine";
import type { Item } from "../lib/movimientos.ts";
import { useAcciones } from "../lib/acciones.ts";
import { dinero, fecha as fechaCorta } from "../lib/formato.ts";
import { CategoriaIcono } from "./CategoriaIcono.tsx";
import { Icon } from "./Icon.tsx";

export const ESTADOS = {
  expense: { done: ["Pagado", "text-expense", "bg-expense"], pending: ["Por pagar", "text-warning", "bg-warning"], planned: ["Estimado", "text-warning", "bg-warning"] },
  income: { done: ["Cobrado", "text-income", "bg-income"], pending: ["Por cobrar", "text-info", "bg-info"], planned: ["Estimado", "text-info", "bg-info"] },
  transfer: { done: ["Hecha", "text-text", "bg-muted"], pending: ["Programada", "text-info", "bg-info"], planned: ["Estimada", "text-info", "bg-info"] },
} as const;

/** Marca igual que el calendario: triángulo = entra dinero, círculo = sale. */
export function MarcaEstado({ item }: { item: Pick<Item, "tipo" | "estado"> }) {
  const fondo = ESTADOS[item.tipo][item.estado][2];
  if (item.tipo === "transfer") return <span aria-hidden="true" className={`inline-block size-2 shrink-0 rotate-45 ${fondo}`} />;
  if (item.tipo === "income") return <span aria-hidden="true" className={`inline-block h-2 w-[9px] shrink-0 ${fondo}`} style={{ clipPath: "polygon(50% 0,100% 100%,0 100%)" }} />;
  return <span aria-hidden="true" className={`inline-block size-2 shrink-0 rounded-full ${item.estado === "planned" ? "border border-dashed border-warning bg-transparent" : fondo}`} />;
}

const distancia = (de: CivilDate, a: CivilDate) => Math.round((Date.parse(a) - Date.parse(de)) / 86_400_000);

/** Detalle de un movimiento con sus acciones (panel lateral en computadora, hoja en celular). */
export function DetalleMovimiento({ item, hoy, onCerrar }: { item: Item; hoy: CivilDate; onCerrar?: () => void }) {
  const acc = useAcciones();
  const [cuando, setCuando] = useState<CivilDate>(hoy);
  const [otra, setOtra] = useState(false);
  const [mover, setMover] = useState(false);
  const [nuevaFecha, setNuevaFecha] = useState(item.vence);
  const [etiqueta, color] = ESTADOS[item.tipo][item.estado];
  const pendiente = item.estado !== "done";
  const verbo = item.tipo === "expense" ? "Pagado" : item.tipo === "income" ? "Cobrado" : "Hecha";
  const esTransferencia = item.tipo === "transfer";
  const d = distancia(hoy, item.vence);
  const sub = item.estado === "done" ? `${verbo} el ${fechaCorta(item.fecha)}`
    : item.atrasado ? `Atrasado · venció el ${fechaCorta(item.vence)}`
    : d === 0 ? "Vence hoy" : d === 1 ? "Vence mañana" : `Vence el ${fechaCorta(item.vence)} · en ${d} días`;
  const hecho = (f: () => Promise<void> | void) => async () => { await f(); onCerrar?.(); };
  const opcionesFecha = [{ v: hoy, t: `Hoy, ${fechaCorta(hoy).split(" ").slice(1).join(" ")}` },
    ...(item.vence !== hoy && item.vence < hoy ? [{ v: item.vence, t: fechaCorta(item.vence) }] : [])];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <CategoriaIcono icono={item.categoria?.icono ?? "otros"} color={item.categoria?.color ?? "#8A938E"} tam={44} />
        <div className="min-w-0 flex-1">
          <div className={`text-xs ${item.atrasado ? "text-warning" : "text-muted"}`}>{sub}</div>
          <h2 className="m-0 truncate text-xl font-semibold">{item.nombre}</h2>
        </div>
        {onCerrar && (
          <button type="button" onClick={onCerrar} aria-label="Cerrar"
            className="press flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-transparent text-muted"><Icon name="cerrar" size={14} /></button>
        )}
      </div>
      <div className={`num text-[32px] font-semibold tracking-tight ${color}`}>
        {dinero(item.tipo === "expense" ? -item.monto : item.monto, item.moneda, { signo: item.tipo === "income", centimos: true })}
        {esTransferencia && <span className="ml-2 align-middle text-sm font-normal text-muted">no es ingreso ni gasto</span>}
      </div>
      <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-card border border-border bg-card px-4 py-3.5 text-sm">
        <dt className="text-muted">Estado</dt><dd className={`m-0 flex items-center justify-end gap-2 ${color}`}><MarcaEstado item={item} />{etiqueta}</dd>
        <dt className="text-muted">{pendiente ? "Vence" : "Fecha"}</dt><dd className="m-0 text-right">{fechaCorta(pendiente ? item.vence : item.fecha)}</dd>
        {item.cuenta && <><dt className="text-muted">Cuenta</dt><dd className="m-0 text-right">{item.cuenta}</dd></>}
        {item.tarjeta && <><dt className="text-muted">Tarjeta</dt><dd className="m-0 text-right">{item.tarjeta}{item.cuotas ? ` · ${item.cuotas} cuotas` : ""}</dd></>}
        {item.tarjeta && item.fila.affects_balance === false && <><dt className="text-muted">Deuda</dt><dd className="m-0 text-right">Ya estaba incluida</dd></>}
        {!esTransferencia && <><dt className="text-muted">Categoría</dt><dd className="m-0 text-right">{item.categoria?.nombre ?? "Sin categoría"}</dd></>}
        {item.reglaId && <><dt className="text-muted">Se repite</dt><dd className="m-0 text-right">Sí · gasto fijo</dd></>}
        {typeof item.fila.notes === "string" && item.fila.notes && <><dt className="text-muted">Notas</dt><dd className="m-0 text-right">{item.fila.notes}</dd></>}
      </dl>

      {pendiente ? (
        <div className="flex flex-col gap-3 rounded-card border border-border bg-card p-3.5">
          <div className="text-sm font-medium">¿Cuándo {item.tipo === "expense" ? "lo pagaste" : item.tipo === "income" ? "lo cobraste" : "la hiciste"}?</div>
          <div role="radiogroup" aria-label="Fecha" className="flex flex-wrap gap-1.5">
            {opcionesFecha.map((o) => (
              <button key={o.v} type="button" role="radio" aria-checked={!otra && cuando === o.v} onClick={() => { setOtra(false); setCuando(o.v); }}
                className={`press min-h-11 cursor-pointer rounded-control border px-3 text-sm ${!otra && cuando === o.v ? "border-income bg-income/10 font-semibold" : "border-border bg-transparent"} text-text`}>{o.t}</button>
            ))}
            <button type="button" role="radio" aria-checked={otra} onClick={() => setOtra(true)}
              className={`press min-h-11 cursor-pointer rounded-control border px-3 text-sm ${otra ? "border-income bg-income/10 font-semibold" : "border-border bg-transparent"} text-text`}>Otra fecha</button>
          </div>
          {otra && <input type="date" aria-label="Fecha del pago" value={cuando} max={hoy} onChange={(e) => e.target.value && setCuando(e.target.value)}
            className="min-h-11 rounded-control border border-border bg-surface px-3 text-base text-text [color-scheme:dark]" />}
          <button type="button" onClick={hecho(() => acc.pagar(item, cuando))}
            className="press flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-control border-0 bg-primary font-semibold text-on-primary hover:bg-primary-hover">
            <Icon name="check" size={18} strokeWidth={2.4} />{verbo} {cuando === hoy ? "hoy" : `el ${fechaCorta(cuando)}`}
          </button>
        </div>
      ) : (
        <button type="button" onClick={hecho(() => acc.desmarcar(item))}
          className="press min-h-11 cursor-pointer rounded-control border border-border bg-transparent text-sm font-medium text-text">
          Marcar como {item.tipo === "expense" ? "no pagado" : item.tipo === "income" ? "no cobrado" : "pendiente"}
        </button>
      )}

      {mover && (
        <div className="flex items-center gap-2">
          <input type="date" aria-label="Nueva fecha" value={nuevaFecha} onChange={(e) => e.target.value && setNuevaFecha(e.target.value)}
            className="min-h-11 flex-1 rounded-control border border-border bg-surface px-3 text-base text-text [color-scheme:dark]" />
          <button type="button" disabled={nuevaFecha === item.vence} onClick={hecho(() => acc.reprogramar(item, nuevaFecha))}
            className="press min-h-11 cursor-pointer rounded-control border-0 bg-primary px-4 text-sm font-semibold text-on-primary disabled:opacity-50">Mover</button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        {!esTransferencia && <BotonAccion icono="editar" texto="Editar" onClick={hecho(() => acc.editar(item))} />}
        {pendiente ? <BotonAccion icono="calendario" texto="Reprogramar" onClick={() => setMover(!mover)} />
          : !esTransferencia && <BotonAccion icono="duplicar" texto="Duplicar" onClick={hecho(() => acc.duplicar(item))} />}
        {pendiente && !esTransferencia && <BotonAccion icono="duplicar" texto="Duplicar" onClick={hecho(() => acc.duplicar(item))} />}
        <BotonAccion icono="cancelar" texto="Cancelar" peligro onClick={hecho(() => acc.cancelar(item))} />
      </div>
      {item.reglaId && <p className="m-0 text-xs text-muted">Los cambios aquí son solo para esta fecha. Los demás meses se cambian en Recurrentes.</p>}
    </div>
  );
}

function BotonAccion({ icono, texto, onClick, peligro = false }: { icono: "editar" | "calendario" | "duplicar" | "cancelar"; texto: string; onClick: () => void; peligro?: boolean }) {
  return (
    <button type="button" onClick={onClick}
      className={`press flex min-h-11 cursor-pointer items-center gap-2 rounded-control border border-border bg-transparent px-3 text-sm font-medium ${peligro ? "text-expense" : "text-text"}`}>
      <Icon name={icono} size={16} className={peligro ? "" : "text-muted"} />{texto}
    </button>
  );
}
