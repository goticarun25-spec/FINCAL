import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "../components/Icon.tsx";

export interface DatosAviso {
  texto: string;
  detalle?: string;
  /** Si se da, el aviso muestra «Deshacer» y llama a esta función. */
  deshacer?: () => void | Promise<void>;
}

const Contexto = createContext<(aviso: DatosAviso) => void>(() => {});
const DURACION = 6000;

/** Aviso breve al pie de la pantalla («Gasto guardado · Deshacer»). Uno a la vez. */
export function AvisoProvider({ children }: { children: ReactNode }) {
  const [aviso, setAviso] = useState<(DatosAviso & { n: number }) | null>(null);
  const reloj = useRef<number | undefined>(undefined);
  const mostrar = useCallback((a: DatosAviso) => setAviso((prev) => ({ ...a, n: (prev?.n ?? 0) + 1 })), []);
  useEffect(() => {
    if (!aviso) return;
    window.clearTimeout(reloj.current);
    reloj.current = window.setTimeout(() => setAviso(null), DURACION);
    return () => window.clearTimeout(reloj.current);
  }, [aviso]);

  return (
    <Contexto.Provider value={mostrar}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-[88px] z-50 flex justify-center md:inset-x-auto md:right-6 md:bottom-6">
        {aviso && (
          <div key={aviso.n} role="status"
            className="rise pointer-events-auto flex min-h-14 w-full max-w-md items-center gap-2 rounded-card border border-border-strong bg-hover py-1 pr-1 pl-3 text-sm shadow-[0_8px_24px_rgba(0,0,0,.45)]">
            <Icon name="check" size={16} strokeWidth={2.4} className="shrink-0 text-income" />
            <span className="flex-1 leading-tight">
              {aviso.texto}
              {aviso.detalle && <span className="num block text-muted">{aviso.detalle}</span>}
            </span>
            {aviso.deshacer && (
              <button type="button" onClick={() => { const d = aviso.deshacer; setAviso(null); void d?.(); }}
                className="press min-h-11 cursor-pointer rounded-control border-0 bg-transparent px-3 font-semibold text-info">Deshacer</button>
            )}
          </div>
        )}
      </div>
    </Contexto.Provider>
  );
}

export function useAviso(): (aviso: DatosAviso) => void {
  return useContext(Contexto);
}
