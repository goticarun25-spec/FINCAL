/** Respuestas HTTP comunes de las Edge Functions de FINCAL. */
export const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

/** Errores de la base → respuesta HTTP. FC404 = cuenta eliminada o en eliminación. */
export function fromDbError(error: { code?: string; message: string }): Response {
  if (error.code === "FC404") return json(410, { error: "Cuenta eliminada" });
  if (error.code === "42501") return json(401, { error: "Sesión no válida" });
  return json(400, { error: "No se pudo completar la solicitud" });
}
