/** Lo común de las funciones de avisos: llaves VAPID y envío a los dispositivos de una persona. */
import { enviar, type LlavesVapid, type ResultadoEnvio } from "./webpush.ts";

export function llavesVapid(): LlavesVapid | null {
  const publica = Deno.env.get("VAPID_PUBLIC_KEY"), privada = Deno.env.get("VAPID_PRIVATE_KEY"), sujeto = Deno.env.get("VAPID_SUBJECT");
  return publica && privada && sujeto ? { publica, privada, sujeto } : null;
}

export interface FilaPush { id: string; user_id: string; endpoint: string; p256dh: string; auth: string }

// deno-lint-ignore no-explicit-any
export async function enviarYLimpiar(admin: any, fila: FilaPush, aviso: object, llaves: LlavesVapid): Promise<ResultadoEnvio> {
  const r = await enviar(fila, aviso, llaves);
  // El navegador anuló la suscripción (desinstaló la app, borró datos o quitó el permiso).
  if (r === "vencida") await admin.from("push_subscriptions").delete().eq("id", fila.id);
  return r;
}
