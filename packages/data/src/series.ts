/**
 * R13 · Editar, pausar, reactivar y finalizar reglas recurrentes sin duplicar pagos.
 *
 * - «Esta y las siguientes desde f»: la regla vieja termina en f − 1 y una regla nueva, enlazada
 *   (previous_rule_id), reemplaza las ocurrencias futuras no realizadas y no editadas. Las
 *   realizadas y las editadas a mano (is_exception) se respetan, y en esas fechas la regla nueva
 *   no crea otra ocurrencia: se deja una cancelada con su id para que nunca se genere.
 * - Pausar cancela las ocurrencias futuras no realizadas; reactivar las devuelve desde hoy.
 *   Lo que la persona canceló a mano (is_exception) no vuelve.
 * - Finalizar termina la regla ayer y cancela lo futuro no realizado.
 */
import { addDays, type CivilDate } from "@fincal/engine";
import { occurrenceId, uuidv7 } from "./ids.ts";
import { generarOcurrencias } from "./ocurrencias.ts";
import type { Repository } from "./repository.ts";
import type { Fields } from "./store.ts";

type Valor = string | number | boolean | null;
const COMUNES = ["name", "direction", "amount_minor", "currency", "source", "account_id", "card_id", "category_id", "income_class",
  "frequency", "interval", "by_month_day", "semimonthly_days", "weekend_policy", "end_date", "initial_status", "is_primary_income"] as const;

function ocurrencias(repo: Repository, reglaId: string) {
  return repo.list("movements").filter((m) => m.recurring_rule_id === reglaId);
}

export async function dividirRegla(repo: Repository, reglaId: string, desde: CivilDate, cambios: Fields, hoy: CivilDate): Promise<string> {
  await generarOcurrencias(repo, hoy);
  const vieja = repo.get("recurring_rules", reglaId);
  if (!vieja) throw new Error("La regla no existe");
  const inicio = String(vieja.start_date);
  const nueva = uuidv7(Date.now());

  // La regla nueva hereda todo lo que no cambia.
  const campos: Fields = {};
  for (const k of COMUNES) if (vieja[k] !== undefined && vieja[k] !== null) campos[k] = vieja[k]!;
  Object.assign(campos, cambios, { start_date: (cambios.start_date as string | undefined) ?? desde, status: "active", previous_rule_id: reglaId });
  // La principal pasa a la nueva (A1: solo una).
  if (vieja.is_primary_income === true) await repo.upsert("recurring_rules", reglaId, { is_primary_income: false });
  await repo.upsert("recurring_rules", nueva, campos);

  // La vieja termina el día anterior; si se cambia desde su inicio, queda reemplazada entera.
  const fin = addDays(desde, -1);
  await repo.upsert("recurring_rules", reglaId, fin >= inicio ? { end_date: fin } : { end_date: inicio, status: "cancelled" });

  for (const m of ocurrencias(repo, reglaId)) {
    const fecha = String(m.occurrence_date);
    if (fecha < desde) continue;
    if (m.status === "done" || m.is_exception === true) {
      // Se respeta; la regla nueva no debe crear otra en la misma fecha.
      const id = await occurrenceId(nueva, fecha);
      if (!repo.has("movements", id)) {
        await repo.upsert("movements", id, {
          direction: String(campos.direction), status: "cancelled", amount_minor: Number(campos.amount_minor), currency: String(campos.currency),
          source: String(campos.source), ...(campos.source === "card" ? { card_id: String(campos.card_id) } : { account_id: String(campos.account_id) }),
          due_date: fecha, recurring_rule_id: nueva, occurrence_date: fecha, is_exception: true,
        });
      }
    } else if (m.status !== "cancelled") {
      await repo.upsert("movements", m.id, { status: "cancelled" });
    }
  }
  await generarOcurrencias(repo, hoy);
  return nueva;
}

export async function pausarRegla(repo: Repository, reglaId: string, hoy: CivilDate): Promise<void> {
  await generarOcurrencias(repo, hoy);
  await repo.upsert("recurring_rules", reglaId, { status: "paused" });
  for (const m of ocurrencias(repo, reglaId)) {
    if (String(m.occurrence_date) >= hoy && (m.status === "pending" || m.status === "planned") && m.is_exception !== true) {
      await repo.upsert("movements", m.id, { status: "cancelled" });
    }
  }
}

export async function reactivarRegla(repo: Repository, reglaId: string, hoy: CivilDate): Promise<void> {
  const r = repo.get("recurring_rules", reglaId);
  if (!r) throw new Error("La regla no existe");
  await repo.upsert("recurring_rules", reglaId, { status: "active" });
  const inicial = r.initial_status === "planned" ? "planned" : "pending";
  for (const m of ocurrencias(repo, reglaId)) {
    if (String(m.occurrence_date) >= hoy && m.status === "cancelled" && m.is_exception !== true) {
      await repo.upsert("movements", m.id, { status: inicial });
    }
  }
  await generarOcurrencias(repo, hoy);
}

export async function finalizarRegla(repo: Repository, reglaId: string, hoy: CivilDate): Promise<void> {
  await generarOcurrencias(repo, hoy);
  const r = repo.get("recurring_rules", reglaId);
  if (!r) throw new Error("La regla no existe");
  const ayer = addDays(hoy, -1);
  const inicio = String(r.start_date);
  await repo.upsert("recurring_rules", reglaId, { status: "cancelled", end_date: ayer >= inicio ? ayer : inicio });
  for (const m of ocurrencias(repo, reglaId)) {
    if (String(m.occurrence_date) >= hoy && (m.status === "pending" || m.status === "planned") && m.is_exception !== true) {
      await repo.upsert("movements", m.id, { status: "cancelled" });
    }
  }
}

/** Para deshacer: fotografía de la regla y de sus ocurrencias (y de las reglas que la siguen). */
export function fotoRegla(repo: Repository, reglaId: string): { reglas: Record<string, Fields>; movimientos: Record<string, Fields> } {
  const reglas: Record<string, Fields> = {};
  const r = repo.get("recurring_rules", reglaId);
  if (r) reglas[reglaId] = { ...r };
  const movimientos: Record<string, Fields> = {};
  for (const m of ocurrencias(repo, reglaId)) movimientos[m.id] = { ...m };
  return { reglas, movimientos };
}

/** Devuelve la regla y sus ocurrencias a como estaban; borra lo que se creó después. */
export async function restaurarRegla(repo: Repository, foto: ReturnType<typeof fotoRegla>, creadas: readonly string[] = []): Promise<void> {
  for (const id of creadas) {
    for (const m of ocurrencias(repo, id)) await repo.remove("movements", m.id);
    if (repo.get("recurring_rules", id)) await repo.remove("recurring_rules", id);
  }
  for (const [id, campos] of Object.entries(foto.reglas)) {
    const { id: _id, ...resto } = campos as Fields & { id?: string };
    await repo.upsert("recurring_rules", id, nulos(repo.get("recurring_rules", id), resto));
  }
  for (const [id, campos] of Object.entries(foto.movimientos)) {
    if (!repo.get("movements", id)) continue;
    const { id: _id, ...resto } = campos as Fields & { id?: string };
    await repo.upsert("movements", id, nulos(repo.get("movements", id), resto));
  }
  for (const m of repo.list("movements")) {
    // Ocurrencias que se generaron después de la foto en la regla original.
    const regla = Object.keys(foto.reglas)[0];
    if (m.recurring_rule_id === regla && !(m.id in foto.movimientos)) await repo.remove("movements", m.id);
  }
}

/** Campos actuales que no estaban en la foto vuelven a null. */
function nulos(actual: Fields | null, foto: Fields): Record<string, Valor> {
  const out: Record<string, Valor> = { ...(foto as Record<string, Valor>) };
  for (const k of Object.keys(actual ?? {})) if (k !== "id" && !(k in out)) out[k] = null;
  return out;
}
