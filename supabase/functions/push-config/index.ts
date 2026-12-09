/** Edge Function: llave pública VAPID para que el navegador active los avisos (no es secreta). */
import { CORS_HEADERS, json } from "../_shared/http.ts";

Deno.serve((request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });
  const publica = Deno.env.get("VAPID_PUBLIC_KEY");
  if (!publica) return json(503, { error: "Los avisos aún no están configurados" });
  return json(200, { publicKey: publica });
});
