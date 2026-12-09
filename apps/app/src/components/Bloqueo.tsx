import { useCallback, useEffect, useRef, useState } from "react";
import { App } from "@capacitor/app";
import { biometriaDisponible, bloqueoActivo, ESPERA_MS, verificar } from "../lib/bloqueo.ts";

/** Pantalla «FINCAL está bloqueada» (maqueta de la fase 9): tapa la app hasta desbloquear. */
export function Bloqueo() {
  const [bloqueada, setBloqueada] = useState(bloqueoActivo);
  const [nombre, setNombre] = useState("Face ID o huella");
  const [fallo, setFallo] = useState(false);
  const salida = useRef<number | null>(null);

  const desbloquear = useCallback(async () => {
    setFallo(false);
    if (await verificar()) setBloqueada(false);
    else setFallo(true);
  }, []);

  useEffect(() => {
    void biometriaDisponible().then((b) => setNombre(b.nombre));
    const oyente = App.addListener("appStateChange", ({ isActive }) => {
      if (!bloqueoActivo()) return;
      if (!isActive) { salida.current = Date.now(); return; }
      if (salida.current !== null && Date.now() - salida.current > ESPERA_MS) setBloqueada(true);
      salida.current = null;
    });
    return () => { void oyente.then((o) => o.remove()); };
  }, []);
  useEffect(() => { if (bloqueada) void desbloquear(); }, [bloqueada, desbloquear]);

  if (!bloqueada) return null;
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="bloqueo-tit" className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-5 bg-bg px-8 text-center">
      <span aria-hidden="true" className="flex size-16 items-center justify-center rounded-[18px] bg-primary text-3xl font-semibold text-on-primary">F</span>
      <div>
        <h1 id="bloqueo-tit" className="m-0 text-[22px] font-semibold">FINCAL está bloqueada</h1>
        <p className="m-0 mt-1 text-sm text-muted">Tus datos están cifrados en este teléfono.</p>
      </div>
      <button type="button" onClick={() => void desbloquear()} className="press min-h-[52px] w-full max-w-sm cursor-pointer rounded-control border-0 bg-primary font-semibold text-on-primary">Desbloquear con {nombre}</button>
      {fallo && <p role="alert" className="m-0 text-sm text-muted">No se pudo verificar. Vuelve a intentarlo; el teléfono te ofrecerá su código si la biometría falla.</p>}
    </div>
  );
}
