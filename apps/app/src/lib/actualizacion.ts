import { useSyncExternalStore } from "react";

/**
 * Registro del service worker y aviso de versión nueva (E29). La versión nueva queda esperando
 * hasta que la persona toca «Actualizar»: entonces toma el control y la página se recarga una vez.
 */
let esperando: ServiceWorker | null = null;
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());

function vigilar(sw: ServiceWorker | null) {
  if (!sw) return;
  const revisar = () => {
    // Solo hay «versión nueva» si ya había una controlando la página (no en la primera visita).
    if (sw.state === "installed" && navigator.serviceWorker.controller) { esperando = sw; avisar(); }
  };
  revisar();
  sw.addEventListener("statechange", revisar);
}

export function registrarServiceWorker(): void {
  if (!("serviceWorker" in navigator)) return;
  let recargando = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    // Recarga solo si la persona pidió actualizar (en la primera instalación no hay nada que recargar).
    if (recargando || !esperando) return;
    recargando = true;
    window.location.reload();
  });
  const registrar = async () => {
    try {
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      vigilar(reg.waiting);
      reg.addEventListener("updatefound", () => vigilar(reg.installing));
      // Busca versiones nuevas al volver a la app y cada hora.
      const buscar = () => void reg.update().catch(() => undefined);
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") buscar(); });
      window.setInterval(buscar, 60 * 60_000);
    } catch {
      // Sin service worker la app sigue funcionando con red.
    }
  };
  if (document.readyState === "complete") void registrar();
  else window.addEventListener("load", () => void registrar(), { once: true });
}

export function useVersionNueva(): { hay: boolean; actualizar: () => void } {
  const sw = useSyncExternalStore((f) => { oyentes.add(f); return () => oyentes.delete(f); }, () => esperando, () => null);
  return { hay: sw !== null, actualizar: () => sw?.postMessage("fincal:actualizar") };
}
