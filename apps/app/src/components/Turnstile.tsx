import { useEffect, useRef } from "react";
import { CONFIG } from "../lib/config.ts";

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string;
      remove: (id: string) => void;
    };
  }
}

let cargaScript: Promise<void> | null = null;
function cargarTurnstile(): Promise<void> {
  cargaScript ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      cargaScript = null;
      reject(new Error("No se pudo cargar la verificación de seguridad"));
    };
    document.head.appendChild(s);
  });
  return cargaScript;
}

/**
 * Verificación de seguridad (CAPTCHA de Cloudflare Turnstile). Casi siempre se resuelve sola,
 * sin que la persona tenga que hacer nada. Cada código sirve una sola vez: el formulario cambia
 * la `key` del componente después de cada intento para pedir uno nuevo.
 */
export function Turnstile({ onToken }: { onToken: (token: string | null) => void }) {
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let id: string | null = null;
    let vivo = true;
    cargarTurnstile()
      .then(() => {
        if (!vivo || !caja.current || !window.turnstile) return;
        const oscuro = document.documentElement.dataset.theme === "oscuro" ||
          (!document.documentElement.dataset.theme && !window.matchMedia("(prefers-color-scheme: light)").matches);
        id = window.turnstile.render(caja.current, {
          sitekey: CONFIG.turnstileSiteKey,
          language: "es",
          theme: oscuro ? "dark" : "light",
          size: "flexible",
          callback: (token: string) => onToken(token),
          "expired-callback": () => onToken(null),
          "error-callback": () => onToken(null),
        });
      })
      .catch(() => onToken(null));
    return () => {
      vivo = false;
      if (id && window.turnstile) window.turnstile.remove(id);
    };
  }, [onToken]);
  return <div ref={caja} role="group" className="min-h-[65px]" aria-label="Verificación de seguridad" />;
}
