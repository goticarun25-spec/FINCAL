import { useEffect, useState } from "react";
import { Browser } from "@capacitor/browser";
import { esNativa } from "../lib/nativo.ts";
import { ORIGEN_WEB } from "../lib/sesionNativa.ts";
import { useNavigate, useSearchParams } from "react-router";
import { Hoja } from "./Hoja.tsx";
import { Icon } from "./Icon.tsx";
import { useCaptcha } from "../pages/Cuenta.tsx";
import { useSesion } from "../lib/auth.tsx";
import { useDatos } from "../lib/datos.tsx";
import { useFuente } from "../lib/calculo.ts";
import { useEnLinea } from "../lib/conexion.ts";
import { mensajeError, supabase, volverA } from "../lib/supabase.ts";
import { descargar } from "../lib/csv.ts";
import { zipDeDatos } from "../lib/exportar.ts";

const PALABRA = "ELIMINAR";
const campo = "min-h-12 rounded-control border border-border bg-card px-3 text-base text-text outline-none focus:border-income";

/**
 * E36: «Eliminar mi cuenta». Ofrece descargar los datos, pide escribir ELIMINAR y confirmar la
 * identidad (contraseña, Google y, si lo tiene, el código del doble factor). El servidor vuelve a
 * exigir esa confirmación reciente; después se borran también los datos de este dispositivo.
 */
export function EliminarCuenta({ onCerrar }: { onCerrar: () => void }) {
  // En la app nativa la verificación de seguridad solo funciona en la página web (E37).
  if (esNativa()) return (
    <Hoja titulo="Eliminar mi cuenta" onCerrar={onCerrar}>
      <p className="m-0 text-sm text-muted">Para confirmar tu identidad, la cuenta se elimina en la página de FINCAL, en el navegador del teléfono. Ahí verás los mismos pasos.</p>
      <button type="button" onClick={() => void Browser.open({ url: `${ORIGEN_WEB}/ajustes?eliminar=1` })}
        className="press min-h-[52px] cursor-pointer rounded-control border-0 bg-expense font-semibold text-white">Continuar en el navegador</button>
    </Hoja>
  );
  return <EliminarCuentaWeb onCerrar={onCerrar} />;
}

function EliminarCuentaWeb({ onCerrar }: { onCerrar: () => void }) {
  const { session } = useSesion();
  const { cerrarSesion } = useDatos();
  const { fuente } = useFuente();
  const enLinea = useEnLinea();
  const navegar = useNavigate();
  const captcha = useCaptcha();
  const [params] = useSearchParams();
  const [texto, setTexto] = useState("");
  const [clave, setClave] = useState("");
  const [codigo, setCodigo] = useState("");
  const [factor, setFactor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const usuario = session?.user;
  const conGoogle = usuario?.app_metadata?.provider === "google" && !usuario.identities?.some((i) => i.provider === "email");
  // Al volver de Google con ?eliminar=1 la identidad quedó confirmada en esta sesión.
  const googleConfirmado = conGoogle && params.get("eliminar") === "1";

  useEffect(() => {
    void supabase.auth.mfa.listFactors().then(({ data }) => setFactor(data?.totp.find((f) => f.status === "verified")?.id ?? null));
  }, []);

  const listo = texto.trim().toUpperCase() === PALABRA && (conGoogle ? googleConfirmado : clave.length > 0 && captcha.token !== null) && (!factor || /^\d{6}$/.test(codigo));

  const eliminar = async () => {
    if (!usuario || !listo) return;
    setEnviando(true);
    setError(null);
    try {
      if (!conGoogle) {
        const { error: e } = await supabase.auth.signInWithPassword({ email: usuario.email ?? "", password: clave, options: { captchaToken: captcha.token ?? "" } });
        captcha.renovar();
        if (e) throw new Error("La contraseña no es correcta.");
      }
      if (factor) {
        const { error: e } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor, code: codigo });
        if (e) throw new Error("El código de doble factor no es correcto.");
      }
      const { error: e } = await supabase.functions.invoke("delete-account", { method: "POST" });
      if (e) {
        const cuerpo = await (e as { context?: Response }).context?.json().catch(() => null) as { error?: string } | null | undefined;
        throw new Error(cuerpo?.error ?? "No se pudo eliminar la cuenta. Revisa tu conexión e inténtalo de nuevo.");
      }
      await cerrarSesion(true);
      navegar("/login?cuenta=eliminada", { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : mensajeError(e));
      setEnviando(false);
    }
  };

  return (
    <Hoja titulo="Eliminar mi cuenta" onCerrar={onCerrar}>
      <div className="rounded-card border border-expense/35 bg-expense/8 px-3.5 py-3 text-[13px] leading-relaxed">
        <strong className="font-semibold">No se puede deshacer.</strong> Se borran tus cuentas, movimientos, fijos, tarjetas y préstamos, en la nube y en este dispositivo. Tus otros dispositivos se cierran solos.
      </div>
      <button type="button" disabled={!fuente} onClick={() => { if (fuente) { const z = zipDeDatos(fuente); descargar(z.nombre, z.datos, "application/zip"); } }}
        className="press flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-control border border-border bg-transparent text-sm font-medium text-text">
        <Icon name="descargar" size={16} className="text-muted" />Descargar mis datos antes (.zip)
      </button>
      <label className="flex flex-col gap-1.5 text-[13px] text-muted">Escribe {PALABRA} para confirmar
        <input value={texto} onChange={(e) => setTexto(e.target.value)} autoCapitalize="characters" autoComplete="off" spellCheck={false} className={campo} />
      </label>
      {conGoogle ? (
        googleConfirmado
          ? <p className="m-0 flex items-center gap-2 text-[13px]"><Icon name="check" size={16} className="text-income" />Identidad confirmada con Google.</p>
          : <button type="button" onClick={() => void supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: volverA("/ajustes?eliminar=1") } })}
              className="press min-h-11 cursor-pointer rounded-control border border-border bg-transparent text-sm font-medium text-text">Confirmar con Google</button>
      ) : (
        <>
          <label className="flex flex-col gap-1.5 text-[13px] text-muted">Tu contraseña
            <input type="password" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="current-password" className={campo} />
          </label>
          {captcha.widget}
        </>
      )}
      {factor && (
        <label className="flex flex-col gap-1.5 text-[13px] text-muted">Código de tu app de doble factor
          <input value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" className={`${campo} num tracking-widest`} />
        </label>
      )}
      {!enLinea && <p className="m-0 text-[13px] text-warning">Necesitas conexión para eliminar tu cuenta.</p>}
      {error && <p role="alert" className="m-0 text-[13px] text-expense">{error}</p>}
      <button type="button" disabled={!listo || !enLinea || enviando} onClick={() => void eliminar()}
        className="press min-h-[52px] cursor-pointer rounded-control border-0 bg-expense font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
        {enviando ? "Eliminando…" : "Eliminar mi cuenta para siempre"}
      </button>
    </Hoja>
  );
}
