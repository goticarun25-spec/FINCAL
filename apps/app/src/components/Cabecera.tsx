import { useEffect, useState, type ReactNode } from "react";
import { useNuevoMovimiento } from "../lib/formulario.tsx";
import { Link } from "react-router";
import { Icon } from "./Icon.tsx";
import { useEnLinea } from "../lib/conexion.ts";
import { useDatos } from "../lib/datos.tsx";
import { useSesion } from "../lib/auth.tsx";

/** Indicador de sincronización (estados de la maqueta «Estados de sincronización»). */
export function EstadoSync() {
  const enLinea = useEnLinea();
  const { sincronizando, ultimaSincronizacion, pendientes, error } = useDatos();
  const [, refrescar] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => refrescar((n) => n + 1), 30_000);
    return () => window.clearInterval(t);
  }, []);
  let punto = "bg-income";
  let texto = "Sincronizado";
  if (!enLinea) {
    punto = "";
    texto = pendientes > 0 ? `Sin conexión · ${pendientes} por enviar` : "Sin conexión";
  } else if (sincronizando) {
    punto = "bg-info";
    texto = "Sincronizando…";
  } else if (pendientes > 0 || error) {
    punto = "bg-warning";
    texto = pendientes > 0 ? `${pendientes} ${pendientes === 1 ? "cambio" : "cambios"} sin sincronizar` : "No se pudo sincronizar";
  } else if (ultimaSincronizacion) {
    const min = Math.floor((Date.now() - ultimaSincronizacion) / 60_000);
    texto = min < 1 ? "Sincronizado ahora" : `Sincronizado hace ${min} min`;
  }
  return (
    <span role="status" className="flex items-center gap-1.5 whitespace-nowrap rounded-full border border-border px-2.5 py-1 text-xs text-muted">
      {enLinea ? <span aria-hidden="true" className={`size-1.5 rounded-full ${punto}`} /> : <Icon name="sinConexion" size={14} className="text-warning" />}
      {texto}
    </span>
  );
}

/** En celular, Ajustes, Cuentas y Tarjetas se abren desde el avatar (sección 3 de la especificación). */
function Avatar() {
  const { session } = useSesion();
  const correo = session?.user.email ?? "";
  const iniciales = (correo.split("@")[0] ?? "").replace(/[^a-zA-Z]/g, "").slice(0, 2).toUpperCase() || "?";
  return (
    <Link to="/ajustes" aria-label={`${iniciales}: ajustes, cuentas y tarjetas`}
      className="press flex size-11 shrink-0 items-center justify-center rounded-full border border-border bg-card text-sm font-semibold text-text md:hidden">
      {iniciales}
    </Link>
  );
}

export function Cabecera({ titulo, subtitulo, children }: { titulo: string; subtitulo?: string; children?: ReactNode }) {
  const abrir = useNuevoMovimiento();
  return (
    <header className="rise flex flex-wrap items-end justify-between gap-4">
      <div>
        {subtitulo && <div className="text-sm text-muted">{subtitulo}</div>}
        <h1 className="m-0 text-xl font-semibold leading-tight md:text-2xl">{titulo}</h1>
      </div>
      <div className="flex items-center gap-3">
        <EstadoSync />
        {children}
        <Avatar />
        <button type="button" onClick={() => abrir()}
          className="press hidden min-h-11 cursor-pointer items-center gap-2.5 rounded-control border-0 bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-hover md:flex">
          + Movimiento
        </button>
      </div>
    </header>
  );
}
