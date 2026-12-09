import { useSyncExternalStore } from "react";
import { App } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { supabase } from "./supabase.ts";

/**
 * E37: la app nativa inicia sesión en la página web de FINCAL, abierta en el navegador del teléfono
 * (allí funciona la verificación de seguridad y Google), y vuelve con un código de un solo uso
 * protegido con PKCE. Lo usa la app (abrir y volver) y la página web (/app-nativa).
 */
export const ORIGEN_WEB: string = (import.meta.env.VITE_WEB_ORIGEN as string | undefined) ?? "https://fincal.fincal-appcarunder.workers.dev";
export const ESQUEMA = "pe.fincal.app";
const CLAVE_VERIFICADOR = "fincal:verificador-nativo";
const CLAVE_RETO = "fincal:reto-nativo";

const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const aleatorio = () => b64url(crypto.getRandomValues(new Uint8Array(32)));
export async function huella(texto: string): Promise<string> {
  return b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto))));
}
export const formatoValido = (x: string | null): x is string => x !== null && /^[A-Za-z0-9_-]{43}$/.test(x);

// Estado visible en la pantalla de entrada de la app: esperando la vuelta o un error.
let estado: { esperando: boolean; error: string | null } = { esperando: false, error: null };
const oyentes = new Set<() => void>();
const poner = (e: typeof estado) => { estado = e; oyentes.forEach((f) => f()); };
export const useEstadoSesionNativa = () => useSyncExternalStore((f) => { oyentes.add(f); return () => oyentes.delete(f); }, () => estado);

/** App: abre la página de FINCAL en el navegador del teléfono. */
export async function abrirInicioEnNavegador(): Promise<void> {
  const verificador = aleatorio();
  localStorage.setItem(CLAVE_VERIFICADOR, verificador);
  poner({ esperando: true, error: null });
  await Browser.open({ url: `${ORIGEN_WEB}/app-nativa?reto=${await huella(verificador)}` });
}

/** App: escucha el enlace de vuelta (pe.fincal.app://entrar?codigo=…) y crea la sesión. */
export function escucharVuelta(): void {
  void App.addListener("appUrlOpen", async ({ url }) => {
    let codigo: string | null = null;
    try { const u = new URL(url); if (u.protocol === `${ESQUEMA}:`) codigo = u.searchParams.get("codigo"); } catch { return; }
    if (!formatoValido(codigo)) return;
    await Browser.close().catch(() => undefined);
    const verificador = localStorage.getItem(CLAVE_VERIFICADOR);
    if (!formatoValido(verificador)) return poner({ esperando: false, error: "Vuelve a tocar «Continuar en el navegador»." });
    const { data, error } = await supabase.functions.invoke<{ token_hash: string }>("sesion-nativa", { body: { accion: "canjear", codigo, verificador } });
    localStorage.removeItem(CLAVE_VERIFICADOR);
    if (error || !data?.token_hash) return poner({ esperando: false, error: "El acceso venció o no es válido. Vuelve a intentarlo." });
    const { error: e } = await supabase.auth.verifyOtp({ token_hash: data.token_hash, type: "email" });
    poner({ esperando: false, error: e ? "No se pudo iniciar la sesión. Vuelve a intentarlo." : null });
  });
}

/** Web: guarda el reto mientras la persona inicia sesión (también si pasa por Google o el correo). */
export function guardarReto(reto: string): void {
  try { localStorage.setItem(CLAVE_RETO, JSON.stringify({ reto, hasta: Date.now() + 15 * 60_000 })); } catch { /* sin almacenamiento */ }
}
export function retoPendiente(): string | null {
  try {
    const r = JSON.parse(localStorage.getItem(CLAVE_RETO) ?? "null") as { reto: string; hasta: number } | null;
    return r && r.hasta > Date.now() && formatoValido(r.reto) ? r.reto : null;
  } catch { return null; }
}
export const olvidarReto = () => { try { localStorage.removeItem(CLAVE_RETO); } catch { /* nada */ } };
