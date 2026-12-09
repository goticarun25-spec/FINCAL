import { useEffect, useState } from "react";

/**
 * E24: el botón «+» se esconde al bajar (deja ver lo que tapa) y vuelve al subir, al llegar arriba
 * o al final de la página. Ignora movimientos pequeños para que no parpadee.
 */
export function useOcultarAlBajar(umbral = 8): [boolean, () => void] {
  const [oculto, setOculto] = useState(false);
  useEffect(() => {
    let previo = window.scrollY;
    let pendiente = false;
    const revisar = () => {
      pendiente = false;
      const y = window.scrollY;
      const alFinal = window.innerHeight + y >= document.documentElement.scrollHeight - 4;
      if (y < 80 || alFinal) setOculto(false);
      else if (y - previo > umbral) setOculto(true);
      else if (previo - y > umbral) setOculto(false);
      if (Math.abs(y - previo) > umbral) previo = y;
    };
    const alDesplazar = () => {
      if (pendiente) return;
      pendiente = true;
      requestAnimationFrame(revisar);
    };
    window.addEventListener("scroll", alDesplazar, { passive: true });
    return () => window.removeEventListener("scroll", alDesplazar);
  }, [umbral]);
  return [oculto, () => setOculto(false)];
}
