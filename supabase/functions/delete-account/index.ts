/**
 * Edge Function: eliminación de la cuenta desde la app (exigida por Apple y por la Ley 29733).
 *
 * 0. Exige la identidad confirmada hace poco (E36, _shared/reautenticacion.ts).
 * 1. Con el token del usuario: request_account_deletion() bloquea la cuenta en el acto (la
 *    sincronización responde FC404 a todos sus dispositivos) y registra la solicitud.
 * 2. Con la llave de servicio, que solo vive aquí: borra el usuario de auth.users, y todos sus
 *    datos se eliminan en cascada. Sus sesiones dejan de ser válidas.
 * Las copias de seguridad los descartan al vencer su plazo de retención.
 */
import { createClient } from "npm:@supabase/supabase-js@2";
import { CORS_HEADERS, fromDbError, json } from "../_shared/http.ts";
import { leerCarga, reautenticacionReciente } from "../_shared/reautenticacion.ts";

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });
  if (request.method !== "POST") return json(405, { error: "Método no permitido" });
  const authorization = request.headers.get("Authorization");
  if (!authorization) return json(401, { error: "Falta la sesión" });

  const url = Deno.env.get("SUPABASE_URL")!;
  const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) return json(401, { error: "Sesión no válida" });

  // E36: solo con la identidad confirmada en los últimos 10 minutos (y el doble factor si lo tiene).
  const tieneDobleFactor = (userData.user.factors ?? []).some((f) => f.status === "verified");
  const veredicto = reautenticacionReciente(leerCarga(authorization.replace(/^Bearer\s+/i, "")), Math.floor(Date.now() / 1000), tieneDobleFactor);
  if (veredicto !== "ok") return json(403, { error: veredicto === "falta-doble-factor" ? "Falta el código de doble factor" : "Vuelve a confirmar tu identidad", code: veredicto });

  const { error: requestError } = await userClient.rpc("request_account_deletion");
  if (requestError) return fromDbError(requestError);

  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { error: deleteError } = await admin.auth.admin.deleteUser(userData.user.id);
  if (deleteError) {
    // La cuenta queda bloqueada y la solicitud registrada: se reintenta desde el panel.
    console.error(JSON.stringify({ event: "delete_account_failed" }));
    return json(500, { error: "La cuenta quedó bloqueada; el borrado se completará en breve" });
  }
  console.log(JSON.stringify({ event: "account_deleted" }));
  return json(200, { deleted: true });
});
