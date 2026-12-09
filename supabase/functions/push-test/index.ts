/** Edge Function: «Enviar un aviso de prueba» a los dispositivos de quien lo pide. */
import { createClient } from "npm:@supabase/supabase-js@2";
import { CORS_HEADERS, json } from "../_shared/http.ts";
import { enviarYLimpiar, llavesVapid, type FilaPush } from "../_shared/push.ts";

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });
  if (request.method !== "POST") return json(405, { error: "Método no permitido" });
  const authorization = request.headers.get("Authorization");
  if (!authorization) return json(401, { error: "Falta la sesión" });
  const llaves = llavesVapid();
  if (!llaves) return json(503, { error: "Los avisos aún no están configurados" });

  const url = Deno.env.get("SUPABASE_URL")!;
  const usuario = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
  const { data: u, error } = await usuario.auth.getUser();
  if (error || !u.user) return json(401, { error: "Sesión no válida" });
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: filas } = await admin.from("push_subscriptions").select("id, user_id, endpoint, p256dh, auth").eq("user_id", u.user.id);
  let enviados = 0;
  for (const f of (filas ?? []) as FilaPush[]) {
    if ((await enviarYLimpiar(admin, f, { titulo: "Aviso de prueba", cuerpo: "Así te avisará FINCAL. Puedes cambiar qué avisos recibes en Ajustes.", url: "/ajustes", etiqueta: "prueba" }, llaves)) === "enviado") enviados += 1;
  }
  return json(200, { enviados });
});
