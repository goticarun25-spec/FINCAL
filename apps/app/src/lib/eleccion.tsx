import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

interface Opcion { valor: string; titulo: string; sub: string }
interface Pedido { titulo: string; descripcion: string; opciones: readonly Opcion[] }

const Contexto = createContext<(p: Pedido) => Promise<string | null>>(async (p) => p.opciones[0]?.valor ?? null);

/** Pregunta con opciones (la primera viene marcada). Devuelve la elegida o null si se cancela. */
export function EleccionProvider({ children }: { children: ReactNode }) {
  const [abierta, setAbierta] = useState<(Pedido & { responder: (v: string | null) => void }) | null>(null);
  const [valor, setValor] = useState("");
  const elegir = useCallback((p: Pedido) => new Promise<string | null>((responder) => {
    setValor(p.opciones[0]?.valor ?? "");
    setAbierta({ ...p, responder });
  }), []);
  const cerrar = (v: string | null) => { abierta?.responder(v); setAbierta(null); };
  return (
    <Contexto.Provider value={elegir}>
      {children}
      {abierta && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center md:items-center">
          <button type="button" aria-label="Cancelar" onClick={() => cerrar(null)} className="absolute inset-0 cursor-default border-0 bg-black/60" />
          <section role="dialog" aria-modal="true" aria-labelledby="eleccion-tit" aria-describedby="eleccion-desc"
            className="relative flex w-full flex-col gap-3.5 rounded-t-[20px] border-t border-border bg-surface px-4 pt-5 pb-[max(24px,env(safe-area-inset-bottom))] [animation:fincal-sheet_.3s_var(--ease-fincal)_both] md:max-w-md md:rounded-[20px] md:border md:p-6">
            <h2 id="eleccion-tit" className="m-0 text-xl font-semibold">{abierta.titulo}</h2>
            <p id="eleccion-desc" className="m-0 text-sm text-muted">{abierta.descripcion}</p>
            <div role="radiogroup" aria-label={abierta.titulo} className="flex flex-col gap-2">
              {abierta.opciones.map((o) => (
                <button key={o.valor} type="button" role="radio" aria-checked={valor === o.valor} onClick={() => setValor(o.valor)}
                  className={`press flex min-h-11 cursor-pointer items-start gap-3 rounded-card p-3.5 text-left text-text ${valor === o.valor ? "border-[1.5px] border-income bg-income/8" : "border border-border bg-card"}`}>
                  <span aria-hidden="true" className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2 ${valor === o.valor ? "border-income" : "border-muted"}`}>
                    {valor === o.valor && <span className="size-2.5 rounded-full bg-income" />}
                  </span>
                  <span className="flex flex-col gap-0.5"><span className="text-[15px] font-semibold">{o.titulo}</span><span className="text-[13px] leading-snug text-muted">{o.sub}</span></span>
                </button>
              ))}
            </div>
            <div className="mt-1 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => cerrar(null)} className="press min-h-[52px] cursor-pointer rounded-control border border-border bg-transparent font-medium text-text">Cancelar</button>
              <button type="button" onClick={() => cerrar(valor)} className="press min-h-[52px] cursor-pointer rounded-control border-0 bg-primary font-semibold text-on-primary hover:bg-primary-hover">Continuar</button>
            </div>
          </section>
        </div>
      )}
    </Contexto.Provider>
  );
}

export function useElegir(): (p: Pedido) => Promise<string | null> {
  return useContext(Contexto);
}
