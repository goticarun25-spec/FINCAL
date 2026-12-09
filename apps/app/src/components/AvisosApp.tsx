import { Icon } from "./Icon.tsx";
import { useEnLinea } from "../lib/conexion.ts";
import { useDatos } from "../lib/datos.tsx";
import { useVersionNueva } from "../lib/actualizacion.ts";

/** «Sin conexión» arriba de cada pantalla, con cuántos cambios faltan subir (paso 9.2). */
export function AvisoSinConexion() {
  const enLinea = useEnLinea();
  const { pendientes, demo } = useDatos();
  if (enLinea) return null;
  return (
    <div role="status" className="mx-4 mt-3 flex items-center gap-2.5 rounded-card border border-warning/35 bg-warning/10 px-3.5 py-2.5 text-[13px] md:mx-8 md:mt-4">
      <Icon name="sinConexion" size={18} className="shrink-0 text-warning" />
      <span className="flex-1">
        <strong className="font-semibold">Sin conexión.</strong>{" "}
        {demo ? "La demostración sigue funcionando." : pendientes > 0
          ? <>Tus cambios se guardan en este dispositivo: <span className="num">{pendientes} {pendientes === 1 ? "cambio" : "cambios"}</span> por subir.</>
          : "Tus cambios se guardan en este dispositivo y se suben al volver la conexión."}
      </span>
    </div>
  );
}

/** «Hay una versión nueva de FINCAL · Actualizar» (E29): nunca se actualiza sola. */
export function AvisoVersionNueva() {
  const { hay, actualizar } = useVersionNueva();
  if (!hay) return null;
  return (
    <div role="status" className="fixed inset-x-4 bottom-[164px] z-30 flex items-center gap-2.5 rounded-card border border-border bg-surface py-2.5 pr-2.5 pl-3.5 text-sm shadow-[0_8px_24px_rgba(0,0,0,.35)] md:inset-x-auto md:right-6 md:bottom-6 md:w-96">
      <span className="flex-1">Hay una versión nueva de FINCAL.</span>
      <button type="button" onClick={actualizar} className="press min-h-11 cursor-pointer rounded-control border-0 bg-primary px-3.5 text-sm font-semibold text-on-primary hover:bg-primary-hover">Actualizar</button>
    </div>
  );
}
