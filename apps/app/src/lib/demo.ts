import type { Repository } from "@fincal/data";

/** Usuario ficticio del modo de demostración. Sus datos viven solo en memoria. */
export const DEMO_USER = "00000000-0000-4000-8000-00000000de30";
const CUENTA = "00000000-0000-4000-8000-00000000de31";

/**
 * Datos de ejemplo de las maquetas: saldo real S/ 4,250 − comprometido S/ 2,400 − reserva S/ 1,000
 * = puedes gastar S/ 850, con «hoy» en el jueves 3 de diciembre de 2026.
 * Se escriben en una base en memoria: nunca se guardan en el dispositivo ni se envían.
 */
export function cargarDemo(repo: Repository): void {
  const ya = (p: Promise<unknown>) => void p;
  ya(repo.upsert("profiles", DEMO_USER, { base_currency: "PEN", time_zone: "America/Lima", onboarding_done: true }));
  ya(repo.upsert("settings", DEMO_USER, { reserve_mode: "fixed", reserve_fixed_minor: 100000, cards_enabled: false }));
  ya(repo.upsert("accounts", CUENTA, { name: "Cuenta sueldo", kind: "banco", currency: "PEN", opening_balance_minor: 448000, opening_date: "2026-12-01", include_in_available: true }));
  const regla = (n: number, name: string, direction: string, amount: number, day: number, cat: string, primary = false) =>
    ya(repo.upsert("recurring_rules", `00000000-0000-4000-8000-0000000de4${n}0`, {
      name, direction, amount_minor: amount, currency: "PEN", source: "account", account_id: CUENTA,
      frequency: "monthly", interval: 1, by_month_day: day, weekend_policy: "keep",
      start_date: `2026-12-${String(day).padStart(2, "0")}`, status: "active", initial_status: "pending",
      category_id: `0fca0000-0000-4000-8000-000000000${cat}`, is_primary_income: primary, ...(direction === "income" ? { income_class: "ordinary" } : {}),
    }));
  regla(1, "Sueldo", "income", 520000, 15, "201", true);
  regla(2, "Alquiler", "expense", 150000, 5, "104");
  regla(3, "Seguro", "expense", 45000, 5, "106");
  regla(4, "Luz y agua", "expense", 18000, 10, "105");
  regla(5, "Cuota préstamo", "expense", 27000, 14, "10d");
  const gasto = (n: number, description: string, amount: number, date: string, cat: string) =>
    ya(repo.upsert("movements", `00000000-0000-4000-8000-0000000de5${n}0`, {
      direction: "expense", status: "done", description, amount_minor: amount, currency: "PEN", source: "account",
      account_id: CUENTA, due_date: date, done_date: date, affects_balance: true, category_id: `0fca0000-0000-4000-8000-000000000${cat}`,
    }));
  gasto(1, "Supermercado", 15000, "2026-12-02", "101");
  gasto(2, "Almuerzo", 8000, "2026-12-03", "102");
}
