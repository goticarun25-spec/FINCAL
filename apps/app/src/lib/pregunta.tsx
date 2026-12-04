import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

export type Alcance = "solo" | "siguientes";
interface Pregunta {
  titulo: string;
  descripcion: string;
  solo: string;
  siguientes: string;
  /** Si no se puede aplicar a los siguientes (por ejemplo, quincenal al mover de día). */
  sinSiguientes?: string;
}

const Contexto = createContext<(p: Pregunta) => Promise<Alcance | null>>(async () => "solo");

/** «¿Qué pagos cambian?»: solo este o este y todos los siguientes (sección 4, R13). */
export function PreguntaProvider({ children }: { children: ReactNode }) {
  const [abierta, setAbierta] = useState<(Pregunta & { responder: (a: Alcance | null) => void }) | null>(null);
  const [eleccion, setEleccion] = useState<Alcance>("solo");
  const preguntar = useCallback((p: Pregunta) => new Promise<Alcance | null>((responder) => {
    setEleccion("solo");
    setAbierta({ ...p, responder });
  }), []);
  const cerrar = (a: Alcance | null) => { abierta?.responder(a); setAbierta(null); };

  const opcion = (valor: Alcance, titulo: string, sub: string, deshabilitada = false) => (
    <button type="button" role="radio" aria-checked={eleccion === valor} disabled={deshabilitada} onClick={() => setEleccion(valor)}
      className={`press flex min-h-11 cursor-pointer items-start gap-3 rounded-card p-3.5 text-left text-text disabled:cursor-not-allowed disabled:opacity-60 ${eleccion === valor ? "border-[1.5px] border-income bg-income/8" : "border border-border bg-card"}`}>
      <span aria-hidden="true" className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2 ${eleccion === valor ? "border-income" : "border-muted"}`}>
        {eleccion === valor && <span className="size-2.5 rounded-full bg-income" />}
      </span>
      <span className="flex flex-col gap-0.5"><span className="text-[15px] font-semibold">{titulo}</span><span className="text-[13px] leading-snug text-muted">{sub}</span></span>
    </button>
  );

  return (
    <Contexto.Provider value={preguntar}>
      {children}
      {abierta && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center md:items-center">
          <button type="button" aria-label="Cancelar" onClick={() => cerrar(null)} className="absolute inset-0 cursor-default border-0 bg-black/60" />
          <section role="dialog" aria-modal="true" aria-labelledby="serie-tit" aria-describedby="serie-desc"
            className="relative flex w-full flex-col gap-3.5 rounded-t-[20px] border-t border-border bg-surface px-4 pt-5 pb-[max(24px,env(safe-area-inset-bottom))] [animation:fincal-sheet_.3s_var(--ease-fincal)_both] md:max-w-md md:rounded-[20px] md:border md:p-6">
            <h2 id="serie-tit" className="m-0 text-xl font-semibold">{abierta.titulo}</h2>
            <p id="serie-desc" className="m-0 text-sm text-muted">{abierta.descripcion}</p>
            <div role="radiogroup" aria-label="Qué pagos cambian" className="flex flex-col gap-2">
              {opcion("solo", "Solo este pago", abierta.solo)}
              {opcion("siguientes", "Este y todos los siguientes", abierta.sinSiguientes ?? abierta.siguientes, abierta.sinSiguientes !== undefined)}
            </div>
            <p className="m-0 text-xs text-muted">Los meses ya pagados o que cambiaste a mano se respetan.</p>
            <div className="mt-1 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => cerrar(null)} className="press min-h-[52px] cursor-pointer rounded-control border border-border bg-transparent font-medium text-text">Cancelar</button>
              <button type="button" onClick={() => cerrar(eleccion)} className="press min-h-[52px] cursor-pointer rounded-control border-0 bg-primary font-semibold text-on-primary hover:bg-primary-hover">Guardar</button>
            </div>
          </section>
        </div>
      )}
    </Contexto.Provider>
  );
}

export function usePregunta(): (p: Pregunta) => Promise<Alcance | null> {
  return useContext(Contexto);
}
