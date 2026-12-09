import { Cabecera } from "../components/Cabecera.tsx";
import { Icon } from "../components/Icon.tsx";
import { Pagina } from "../components/Pagina.tsx";
import { useTema, type Tema } from "../lib/theme.ts";
import { DobleFactor, SesionAjustes } from "./Seguridad.tsx";
import { Link, useSearchParams } from "react-router";
import { useCalculo, useFuente } from "../lib/calculo.ts";
import { useDatos } from "../lib/datos.tsx";
import { useAviso } from "../lib/aviso.tsx";
import { useEffect, useState } from "react";
import { computeSnapshot, type ReserveConfig } from "@fincal/engine";
import { leerImporte } from "@fincal/data";
import { Aviso, Segmentado } from "../components/Formulario.tsx";
import { dinero } from "../lib/formato.ts";
import { descargar } from "../lib/csv.ts";
import { zipDeDatos } from "../lib/exportar.ts";
import { EliminarCuenta } from "../components/EliminarCuenta.tsx";
import { Notificaciones } from "../components/Notificaciones.tsx";
import { esNativa } from "../lib/nativo.ts";
import { ReportarProblema } from "../components/ReportarProblema.tsx";
import { biometriaDisponible, bloqueoActivo, guardarBloqueo, verificar } from "../lib/bloqueo.ts";

const OPCIONES: { valor: Tema; nombre: string; ayuda: string; vista: [string, string] }[] = [
  { valor: "automatico", nombre: "Automático", ayuda: "Sigue el ajuste de tu celular o computadora: claro de día y oscuro de noche, si así lo tienes configurado.", vista: ["#e8edea", "#0b0f0e"] },
  { valor: "claro", nombre: "Claro", ayuda: "Siempre claro, sin importar el ajuste del dispositivo.", vista: ["#e8edea", "#e8edea"] },
  { valor: "oscuro", nombre: "Oscuro", ayuda: "Siempre oscuro, sin importar el ajuste del dispositivo.", vista: ["#0b0f0e", "#0b0f0e"] },
];

/** Activar o desactivar el módulo de tarjetas (D8): solo cambia la interfaz; nada se borra. */
function ModuloTarjetas() {
  const calculo = useCalculo();
  const { fuente, userId } = useFuente();
  const { cambio } = useDatos();
  const avisar = useAviso();
  const activo = calculo?.input.cardsEnabled ?? false;
  const cambiar = async () => {
    if (!fuente || !userId) return;
    await fuente.upsert("settings", userId, { cards_enabled: !activo });
    cambio();
    avisar({ texto: activo ? "Tarjetas ocultas" : "Tarjetas activadas", detalle: activo ? "Tus tarjetas y deudas siguen contando." : "",
      deshacer: async () => { await fuente.upsert("settings", userId, { cards_enabled: activo }); cambio(); } });
  };
  return (
    <div className="rise flex max-w-xl flex-col gap-3">
      <h2 className="m-0 text-base font-semibold">Módulos</h2>
      <button type="button" role="switch" aria-checked={activo} onClick={() => void cambiar()}
        className="press flex min-h-14 cursor-pointer items-center justify-between gap-3 rounded-card border border-border bg-card px-4 py-3 text-left text-text">
        <span className="flex flex-col"><span className="text-sm font-medium">Tarjetas de crédito</span>
          <span className="text-xs text-muted">{activo ? "Visible en el menú y en el formulario de gastos." : "Oculto. Si tienes deudas de tarjeta, siguen apartadas en lo que puedes gastar."}</span></span>
        <span aria-hidden="true" className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 ${activo ? "bg-primary" : "bg-border-strong"}`}><span className={`size-5 rounded-full bg-white transition-transform ${activo ? "translate-x-5" : ""}`} /></span>
      </button>
    </div>
  );
}

/** Reserva de seguridad (Q, R5) editable después de la bienvenida (paso 7.6). */
function Reserva() {
  const calculo = useCalculo();
  const { fuente, userId } = useFuente();
  const { cambio } = useDatos();
  const avisar = useAviso();
  const fila = userId ? fuente?.get("settings", userId) : undefined;
  const n = (v: unknown) => (typeof v === "number" ? v : 0);
  const [modo, setModo] = useState<"fixed" | "percent">(fila?.reserve_mode === "percent" ? "percent" : "fixed");
  const [monto, setMonto] = useState(fila ? (n(fila.reserve_fixed_minor) / 100).toFixed(2) : "");
  const [pct, setPct] = useState(fila ? String(n(fila.reserve_percent_bp) / 100) : "10");
  const [piso, setPiso] = useState(fila ? (n(fila.reserve_floor_minor) / 100).toFixed(2) : "0");
  const [error, setError] = useState<string | null>(null);
  if (!calculo) return null;
  const moneda = calculo.input.options.baseCurrency;
  const cero = (s: string) => /^\s*0*([.,]0*)?\s*$/.test(s);
  const fijo = cero(monto) ? 0n : leerImporte(monto);
  const minimo = cero(piso) ? 0n : leerImporte(piso);
  const p = Number(pct.replace(",", "."));
  const valido = modo === "fixed" ? fijo !== null : p >= 0 && p <= 100 && minimo !== null;
  const nueva: ReserveConfig | null = !valido ? null : modo === "fixed" ? { mode: "fixed", amount: fijo! } : { mode: "percent", basisPoints: BigInt(Math.round(p * 100)), floor: minimo! };
  const ahora = calculo.snapshot.byCurrency[moneda]?.available;
  const luego = nueva ? computeSnapshot(calculo.input.data, calculo.hoy, { ...calculo.input.options, reserve: nueva }).byCurrency[moneda] : null;
  const guardar = async () => {
    if (!fuente || !userId || !nueva) return setError(modo === "fixed" ? "Escribe un monto válido, por ejemplo 1000 o 0." : "El porcentaje va de 0 a 100 y el mínimo debe ser un monto válido.");
    const previo = { reserve_mode: fila?.reserve_mode ?? "fixed", reserve_fixed_minor: n(fila?.reserve_fixed_minor), reserve_percent_bp: n(fila?.reserve_percent_bp), reserve_floor_minor: n(fila?.reserve_floor_minor) };
    await fuente.upsert("settings", userId, nueva.mode === "fixed"
      ? { reserve_mode: "fixed", reserve_fixed_minor: Number(nueva.amount), reserve_percent_bp: 0, reserve_floor_minor: 0 }
      : { reserve_mode: "percent", reserve_fixed_minor: 0, reserve_percent_bp: Number(nueva.basisPoints), reserve_floor_minor: Number(nueva.floor) });
    cambio();
    setError(null);
    avisar({ texto: "Reserva guardada", detalle: luego ? `Puedes gastar hoy: ${dinero(luego.available.available, moneda)}` : "",
      deshacer: async () => { await fuente.upsert("settings", userId, previo); cambio(); } });
  };
  const clase = "num min-h-11 rounded-control border border-border bg-card px-3 text-base text-text outline-none focus:border-income";
  return (
    <section aria-labelledby="reserva" className="rise flex max-w-xl flex-col gap-3">
      <h2 id="reserva" className="m-0 text-base font-semibold">Reserva de seguridad</h2>
      <p className="m-0 text-sm text-muted">Un colchón que FINCAL nunca cuenta como disponible, para imprevistos.</p>
      <Segmentado etiqueta="Tipo de reserva" valor={modo} onChange={setModo} opciones={[{ valor: "fixed", texto: "Monto fijo" }, { valor: "percent", texto: "Porcentaje" }] as const} />
      {modo === "fixed" ? (
        <label className="flex flex-col gap-1 text-xs text-muted">Monto<input value={monto} inputMode="decimal" onChange={(e) => setMonto(e.target.value)} placeholder="0.00" className={clase} /></label>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-xs text-muted">Porcentaje de tus ingresos del mes<input value={pct} inputMode="decimal" onChange={(e) => setPct(e.target.value)} className={clase} /></label>
          <label className="flex flex-col gap-1 text-xs text-muted">Mínimo<input value={piso} inputMode="decimal" onChange={(e) => setPiso(e.target.value)} placeholder="0.00" className={clase} /></label>
        </div>
      )}
      {modo === "percent" && <p className="m-0 text-xs text-muted">Se calcula sobre los ingresos ordinarios del mes; la gratificación y la CTS no cuentan.</p>}
      {ahora && luego && (
        <div className="num flex items-center justify-between gap-3 rounded-card border border-income/25 bg-income/8 px-3.5 py-3 text-sm">
          <span className="text-muted">Reserva {dinero(luego.reserve.amount, moneda)} · puedes gastar hoy</span>
          <span>{luego.available.available !== ahora.available ? <><s className="text-muted">{dinero(ahora.available, moneda)}</s> → </> : null}<strong className={luego.available.available < ahora.available ? "text-warning" : "text-income"}>{dinero(luego.available.available, moneda, { centimos: true })}</strong></span>
        </div>
      )}
      {error && <Aviso>{error}</Aviso>}
      <button type="button" onClick={() => void guardar()} disabled={!nueva}
        className="press min-h-11 cursor-pointer self-start rounded-control border-0 bg-primary px-5 text-sm font-semibold text-on-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60">Guardar reserva</button>
    </section>
  );
}

export function Ajustes() {
  const [tema, elegir] = useTema();
  const tarjetas = useCalculo()?.input.cardsEnabled ?? false;
  const actual = OPCIONES.find((o) => o.valor === tema) ?? OPCIONES[0]!;
  return (
    <Pagina>
      <Cabecera titulo="Ajustes" />
      <nav aria-label="Más secciones" className="rise grid max-w-xl grid-cols-2 gap-2.5 md:hidden">
        <Link to="/cuentas" className="press flex min-h-14 items-center gap-3 rounded-card border border-border bg-card px-4 text-sm font-medium text-text">
          <Icon name="cuentas" className="text-muted" />Cuentas
        </Link>
        {tarjetas && <Link to="/tarjetas" className="press flex min-h-14 items-center gap-3 rounded-card border border-border bg-card px-4 text-sm font-medium text-text">
          <Icon name="tarjetas" className="text-muted" />Tarjetas
        </Link>}
        <Link to="/prestamos" className="press flex min-h-14 items-center gap-3 rounded-card border border-border bg-card px-4 text-sm font-medium text-text">
          <Icon name="billetera" className="text-muted" />Préstamos
        </Link>
      </nav>
      <fieldset className="rise m-0 flex max-w-xl flex-col gap-3 border-0 p-0">
        <legend className="mb-3 p-0 text-base font-semibold">Apariencia</legend>
        <div role="radiogroup" aria-label="Tema" className="grid grid-cols-3 gap-2.5">
          {OPCIONES.map((o) => {
            const activo = o.valor === tema;
            return (
              <button key={o.valor} type="button" role="radio" aria-checked={activo} onClick={() => elegir(o.valor)}
                className={`press flex cursor-pointer flex-col gap-2.5 rounded-card bg-card p-2 pb-2.5 text-left text-text ${activo ? "border-2 border-income" : "m-px border border-border hover:border-border-strong"}`}>
                <span aria-hidden="true" className="h-16 rounded-control border border-border"
                  style={{ background: `linear-gradient(90deg, ${o.vista[0]} 50%, ${o.vista[1]} 50%)` }} />
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  <span className={`size-3.5 rounded-full ${activo ? "border-4 border-income" : "border-[1.5px] border-muted"}`} />
                  {o.nombre}
                </span>
              </button>
            );
          })}
        </div>
        <p aria-live="polite" className="m-0 text-sm text-muted">{actual.ayuda}</p>
        <div className="flex items-start gap-3 rounded-card border border-border bg-card px-4 py-3.5 text-sm">
          <Icon name="sol" className="mt-0.5 shrink-0 text-warning" />
          <div><strong className="font-semibold">¿Estás afuera con mucho sol?</strong><div className="text-muted">El tema claro se lee mejor con reflejos en la pantalla.</div></div>
        </div>
      </fieldset>
      <Reserva />
      <ModuloTarjetas />
      <div className="rise flex max-w-xl flex-col gap-3">
        <h2 className="m-0 text-base font-semibold">Seguridad y cuenta</h2>
        <DobleFactor />
        <SesionAjustes />
      </div>
      <Notificaciones />
      {esNativa() && <SeguridadTelefono />}
      <Privacidad />
      <Ayuda />
    </Pagina>
  );
}

/** Ajustes → Privacidad: «Descargar mis datos» en un ZIP armado en el dispositivo (E25). */
function Privacidad() {
  const { ultimaSincronizacion, pendientes, sincronizar, sincronizando } = useDatos();
  const { fuente, demo } = useFuente();
  const [listo, setListo] = useState<string | null>(null);
  // Al volver de confirmar con Google (?eliminar=1) la hoja se abre sola.
  const [params] = useSearchParams();
  const [eliminar, setEliminar] = useState(() => params.get("eliminar") === "1");
  const minutos = ultimaSincronizacion ? Math.max(0, Math.round((Date.now() - ultimaSincronizacion) / 60_000)) : null;
  const estado = demo
    ? "Estás en la demostración: el archivo tendrá los datos de ejemplo."
    : minutos === null
      ? "Aún no se sincroniza: el archivo tendrá solo lo que hay en este dispositivo."
      : `Sincronizado ${minutos === 0 ? "hace un momento" : minutos === 1 ? "hace 1 minuto" : `hace ${minutos} minutos`}${pendientes > 0 ? `; ${pendientes} ${pendientes === 1 ? "cambio" : "cambios"} de este dispositivo aún por subir (igual van en el archivo)` : ""}.`;
  const reciente = demo || (minutos !== null && minutos < 60);
  return (
    <section aria-labelledby="privacidad" className="rise flex max-w-xl flex-col gap-3">
      <h2 id="privacidad" className="m-0 text-base font-semibold">Privacidad</h2>
      <div className="flex flex-col gap-2.5 rounded-card border border-border bg-card p-4">
        <h3 className="m-0 text-[15px] font-semibold">Descargar mis datos</h3>
        <p className="m-0 text-sm text-muted">Un archivo ZIP con todas tus cuentas, movimientos, fijos, tarjetas, préstamos y ajustes, en CSV y JSON. Se arma en este dispositivo: no pasa por ningún servidor.</p>
        <p className={`m-0 flex items-start gap-2 text-[13px] ${reciente ? "" : "text-warning"}`}>
          <Icon name={reciente ? "check" : "info"} className={`mt-0.5 shrink-0 ${reciente ? "text-income" : "text-warning"}`} />
          <span>{estado}{!reciente && !demo && " Sincroniza antes para incluir lo de tus otros dispositivos."}</span>
        </p>
        {!reciente && !demo && (
          <button type="button" disabled={sincronizando} onClick={() => void sincronizar()} className="press min-h-11 cursor-pointer rounded-control border border-border bg-transparent text-sm font-medium text-text disabled:opacity-60">{sincronizando ? "Sincronizando…" : "Sincronizar ahora"}</button>
        )}
        <button type="button" disabled={!fuente} onClick={() => {
          if (!fuente) return;
          const z = zipDeDatos(fuente);
          descargar(z.nombre, z.datos, "application/zip");
          setListo(`Listo: ${z.nombre} con ${z.filas} ${z.filas === 1 ? "registro" : "registros"} de ${z.tablas} ${z.tablas === 1 ? "tabla" : "tablas"}.`);
        }} className="press min-h-[52px] cursor-pointer rounded-control border-0 bg-primary font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-60">Descargar mis datos (.zip)</button>
        <p role="status" className="m-0 text-xs text-muted">{listo ?? ""}</p>
      </div>
      <Link to="/privacidad" className="flex min-h-11 items-center text-sm text-info underline underline-offset-2">Política de privacidad</Link>
      <div className="flex flex-col gap-2 rounded-card border border-border bg-card p-4">
        <h3 className="m-0 text-[15px] font-semibold">Eliminar mi cuenta</h3>
        <p className="m-0 text-sm text-muted">{demo ? "No disponible en la demostración." : "Borra tu cuenta y todos tus datos, en la nube y en este dispositivo."}</p>
        <button type="button" disabled={demo} onClick={() => setEliminar(true)}
          className="press flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-control border border-expense/50 bg-transparent text-sm font-medium text-expense disabled:cursor-not-allowed disabled:opacity-50">
          <Icon name="basura" size={16} />Eliminar mi cuenta
        </button>
      </div>
      {eliminar && <EliminarCuenta onCerrar={() => setEliminar(false)} />}
    </section>
  );
}

const PREGUNTAS: [string, string][] = [
  ["¿Mis datos están seguros?", "Cada persona solo puede ver sus propios datos. Viajan cifrados y se guardan cifrados en Supabase y en tu dispositivo. FINCAL nunca pide números de tarjeta ni claves bancarias."],
  ["¿Funciona sin internet?", "Sí. Lo que registras se guarda en tu dispositivo y se sincroniza cuando vuelve la conexión."],
  ["¿Puedo usarlo en varios dispositivos?", "Sí. Inicia sesión con la misma cuenta en el celular y en la computadora; los datos se sincronizan solos."],
  ["Uso una computadora compartida", "Cierra sesión al terminar (Ajustes → Seguridad y cuenta). Así tus datos se borran de esa computadora."],
  ["¿Cómo borro todo?", "En Ajustes → Privacidad → Eliminar mi cuenta. Se borran tu cuenta y todos tus datos."],
];

/** Ajustes → Ayuda: preguntas frecuentes y «Reportar un problema» (fase 10.6). */
function Ayuda() {
  const { demo } = useFuente();
  const [abierta, setAbierta] = useState(false);
  const [numero, setNumero] = useState<number | null>(null);
  return (
    <section aria-labelledby="ayuda" className="rise flex max-w-xl flex-col gap-3">
      <h2 id="ayuda" className="m-0 text-base font-semibold">Ayuda</h2>
      <div className="flex flex-col rounded-card border border-border bg-card px-4 py-1">
        <h3 className="m-0 pt-3 pb-1 text-[15px] font-semibold">Preguntas frecuentes</h3>
        {PREGUNTAS.map(([p, r]) => (
          <details key={p} className="border-t border-border first-of-type:border-t-0">
            <summary className="flex min-h-12 cursor-pointer items-center text-sm font-medium">{p}</summary>
            <p className="m-0 pb-3 text-sm text-muted">{r}</p>
          </details>
        ))}
      </div>
      <div className="flex flex-col gap-2.5 rounded-card border border-border bg-card p-4">
        <h3 className="m-0 text-[15px] font-semibold">Reportar un problema</h3>
        <p className="m-0 text-sm text-muted">{demo ? "Inicia sesión con tu cuenta para enviar un reporte." : "¿Algo no funciona o se ve mal? Cuéntanos y lo revisamos."}</p>
        <button type="button" disabled={demo} onClick={() => { setNumero(null); setAbierta(true); }}
          className="press flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-control border border-border bg-transparent text-sm font-medium text-text disabled:cursor-not-allowed disabled:opacity-50">
          <Icon name="info" size={16} />Reportar un problema
        </button>
        <p role="status" className="m-0 flex items-center gap-2 text-[13px] empty:hidden">
          {numero !== null && <><Icon name="check" size={16} className="shrink-0 text-income" />Gracias. Recibimos tu reporte n.º {numero}.</>}
        </p>
      </div>
      <div className="flex flex-wrap gap-x-5">
        <Link to="/terminos" className="flex min-h-11 items-center text-sm text-info underline underline-offset-2">Términos de uso</Link>
        <Link to="/privacidad" className="flex min-h-11 items-center text-sm text-info underline underline-offset-2">Política de privacidad</Link>
      </div>
      {abierta && <ReportarProblema onCerrar={() => setAbierta(false)} onEnviado={(n) => { setAbierta(false); setNumero(n); }} />}
    </section>
  );
}

/** App nativa (E34): pedir Face ID, huella o el código del teléfono al abrir FINCAL. Viene apagado. */
function SeguridadTelefono() {
  const [activo, setActivo] = useState(bloqueoActivo);
  const [nombre, setNombre] = useState("Face ID o huella");
  const [aviso, setAviso] = useState<string | null>(null);
  useEffect(() => { void biometriaDisponible().then((b) => setNombre(b.nombre)); }, []);
  const cambiar = async () => {
    setAviso(null);
    if (activo) { guardarBloqueo(false); setActivo(false); return; }
    // Se confirma una vez antes de activarlo, para no quedar fuera por error.
    if (!(await verificar())) return setAviso("No se pudo verificar. Revisa que el teléfono tenga Face ID, huella o código configurado.");
    guardarBloqueo(true);
    setActivo(true);
  };
  return (
    <section aria-labelledby="seguridad-tel" className="rise flex max-w-xl flex-col gap-3">
      <h2 id="seguridad-tel" className="m-0 text-base font-semibold">Seguridad del teléfono</h2>
      <button type="button" role="switch" aria-checked={activo} onClick={() => void cambiar()}
        className="press flex min-h-14 cursor-pointer items-center justify-between gap-3 rounded-card border border-border bg-card px-4 py-3 text-left text-text">
        <span className="flex flex-col"><span className="text-sm font-medium">Pedir {nombre} al abrir</span>
          <span className="text-xs text-muted">También al volver a FINCAL después de un minuto fuera. Si falla, puedes usar el código del teléfono.</span></span>
        <span aria-hidden="true" className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 ${activo ? "bg-primary" : "bg-border-strong"}`}><span className={`size-5 rounded-full bg-white transition-transform ${activo ? "translate-x-5" : ""}`} /></span>
      </button>
      {aviso && <p role="alert" className="m-0 text-[13px] text-expense">{aviso}</p>}
      <p className="m-0 text-xs text-muted">Tus datos ya están cifrados en este teléfono; esto agrega un paso al abrir la app.</p>
    </section>
  );
}
