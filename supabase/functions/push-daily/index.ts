/**
 * Edge Function: avisos del día (E31). La llama cada hora pg_cron con un secreto propio.
 * Para cada dispositivo al que le toca (su hora local, una vez al día), calcula con el mismo motor
 * de la app qué avisar y lo envía cifrado. Nunca envía montos.
 */
import { createClient } from "npm:@supabase/supabase-js@2";
import { computeSnapshot, todayInTimeZone } from "../../../packages/engine/src/index.ts";
import { engineInput, type RowSource } from "../../../packages/data/src/engine-data.ts";
import { json } from "../_shared/http.ts";
import { avisosDelDia } from "../_shared/avisos.ts";
import { tocaEnviar } from "../_shared/horario.ts";
import { enviarYLimpiar, llavesVapid, type FilaPush } from "../_shared/push.ts";

const TABLAS = ["profiles", "settings", "accounts", "credit_cards", "liabilities", "recurring_rules", "movements", "transfers", "card_installment_plans", "card_statements", "balance_adjustments"];

interface Suscripcion extends FilaPush {
  aviso_saldo: boolean; aviso_atrasos: boolean; aviso_tarjetas: boolean; aviso_hoy: boolean;
  hora: number; zona_horaria: string; ultimo_envio: string | null;
}

Deno.serve(async (request) => {
  const secreto = Deno.env.get("FINCAL_CRON_SECRET");
  if (!secreto || request.headers.get("x-fincal-cron") !== secreto) return json(401, { error: "No autorizado" });
  const llaves = llavesVapid();
  if (!llaves) return json(503, { error: "Los avisos aún no están configurados" });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  const ahora = new Date();
  const { data, error } = await admin.from("push_subscriptions").select("*");
  if (error) return json(500, { error: "No se pudieron leer las suscripciones" });
  const porPersona = new Map<string, { sus: Suscripcion; fecha: string }[]>();
  for (const s of (data ?? []) as Suscripcion[]) {
    const t = tocaEnviar(s, ahora);
    if (t.toca) porPersona.set(s.user_id, [...(porPersona.get(s.user_id) ?? []), { sus: s, fecha: t.fecha }]);
  }

  let enviados = 0, personas = 0;
  for (const [uid, lista] of porPersona) {
    personas += 1;
    try {
      const filas: Record<string, (Record<string, unknown> & { id: string })[]> = {};
      for (const t of TABLAS) {
        const { data: r } = await admin.from(t).select("*").eq("user_id", uid).is("deleted_at", null);
        // En el dispositivo, el perfil y los ajustes se guardan con el id de la persona.
        filas[t] = (r ?? []).map((x: Record<string, unknown>) => ({ ...x, id: t === "profiles" || t === "settings" ? uid : String(x.id) }));
      }
      const fuente: RowSource = { list: (t) => (filas[t] ?? []) as ReturnType<RowSource["list"]> };
      const input = engineInput(fuente, uid);
      const snapshot = computeSnapshot(input.data, todayInTimeZone(input.timeZone, ahora), input.options);
      const tarjetas = new Map(input.data.cards.map((c) => [c.id, c.name]));
      for (const { sus, fecha } of lista) {
        const avisos = avisosDelDia(snapshot, { saldo: sus.aviso_saldo, atrasos: sus.aviso_atrasos, tarjetas: sus.aviso_tarjetas, hoy: sus.aviso_hoy }, (id) => tarjetas.get(id) ?? "");
        for (const a of avisos.slice(0, 4)) if ((await enviarYLimpiar(admin, sus, a, llaves)) === "enviado") enviados += 1;
        await admin.from("push_subscriptions").update({ ultimo_envio: fecha }).eq("id", sus.id);
      }
    } catch {
      // Un error con una persona no detiene a las demás; se reintenta en la próxima hora.
      console.error(JSON.stringify({ event: "push_daily_user_failed" }));
    }
  }
  console.log(JSON.stringify({ event: "push_daily", personas, enviados }));
  return json(200, { personas, enviados });
});
