/**
 * E37: inicio de sesión de la app nativa a través del navegador del teléfono (PKCE).
 * La app crea un «verificador» secreto y envía solo su huella («reto»). La página web, ya con la
 * sesión iniciada y su verificación de seguridad, pide un código de un solo uso y vuelve a la app
 * con él. Para canjearlo hace falta el verificador, que nunca salió de la app: si otra app capturara
 * el enlace de vuelta, el código no le serviría.
 */
export const VIGENCIA_SEGUNDOS = 5 * 60;

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function huella(texto: string): Promise<string> {
  return b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto))));
}

export function codigoNuevo(): string {
  return b64url(crypto.getRandomValues(new Uint8Array(32)));
}

/** Formato de un reto o verificador: 43 caracteres base64url (32 bytes). */
export const formatoValido = (x: unknown): x is string => typeof x === "string" && /^[A-Za-z0-9_-]{43}$/.test(x);

export interface Entrega { readonly reto: string; readonly vence: string; readonly usado: string | null }
export type Canje = "ok" | "no-existe" | "usado" | "vencido" | "no-coincide";

export async function validarCanje(e: Entrega | null, verificador: string, ahora: Date): Promise<Canje> {
  if (!e) return "no-existe";
  if (e.usado) return "usado";
  if (new Date(e.vence).getTime() < ahora.getTime()) return "vencido";
  return (await huella(verificador)) === e.reto ? "ok" : "no-coincide";
}
