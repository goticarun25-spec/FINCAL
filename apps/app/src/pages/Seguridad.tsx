import { useEffect, useState, type FormEvent } from "react";
import { PendingChangesError } from "@fincal/data";
import { Aviso, Boton, BotonSecundario } from "../components/Formulario.tsx";
import { Icon } from "../components/Icon.tsx";
import { useSesion } from "../lib/auth.tsx";
import { useDatos } from "../lib/datos.tsx";
import { mensajeError, supabase } from "../lib/supabase.ts";

/** Doble factor con una app de autenticación (TOTP). */
export function DobleFactor() {
  const { refrescarNivel } = useSesion();
  const [activo, setActivo] = useState<boolean | null>(null);
  const [alta, setAlta] = useState<{ id: string; qr: string; secreto: string } | null>(null);
  const [codigo, setCodigo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [trabajando, setTrabajando] = useState(false);

  const revisar = async () => {
    const { data } = await supabase.auth.mfa.listFactors();
    setActivo(Boolean(data?.totp.some((f) => f.status === "verified")));
  };
  useEffect(() => {
    void revisar();
  }, []);

  const empezar = async () => {
    setError(null);
    setTrabajando(true);
    // Un intento anterior sin terminar impide crear otro: se borra primero.
    const { data: lista } = await supabase.auth.mfa.listFactors();
    for (const f of lista?.all ?? []) if (f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
    const { data, error: err } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "FINCAL" });
    setTrabajando(false);
    if (err || !data) return setError(mensajeError(err));
    setAlta({ id: data.id, qr: data.totp.qr_code, secreto: data.totp.secret });
  };

  const confirmar = async (e: FormEvent) => {
    e.preventDefault();
    if (!alta) return;
    setTrabajando(true);
    const { error: err } = await supabase.auth.mfa.challengeAndVerify({ factorId: alta.id, code: codigo });
    setTrabajando(false);
    if (err) return setError(mensajeError(err));
    setAlta(null);
    setCodigo("");
    await refrescarNivel();
    await revisar();
  };

  return (
    <section className="flex flex-col gap-3 rounded-card border border-border bg-card p-5">
      <div className="flex items-center gap-3">
        <Icon name="escudo" className="text-info" />
        <div className="flex-1">
          <h3 className="m-0 text-base font-semibold">Verificación en dos pasos</h3>
          <p className="m-0 text-sm text-muted">Además de tu contraseña, te pedirá un código de una app como Google Authenticator.</p>
        </div>
        {activo && <span className="rounded-full bg-income/15 px-2.5 py-0.5 text-xs font-medium text-income">Activada</span>}
      </div>
      {activo === false && !alta && <BotonSecundario onClick={empezar} disabled={trabajando}>Activar</BotonSecundario>}
      {alta && (
        <form onSubmit={confirmar} className="flex flex-col gap-3">
          <ol className="m-0 flex flex-col gap-1 pl-5 text-sm text-soft">
            <li>Abre tu app de autenticación y escanea este código.</li>
            <li>Escribe el código de 6 dígitos que te muestra.</li>
          </ol>
          <img src={alta.qr} alt="Código QR para tu app de autenticación" className="size-44 self-center rounded-control bg-white p-2" />
          <p className="m-0 text-center text-xs text-muted">¿No puedes escanear? Escribe esta clave: <code className="break-all">{alta.secreto}</code></p>
          <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={codigo}
            onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))} aria-label="Código de 6 dígitos"
            className="num min-h-12 rounded-[10px] border border-border bg-surface text-center text-xl font-semibold tracking-[0.4em] text-text outline-none focus:border-income" />
          <Boton type="submit" cargando={trabajando} disabled={codigo.length !== 6}>Confirmar y activar</Boton>
        </form>
      )}
      {error && <Aviso>{error}</Aviso>}
    </section>
  );
}

export function SesionAjustes() {
  const { session } = useSesion();
  const { cerrarSesion, sincronizar, pendientes } = useDatos();
  const [pregunta, setPregunta] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const salir = async (descartar: boolean) => {
    setError(null);
    try {
      await cerrarSesion(descartar);
    } catch (e) {
      if (e instanceof PendingChangesError) setPregunta(pendientes);
      else setError(mensajeError(e));
    }
  };

  return (
    <section className="flex flex-col gap-3 rounded-card border border-border bg-card p-5">
      <div className="flex items-center gap-3">
        <Icon name="correo" className="text-muted" />
        <div className="min-w-0 flex-1">
          <h3 className="m-0 text-base font-semibold">Tu cuenta</h3>
          <p className="m-0 truncate text-sm text-muted">{session?.user.email}</p>
        </div>
      </div>
      {pregunta !== null ? (
        <div role="alertdialog" aria-label="Cambios sin sincronizar" className="flex flex-col gap-2.5 rounded-[10px] border border-warning/40 bg-warning/10 p-3.5 text-sm">
          <strong className="font-semibold">Hay {pregunta} {pregunta === 1 ? "cambio" : "cambios"} sin sincronizar</strong>
          <span className="text-muted">Si cierras sesión ahora, se perderán.</span>
          <div className="grid grid-cols-2 gap-2">
            <Boton type="button" onClick={async () => { await sincronizar(); setPregunta(null); await salir(false); }}>Sincronizar primero</Boton>
            <BotonSecundario onClick={() => void salir(true)}>Descartar</BotonSecundario>
          </div>
        </div>
      ) : (
        <BotonSecundario onClick={() => void salir(false)}><Icon name="salir" size={18} />Cerrar sesión</BotonSecundario>
      )}
      {error && <Aviso>{error}</Aviso>}
    </section>
  );
}
