import { useEffect, useState } from "react";
import { Navigate, useSearchParams } from "react-router";
import { Aviso, LogoCuenta, PantallaCuenta } from "../components/Formulario.tsx";
import { useSesion } from "../lib/auth.tsx";
import { supabase } from "../lib/supabase.ts";
import { ESQUEMA, formatoValido, guardarReto, olvidarReto, retoPendiente } from "../lib/sesionNativa.ts";

/**
 * Página web /app-nativa (E37): la abre la app del teléfono en el navegador. Si falta, pide iniciar
 * sesión (con su verificación de seguridad); después pide un código de un solo uso y vuelve a la app.
 */
export function AppNativa() {
  const [params] = useSearchParams();
  const { cargando, session, faltaSegundoFactor } = useSesion();
  const reto = formatoValido(params.get("reto")) ? params.get("reto")! : retoPendiente();
  const [enlace, setEnlace] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (reto) guardarReto(reto); }, [reto]);
  useEffect(() => {
    if (!reto || cargando || !session || faltaSegundoFactor || enlace || error) return;
    void supabase.functions.invoke<{ codigo: string }>("sesion-nativa", { body: { accion: "crear", reto } }).then(({ data, error: e }) => {
      if (e || !data?.codigo) return setError("No se pudo preparar el acceso. Vuelve a la app y toca «Continuar en el navegador».");
      olvidarReto();
      const destino = `${ESQUEMA}://entrar?codigo=${data.codigo}`;
      setEnlace(destino);
      window.location.href = destino;
    });
  }, [reto, cargando, session, faltaSegundoFactor, enlace, error]);

  if (!reto) return <Navigate to="/" replace />;
  if (cargando) return <div role="status" className="p-8 text-sm text-muted">Abriendo FINCAL…</div>;
  if (!session) return <Navigate to="/login" replace />;
  if (faltaSegundoFactor) return <Navigate to="/mfa" replace />;
  return (
    <PantallaCuenta>
      <LogoCuenta />
      <h1 className="m-0 text-2xl font-semibold">Volviendo a la app</h1>
      {error ? <Aviso>{error}</Aviso> : <p role="status" className="m-0 text-sm text-muted">Tu sesión está lista. Si la app no se abre sola, toca el botón.</p>}
      {enlace && <a href={enlace} className="press flex min-h-[52px] items-center justify-center rounded-control bg-primary font-semibold text-on-primary">Abrir FINCAL</a>}
    </PantallaCuenta>
  );
}
