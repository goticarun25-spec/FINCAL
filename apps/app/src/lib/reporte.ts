import { plataforma } from "./nativo.ts";
import { supabase } from "./supabase.ts";

declare const __FINCAL_VERSION__: string;

/**
 * Fase 10.6 · «Reportar un problema». Guarda los últimos errores de esta visita para incluirlos,
 * si la persona quiere, en su reporte. Nunca se guardan montos, nombres ni descripciones: solo el
 * tipo de error y su mensaje, sin cifras largas.
 */
type ErrorVisto = { mensaje: string; cuando: string };
const errores: ErrorVisto[] = [];
const MAX_ERRORES = 5;

/** Quita cifras que podrían ser montos o datos (4 o más dígitos, o con separadores). */
export const limpiar = (texto: string): string =>
  texto.replace(/\d[\d.,']{3,}/g, "…").replace(/\s+/g, " ").trim().slice(0, 200);

function anotar(mensaje: string) {
  errores.push({ mensaje: limpiar(mensaje), cuando: new Date().toISOString().slice(0, 19) + "Z" });
  if (errores.length > MAX_ERRORES) errores.shift();
}

/** Empieza a anotar los errores de la página. Se llama una vez al abrir la app. */
export function vigilarErrores() {
  window.addEventListener("error", (e) => anotar(e.error instanceof Error ? `${e.error.name}: ${e.error.message}` : String(e.message)));
  window.addEventListener("unhandledrejection", (e) => {
    const r: unknown = e.reason;
    anotar(r instanceof Error ? `${r.name}: ${r.message}` : "Promesa rechazada");
  });
}

export type DatosTecnicos = {
  version: string;
  plataforma: string;
  navegador: string;
  pantalla: string;
  ruta: string;
  tema: string;
  errores: ErrorVisto[];
};

/** Los datos técnicos que se envían, tal como se muestran a la persona antes de enviar. */
export function datosTecnicos(): DatosTecnicos {
  return {
    version: typeof __FINCAL_VERSION__ === "string" ? __FINCAL_VERSION__ : "local",
    plataforma: plataforma(),
    navegador: navigator.userAgent.slice(0, 200),
    pantalla: `${window.innerWidth}×${window.innerHeight}`,
    ruta: window.location.pathname,
    tema: document.documentElement.dataset.theme ?? "automático",
    errores: [...errores],
  };
}

export const LUGARES = ["Inicio", "Calendario", "Movimientos", "Fijos", "Análisis", "Cuentas", "Tarjetas", "Préstamos", "Simulador", "Alertas", "Ajustes", "Otro"] as const;

/** Envía el reporte y devuelve su número. */
export async function enviarReporte(texto: string, lugar: string | null, tecnico: DatosTecnicos | null): Promise<number> {
  const { data, error } = await supabase.rpc("reportar_problema", { p_texto: texto, p_lugar: lugar, p_tecnico: tecnico });
  if (error) {
    if (error.code === "P0429") throw new Error("Ya enviaste varios reportes en la última hora. Intenta más tarde.");
    throw new Error("No se pudo enviar el reporte. Revisa tu conexión e intenta de nuevo.");
  }
  return Number(data);
}
