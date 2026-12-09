import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { checkPassword } from "@fincal/data";
import { Turnstile } from "../components/Turnstile.tsx";
import { Aviso, Boton, BotonSecundario, Campo, LogoCuenta, PantallaCuenta, Separador } from "../components/Formulario.tsx";
import { Icon } from "../components/Icon.tsx";
import { useSesion } from "../lib/auth.tsx";
import { VERSION_TERMINOS } from "../lib/config.ts";
import { mensajeError, supabase, volverA } from "../lib/supabase.ts";
import { esNativa } from "../lib/nativo.ts";
import { abrirInicioEnNavegador, useEstadoSesionNativa } from "../lib/sesionNativa.ts";

export function useCaptcha() {
  const [token, setToken] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  const onToken = useCallback((t: string | null) => setToken(t), []);
  const widget = <Turnstile key={intento} onToken={onToken} />;
  // Cada código sirve una vez: después de cada envío se pide uno nuevo.
  const renovar = () => {
    setToken(null);
    setIntento((n) => n + 1);
  };
  return { token, widget, renovar };
}

function BotonGoogle({ texto }: { texto: string }) {
  const [error, setError] = useState<string | null>(null);
  const entrar = async () => {
    const { error: e } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: volverA("/") } });
    if (e) setError(mensajeError(e));
  };
  return (
    <>
      {/* Botón según las pautas de marca de Google: logotipo «G» oficial, fondo y borde de su paleta. */}
      <button type="button" onClick={entrar}
        className="press flex min-h-12 cursor-pointer items-center justify-center gap-2.5 rounded-[10px] border border-google-borde bg-google px-4 text-sm font-medium text-google-texto">
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 48 48">
          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
        </svg>
        {texto}
      </button>
      {error && <Aviso>{error}</Aviso>}
    </>
  );
}

/** Si ya hay sesión, las pantallas de cuenta llevan a la app. */
function useSiYaEntro(): boolean {
  const { session, faltaSegundoFactor, recuperando } = useSesion();
  return Boolean(session) && !faltaSegundoFactor && !recuperando;
}

/**
 * E37: en la app de Android o iOS, entrar o crear la cuenta se hace en la página de FINCAL abierta
 * en el navegador del teléfono (ahí funcionan la verificación de seguridad y Google) y se vuelve sola.
 */
function EntrarNativa() {
  const { esperando, error } = useEstadoSesionNativa();
  return (
    <PantallaCuenta>
      <LogoCuenta />
      <div>
        <h1 className="m-0 text-2xl font-semibold">Bienvenido a FINCAL</h1>
        <p className="m-0 mt-1 text-sm text-muted">Inicia sesión o crea tu cuenta en el navegador de tu teléfono. Al terminar vuelves aquí solo.</p>
      </div>
      {error && <Aviso>{error}</Aviso>}
      <Boton type="button" onClick={() => void abrirInicioEnNavegador()}>{esperando ? "Abriendo el navegador…" : "Continuar en el navegador"}</Boton>
      <p className="m-0 text-xs text-muted">Así tus datos de acceso solo se escriben en la página segura de FINCAL, con su verificación de seguridad.</p>
    </PantallaCuenta>
  );
}

export function Entrar() {
  if (esNativa()) return <EntrarNativa />;
  return <EntrarWeb />;
}

function EntrarWeb() {
  const navegar = useNavigate();
  const [params] = useSearchParams();
  const { refrescarNivel } = useSesion();
  const captcha = useCaptcha();
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const [ver, setVer] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  if (useSiYaEntro()) return <Navigate to="/" replace />;

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (!captcha.token) return setError("Espera a que termine la verificación de seguridad.");
    setEnviando(true);
    setError(null);
    const { error: err } = await supabase.auth.signInWithPassword({ email: correo.trim(), password: clave, options: { captchaToken: captcha.token } });
    setEnviando(false);
    captcha.renovar();
    if (err) return setError(mensajeError(err));
    await refrescarNivel();
    navegar("/", { replace: true });
  };

  return (
    <PantallaCuenta>
      <LogoCuenta />
      <div>
        <h1 className="m-0 text-2xl font-semibold">Iniciar sesión</h1>
        <p className="m-0 mt-1 text-sm text-muted">¿Aún no tienes cuenta? <Link to="/registro" className="text-info underline underline-offset-2">Crear cuenta</Link></p>
      </div>
      {params.get("cuenta") === "eliminada" && <Aviso tipo="info">Tu cuenta y todos tus datos fueron eliminados. Gracias por haber usado FINCAL.</Aviso>}
      <BotonGoogle texto="Continuar con Google" />
      <Separador texto="o con tu correo" />
      <form onSubmit={enviar} className="flex flex-col gap-3.5">
        <Campo etiqueta="Correo" type="email" autoComplete="email" required value={correo} onChange={(e) => setCorreo(e.target.value)} />
        <div className="relative">
          <Campo etiqueta="Contraseña" type={ver ? "text" : "password"} autoComplete="current-password" required value={clave}
            onChange={(e) => setClave(e.target.value)} extra={<Link to="/recuperar" className="text-info">¿La olvidaste?</Link>} />
          <button type="button" onClick={() => setVer(!ver)} aria-label={ver ? "Ocultar contraseña" : "Mostrar contraseña"}
            className="absolute right-1 bottom-0.5 flex size-11 cursor-pointer items-center justify-center rounded-control border-0 bg-transparent text-muted">
            <Icon name={ver ? "ojoCerrado" : "ojo"} size={18} />
          </button>
        </div>
        {captcha.widget}
        {error && <Aviso>{error}</Aviso>}
        <Boton type="submit" cargando={enviando}>Entrar</Boton>
      </form>
    </PantallaCuenta>
  );
}

function Requisito({ ok, texto }: { ok: boolean; texto: string }) {
  return (
    <li className={`flex items-center gap-2 ${ok ? "text-soft" : "text-muted"}`}>
      {ok ? <Icon name="check" size={14} strokeWidth={2.6} className="text-income" aria-label="Cumple" role="img" />
        : <span aria-label="Falta" role="img" className="size-3.5 rounded-full border-[1.5px] border-muted" />}
      {texto}
    </li>
  );
}

export function Registro() {
  if (esNativa()) return <EntrarNativa />;
  return <RegistroWeb />;
}

function RegistroWeb() {
  const navegar = useNavigate();
  const captcha = useCaptcha();
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const [acepta, setAcepta] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [filtrada, setFiltrada] = useState<null | boolean>(null);
  if (useSiYaEntro()) return <Navigate to="/" replace />;

  const largo = [...clave].length >= 10;
  const mezcla = /[a-záéíóúñ]/.test(clave) && /[A-ZÁÉÍÓÚÑ]/.test(clave) && /\d/.test(clave);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!largo || !mezcla) return setError("La contraseña todavía no cumple los requisitos.");
    if (!acepta) return setError("Para crear tu cuenta debes aceptar los términos de uso y la política de privacidad.");
    if (!captcha.token) return setError("Espera a que termine la verificación de seguridad.");
    setEnviando(true);
    // E4: se revisa que la contraseña no esté en filtraciones conocidas (sin enviarla).
    const revision = await checkPassword(clave, (url, init) => fetch(url, init));
    if (!revision.ok) {
      setEnviando(false);
      setFiltrada(true);
      return setError("Esta contraseña apareció en filtraciones de otros sitios. Elige una distinta que no uses en ningún otro lugar.");
    }
    setFiltrada(false);
    const { error: err } = await supabase.auth.signUp({
      email: correo.trim(),
      password: clave,
      options: {
        captchaToken: captcha.token,
        emailRedirectTo: volverA("/"),
        data: { terms_version: VERSION_TERMINOS, terms_accepted_at: new Date().toISOString() },
      },
    });
    setEnviando(false);
    captcha.renovar();
    if (err) return setError(mensajeError(err));
    navegar(`/verificar?correo=${encodeURIComponent(correo.trim())}`);
  };

  return (
    <PantallaCuenta>
      <div className="flex items-center gap-1">
        <Link to="/login" aria-label="Volver" className="-ml-3 flex size-11 items-center justify-center text-text">‹</Link>
        <h1 className="m-0 text-2xl font-semibold">Crear cuenta</h1>
      </div>
      <BotonGoogle texto="Registrarme con Google" />
      <Separador texto="o con tu correo" />
      <form onSubmit={enviar} className="flex flex-col gap-3.5">
        <Campo etiqueta="Correo" type="email" autoComplete="email" required value={correo} onChange={(e) => setCorreo(e.target.value)} />
        <Campo etiqueta="Contraseña" type="password" autoComplete="new-password" required value={clave}
          onChange={(e) => { setClave(e.target.value); setFiltrada(null); }} />
        <ul aria-label="Requisitos de la contraseña" className="-mt-1 m-0 flex list-none flex-col gap-1 p-0 text-xs">
          <Requisito ok={largo} texto="Al menos 10 caracteres" />
          <Requisito ok={mezcla} texto="Mayúsculas, minúsculas y números" />
          <Requisito ok={filtrada === false} texto="No aparece en filtraciones conocidas (se revisa al crear la cuenta)" />
        </ul>
        <label className="flex cursor-pointer items-start gap-2.5 text-sm text-soft">
          <input type="checkbox" checked={acepta} onChange={(e) => setAcepta(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-primary" />
          <span>Acepto los <Link to="/terminos" className="text-info underline underline-offset-2">términos de uso</Link> y la <Link to="/privacidad" className="text-info underline underline-offset-2">política de privacidad</Link>.</span>
        </label>
        {captcha.widget}
        {error && <Aviso>{error}</Aviso>}
        <Boton type="submit" cargando={enviando}>Crear cuenta</Boton>
      </form>
      <p className="m-0 text-center text-xs text-muted">FINCAL nunca te pedirá números de tarjeta ni claves bancarias.</p>
    </PantallaCuenta>
  );
}

export function Verificar() {
  const [params] = useSearchParams();
  const correo = params.get("correo") ?? "";
  const captcha = useCaptcha();
  const [espera, setEspera] = useState(60);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  useEffect(() => {
    if (espera <= 0) return;
    const t = window.setTimeout(() => setEspera(espera - 1), 1000);
    return () => window.clearTimeout(t);
  }, [espera]);
  const reenviar = async () => {
    if (!captcha.token) return;
    const { error } = await supabase.auth.resend({ type: "signup", email: correo, options: { captchaToken: captcha.token, emailRedirectTo: volverA("/") } });
    captcha.renovar();
    setEspera(60);
    setAviso(error ? { tipo: "error", texto: mensajeError(error) } : { tipo: "ok", texto: "Te enviamos el correo otra vez." });
  };
  return (
    <PantallaCuenta>
      <span aria-hidden="true" className="flex size-[72px] items-center justify-center self-center rounded-[20px] border border-income/25 bg-income/10 text-income">
        <Icon name="correo" size={34} />
      </span>
      <h1 className="m-0 text-center text-2xl font-semibold">Revisa tu correo</h1>
      <p className="m-0 text-center text-soft">Te enviamos un enlace a<br /><strong className="font-semibold text-text">{correo || "tu correo"}</strong></p>
      <p className="m-0 text-center text-sm text-muted">Ábrelo desde este mismo navegador para activar tu cuenta. Si no lo ves, revisa la carpeta de spam o promociones.</p>
      {espera <= 0 && captcha.widget}
      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
      <BotonSecundario onClick={reenviar} disabled={espera > 0 || !captcha.token || !correo}>
        {espera > 0 ? `Reenviar correo en 0:${String(espera).padStart(2, "0")}` : "Reenviar correo"}
      </BotonSecundario>
      <Link to="/registro" className="self-center text-sm text-info">Usar otro correo</Link>
    </PantallaCuenta>
  );
}

export function Recuperar() {
  const captcha = useCaptcha();
  const [correo, setCorreo] = useState("");
  const [listo, setListo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (!captcha.token) return setError("Espera a que termine la verificación de seguridad.");
    setEnviando(true);
    const { error: err } = await supabase.auth.resetPasswordForEmail(correo.trim(), { redirectTo: volverA("/nueva-contrasena"), captchaToken: captcha.token });
    setEnviando(false);
    captcha.renovar();
    if (err) return setError(mensajeError(err));
    setListo(true);
  };
  return (
    <PantallaCuenta>
      <h1 className="m-0 text-2xl font-semibold">Recuperar contraseña</h1>
      {listo ? (
        <Aviso tipo="ok">Si hay una cuenta con ese correo, te llegará un enlace para elegir una contraseña nueva. Ábrelo desde este navegador.</Aviso>
      ) : (
        <form onSubmit={enviar} className="flex flex-col gap-3.5">
          <p className="m-0 text-sm text-muted">Escribe el correo de tu cuenta y te enviaremos un enlace.</p>
          <Campo etiqueta="Correo" type="email" autoComplete="email" required value={correo} onChange={(e) => setCorreo(e.target.value)} />
          {captcha.widget}
          {error && <Aviso>{error}</Aviso>}
          <Boton type="submit" cargando={enviando}>Enviar enlace</Boton>
        </form>
      )}
      <Link to="/login" className="self-center text-sm text-info">Volver a iniciar sesión</Link>
    </PantallaCuenta>
  );
}

export function NuevaContrasena() {
  const navegar = useNavigate();
  const { session, terminarRecuperacion } = useSesion();
  const [clave, setClave] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if ([...clave].length < 10 || !(/[a-z]/.test(clave) && /[A-Z]/.test(clave) && /\d/.test(clave))) {
      return setError("Usa al menos 10 caracteres con mayúsculas, minúsculas y números.");
    }
    setEnviando(true);
    const revision = await checkPassword(clave, (url, init) => fetch(url, init));
    if (!revision.ok) {
      setEnviando(false);
      return setError("Esta contraseña apareció en filtraciones de otros sitios. Elige una distinta.");
    }
    const { error: err } = await supabase.auth.updateUser({ password: clave });
    setEnviando(false);
    if (err) return setError(mensajeError(err));
    terminarRecuperacion();
    navegar("/", { replace: true });
  };
  if (!session) {
    return (
      <PantallaCuenta>
        <h1 className="m-0 text-2xl font-semibold">Enlace no válido</h1>
        <Aviso>El enlace venció o se abrió en otro navegador. Pide uno nuevo.</Aviso>
        <Link to="/recuperar" className="text-sm text-info">Pedir otro enlace</Link>
      </PantallaCuenta>
    );
  }
  return (
    <PantallaCuenta>
      <h1 className="m-0 text-2xl font-semibold">Elige una contraseña nueva</h1>
      <form onSubmit={enviar} className="flex flex-col gap-3.5">
        <Campo etiqueta="Contraseña nueva" type="password" autoComplete="new-password" required value={clave} onChange={(e) => setClave(e.target.value)} />
        <p className="-mt-1 m-0 text-xs text-muted">Al menos 10 caracteres, con mayúsculas, minúsculas y números.</p>
        {error && <Aviso>{error}</Aviso>}
        <Boton type="submit" cargando={enviando}>Guardar contraseña</Boton>
      </form>
    </PantallaCuenta>
  );
}

export function SegundoFactor() {
  const navegar = useNavigate();
  const { session, faltaSegundoFactor, refrescarNivel } = useSesion();
  const [codigo, setCodigo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  if (!session) return <Navigate to="/login" replace />;
  if (!faltaSegundoFactor) return <Navigate to="/" replace />;
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    const { data } = await supabase.auth.mfa.listFactors();
    const factor = data?.totp.find((f) => f.status === "verified");
    if (!factor) {
      setEnviando(false);
      return setError("No encontramos tu app de autenticación. Escríbenos para recuperar el acceso.");
    }
    const { error: err } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: codigo });
    setEnviando(false);
    if (err) return setError(mensajeError(err));
    await refrescarNivel();
    navegar("/", { replace: true });
  };
  return (
    <PantallaCuenta>
      <h1 className="m-0 text-center text-2xl font-semibold">Verificación en dos pasos</h1>
      <p className="m-0 text-center text-sm text-muted">Escribe el código de 6 dígitos de tu app de autenticación.</p>
      <form onSubmit={enviar} className="flex flex-col gap-3.5">
        <input inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required value={codigo}
          onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))} aria-label="Código de 6 dígitos"
          className="num min-h-14 rounded-[10px] border border-border bg-card text-center text-2xl font-semibold tracking-[0.5em] text-text outline-none focus:border-income" />
        {error && <Aviso>{error}</Aviso>}
        <Boton type="submit" cargando={enviando} disabled={codigo.length !== 6}>Verificar</Boton>
      </form>
      <button type="button" onClick={() => void supabase.auth.signOut()} className="cursor-pointer self-center border-0 bg-transparent text-sm text-info">Usar otra cuenta</button>
    </PantallaCuenta>
  );
}

export function Legal({ tipo }: { tipo: "terminos" | "privacidad" }) {
  return (
    <PantallaCuenta>
      <h1 className="m-0 text-2xl font-semibold">{tipo === "terminos" ? "Términos de uso" : "Política de privacidad"}</h1>
      <Aviso tipo="info">Borrador para la etapa de prueba familiar. Antes de abrir FINCAL al público, un abogado revisará este texto (Ley N.º 29733 y su reglamento).</Aviso>
      {tipo === "terminos" ? (
        <ul className="m-0 flex flex-col gap-2 pl-5 text-sm text-soft">
          <li>FINCAL te ayuda a planificar tu dinero con los datos que tú registras. No es un banco ni da asesoría financiera.</li>
          <li>Las cifras son proyecciones según tus datos: revísalas antes de tomar decisiones.</li>
          <li>Eres responsable de la información que ingresas y de proteger el acceso a tu cuenta.</li>
          <li>Puedes exportar tus datos o eliminar tu cuenta cuando quieras desde Ajustes.</li>
        </ul>
      ) : (
        <ul className="m-0 flex flex-col gap-2 pl-5 text-sm text-soft">
          <li>Guardamos solo lo necesario para que FINCAL funcione: tu correo y los datos financieros que registras.</li>
          <li>Nunca pedimos números de tarjeta, códigos de seguridad ni claves bancarias.</li>
          <li>Tus datos se guardan en servidores de Supabase en São Paulo (Brasil) y en tus dispositivos. Cada persona solo puede ver sus propios datos.</li>
          <li>No vendemos ni compartimos tus datos con terceros para publicidad.</li>
          <li>Puedes descargar todos tus datos o eliminar tu cuenta y todo su contenido desde Ajustes.</li>
        </ul>
      )}
      <Link to="/registro" className="text-sm text-info">Volver</Link>
    </PantallaCuenta>
  );
}
