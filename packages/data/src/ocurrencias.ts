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
 * - Reglas de préstamo (R16, E15): cada cuota se guarda como un grupo (group_id): la transferencia
 *   de capital al préstamo y los gastos de interés y de comisión. El gasto de interés (o, si no hay,
 *   el de comisión) lleva la regla y la fecha nominal; generated_until evita que el motor la vuelva
 *   a calcular en memoria. Una cuota sin desglose es todo capital (undivided).
 */
import { addDays, endOfMonth, occurrences, type CivilDate } from "@fincal/engine";
import { occurrenceId, uuidv5 } from "./ids.ts";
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

/** Con `soloRegla`, genera solo esa regla (por ejemplo, la cuota de un préstamo recién creado). */
export async function generarOcurrencias(repo: Repository, hoy: CivilDate, soloRegla?: string): Promise<Generacion> {
  const horizonte = unAnoDespues(hoy);
  let creados = 0;
  let reglas = 0;
  for (const r of repo.list("recurring_rules")) {
    if (r.status !== "active" || (soloRegla !== undefined && r.id !== soloRegla)) continue;
    const hasta = typeof r.end_date === "string" && r.end_date < horizonte ? r.end_date : horizonte;
    const generado = typeof r.generated_until === "string" ? r.generated_until : null;
    if (generado !== null && generado >= hasta) continue;
    const regla = toTemplate(r).rule;
    const desde = generado === null ? regla.startDate : addDays(generado, 1);
    const campo = (k: string) => r[k] ?? null;
    for (const o of occurrences(regla, desde, hasta)) {
      const id = await occurrenceId(r.id, o.occurrenceDate);
      if (repo.has("movements", id)) continue;
      if (typeof r.liability_id === "string") {
        creados += await cuotaDePrestamo(repo, r, o.occurrenceDate, o.dueDate, id);
        continue;
      }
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

const NS_PRESTAMO = "6f1c2c38-8b0a-5c3e-9d1f-7a4b2e9c0d15";

/** Guarda una cuota de préstamo: capital (transferencia) + interés + comisión, en un grupo. */
async function cuotaDePrestamo(repo: Repository, r: Record<string, unknown> & { id: string }, fecha: string, vence: string, idPrincipal: string): Promise<number> {
  const grupo = await uuidv5(NS_PRESTAMO, `grupo:${r.id}:${fecha}`);
  const capital = Number(r.principal_minor ?? 0);
  const interes = Number(r.interest_minor ?? 0);
  const comision = Number(r.fee_minor ?? 0);
  const total = Number(r.amount_minor ?? 0);
  // Sin desglose: la persona solo conoce el total (interés y comisión vacíos, no en cero). La base
  // exige capital + interés + comisión = cuota, así que el capital guardado es el total (R16).
  const sinDesglose = (r.interest_minor === null || r.interest_minor === undefined) && (r.fee_minor === null || r.fee_minor === undefined);
  const estado = r.initial_status === "planned" ? "planned" : "pending";
  const comun = { due_date: vence, group_id: grupo };
  let creados = 0;
  const partes: { id: string; monto: number; clase: "interest" | "fee" }[] = [];
  if (interes > 0) partes.push({ id: idPrincipal, monto: interes, clase: "interest" });
  if (comision > 0) partes.push({ id: partes.length === 0 ? idPrincipal : await uuidv5(NS_PRESTAMO, `comision:${r.id}:${fecha}`), monto: comision, clase: "fee" });
  const capitalId = await uuidv5(NS_PRESTAMO, `capital:${r.id}:${fecha}`);
  const montoCapital = sinDesglose ? total || capital : capital;
  if (montoCapital > 0 && !repo.has("transfers", capitalId)) {
    await repo.upsert("transfers", capitalId, {
      ...comun, kind: "loan_principal", status: estado, from_account_id: String(r.account_id), to_liability_id: String(r.liability_id),
      amount_from_minor: montoCapital, amount_to_minor: montoCapital, currency_from: String(r.currency), currency_to: String(r.currency),
      ...(sinDesglose ? { undivided: true } : {}),
    });
    creados += 1;
  }
  for (const [i, parte] of partes.entries()) {
    if (repo.has("movements", parte.id)) continue;
    await repo.upsert("movements", parte.id, {
      ...comun, currency: String(r.currency), direction: "expense", status: estado, amount_minor: parte.monto, source: "account", account_id: String(r.account_id),
      liability_id: String(r.liability_id), charge_kind: parte.clase, description: `${String(r.name ?? "Préstamo")} · ${parte.clase === "interest" ? "interés" : "comisión"}`,
      ...(typeof r.category_id === "string" ? { category_id: r.category_id } : { category_id: "0fca0000-0000-4000-8000-00000000010c" }),
      // Solo una parte lleva la regla y la fecha nominal (único por regla y fecha).
      ...(i === 0 ? { recurring_rule_id: r.id, occurrence_date: fecha } : {}),
    });
    creados += 1;
  }
  return creados;
}
