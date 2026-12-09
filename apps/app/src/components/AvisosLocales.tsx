import { useEffect } from "react";
import { useNavigate } from "react-router";
import { LocalNotifications } from "@capacitor/local-notifications";
import { useCalculo } from "../lib/calculo.ts";
import { leerConfig, reprogramar } from "../lib/avisosLocales.ts";

/** App nativa: reprograma los avisos cuando cambian los datos y abre la pantalla al tocarlos. */
export function AvisosLocales() {
  const calculo = useCalculo();
  const navegar = useNavigate();
  useEffect(() => {
    const oyente = LocalNotifications.addListener("localNotificationActionPerformed", (e) => {
      const url = (e.notification.extra as { url?: string } | undefined)?.url;
      if (url?.startsWith("/")) navegar(url);
    });
    return () => { void oyente.then((o) => o.remove()); };
  }, [navegar]);
  useEffect(() => {
    if (!calculo) return;
    // Espera un momento: varios cambios seguidos se programan una sola vez.
    const t = window.setTimeout(() => void reprogramar(calculo, leerConfig()).catch(() => undefined), 2000);
    return () => window.clearTimeout(t);
  }, [calculo]);
  return null;
}
