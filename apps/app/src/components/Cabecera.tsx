import type { ReactNode } from "react";
import { Link } from "react-router";
import { Icon } from "./Icon.tsx";
import { useEnLinea } from "../lib/conexion.ts";

/** Indicador de sincronización (estados de la maqueta «Estados de sincronización»). */
export function EstadoSync() {
  const enLinea = useEnLinea();
  return (
    <span role="status"
      className="flex items-center gap-1.5 whitespace-nowrap rounded-full border border-border px-2.5 py-1 text-xs text-muted">
      {enLinea ? (
        <><span aria-hidden="true" className="size-1.5 rounded-full bg-income" />En línea</>
      ) : (
        <><Icon name="sinConexion" size={14} className="text-warning" />Sin conexión</>
      )}
    </span>
  );
}

export function Cabecera({ titulo, subtitulo, children }: { titulo: string; subtitulo?: string; children?: ReactNode }) {
  return (
    <header className="rise flex flex-wrap items-end justify-between gap-4">
      <div>
        {subtitulo && <div className="text-sm text-muted">{subtitulo}</div>}
        <h1 className="m-0 text-xl font-semibold leading-tight md:text-2xl">{titulo}</h1>
      </div>
      <div className="flex items-center gap-3">
        <EstadoSync />
        {children}
        <Link to="/movimientos/nuevo"
          className="press hidden min-h-10 items-center gap-2.5 rounded-control bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-hover md:flex">
          + Movimiento
        </Link>
      </div>
    </header>
  );
}
