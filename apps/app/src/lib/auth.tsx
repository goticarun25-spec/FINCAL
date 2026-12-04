import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase.ts";

interface EstadoSesion {
  cargando: boolean;
  session: Session | null;
  /** La cuenta tiene doble factor y esta sesión aún no lo verificó. */
  faltaSegundoFactor: boolean;
  /** Se entró desde el enlace de «recuperar contraseña»: hay que elegir una nueva. */
  recuperando: boolean;
  refrescarNivel: () => Promise<void>;
  terminarRecuperacion: () => void;
}

const Contexto = createContext<EstadoSesion | null>(null);

export function SesionProvider({ children }: { children: ReactNode }) {
  const [cargando, setCargando] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [faltaSegundoFactor, setFalta] = useState(false);
  const [recuperando, setRecuperando] = useState(false);

  const refrescarNivel = async () => {
    const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    setFalta(data?.nextLevel === "aal2" && data.currentLevel !== "aal2");
  };

  useEffect(() => {
    let vivo = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!vivo) return;
      setSession(data.session);
      if (data.session) await refrescarNivel();
      setCargando(false);
    });
    const { data } = supabase.auth.onAuthStateChange((evento, nueva) => {
      setSession(nueva);
      if (evento === "PASSWORD_RECOVERY") setRecuperando(true);
      if (nueva) void refrescarNivel();
      else setFalta(false);
    });
    return () => {
      vivo = false;
      data.subscription.unsubscribe();
    };
  }, []);

  return (
    <Contexto.Provider value={{ cargando, session, faltaSegundoFactor, recuperando, refrescarNivel, terminarRecuperacion: () => setRecuperando(false) }}>
      {children}
    </Contexto.Provider>
  );
}

export function useSesion(): EstadoSesion {
  const valor = useContext(Contexto);
  if (!valor) throw new Error("useSesion fuera de SesionProvider");
  return valor;
}
