/**
 * E4 · Revisión de contraseñas al registrarse o cambiarla (plan gratuito de Supabase).
 *
 * - Al menos 10 caracteres (sección 1).
 * - No debe aparecer en filtraciones conocidas. Se consulta Have I Been Pwned con
 *   "k-anonimato": solo se envían los 5 primeros caracteres del hash SHA-1, nunca la contraseña
 *   ni su hash completo. El servicio devuelve los finales de hash que empiezan así y la
 *   comparación se hace en el dispositivo. Se pide relleno (Add-Padding) para que el tamaño de
 *   la respuesta no revele nada.
 * - Si el servicio no responde, no se bloquea el registro: se devuelve "unverified" para que la
 *   app lo indique. Al pasar a Supabase Pro, el servidor hace además la misma revisión.
 */

export const MIN_PASSWORD_LENGTH = 10;

export type PasswordCheck =
  | { readonly ok: true; readonly verified: true }
  | { readonly ok: true; readonly verified: false; readonly reason: "service-unavailable" }
  | { readonly ok: false; readonly reason: "too-short" }
  | { readonly ok: false; readonly reason: "leaked"; readonly timesSeen: number };

/** Cliente HTTP mínimo (fetch del navegador, de Capacitor o de Node cumple). */
export type Fetcher = (url: string, init: { headers: Record<string, string> }) => Promise<{ ok: boolean; text(): Promise<string> }>;

export async function sha1Hex(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-1", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

export async function checkPassword(password: string, fetcher: Fetcher): Promise<PasswordCheck> {
  if ([...password].length < MIN_PASSWORD_LENGTH) return { ok: false, reason: "too-short" };
  const hash = await sha1Hex(password);
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);
  let body: string;
  try {
    const response = await fetcher(`https://api.pwnedpasswords.com/range/${prefix}`, { headers: { "Add-Padding": "true" } });
    if (!response.ok) return { ok: true, verified: false, reason: "service-unavailable" };
    body = await response.text();
  } catch {
    return { ok: true, verified: false, reason: "service-unavailable" };
  }
  for (const line of body.split(/\r?\n/)) {
    const [candidate, count] = line.trim().split(":");
    // El relleno trae líneas con conteo 0: no son contraseñas filtradas.
    if (candidate === suffix && Number(count) > 0) return { ok: false, reason: "leaked", timesSeen: Number(count) };
  }
  return { ok: true, verified: true };
}
