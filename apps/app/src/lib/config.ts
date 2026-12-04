import publico from "../../../../config/supabase-publico.json";

/** Datos públicos del proyecto (la app los lleva visibles). Las llaves secretas nunca están aquí. */
export const CONFIG = {
  supabaseUrl: publico.url,
  supabaseKey: publico.publishableKey,
  turnstileSiteKey: publico.turnstileSiteKey,
} as const;

/** Versión de los términos y la política que acepta quien se registra. */
export const VERSION_TERMINOS = "2026-12-borrador";
