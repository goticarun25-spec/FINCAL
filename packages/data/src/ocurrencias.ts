/**
 * R13 · Ocurrencias guardadas de las reglas recurrentes.
 *
 * Cada regla activa guarda como movimientos sus ocurrencias hasta 12 meses después de hoy; más
 * allá las calcula el motor en memoria (virtualOccurrences). Guardarlas hace que una ocurrencia
 * vencida y no pagada siga existiendo (atrasada, R2) en vez de desaparecer, y que se pueda
 * marcar como pagada, editar o cancelar.
 *
 * - Sin duplicados: el id es UUIDv5(regla + fecha nominal), igual en todos los dispositivos.
 * - Nunca toca una ocurrencia que ya existe en el dispositivo, aunque esté editada o borrada.
 * - generated_until avanza hasta el horizonte; la próxima vez se sigue desde ahí.
 * - Las reglas de préstamo (R16) quedan para la fase 6: el motor las sigue calculando en memoria.
 */
import { addDays, endOfMonth, occurrences, type CivilDate } from "@fincal/engine";
import { occurrenceId } from "./ids.ts";
import { toTemplate } from "./engine-data.ts";
import type { Repository } from "./repository.ts";

/** Misma fecha un año después (el 29 de febrero pasa al 28). */
export function unAnoDespues(fecha: CivilDate): CivilDate {
  const y = Number(fecha.slice(0, 4)) + 1;
  const mes = `${y}-${fecha.slice(5, 7)}`;
  const fin = endOfMonth(`${mes}-01`);
  const dia = `${mes}-${fecha.slice(8, 10)}`;
  return dia > fin ? fin : dia;
}

export interface Generacion {
  /** Movimientos creados. */
  readonly creados: number;
  /** Reglas cuyo generated_until avanzó. */
  readonly reglas: number;
}

export async function generarOcurrencias(repo: Repository, hoy: CivilDate): Promise<Generacion> {
  const horizonte = unAnoDespues(hoy);
  let creados = 0;
  let reglas = 0;
  for (const r of repo.list("recurring_rules")) {
    if (r.status !== "active" || r.liability_id) continue;
    const hasta = typeof r.end_date === "string" && r.end_date < horizonte ? r.end_date : horizonte;
    const generado = typeof r.generated_until === "string" ? r.generated_until : null;
    if (generado !== null && generado >= hasta) continue;
    const regla = toTemplate(r).rule;
    const desde = generado === null ? regla.startDate : addDays(generado, 1);
    const campo = (k: string) => r[k] ?? null;
    for (const o of occurrences(regla, desde, hasta)) {
      const id = await occurrenceId(r.id, o.occurrenceDate);
      if (repo.has("movements", id)) continue;
      await repo.upsert("movements", id, {
        direction: campo("direction"),
        status: r.initial_status === "planned" ? "planned" : "pending",
        description: campo("name"),
        amount_minor: campo("amount_minor"),
        currency: campo("currency"),
        source: campo("source"),
        ...(r.source === "card" ? { card_id: campo("card_id") } : { account_id: campo("account_id") }),
        ...(r.category_id ? { category_id: campo("category_id") } : {}),
        ...(r.income_class ? { income_class: campo("income_class") } : {}),
        due_date: o.dueDate,
        occurrence_date: o.occurrenceDate,
        recurring_rule_id: r.id,
      });
      creados += 1;
    }
    await repo.upsert("recurring_rules", r.id, { generated_until: hasta });
    reglas += 1;
  }
  return { creados, reglas };
}
