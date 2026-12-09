import { useEffect, useState } from "react";
import { useFuente } from "../lib/calculo.ts";
import { useEnLinea } from "../lib/conexion.ts";
import { activar, desactivar, guardar, leerPreferencias, PREFERENCIAS_INICIALES, probar, soporte, textoHora, type PreferenciasAvisos } from "../lib/avisos.ts";
import { Icon } from "./Icon.tsx";
import { esNativa } from "../lib/nativo.ts";
import { useCalculo } from "../lib/calculo.ts";
import { apagar, avisoDePrueba, guardarConfig, leerConfig, pedirPermiso, reprogramar, type ConfigLocal } from "../lib/avisosLocales.ts";

function Interruptor({ titulo, sub, activo, onCambio, deshabilitado = false }: { titulo: string; sub: string; activo: boolean; onCambio: () => void; deshabilitado?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={activo} disabled={deshabilitado} onClick={onCambio}
      className="press flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 border-0 border-t border-border bg-transparent px-0 py-2.5 text-left text-text first:border-t-0 disabled:cursor-not-allowed disabled:opacity-55">
      <span className="flex flex-col"><span className="text-[15px]">{titulo}</span><span className="text-xs text-muted">{sub}</span></span>
      <span aria-hidden="true" className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 ${activo ? "bg-primary" : "bg-border-strong"}`}><span className={`size-5 rounded-full bg-white transition-transform ${activo ? "translate-x-5" : ""}`} /></span>
    </button>
  );
}

const TIPOS: { clave: keyof Omit<PreferenciasAvisos, "hora">; titulo: string; sub: string }[] = [
  { clave: "saldo", titulo: "Saldo insuficiente", sub: "Cuando un pago próximo no alcance." },
  { clave: "atrasos", titulo: "Pagos atrasados", sub: "Un pago que pasó su fecha sin marcarse." },
  { clave: "tarjetas", titulo: "Pagos de tarjeta", sub: "3 días antes del vencimiento." },
  { clave: "hoy", titulo: "Pagos del día", sub: "Lo que vence hoy, cada mañana." },
];

/** Ajustes → Notificaciones: push en la web (E31), programados en el teléfono en la app nativa (E32). */
export function Notificaciones() {
  return esNativa() ? <NotificacionesNativas /> : <NotificacionesWeb />;
}

/** App nativa: mismas opciones; se guardan en el teléfono y se programan ahí, sin servidor. */
function NotificacionesNativas() {
  const calculo = useCalculo();
  const [c, setC] = useState<ConfigLocal>(leerConfig);
  const [mensaje, setMensaje] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const aplicar = async (nuevo: ConfigLocal, ok?: string) => {
    setMensaje(null);
    if (nuevo.activo && !c.activo && !(await pedirPermiso())) {
      return setMensaje({ tipo: "error", texto: "Los avisos están bloqueados para FINCAL. Actívalos en los ajustes del teléfono." });
    }
    setC(nuevo);
    guardarConfig(nuevo);
    if (!nuevo.activo) await apagar();
    else if (calculo) await reprogramar(calculo, nuevo);
    if (ok) setMensaje({ tipo: "ok", texto: ok });
  };
  return (
    <section aria-labelledby="notificaciones" className="rise flex max-w-xl flex-col gap-3">
      <h2 id="notificaciones" className="m-0 text-base font-semibold">Notificaciones</h2>
      <div className="flex flex-col rounded-card border border-border bg-card px-4 py-2">
        <Interruptor titulo="Avisos en este teléfono" sub={c.activo ? `Cada día a las ${textoHora(c.hora)}, solo si hay algo que avisar.` : "Te pediremos permiso al activarlos."}
          activo={c.activo} onCambio={() => void aplicar({ ...c, activo: !c.activo }, c.activo ? "Avisos desactivados." : "Listo: los avisos quedaron activados.")} />
        {c.activo && <>
          {TIPOS.map((t) => <Interruptor key={t.clave} titulo={t.titulo} sub={t.sub} activo={c[t.clave]} onCambio={() => void aplicar({ ...c, [t.clave]: !c[t.clave] })} />)}
          <label className="flex min-h-14 items-center gap-3 border-t border-border py-2.5 text-[15px]">
            <span className="flex-1">Hora de los avisos</span>
            <select value={c.hora} onChange={(e) => void aplicar({ ...c, hora: Number(e.target.value) })}
              className="num min-h-11 min-w-28 rounded-control border border-border bg-surface px-2 text-[15px] text-text">
              {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{textoHora(h)}</option>)}
            </select>
          </label>
          <button type="button" onClick={() => void avisoDePrueba().then(() => setMensaje({ tipo: "ok", texto: "Aviso de prueba programado: llega en unos segundos." }))}
            className="press mb-2 flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-control border border-border bg-transparent text-sm font-medium text-text">
            <Icon name="campana" size={16} className="text-muted" />Enviar un aviso de prueba
          </button>
        </>}
      </div>
      {mensaje && <p role={mensaje.tipo === "error" ? "alert" : "status"} className={`m-0 text-[13px] ${mensaje.tipo === "error" ? "text-expense" : "text-income"}`}>{mensaje.texto}</p>}
      <p className="m-0 text-xs text-muted">Se programan en este teléfono y funcionan sin conexión. Nunca muestran montos, por si alguien ve tu pantalla.</p>
    </section>
  );
}

function NotificacionesWeb() {
  const { demo } = useFuente();
  const enLinea = useEnLinea();
  const s = soporte();
  const [prefs, setPrefs] = useState<PreferenciasAvisos>(PREFERENCIAS_INICIALES);
  const [activo, setActivo] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);

  useEffect(() => {
    if (demo || s !== "si") return;
    void leerPreferencias().then((p) => { if (p) { setPrefs(p); setActivo(true); } });
  }, [demo, s]);

  const hacer = async (accion: () => Promise<void>, ok?: string) => {
    setOcupado(true);
    setMensaje(null);
    try { await accion(); if (ok) setMensaje({ tipo: "ok", texto: ok }); } catch (e) { setMensaje({ tipo: "error", texto: e instanceof Error ? e.message : "No se pudo completar." }); }
    setOcupado(false);
  };
  const cambiar = (nuevo: PreferenciasAvisos) => { setPrefs(nuevo); if (activo) void hacer(() => guardar(nuevo)); };

  const nota = demo ? "No disponible en la demostración."
    : s === "instalar-ios" ? "En iPhone, los avisos funcionan con FINCAL instalada: Compartir → «Agregar a inicio»."
    : s === "no" ? "Este navegador no permite avisos."
    : !enLinea ? "Necesitas conexión para cambiar los avisos." : null;
  const bloqueado = nota !== null || ocupado;

  return (
    <section aria-labelledby="notificaciones" className="rise flex max-w-xl flex-col gap-3">
      <h2 id="notificaciones" className="m-0 text-base font-semibold">Notificaciones</h2>
      <div className="flex flex-col rounded-card border border-border bg-card px-4 py-2">
        <Interruptor titulo="Avisos en este dispositivo" sub={activo ? `Cada día a las ${textoHora(prefs.hora)}, solo si hay algo que avisar.` : "Te pediremos permiso al activarlos."}
          activo={activo} deshabilitado={bloqueado}
          onCambio={() => void hacer(async () => {
            if (activo) { await desactivar(); setActivo(false); }
            else { await activar(prefs); setActivo(true); }
          }, activo ? "Avisos desactivados en este dispositivo." : "Listo: los avisos quedaron activados.")} />
        {activo && <>
          {TIPOS.map((t) => <Interruptor key={t.clave} titulo={t.titulo} sub={t.sub} activo={prefs[t.clave]} deshabilitado={bloqueado} onCambio={() => cambiar({ ...prefs, [t.clave]: !prefs[t.clave] })} />)}
          <label className="flex min-h-14 items-center gap-3 border-t border-border py-2.5 text-[15px]">
            <span className="flex-1">Hora de los avisos</span>
            <select value={prefs.hora} disabled={bloqueado} onChange={(e) => cambiar({ ...prefs, hora: Number(e.target.value) })}
              className="num min-h-11 min-w-28 rounded-control border border-border bg-surface px-2 text-[15px] text-text">
              {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{textoHora(h)}</option>)}
            </select>
          </label>
          <button type="button" disabled={bloqueado} onClick={() => void hacer(async () => {
            const n = await probar();
            if (n === 0) throw new Error("No llegó a ningún dispositivo. Desactiva y vuelve a activar los avisos.");
          }, "Aviso de prueba enviado. Debería llegarte en unos segundos.")}
            className="press mb-2 flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-control border border-border bg-transparent text-sm font-medium text-text disabled:opacity-55">
            <Icon name="campana" size={16} className="text-muted" />Enviar un aviso de prueba
          </button>
        </>}
      </div>
      {nota && <p className="m-0 text-[13px] text-muted">{nota}</p>}
      {mensaje && <p role={mensaje.tipo === "error" ? "alert" : "status"} className={`m-0 text-[13px] ${mensaje.tipo === "error" ? "text-expense" : "text-income"}`}>{mensaje.texto}</p>}
      <p className="m-0 text-xs text-muted">Los avisos solo dicen el tipo y la fecha, nunca montos, por si alguien ve tu pantalla.</p>
    </section>
  );
}
