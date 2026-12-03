import { useEffect, useState } from "react";

/** Tema de la app (E9): automático por defecto, o elegido a mano en Ajustes › Apariencia. */
export type Tema = "automatico" | "claro" | "oscuro";

const CLAVE = "fincal.tema";

function leer(): Tema {
  try {
    const t = localStorage.getItem(CLAVE);
    return t === "claro" || t === "oscuro" ? t : "automatico";
  } catch {
    return "automatico";
  }
}

function aplicar(t: Tema): void {
  const raiz = document.documentElement;
  if (t === "automatico") delete raiz.dataset.theme;
  else raiz.dataset.theme = t;
}

export function useTema(): [Tema, (t: Tema) => void] {
  const [tema, setTema] = useState<Tema>(leer);
  useEffect(() => aplicar(tema), [tema]);
  const elegir = (t: Tema) => {
    try {
      if (t === "automatico") localStorage.removeItem(CLAVE);
      else localStorage.setItem(CLAVE, t);
    } catch {
      // Sin almacenamiento disponible: el tema dura mientras la página esté abierta.
    }
    setTema(t);
  };
  return [tema, elegir];
}
