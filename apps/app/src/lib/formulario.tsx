import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { FormularioMovimiento, type Inicial } from "../components/FormularioMovimiento.tsx";

const Contexto = createContext<(inicial?: Inicial) => void>(() => {});

/** Abre el formulario de movimiento encima de cualquier pantalla (botón +, calendario, atajos). */
export function FormularioProvider({ children }: { children: ReactNode }) {
  const [abierto, setAbierto] = useState<{ inicial: Inicial; n: number } | null>(null);
  const abrir = useCallback((inicial: Inicial = {}) => setAbierto((p) => ({ inicial, n: (p?.n ?? 0) + 1 })), []);
  return (
    <Contexto.Provider value={abrir}>
      {children}
      {abierto && <FormularioMovimiento key={abierto.n} inicial={abierto.inicial} onCerrar={() => setAbierto(null)} />}
    </Contexto.Provider>
  );
}

export function useNuevoMovimiento(): (inicial?: Inicial) => void {
  return useContext(Contexto);
}
