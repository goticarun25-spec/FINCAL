import { esNativa } from "./nativo.ts";
import { useEffect, useState, useSyncExternalStore } from "react";

/**
 * Instalar la PWA (E30). Android y computadora: el navegador ofrece «beforeinstallprompt» y
 * mostramos nuestro botón. iPhone y iPad: Safari no tiene ese evento, así que se muestra la guía
 * de «Compartir → Agregar a inicio». Instalada, la tarjeta no aparece nunca.
 */
interface EventoInstalar extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let pendiente: EventoInstalar | null = null;
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    pendiente = e as EventoInstalar;
    avisar();
  });
  window.addEventListener("appinstalled", () => {
    pendiente = null;
    try { localStorage.setItem(CLAVE_INSTALADA, "1"); } catch { /* sin almacenamiento */ }
    avisar();
  });
}

const CLAVE_OCULTA = "fincal:instalar-oculto-hasta";
const CLAVE_INSTALADA = "fincal:instalada";
const TREINTA_DIAS = 30 * 86_400_000;

export function esInstalada(): boolean {
  if (typeof window === "undefined") return false;
  if (esNativa()) return true;
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia?.("(display-mode: standalone)").matches === true;
}

/** iPhone o iPad con Safari (los iPad nuevos dicen ser Mac, pero tienen pantalla táctil). */
export function esIos(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

export type FormaDeInstalar = "boton" | "guia-ios" | null;

export function useInstalar(): { forma: FormaDeInstalar; oculta: boolean; instalar: () => Promise<boolean>; ocultar: () => void } {
  const evento = useSyncExternalStore((f) => { oyentes.add(f); return () => oyentes.delete(f); }, () => pendiente, () => null);
  const [oculta, setOculta] = useState(() => {
    try { return Number(localStorage.getItem(CLAVE_OCULTA) ?? 0) > Date.now(); } catch { return false; }
  });
  const [instalada, setInstalada] = useState(esInstalada);
  useEffect(() => {
    const m = window.matchMedia?.("(display-mode: standalone)");
    const cambio = () => setInstalada(esInstalada());
    m?.addEventListener?.("change", cambio);
    return () => m?.removeEventListener?.("change", cambio);
  }, []);
  const forma: FormaDeInstalar = instalada ? null : evento ? "boton" : esIos() ? "guia-ios" : null;
  return {
    forma,
    oculta,
    instalar: async () => {
      if (!pendiente) return false;
      const e = pendiente;
      await e.prompt();
      const { outcome } = await e.userChoice;
      pendiente = null;
      avisar();
      return outcome === "accepted";
    },
    ocultar: () => {
      try { localStorage.setItem(CLAVE_OCULTA, String(Date.now() + TREINTA_DIAS)); } catch { /* sin almacenamiento */ }
      setOculta(true);
    },
  };
}
