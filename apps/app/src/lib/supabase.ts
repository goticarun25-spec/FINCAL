import { createClient } from "@supabase/supabase-js";
import { CONFIG } from "./config.ts";

/**
 * Cliente de Supabase. Solo lo usan la sesión (Auth) y el sincronizador: la interfaz lee y
 * escribe en la base local (sección 1).
 * PKCE: los enlaces de correo y de Google devuelven un código de un solo uso que se canjea
 * en este navegador; las llaves de sesión nunca aparecen en la dirección.
 */
export const supabase = createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey, {
  auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

/** Dirección a la que vuelven los enlaces de correo y Google. */
export const volverA = (ruta = "/"): string => `${window.location.origin}${ruta}`;

/** Mensajes en español para los errores de Supabase Auth. */
export function mensajeError(error: unknown): string {
  const e = error as { code?: string; message?: string; status?: number } | null;
  switch (e?.code) {
    case "invalid_credentials":
      return "El correo o la contraseña no coinciden.";
    case "email_not_confirmed":
      return "Aún no confirmas tu correo. Revisa tu bandeja de entrada (y la de spam).";
    case "user_already_exists":
    case "email_exists":
      return "Ya existe una cuenta con ese correo. Prueba iniciar sesión o recuperar tu contraseña.";
    case "weak_password":
      return "La contraseña es demasiado débil. Usa al menos 10 caracteres con mayúsculas, minúsculas y números.";
    case "captcha_failed":
      return "No se pudo completar la verificación de seguridad. Inténtalo de nuevo.";
    case "over_email_send_rate_limit":
      return "Se enviaron demasiados correos seguidos. Espera unos minutos e inténtalo de nuevo.";
    case "over_request_rate_limit":
      return "Demasiados intentos seguidos. Espera un momento e inténtalo de nuevo.";
    case "mfa_verification_failed":
      return "El código no es correcto o ya venció. Escribe el código que ves ahora en tu app.";
    case "same_password":
      return "La nueva contraseña debe ser distinta de la anterior.";
    default:
      if (e?.status === 0 || /fetch|network/i.test(e?.message ?? "")) return "No hay conexión. Revisa tu internet e inténtalo de nuevo.";
      return "Algo salió mal. Inténtalo de nuevo en un momento.";
  }
}
