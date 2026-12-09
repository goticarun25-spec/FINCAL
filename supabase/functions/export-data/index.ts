/**
 * Edge Function: exportación de datos (sección 1, "Ciclo de vida del usuario").
 *
 * Usa el token del propio usuario, no la llave de servicio: export_my_data corre con RLS y solo
 * puede leer sus filas. Devuelve el ZIP como descarga directa y no guarda ninguna copia en el
 * servidor. Registra la solicitud en data_requests.
 */
import { createClient } from "npm:@supabase/supabase-js@2";
import { buildExportZip, type ExportPayload } from "../_shared/export.ts";
import { CORS_HEADERS, fromDbError, json } from "../_shared/http.ts";

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });
  if (request.method !== "POST") return json(405, { error: "Método no permitido" });
  const authorization = request.headers.get("Authorization");
  if (!authorization) return json(401, { error: "Falta la sesión" });

  const client = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
  const { data, error } = await client.rpc("export_my_data");
  if (error) return fromDbError(error);

  const now = new Date();
  await client.from("data_requests").insert({ kind: "export", status: "done", completed_at: now.toISOString() });
  const zip = buildExportZip(data as ExportPayload, now);
  // Solo un identificador técnico en el registro: nunca importes, nombres ni correos.
  console.log(JSON.stringify({ event: "export", bytes: zip.bytes.length }));
  return new Response(new Uint8Array(zip.bytes), {
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${zip.filename}"`,
      "Cache-Control": "no-store",
    },
  });
});
