import { esNativa } from "../lib/nativo.ts";
import { retoPendiente } from "../lib/sesionNativa.ts";
import type { ReactNode } from "react";
import { Navigate } from "react-router";
import { useSesion } from "../lib/auth.tsx";

/** Solo deja pasar con sesión iniciada y, si la cuenta lo tiene, con el segundo factor verificado. */
export function Protegida({ children }: { children: ReactNode }) {
  const { cargando, session, faltaSegundoFactor, recuperando } = useSesion();
  if (cargando) {
    return (
      <div role="status" className="flex min-h-dvh items-center justify-center text-sm text-muted">
        <span aria-hidden="true" className="mr-3 flex size-10 items-center justify-center rounded-[11px] bg-primary text-xl font-semibold text-on-primary">F</span>
        Abriendo FINCAL…
      </div>
    );
  }
  if (!session) return <Navigate to="/login" replace />;
  if (recuperando) return <Navigate to="/nueva-contrasena" replace />;
  if (faltaSegundoFactor) return <Navigate to="/mfa" replace />;
  // E37: si este inicio de sesión lo pidió la app del teléfono, se vuelve a ella.
  if (!esNativa() && retoPendiente()) return <Navigate to="/app-nativa" replace />;
  return <>{children}</>;
}
