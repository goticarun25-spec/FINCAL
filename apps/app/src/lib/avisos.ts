import { supabase } from "./supabase.ts";
import { esInstalada, esIos } from "./instalar.ts";

/** Preferencias de avisos de este dispositivo (E31). Se guardan en push_subscriptions. */
export interface PreferenciasAvisos {
  saldo: boolean;
  atrasos: boolean;
  tarjetas: boolean;
  hoy: boolean;
  hora: number;
}
export const PREFERENCIAS_INICIALES: PreferenciasAvisos = { saldo: true, atrasos: true, tarjetas: true, hoy: false, hora: 8 };

export type Soporte = "si" | "instalar-ios" | "no";
export function soporte(): Soporte {
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("Notification" in window)) return esIos() && !esInstalada() ? "instalar-ios" : "no";
  if (!("PushManager" in window)) return esIos() && !esInstalada() ? "instalar-ios" : "no";
  return "si";
}

const aBytes = (b64: string) => {
  const s = atob(b64.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(b64.length / 4) * 4, "="));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

async function registro(): Promise<ServiceWorkerRegistration> {
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) throw new Error("Abre FINCAL una vez con conexión para activar los avisos.");
  return reg;
}

export async function suscripcionActual(): Promise<PushSubscription | null> {
  try { return (await (await registro()).pushManager.getSubscription()) ?? null; } catch { return null; }
}

/** Lee las preferencias guardadas de este dispositivo (null si no están activados). */
export async function leerPreferencias(): Promise<PreferenciasAvisos | null> {
  const sus = await suscripcionActual();
  if (!sus) return null;
  const { data } = await supabase.from("push_subscriptions").select("aviso_saldo, aviso_atrasos, aviso_tarjetas, aviso_hoy, hora").eq("endpoint", sus.endpoint).maybeSingle();
  if (!data) return null;
  return { saldo: data.aviso_saldo, atrasos: data.aviso_atrasos, tarjetas: data.aviso_tarjetas, hoy: data.aviso_hoy, hora: data.hora };
}

export async function activar(p: PreferenciasAvisos): Promise<void> {
  const permiso = await Notification.requestPermission();
  if (permiso !== "granted") throw new Error(permiso === "denied"
    ? "Los avisos están bloqueados para FINCAL. Actívalos en los ajustes del navegador o del teléfono."
    : "No se activaron los avisos.");
  const { data, error } = await supabase.functions.invoke<{ publicKey: string }>("push-config", { method: "GET" });
  if (error || !data?.publicKey) throw new Error("Los avisos aún no están disponibles. Inténtalo más tarde.");
  const reg = await registro();
  const sus = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: aBytes(data.publicKey) });
  const json = sus.toJSON();
  const { error: e } = await supabase.rpc("registrar_push", {
    p_endpoint: sus.endpoint, p_p256dh: json.keys?.p256dh ?? "", p_auth: json.keys?.auth ?? "",
    p_saldo: p.saldo, p_atrasos: p.atrasos, p_tarjetas: p.tarjetas, p_hoy: p.hoy, p_hora: p.hora,
    p_zona: Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Lima",
  });
  if (e) throw new Error("No se pudieron guardar los avisos. Revisa tu conexión.");
}

export async function guardar(p: PreferenciasAvisos): Promise<void> {
  const sus = await suscripcionActual();
  if (!sus) return;
  const { error } = await supabase.from("push_subscriptions").update({
    aviso_saldo: p.saldo, aviso_atrasos: p.atrasos, aviso_tarjetas: p.tarjetas, aviso_hoy: p.hoy, hora: p.hora,
    zona_horaria: Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Lima", actualizada: new Date().toISOString(),
  }).eq("endpoint", sus.endpoint);
  if (error) throw new Error("No se pudo guardar. Revisa tu conexión.");
}

export async function desactivar(): Promise<void> {
  const sus = await suscripcionActual();
  if (!sus) return;
  await supabase.from("push_subscriptions").delete().eq("endpoint", sus.endpoint);
  await sus.unsubscribe();
}

export async function probar(): Promise<number> {
  const { data, error } = await supabase.functions.invoke<{ enviados: number }>("push-test", { method: "POST" });
  if (error) throw new Error("No se pudo enviar el aviso de prueba.");
  return data?.enviados ?? 0;
}

export function textoHora(h: number): string {
  return `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 ? "a. m." : "p. m."}`;
}
