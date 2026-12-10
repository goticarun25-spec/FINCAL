import publico from "../../../../config/supabase-publico.json";

/**
 * Datos públicos del proyecto (la app los lleva visibles). Las llaves secretas nunca están aquí.
 * Las pruebas integrales (paso 10.2, E40) compilan la app contra un Supabase local con
 * VITE_SUPABASE_URL, VITE_SUPABASE_KEY y la llave de prueba de Turnstile.
 */
const env = import.meta.env as Record<string, string | undefined>;
export const CONFIG = {
  supabaseUrl: env.VITE_SUPABASE_URL || publico.url,
  supabaseKey: env.VITE_SUPABASE_KEY || publico.publishableKey,
  turnstileSiteKey: env.VITE_TURNSTILE_SITEKEY || publico.turnstileSiteKey,
} as const;

/** Versión de los términos y la política que acepta quien se registra. */
export const VERSION_TERMINOS = "2026-12-borrador";
