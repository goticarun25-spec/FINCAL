/**
 * Edge Function: inicio de sesión de la app nativa (E37, ver _shared/sesion-nativa.ts).
 * - crear (con la sesión de la página web): guarda el reto y devuelve un código de un solo uso.
 * - canjear (desde la app, sin sesión): con el código y el verificador correcto devuelve un enlace
 *   de acceso de un solo uso (magic link sin correo) que la app convierte en su propia sesión.
 */
import { createClient } from "npm:@supabase/supabase-js@2";
import { CORS_HEADERS, json } from "../_shared/http.ts";
import { codigoNuevo, formatoValido, huella, validarCanje, VIGENCIA_SEGUNDOS } from "../_shared/sesion-nativa.ts";

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });
  if (request.method !== "POST") return json(405, { error: "Método no permitido" });
  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  let cuerpo: { accion?: string; reto?: unknown; codigo?: unknown; verificador?: unknown };
  try { cuerpo = await request.json(); } catch { return json(400, { error: "Solicitud no válida" }); }

  if (cuerpo.accion === "crear") {
    const authorization = request.headers.get("Authorization");
    if (!authorization || !formatoValido(cuerpo.reto)) return json(400, { error: "Solicitud no válida" });
    const usuario = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
    const { data, error } = await usuario.auth.getUser();
    if (error || !data.user) return json(401, { error: "Sesión no válida" });
    const codigo = codigoNuevo();
    await admin.from("native_handoffs").delete().lt("expires_at", new Date().toISOString());
    const { error: e } = await admin.from("native_handoffs").insert({
      code_hash: await huella(codigo), user_id: data.user.id, challenge: cuerpo.reto,
      expires_at: new Date(Date.now() + VIGENCIA_SEGUNDOS * 1000).toISOString(),
    });
    if (e) return json(500, { error: "No se pudo preparar el acceso" });
    return json(200, { codigo });
  }

  if (cuerpo.accion === "canjear") {
    if (!formatoValido(cuerpo.codigo) || !formatoValido(cuerpo.verificador)) return json(400, { error: "Solicitud no válida" });
    const { data: fila } = await admin.from("native_handoffs").select("user_id, challenge, expires_at, used_at").eq("code_hash", await huella(cuerpo.codigo)).maybeSingle();
    const veredicto = await validarCanje(fila ? { reto: fila.challenge, vence: fila.expires_at, usado: fila.used_at } : null, cuerpo.verificador, new Date());
    if (veredicto !== "ok") return json(400, { error: "El acceso venció o no es válido. Vuelve a intentarlo.", code: veredicto });
    // Un solo uso, aunque lleguen dos canjes a la vez: solo uno logra marcarlo.
    const { data: marcado } = await admin.from("native_handoffs").update({ used_at: new Date().toISOString() }).eq("code_hash", await huella(cuerpo.codigo)).is("used_at", null).select("user_id");
    if (!marcado?.length) return json(400, { error: "El acceso ya se usó.", code: "usado" });
    const { data: u } = await admin.auth.admin.getUserById(fila!.user_id);
    if (!u.user?.email) return json(400, { error: "No se pudo iniciar la sesión" });
    const { data: enlace, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: u.user.email });
    if (error || !enlace.properties?.hashed_token) return json(500, { error: "No se pudo iniciar la sesión" });
    console.log(JSON.stringify({ event: "native_session" }));
    return json(200, { token_hash: enlace.properties.hashed_token });
  }
  return json(400, { error: "Solicitud no válida" });
});
