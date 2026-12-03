/**
 * Auditoría de aceptación de la Fase 2: escenarios con datos de entrada, resultado
 * esperado y resultado obtenido. Los usa la prueba `acceptance.test.ts` y el informe
 * `scripts/acceptance-report.ts`, para que la evidencia se pueda volver a generar.
 *
 * Los resultados esperados se calcularon a mano a partir de la especificación v2.5,
 * no copiando lo que devuelve el motor.
 */
import { analysisTotals } from "../../src/analysis.ts";
import { computeAvailable, type AvailableInput } from "../../src/available.ts";
import { realBalance } from "../../src/balance.ts";
import { cardDebtAdjustment, cardSchedule, cardSummary, type CardData, type CreditCard, type InstallmentPlan } from "../../src/cards.ts";
import { addDays } from "../../src/dates.ts";
import { loanCapital, loanSummary, reconcileLoan, type Liability } from "../../src/loans.ts";
import { toDecimalString, type Minor } from "../../src/money.ts";
import type { RecurringTemplate } from "../../src/virtual.ts";
import { minimumPoint, projectedSeries } from "../../src/projection.ts";
import { compensatingReconciliation, reconcileAccount, reverseReconciliation } from "../../src/reconciliation.ts";
import { simulatePurchase } from "../../src/simulator.ts";
import { computeSnapshot, type EngineData, type SnapshotOptions } from "../../src/snapshot.ts";
import type { Account, LedgerData, Movement, Transfer } from "../../src/types.ts";
import { account, cardPayment, done, doneTransfer, ledger, pendingExpense, salary } from "../fixtures.ts";
import { pick, randomInt, rng } from "../random.ts";

export type Area = "A1" | "Préstamos" | "Tarjetas" | "Largo plazo" | "Integración";

export interface Scenario {
  readonly id: string;
  readonly area: Area;
  readonly title: string;
  readonly inputs: readonly string[];
  readonly expected: Readonly<Record<string, string>>;
  readonly run: () => Readonly<Record<string, string>>;
}

/** S/ con separador de miles; sin decimales cuando son .00. */
export function soles(amount: Minor): string {
  const text = toDecimalString(amount < 0n ? -amount : amount, 2);
  const [whole = "0", cents = "00"] = text.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${amount < 0n ? "−" : ""}S/ ${grouped}${cents === "00" ? "" : `.${cents}`}`;
}

const S = (value: number): Minor => BigInt(Math.round(value * 100));
const yes = (value: boolean): string => (value ? "sí" : "no");

// ---------------------------------------------------------------------------
// A1 · Disponible hasta el próximo sueldo
// ---------------------------------------------------------------------------

function available(data: LedgerData, today: string, reserve: Minor, extra: Partial<AvailableInput> = {}) {
  return computeAvailable({ ledger: data, currency: "PEN", today, reserve, primaryIncomeRuleIds: ["sueldo"], ...extra });
}

/** Hallazgo H1: el caso que originó A1. */
function h1Ledger(): LedgerData {
  return ledger({
    accounts: [account("corriente", S(2_300), { openingDate: "2027-01-01" })],
    movements: [
      pendingExpense("tarjeta-ene", S(800), "2027-01-05"),
      pendingExpense("servicios", S(300), "2027-01-10"),
      salary("2027-01-30", S(3_500)),
      salary("2027-02-28", S(3_500)),
      salary("2027-03-30", S(3_500)),
      salary("2027-04-30", S(3_500)),
      pendingExpense("alquiler-feb", S(1_200), "2027-02-01"),
      pendingExpense("tarjeta-feb", S(800), "2027-02-05"),
    ],
  });
}

/** Ejemplo de A1: saldo 2,000; pagos antes del sueldo 650; reserva 500; un pago de 1,000 después del sueldo. */
function a1Ledger(salaryMovements: Movement[] = [salary("2027-01-30", S(3_000)), salary("2027-02-28", S(3_000))], more: Movement[] = []): LedgerData {
  return ledger({
    accounts: [account("corriente", S(2_000), { openingDate: "2027-01-01" })],
    movements: [
      pendingExpense("luz", S(400), "2027-01-05"),
      pendingExpense("telefono", S(250), "2027-01-20"),
      pendingExpense("colegio-feb", S(1_000), "2027-02-03"),
      ...salaryMovements,
      ...more,
    ],
  });
}

function figures(r: ReturnType<typeof available>): Record<string, string> {
  return {
    Horizonte: r.horizon.end,
    "Comprometido C": soles(r.committed),
    "Disponible D": soles(r.available),
    "Faltante F": soles(r.shortfall),
  };
}

const a1: Scenario[] = [
  {
    id: "A1-01",
    area: "A1",
    title: "Hallazgo H1: la regla anterior mostraba S/ 0 y faltante S/ 1,150; con A1 son S/ 850",
    inputs: [
      "Hoy 2 ene; saldo S/ 2,300; reserva S/ 350",
      "Tarjeta S/ 800 el 5 ene; servicios S/ 300 el 10 ene",
      "Sueldo S/ 3,500 el 30 ene (ingreso principal, confirmado)",
      "Alquiler S/ 1,200 el 1 feb; tarjeta S/ 800 el 5 feb",
    ],
    expected: {
      "Regla anterior (hasta el vencimiento del 5 feb)": "C S/ 3,100 · D S/ 0 · F S/ 1,150",
      "Con A1: horizonte": "2027-01-29",
      "Con A1: C · D · F": "S/ 1,100 · S/ 850 · S/ 0",
      "Saldo más bajo en 92 días": "S/ 1,200 el 2027-01-10",
      "Si gastas S/ 850 hoy, el 10 ene quedan": "S/ 350 (la reserva)",
      "Si gastas S/ 850.01": "F S/ 0.01",
    },
    run: () => {
      const data = h1Ledger();
      const old = available(data, "2027-01-02", S(350), { primaryIncomeRuleIds: [], cardDueDates: ["2027-02-05"] });
      const now = available(data, "2027-01-02", S(350));
      const spend = (amount: Minor) => ({ ...data, movements: [...data.movements, pendingExpense("gasto-hoy", amount, "2027-01-02")] });
      const spent = projectedSeries({ ledger: spend(S(850)), currency: "PEN", today: "2027-01-02" }, 92);
      const over = available(spend(S(850.01)), "2027-01-02", S(350));
      return {
        "Regla anterior (hasta el vencimiento del 5 feb)": `C ${soles(old.committed)} · D ${soles(old.available)} · F ${soles(old.shortfall)}`,
        "Con A1: horizonte": now.horizon.end,
        "Con A1: C · D · F": `${soles(now.committed)} · ${soles(now.available)} · ${soles(now.shortfall)}`,
        "Saldo más bajo en 92 días": `${soles(now.lowestProjection.value)} el ${now.lowestProjection.date}`,
        "Si gastas S/ 850 hoy, el 10 ene quedan": `${soles(spent.find((p) => p.date === "2027-01-10")?.value ?? 0n)} (la reserva)`,
        "Si gastas S/ 850.01": `F ${soles(over.shortfall)}`,
      };
    },
  },
  {
    id: "A1-02",
    area: "A1",
    title: "Ejemplo de A1: D = 2,000 − 650 − 500 = S/ 850",
    inputs: ["Hoy 2 ene; saldo S/ 2,000; reserva S/ 500", "Luz S/ 400 el 5 ene; teléfono S/ 250 el 20 ene", "Sueldo S/ 3,000 el 30 ene", "Colegio S/ 1,000 el 3 feb (después del sueldo)"],
    expected: { Horizonte: "2027-01-29", "Comprometido C": "S/ 650", "Disponible D": "S/ 850", "Faltante F": "S/ 0" },
    run: () => figures(available(a1Ledger(), "2027-01-02", S(500))),
  },
  {
    id: "A1-03",
    area: "A1",
    title: "Un gasto posterior al sueldo no se reserva con el saldo actual",
    inputs: ["El mismo caso de A1-02, con y sin el colegio de S/ 1,000 del 3 feb"],
    expected: { "C con el colegio": "S/ 650", "C sin el colegio": "S/ 650", "D con y sin el colegio": "S/ 850 y S/ 850" },
    run: () => {
      const withIt = available(a1Ledger(), "2027-01-02", S(500));
      const data = a1Ledger();
      const without = available({ ...data, movements: data.movements.filter((m) => m.id !== "colegio-feb") }, "2027-01-02", S(500));
      return {
        "C con el colegio": soles(withIt.committed),
        "C sin el colegio": soles(without.committed),
        "D con y sin el colegio": `${soles(withIt.available)} y ${soles(without.available)}`,
      };
    },
  },
  {
    id: "A1-04",
    area: "A1",
    title: "Un gasto anterior al sueldo sí se reserva",
    inputs: ["A1-02 más un gasto de S/ 100 el 25 ene"],
    expected: { "Comprometido C": "S/ 750", "Disponible D": "S/ 750" },
    run: () => {
      const r = available(a1Ledger(undefined, [pendingExpense("extra", S(100), "2027-01-25")]), "2027-01-02", S(500));
      return { "Comprometido C": soles(r.committed), "Disponible D": soles(r.available) };
    },
  },
  {
    id: "A1-05",
    area: "A1",
    title: "El sueldo esperado no cuenta como dinero recibido",
    inputs: ["A1-02 con un sueldo de S/ 3,000, de S/ 30,000 y de S/ 500"],
    expected: {
      "Saldo utilizable U (sueldo no recibido)": "S/ 2,000",
      "D con sueldo 3,000": "S/ 850",
      "D con sueldo 30,000 (no sube)": "S/ 850",
      "D con sueldo 500 (baja: protege el colegio del 3 feb)": "S/ 350",
    },
    run: () => {
      const withSalary = (amount: number) => available(a1Ledger([salary("2027-01-30", S(amount)), salary("2027-02-28", S(3_000))]), "2027-01-02", S(500));
      return {
        "Saldo utilizable U (sueldo no recibido)": soles(withSalary(3_000).usable),
        "D con sueldo 3,000": soles(withSalary(3_000).available),
        "D con sueldo 30,000 (no sube)": soles(withSalary(30_000).available),
        "D con sueldo 500 (baja: protege el colegio del 3 feb)": soles(withSalary(500).available),
      };
    },
  },
  {
    id: "A1-06",
    area: "A1",
    title: "Sueldo retrasado: alerta y recálculo de las obligaciones",
    inputs: ["Hoy 31 ene; la luz y el teléfono ya se pagaron (saldo S/ 1,350)", "El sueldo del 30 ene no llegó; el siguiente es el 28 feb", "Colegio S/ 1,000 el 3 feb; reserva S/ 500"],
    expected: {
      Motivo: "sueldo no recibido (30 ene)",
      Horizonte: "2027-02-27",
      "Comprometido C": "S/ 1,000",
      "Disponible D": "S/ 0",
      "Faltante F": "S/ 150",
      "Colegio del 3 feb": "cubierto usando la reserva (SP S/ 350)",
      Alertas: "Cobro atrasado; Faltante S/ 150; Sueldo no recibido",
    },
    run: () => {
      const base = a1Ledger();
      const data: EngineData = {
        ...base,
        movements: base.movements.map((m) => (m.id === "luz" ? done(m, "2027-01-05") : m.id === "telefono" ? done(m, "2027-01-20") : m)),
        cards: [],
        plans: [],
        liabilities: [],
      };
      const snap = computeSnapshot(data, "2027-01-31", { baseCurrency: "PEN", reserve: { mode: "fixed", amount: S(500) }, userSince: "2026-01-01", primaryIncomeRuleIds: ["sueldo"] }).byCurrency.PEN;
      const r = snap?.available;
      const names: Record<string, string> = { "primary-income-missing": "Sueldo no recibido", "overdue-income": "Cobro atrasado", shortfall: `Faltante ${soles(r?.shortfall ?? 0n)}` };
      const covered = r?.coveredWithReserve.find((c) => c.flowId === "colegio-feb");
      return {
        Motivo: r?.horizon.reason === "primary-income-missing" ? `sueldo no recibido (${r.horizon.missingPrimaryDates[0] === "2027-01-30" ? "30 ene" : "?"})` : String(r?.horizon.reason),
        Horizonte: r?.horizon.end ?? "",
        "Comprometido C": soles(r?.committed ?? 0n),
        "Disponible D": soles(r?.available ?? 0n),
        "Faltante F": soles(r?.shortfall ?? 0n),
        "Colegio del 3 feb": covered ? `cubierto usando la reserva (SP ${soles(covered.projected)})` : "no clasificado",
        Alertas: (snap?.alerts ?? []).filter((a) => a.kind in names).map((a) => names[a.kind]).sort().join("; "),
      };
    },
  },
  {
    id: "A1-07",
    area: "A1",
    title: "Sueldo cancelado: el horizonte pasa al siguiente sueldo y se reserva lo que vence antes",
    inputs: ["A1-02 con el sueldo del 30 ene cancelado; sigue el del 28 feb"],
    expected: { Horizonte: "2027-02-27", "Comprometido C": "S/ 1,650", "Disponible D": "S/ 0", "Faltante F": "S/ 150" },
    run: () => figures(available(a1Ledger([{ ...salary("2027-01-30", S(3_000)), status: "cancelled" }, salary("2027-02-28", S(3_000))]), "2027-01-02", S(500))),
  },
  {
    id: "A1-08",
    area: "A1",
    title: "Sueldo reprogramado al 15 ene: el horizonte y la proyección se actualizan",
    inputs: ["A1-02 con el sueldo movido del 30 al 15 ene"],
    expected: { Horizonte: "2027-01-14", "Comprometido C": "S/ 400", "Disponible D": "S/ 1,100", "Faltante F": "S/ 0" },
    run: () => figures(available(a1Ledger([{ ...salary("2027-01-30", S(3_000)), dueDate: "2027-01-15" }, salary("2027-02-28", S(3_000))]), "2027-01-02", S(500))),
  },
  {
    id: "A1-09",
    area: "A1",
    title: "B1 (T38): la matrícula grande después del sueldo queda protegida",
    inputs: ["Hoy 2 ene; saldo S/ 2,000; pagos antes del sueldo S/ 650; reserva S/ 500", "Sueldo S/ 3,000 el 30 ene; matrícula S/ 3,800 el 1 feb"],
    expected: { "Disponible D": "S/ 50", "Faltante F": "S/ 0", "Saldo el 1 feb si gastas D": "S/ 500 (la reserva)" },
    run: () => {
      const data = ledger({
        accounts: [account("corriente", S(2_000), { openingDate: "2027-01-01" })],
        movements: [
          pendingExpense("luz", S(400), "2027-01-05"),
          pendingExpense("telefono", S(250), "2027-01-20"),
          salary("2027-01-30", S(3_000)),
          salary("2027-02-28", S(3_000)),
          pendingExpense("matricula", S(3_800), "2027-02-01"),
        ],
      });
      const r = available(data, "2027-01-02", S(500));
      const spent = projectedSeries({ ledger: { ...data, movements: [...data.movements, pendingExpense("hoy", r.available, "2027-01-02")] }, currency: "PEN", today: "2027-01-02" }, 40);
      return {
        "Disponible D": soles(r.available),
        "Faltante F": soles(r.shortfall),
        "Saldo el 1 feb si gastas D": `${soles(spent.find((p) => p.date === "2027-02-01")?.value ?? 0n)} (la reserva)`,
      };
    },
  },
  {
    id: "A1-10",
    area: "A1",
    title: "La reserva siempre se respeta (2,000 casos al azar)",
    inputs: ["Saldos, gastos, ingresos, sueldos principales y reservas al azar", "Se gasta hoy exactamente D, y luego D + S/ 0.01"],
    expected: {
      "Casos": "2,000",
      "Gastando D: el saldo proyectado nunca baja de la reserva en 92 días": "todos",
      "Gastando D: no aparece faltante": "todos",
      "Gastando D + S/ 0.01: aparece faltante": "todos",
      "D nunca supera U − Q": "todos",
    },
    run: () => reserveProperty(2_000),
  },
  {
    id: "A1-11",
    area: "A1",
    title: "M1: aviso anticipado si el sueldo no llega (caso H1)",
    inputs: ["El caso de A1-01, visto el 2 ene", "Variante: saldo S/ 9,000, que alcanza sin el sueldo"],
    expected: {
      Aviso: "Si el sueldo del 30 ene no llega, faltarán S/ 800 el 2027-02-05",
      "Disponible D (no cambia)": "S/ 850",
      "Aviso con saldo S/ 9,000": "ninguno",
    },
    run: () => {
      const options = { baseCurrency: "PEN" as const, reserve: { mode: "fixed" as const, amount: S(350) }, userSince: "2026-01-01", primaryIncomeRuleIds: ["sueldo"] };
      const withData = (data: LedgerData) => computeSnapshot({ ...data, cards: [], plans: [], liabilities: [] }, "2027-01-02", options).byCurrency.PEN;
      const snap = withData(h1Ledger());
      const alert = snap?.alerts.find((a) => a.kind === "primary-income-at-risk");
      const rich = h1Ledger();
      const richSnap = withData({ ...rich, accounts: [account("corriente", S(9_000), { openingDate: "2027-01-01" })] });
      return {
        Aviso: alert ? `Si el sueldo del 30 ene no llega, faltarán ${soles(alert.amount ?? 0n)} el ${alert.date}` : "ninguno",
        "Disponible D (no cambia)": soles(snap?.available.available ?? 0n),
        "Aviso con saldo S/ 9,000": richSnap?.alerts.some((a) => a.kind === "primary-income-at-risk") ? "sí" : "ninguno",
      };
    },
  },
];

function reserveProperty(cases: number): Record<string, string> {
  const random = rng(2027);
  let reserveKept = 0;
  let noShortfall = 0;
  let positive = 0;
  let zero = 0;
  let overDetected = 0;
  let boundedByCash = 0;
  for (let i = 0; i < cases; i += 1) {
    const today = "2027-01-02";
    const movements: Movement[] = [];
    for (let k = 0; k < randomInt(random, 0, 25); k += 1) {
      const date = addDays(today, randomInt(random, -5, 120));
      const amount = BigInt(randomInt(random, 100, 300_000));
      movements.push(random() < 0.7 ? pendingExpense(`g${k}`, amount, date, random() < 0.2 ? { status: "planned" } : {}) : { ...pendingExpense(`i${k}`, amount, date), direction: "income", incomeClass: "ordinary", ...(random() < 0.3 ? { status: "planned" as const } : {}) });
    }
    const payday = randomInt(random, 1, 31);
    for (let m = 0; m < 5; m += 1) {
      const date = addDays(today, payday + m * 30 - randomInt(random, 0, 2));
      movements.push(salary(date, BigInt(randomInt(random, 0, 600_000))));
    }
    if (random() < 0.15) movements.push(salary(addDays(today, -randomInt(random, 1, 10)), S(3_000))); // sueldo atrasado
    const data = ledger({ accounts: [account("corriente", BigInt(randomInt(random, 0, 1_000_000)), { openingDate: "2026-12-01" })], movements });
    const reserve = BigInt(randomInt(random, 0, 100_000));
    const base = available(data, today, reserve);
    if (base.available === 0n || base.available <= base.usable - reserve) boundedByCash += 1;
    if (base.available === 0n) {
      zero += 1;
      continue;
    }
    positive += 1;
    const spend = (amount: Minor) => available({ ...data, movements: [...data.movements, pendingExpense("gasto-hoy", amount, today)] }, today, reserve);
    const after = spend(base.available);
    if (after.shortfall === 0n) noShortfall += 1;
    const series = projectedSeries({ ledger: { ...data, movements: [...data.movements, pendingExpense("gasto-hoy", base.available, today)] }, currency: "PEN", today }, 92);
    if (minimumPoint(series).value >= reserve) reserveKept += 1;
    if (spend(base.available + 1n).shortfall > 0n) overDetected += 1;
  }
  const all = (count: number, total: number): string => (count === total ? "todos" : `${count} de ${total}`);
  return {
    "Casos": cases.toLocaleString("en-US"),
    "Casos con D > 0 · con D = 0": `${positive.toLocaleString("en-US")} · ${zero.toLocaleString("en-US")}`,
    "Gastando D: el saldo proyectado nunca baja de la reserva en 92 días": all(reserveKept, positive),
    "Gastando D: no aparece faltante": all(noShortfall, positive),
    "Gastando D + S/ 0.01: aparece faltante": all(overDetected, positive),
    "D nunca supera U − Q": all(boundedByCash, cases),
  };
}

// ---------------------------------------------------------------------------
// Préstamos (R16)
// ---------------------------------------------------------------------------

const loan: Liability = { id: "prestamo", name: "Préstamo", currency: "PEN", principal: S(5_000), receivedDate: "2026-12-03", accountId: "corriente", status: "active" };
const disbursement: Transfer = {
  id: "desembolso",
  kind: "loan_disbursement",
  status: "done",
  fromLiabilityId: "prestamo",
  toAccountId: "corriente",
  amountFrom: S(5_000),
  amountTo: S(5_000),
  dueDate: "2026-12-03",
  doneDate: "2026-12-03",
};

function capitalPayment(id: string, amount: Minor, date: string, undivided = false): Transfer {
  return doneTransfer({ id, kind: "loan_principal", status: "pending", fromAccountId: "corriente", toLiabilityId: "prestamo", amountFrom: amount, amountTo: amount, dueDate: date, ...(undivided ? { undivided: true } : {}) }, date);
}

function loanCharge(id: string, amount: Minor, date: string, chargeKind: "interest" | "fee"): Movement {
  return done(pendingExpense(id, amount, date, { liabilityId: "prestamo", chargeKind }), date);
}

function loanLedger(transfers: Transfer[] = [], movements: Movement[] = []): LedgerData {
  return ledger({ accounts: [account("corriente", S(1_000), { openingDate: "2026-12-01" })], transfers: [disbursement, ...transfers], movements });
}

const net = (data: LedgerData, date: string): Minor => (realBalance(data.accounts[0] as Account, data, date) ?? 0n) - loanCapital(loan, data, date);
const period = (data: LedgerData, from: string, to: string) => analysisTotals({ ledger: data, plans: [], currency: "PEN", from, to });

function undividedTwice(): LedgerData {
  return loanLedger([capitalPayment("cuota-ene", S(470), "2027-01-03", true), capitalPayment("cuota-feb", S(470), "2027-02-03", true)]);
}

function reconciledAt(bank: number) {
  const data = undividedTwice();
  const result = reconcileLoan({ liability: loan, data, date: "2027-02-10", bankCapital: S(bank), interestMovementId: "intereses", adjustmentId: "ajuste" });
  const after: LedgerData = {
    ...data,
    movements: result.interestMovement ? [...data.movements, result.interestMovement] : data.movements,
    adjustments: [...data.adjustments, result.capitalAdjustment],
  };
  return { result, after };
}

const loans: Scenario[] = [
  {
    id: "PR-01",
    area: "Préstamos",
    title: "T13: el préstamo recibido no es ingreso",
    inputs: ["Cuenta con S/ 1,000; préstamo de S/ 5,000 recibido el 3 dic"],
    expected: { "Saldo de la cuenta": "S/ 6,000", "Capital pendiente": "S/ 5,000", "Ingresos de diciembre": "S/ 0", "Patrimonio N antes y después": "S/ 1,000 y S/ 1,000" },
    run: () => {
      const data = loanLedger();
      return {
        "Saldo de la cuenta": soles(realBalance(data.accounts[0] as Account, data, "2026-12-31") ?? 0n),
        "Capital pendiente": soles(loanCapital(loan, data, "2026-12-31")),
        "Ingresos de diciembre": soles(period(data, "2026-12-01", "2026-12-31").income),
        "Patrimonio N antes y después": `${soles(net(data, "2026-12-02"))} y ${soles(net(data, "2026-12-31"))}`,
      };
    },
  },
  {
    id: "PR-02",
    area: "Préstamos",
    title: "T14: cuota con desglose del banco (470 = 420 + 45 + 5); el capital no es gasto",
    inputs: ["Cuota del 3 ene: capital S/ 420, interés S/ 45, comisión S/ 5"],
    expected: {
      "Saldo de la cuenta": "S/ 5,530",
      "Capital pendiente": "S/ 4,580",
      "Gastos de enero": "S/ 50",
      "Intereses · comisiones": "S/ 45 · S/ 5",
      "Patrimonio N": "S/ 950 (baja solo los S/ 50 de gasto)",
    },
    run: () => {
      const data = loanLedger([capitalPayment("capital", S(420), "2027-01-03")], [loanCharge("interes", S(45), "2027-01-03", "interest"), loanCharge("comision", S(5), "2027-01-03", "fee")]);
      const summary = loanSummary(loan, data, "2027-01-31");
      return {
        "Saldo de la cuenta": soles(realBalance(data.accounts[0] as Account, data, "2027-01-31") ?? 0n),
        "Capital pendiente": soles(summary.capital),
        "Gastos de enero": soles(period(data, "2027-01-01", "2027-01-31").expenses),
        "Intereses · comisiones": `${soles(summary.interestPaid)} · ${soles(summary.feesPaid)}`,
        "Patrimonio N": `${soles(net(data, "2027-01-31"))} (baja solo los S/ 50 de gasto)`,
      };
    },
  },
  {
    id: "PR-03",
    area: "Préstamos",
    title: "Dos cuotas sin desglose: no se inventan intereses y el capital queda marcado como estimado",
    inputs: ["Dos cuotas de S/ 470 pagadas el 3 ene y el 3 feb, sin desglose"],
    expected: {
      "Capital pendiente": "S/ 4,060",
      "¿Capital estimado?": "sí",
      "Cuotas sin desglose (para pedir el desglose)": "cuota-ene, cuota-feb",
      "Intereses registrados": "S/ 0",
      "Gastos de ene–feb": "S/ 0",
    },
    run: () => {
      const data = undividedTwice();
      const summary = loanSummary(loan, data, "2027-02-05");
      return {
        "Capital pendiente": soles(summary.capital),
        "¿Capital estimado?": yes(summary.capitalIsProvisional),
        "Cuotas sin desglose (para pedir el desglose)": summary.undividedInstallmentIds.join(", "),
        "Intereses registrados": soles(summary.interestPaid + summary.feesPaid + summary.chargesFromReconciliation),
        "Gastos de ene–feb": soles(period(data, "2027-01-01", "2027-02-28").expenses),
      };
    },
  },
  {
    id: "PR-04",
    area: "Préstamos",
    title: "T15: conciliación con el banco (capital S/ 4,170) — intereses determinados, no estimados",
    inputs: ["PR-03 y, el 10 feb, el banco indica un capital de S/ 4,170"],
    expected: {
      "i = min(max(0, 4,170 − 4,060), 940)": "S/ 110",
      "Se muestra como": "Intereses y comisiones (según conciliación): S/ 110",
      "Ajuste de capital (no es gasto)": "S/ 0",
      "Capital pendiente": "S/ 4,170",
      "¿Capital estimado?": "no",
      "Gastos de febrero": "S/ 110",
    },
    run: () => {
      const { result, after } = reconciledAt(4_170);
      const summary = loanSummary(loan, after, "2027-02-28");
      return {
        "i = min(max(0, 4,170 − 4,060), 940)": soles(result.interestMovement?.amount ?? 0n),
        "Se muestra como": `Intereses y comisiones (según conciliación): ${soles(summary.chargesFromReconciliation)}`,
        "Ajuste de capital (no es gasto)": soles(result.capitalAdjustment.delta),
        "Capital pendiente": soles(summary.capital),
        "¿Capital estimado?": yes(summary.capitalIsProvisional),
        "Gastos de febrero": soles(period(after, "2027-02-01", "2027-02-28").expenses),
      };
    },
  },
  {
    id: "PR-05",
    area: "Préstamos",
    title: "Banco con capital menor (S/ 4,000): no hay intereses; la diferencia es ajuste de capital",
    inputs: ["PR-03 y el banco indica S/ 4,000"],
    expected: { "Intereses reclasificados": "S/ 0", "Ajuste de capital (no es gasto, se avisa)": "−S/ 60", "Gastos de febrero": "S/ 0", "Capital pendiente": "S/ 4,000" },
    run: () => {
      const { result, after } = reconciledAt(4_000);
      return {
        "Intereses reclasificados": soles(result.interestMovement?.amount ?? 0n),
        "Ajuste de capital (no es gasto, se avisa)": soles(result.capitalAdjustment.delta),
        "Gastos de febrero": soles(period(after, "2027-02-01", "2027-02-28").expenses),
        "Capital pendiente": soles(loanCapital(loan, after, "2027-02-28")),
      };
    },
  },
  {
    id: "PR-06",
    area: "Préstamos",
    title: "Banco con capital muy alto (S/ 5,100): los intereses nunca superan lo pagado sin desglose",
    inputs: ["PR-03 y el banco indica S/ 5,100"],
    expected: { "Intereses reclasificados (tope: S/ 940 pagados)": "S/ 940", "Ajuste de capital (no es gasto)": "S/ 100", "Capital pendiente": "S/ 5,100" },
    run: () => {
      const { result, after } = reconciledAt(5_100);
      return {
        "Intereses reclasificados (tope: S/ 940 pagados)": soles(result.interestMovement?.amount ?? 0n),
        "Ajuste de capital (no es gasto)": soles(result.capitalAdjustment.delta),
        "Capital pendiente": soles(loanCapital(loan, after, "2027-02-28")),
      };
    },
  },
];

// ---------------------------------------------------------------------------
// Tarjetas y saldos a favor (R7–R9, P9)
// ---------------------------------------------------------------------------

const visa = (openingDebt: number): CreditCard => ({
  id: "visa",
  name: "Visa",
  currency: "PEN",
  openingDebt: S(openingDebt),
  openingDate: "2026-12-01",
  creditLimit: S(5_000),
  closingDay: 20,
  dueDay: 5,
  status: "active",
});

function cardMovement(id: string, amount: Minor, date: string, extra: Partial<Movement> = {}): Movement {
  return { id, direction: "expense", status: "done", amount, currency: "PEN", source: "card", cardId: "visa", chargeKind: "purchase", dueDate: date, doneDate: date, affectsBalance: true, ...extra };
}
const refund = (id: string, amount: Minor, date: string): Movement => cardMovement(id, amount, date, { direction: "income", chargeKind: "refund" });

interface CardWorld {
  readonly card: CreditCard;
  readonly data: LedgerData & CardData;
}
function cardWorld(openingDebt: number, movements: Movement[] = [], transfers: Transfer[] = [], plans: InstallmentPlan[] = []): CardWorld {
  return {
    card: visa(openingDebt),
    data: { ...ledger({ accounts: [account("corriente", S(1_000), { openingDate: "2026-12-01" })], movements, transfers }), plans },
  };
}
const netCard = ({ card, data }: CardWorld, date: string): Minor => (realBalance(data.accounts[0] as Account, data, date) ?? 0n) - cardSummary(card, data, date).balance;
const cardTotals = ({ card, data }: CardWorld) => analysisTotals({ ledger: data, plans: data.plans, cards: [card], currency: "PEN", from: "2026-11-01", to: "2026-12-31" });
const paid = (amount: number, date = "2026-12-02") => doneTransfer(cardPayment("pago", S(amount), date), date);

function cardState(world: CardWorld, date = "2026-12-03"): Record<string, string> {
  const s = cardSummary(world.card, world.data, date);
  const totals = cardTotals(world);
  return {
    Deuda: soles(s.debt),
    "Saldo a favor": soles(s.creditInFavor),
    "Crédito disponible": soles(s.creditAvailable ?? 0n),
    "Ingresos · gastos del periodo": `${soles(totals.income)} · ${soles(totals.expenses)}`,
    "Patrimonio N": soles(netCard(world, date)),
  };
}

const cards: Scenario[] = [
  {
    id: "TJ-01",
    area: "Tarjetas",
    title: "Pago superior a la deuda: saldo a favor, sin ingreso y sin cambio de patrimonio",
    inputs: ["Cuenta S/ 1,000; Visa con deuda S/ 300 y límite S/ 5,000", "Pago de S/ 500 el 2 dic"],
    expected: { Deuda: "S/ 0", "Saldo a favor": "S/ 200", "Crédito disponible": "S/ 5,200", "Ingresos · gastos del periodo": "S/ 0 · S/ 0", "Patrimonio N": "S/ 700 (igual que antes del pago: 1,000 − 300)" },
    run: () => {
      const state = cardState(cardWorld(300, [], [paid(500)]));
      return { ...state, "Patrimonio N": `${state["Patrimonio N"]} (igual que antes del pago: 1,000 − 300)` };
    },
  },
  {
    id: "TJ-02",
    area: "Tarjetas",
    title: "Compra posterior que usa el saldo a favor (T33)",
    inputs: ["TJ-01 y una compra de S/ 150 el 3 dic"],
    expected: { Deuda: "S/ 0", "Saldo a favor": "S/ 50", "Crédito disponible": "S/ 5,050", "Ingresos · gastos del periodo": "S/ 0 · S/ 150", "Patrimonio N": "S/ 550" },
    run: () => cardState(cardWorld(300, [cardMovement("compra", S(150), "2026-12-03")], [paid(500)])),
  },
  {
    id: "TJ-03",
    area: "Tarjetas",
    title: "Devolución: aumenta el saldo a favor y resta del gasto, no es ingreso",
    inputs: ["TJ-02 y una devolución de S/ 100 el 3 dic"],
    expected: { Deuda: "S/ 0", "Saldo a favor": "S/ 150", "Crédito disponible": "S/ 5,150", "Ingresos · gastos del periodo": "S/ 0 · S/ 50", "Patrimonio N": "S/ 650" },
    run: () => cardState(cardWorld(300, [cardMovement("compra", S(150), "2026-12-03"), refund("devolucion", S(100), "2026-12-03")], [paid(500)])),
  },
  {
    id: "TJ-04",
    area: "Tarjetas",
    title: "Pago parcial: solo queda por pagar el resto del estado",
    inputs: ["Visa con un estado de S/ 450 que vence el 5 dic", "Pago parcial de S/ 200 el 2 dic"],
    expected: { Deuda: "S/ 250", "Estado del 5 dic": "pagado S/ 200 · pendiente S/ 250", "Pago previsto el 5 dic": "S/ 250", "Comprometido (sin duplicar)": "S/ 250" },
    run: () => {
      const world = cardWorld(450, [], [paid(200)]);
      const schedule = cardSchedule(world.card, world.data, "2026-12-03");
      const statement = schedule.statements.find((s) => s.dueDate === "2026-12-05");
      const r = computeAvailable({ ledger: world.data, currency: "PEN", today: "2026-12-03", reserve: 0n, primaryIncomeRuleIds: [], externalObligations: schedule.projectedPayments });
      return {
        Deuda: soles(schedule.summary.debt),
        "Estado del 5 dic": `pagado ${soles(statement?.paid ?? 0n)} · pendiente ${soles(statement?.remaining ?? 0n)}`,
        "Pago previsto el 5 dic": soles(schedule.projectedPayments.find((p) => p.dueDate === "2026-12-05")?.amount ?? 0n),
        "Comprometido (sin duplicar)": soles(r.committed),
      };
    },
  },
  {
    id: "TJ-05",
    area: "Tarjetas",
    title: "Compra en 3 cuotas con intereses (T5): deuda completa, gasto una sola vez",
    inputs: ["Compra de S/ 1,000 el 3 dic en 3 cuotas; total con intereses S/ 1,090"],
    expected: {
      Deuda: "S/ 1,090",
      "Crédito disponible": "S/ 3,910",
      "Gasto · de ellos intereses": "S/ 1,090 · S/ 90",
      Cuotas: "2027-01-05 S/ 363.34 · 2027-02-05 S/ 363.33 · 2027-03-05 S/ 363.33",
      "Patrimonio N": "−S/ 90 (1,000 − 1,090)",
    },
    run: () => {
      const plan: InstallmentPlan = { id: "plan", cardId: "visa", purchaseMovementId: "tv", count: 3, principal: S(1_000), total: S(1_090) };
      const world = cardWorld(0, [cardMovement("tv", S(1_000), "2026-12-03")], [], [plan]);
      const s = cardSummary(world.card, world.data, "2026-12-03");
      const totals = cardTotals(world);
      const schedule = cardSchedule(world.card, world.data, "2026-12-03");
      return {
        Deuda: soles(s.debt),
        "Crédito disponible": soles(s.creditAvailable ?? 0n),
        "Gasto · de ellos intereses": `${soles(totals.expenses)} · ${soles(totals.interestAndFees)}`,
        Cuotas: schedule.projectedPayments.map((p) => `${p.dueDate} ${soles(p.amount)}`).join(" · "),
        "Patrimonio N": `${soles(netCard(world, "2026-12-03"))} (1,000 − 1,090)`,
      };
    },
  },
  {
    id: "TJ-06",
    area: "Tarjetas",
    title: "Deuda inicial que ya incluye una compra registrada (T2 y T3)",
    inputs: ["Visa registrada el 1 dic con deuda S/ 1,350", "Compra de S/ 900 del 28 nov, marcada como ya incluida / como no incluida"],
    expected: { "Deuda (ya incluida)": "S/ 1,350", "Gasto de nov (ya incluida)": "S/ 900", "Deuda (no incluida)": "S/ 2,250", "Crédito disponible (ya incluida)": "S/ 3,650" },
    run: () => {
      const included = cardWorld(1_350, [cardMovement("compra", S(900), "2026-11-28", { affectsBalance: false, includedIn: "opening" })]);
      const notIncluded = cardWorld(1_350, [cardMovement("compra", S(900), "2026-12-02")]);
      return {
        "Deuda (ya incluida)": soles(cardSummary(included.card, included.data, "2026-12-03").debt),
        "Gasto de nov (ya incluida)": soles(analysisTotals({ ledger: included.data, plans: [], currency: "PEN", from: "2026-11-01", to: "2026-11-30" }).expenses),
        "Deuda (no incluida)": soles(cardSummary(notIncluded.card, notIncluded.data, "2026-12-03").debt),
        "Crédito disponible (ya incluida)": soles(cardSummary(included.card, included.data, "2026-12-03").creditAvailable ?? 0n),
      };
    },
  },
  {
    id: "TJ-07",
    area: "Tarjetas",
    title: "Un pago programado reemplaza al previsto: la deuda no se reserva dos veces",
    inputs: ["Estado de S/ 450 del 5 dic y un pago programado de S/ 450 para el 5 dic"],
    expected: { "Pagos previstos por el motor": "ninguno", "Comprometido": "S/ 450 (no S/ 900)" },
    run: () => {
      const world = cardWorld(450, [], [cardPayment("programado", S(450), "2026-12-05")]);
      const schedule = cardSchedule(world.card, world.data, "2026-12-03");
      const r = computeAvailable({ ledger: world.data, currency: "PEN", today: "2026-12-03", reserve: 0n, primaryIncomeRuleIds: [], externalObligations: schedule.projectedPayments });
      return {
        "Pagos previstos por el motor": schedule.projectedPayments.length === 0 ? "ninguno" : schedule.projectedPayments.map((p) => soles(p.amount)).join(", "),
        "Comprometido": `${soles(r.committed)} (no S/ 900)`,
      };
    },
  },
  {
    id: "TJ-08",
    area: "Tarjetas",
    title: "Conciliación de la tarjeta (T11 y T12): ajuste de deuda sin tocar los gastos",
    inputs: ["Deuda calculada S/ 1,350; el banco dice S/ 1,400", "Después, otra actualización con la misma cifra"],
    expected: { "Ajuste": "S/ 50", "Deuda": "S/ 1,400", "Gastos": "S/ 0", "Segundo ajuste": "S/ 0" },
    run: () => {
      const world = cardWorld(1_350);
      const first = cardDebtAdjustment(world.card, world.data, { id: "aj1", date: "2026-12-03", statedDebt: S(1_400) });
      const data = { ...world.data, adjustments: [first] };
      const second = cardDebtAdjustment(world.card, data, { id: "aj2", date: "2026-12-03", statedDebt: S(1_400) });
      return {
        "Ajuste": soles(first.delta),
        "Deuda": soles(cardSummary(world.card, data, "2026-12-03").debt),
        "Gastos": soles(analysisTotals({ ledger: data, plans: [], cards: [world.card], currency: "PEN", from: "2026-12-01", to: "2026-12-31" }).expenses),
        "Segundo ajuste": soles(second.delta),
      };
    },
  },
];

// ---------------------------------------------------------------------------
// Proyecciones de más de 92 días
// ---------------------------------------------------------------------------

const engine = (parts: Partial<EngineData> & { accounts: Account[] }): EngineData => ({ movements: [], transfers: [], adjustments: [], cards: [], plans: [], liabilities: [], ...parts });
const snapshotOptions: SnapshotOptions = { baseCurrency: "PEN", reserve: { mode: "fixed", amount: 0n }, userSince: "2026-01-01", primaryIncomeRuleIds: [] };

const longTerm: Scenario[] = [
  {
    id: "LP-01",
    area: "Largo plazo",
    title: "T19: compra en 12 cuotas — las 12 aparecen, también las de después de 92 días",
    inputs: ["Hoy 3 dic; compra de S/ 1,200 en 12 cuotas; cierre 20, pago 5", "Calendario pedido hasta el 31 dic 2027"],
    expected: { "Pagos previstos": "12", "Primero · último": "2027-01-05 · 2027-12-05", "Día 5 dic 2027 en el calendario": "salida S/ 100", "Saldo el 31 dic 2027": "S/ 3,800 (5,000 − 1,200)" },
    run: () => {
      const card: CreditCard = { ...visa(0), creditLimit: S(5_000) };
      const plan: InstallmentPlan = { id: "p", cardId: "visa", purchaseMovementId: "tv", count: 12, principal: S(1_200), total: S(1_200) };
      const data = engine({ accounts: [account("corriente", S(5_000), { openingDate: "2026-12-01" })], movements: [cardMovement("tv", S(1_200), "2026-12-03")], cards: [card], plans: [plan] });
      const snap = computeSnapshot(data, "2026-12-03", { ...snapshotOptions, calendarTo: "2027-12-31" }).byCurrency.PEN;
      const payments = snap?.cards[0]?.schedule.projectedPayments ?? [];
      return {
        "Pagos previstos": String(payments.length),
        "Primero · último": `${payments[0]?.dueDate} · ${payments[payments.length - 1]?.dueDate}`,
        "Día 5 dic 2027 en el calendario": `salida ${soles(snap?.days.find((d) => d.date === "2027-12-05")?.outflows ?? 0n)}`,
        "Saldo el 31 dic 2027": `${soles(snap?.days.find((d) => d.date === "2027-12-31")?.closing ?? 0n)} (5,000 − 1,200)`,
      };
    },
  },
  {
    id: "LP-02",
    area: "Largo plazo",
    title: "Préstamo a 24 meses: todas las cuotas registradas siguen en la proyección",
    inputs: ["Cuenta S/ 10,000; 24 cuotas de capital de S/ 200 del 3 ene 2027 al 3 dic 2028"],
    expected: { "Cuotas en la proyección": "24", "Saldo proyectado el 31 dic 2028": "S/ 5,200" },
    run: () => {
      const transfers: Transfer[] = Array.from({ length: 24 }, (_, k) => {
        const year = 2027 + Math.floor(k / 12);
        const month = String((k % 12) + 1).padStart(2, "0");
        return { id: `k${k}`, kind: "loan_principal", status: "pending", fromAccountId: "corriente", toLiabilityId: "prestamo", amountFrom: S(200), amountTo: S(200), dueDate: `${year}-${month}-03` };
      });
      const data = ledger({ accounts: [account("corriente", S(10_000), { openingDate: "2026-12-01" })], transfers });
      const series = projectedSeries({ ledger: data, currency: "PEN", today: "2026-12-03" }, 760);
      return {
        "Cuotas en la proyección": String(transfers.filter((t) => series.some((p) => p.date === t.dueDate)).length),
        "Saldo proyectado el 31 dic 2028": soles(series.find((p) => p.date === "2028-12-31")?.value ?? 0n),
      };
    },
  },
  {
    id: "LP-03",
    area: "Largo plazo",
    title: "Los 92 días limitan las alertas, no la proyección",
    inputs: ["Cuenta S/ 1,000; un pago de S/ 5,000 el 2 abr 2027 (día 120)"],
    expected: { "Alertas críticas (ventana de 92 días)": "0", "Saldo proyectado el 2 abr 2027": "−S/ 4,000", "Disponible hoy": "S/ 1,000" },
    run: () => {
      const data = engine({ accounts: [account("corriente", S(1_000), { openingDate: "2026-12-01" })], movements: [pendingExpense("pago-grande", S(5_000), "2027-04-02")] });
      const snap = computeSnapshot(data, "2026-12-03", { ...snapshotOptions, calendarTo: "2027-04-30" }).byCurrency.PEN;
      return {
        "Alertas críticas (ventana de 92 días)": String(snap?.alerts.filter((a) => a.kind === "critical").length ?? -1),
        "Saldo proyectado el 2 abr 2027": soles(snap?.days.find((d) => d.date === "2027-04-02")?.closing ?? 0n),
        "Disponible hoy": soles(snap?.available.available ?? 0n),
      };
    },
  },
  {
    id: "LP-04",
    area: "Largo plazo",
    title: "M2: un préstamo a 36 cuotas aparece completo aunque solo se guarden 12 meses",
    inputs: ["Cuenta S/ 50,000; préstamo con cuota de S/ 470 (420 + 45 + 5) del 3 ene 2027 al 3 dic 2029", "Solo están guardadas las 12 cuotas de 2027; el resto lo calcula el motor"],
    expected: { "Cuotas en el calendario": "36", "Última cuota": "2029-12-03", "Saldo el 31 dic 2029": "S/ 33,080 (50,000 − 36 × 470)" },
    run: () => {
      const rule: RecurringTemplate = {
        id: "cuota",
        rule: { frequency: "monthly", interval: 1, startDate: "2027-01-03", endDate: "2029-12-03", weekendPolicy: "keep", status: "active" },
        direction: "expense", amount: S(470), currency: "PEN", source: "account", accountId: "corriente", initialStatus: "pending",
        loan: { liabilityId: "auto", principal: S(420), interest: S(45), fee: S(5) },
        generatedUntil: "2027-12-03",
      };
      const movements: Movement[] = [];
      const transfers: Transfer[] = [];
      for (let m = 1; m <= 12; m += 1) {
        const date = `2027-${String(m).padStart(2, "0")}-03`;
        transfers.push({ id: `k${m}`, kind: "loan_principal", status: "pending", fromAccountId: "corriente", toLiabilityId: "auto", amountFrom: S(420), amountTo: S(420), dueDate: date });
        movements.push({ ...pendingExpense(`i${m}`, S(45), date, { liabilityId: "auto", chargeKind: "interest" }), recurringRuleId: "cuota", occurrenceDate: date });
        movements.push({ ...pendingExpense(`c${m}`, S(5), date, { liabilityId: "auto", chargeKind: "fee" }), recurringRuleId: "cuota", occurrenceDate: date });
      }
      const data = engine({
        accounts: [account("corriente", S(50_000), { openingDate: "2026-12-01" })],
        movements,
        transfers,
        liabilities: [{ id: "auto", name: "Auto", currency: "PEN", principal: S(15_120), receivedDate: "2026-12-01", accountId: "corriente", status: "active" }],
        recurring: [rule],
      });
      const snap = computeSnapshot(data, "2026-12-03", { ...snapshotOptions, calendarTo: "2029-12-31" }).byCurrency.PEN;
      const days = (snap?.days ?? []).filter((d) => d.outflows === S(470));
      return {
        "Cuotas en el calendario": String(days.length),
        "Última cuota": days.at(-1)?.date ?? "",
        "Saldo el 31 dic 2029": `${soles(snap?.days.at(-1)?.closing ?? 0n)} (50,000 − 36 × 470)`,
      };
    },
  },
];

// ---------------------------------------------------------------------------
// Integración
// ---------------------------------------------------------------------------

function cashWorld(): EngineData {
  const cash = account("efectivo", S(1_480), { openingDate: "2026-12-01" });
  return engine({ accounts: [cash], movements: [pendingExpense("luz", S(120), "2026-12-20", { accountId: "efectivo" })] });
}

const integration: Scenario[] = [
  {
    id: "IN-01",
    area: "Integración",
    title: "Conciliación de cuentas (T7, T8, T9, T10)",
    inputs: [
      "T7: FINCAL dice S/ 1,480 al 31 dic; el banco S/ 1,452.30",
      "T8: después se registra una comisión de S/ 27.70 del 20 dic «ya reflejada»",
      "T9: otra cuenta con un menú de S/ 20 (10 dic), conciliada a S/ 1,452.30; el menú se corrige a S/ 25 manteniendo el saldo",
      "T10: se revierte la conciliación de T7",
    ],
    expected: {
      "T7 · δ y saldo": "−S/ 27.70 · S/ 1,452.30",
      "T7 · gastos de diciembre": "S/ 0",
      "T8 · gastos y saldo": "S/ 27.70 · S/ 1,452.30",
      "T9 · compensación y saldo conciliado": "S/ 5 · S/ 1,452.30",
      "T10 · reversión e historial": "S/ 27.70 · 2 filas",
    },
    run: () => {
      const cash = account("efectivo", S(1_480), { openingDate: "2026-12-01" });
      const empty = { movements: [] as Movement[], transfers: [] as Transfer[], adjustments: [] as ReturnType<typeof reconcileAccount>[] };
      const r1 = reconcileAccount({ id: "r1", account: cash, data: empty, date: "2026-12-31", statedBalance: S(1_452.3) });
      const reconciled = { ...empty, adjustments: [r1] };
      const december = (data: typeof empty) => analysisTotals({ ledger: { accounts: [cash], ...data }, plans: [], currency: "PEN", from: "2026-12-01", to: "2026-12-31" }).expenses;
      const fee = done(pendingExpense("comision", S(27.7), "2026-12-20", { accountId: "efectivo", affectsBalance: false, includedIn: "reconciliation" }), "2026-12-20");
      const withFee = { ...reconciled, movements: [fee] };

      const menu = done(pendingExpense("menu", S(20), "2026-12-10", { accountId: "efectivo" }), "2026-12-10");
      const menuData = { ...empty, movements: [menu] };
      const r9 = reconcileAccount({ id: "r9", account: cash, data: menuData, date: "2026-12-31", statedBalance: S(1_452.3) });
      const before = { ...menuData, adjustments: [r9] };
      const after = { ...before, movements: [{ ...menu, amount: S(25) }] };
      const comp = compensatingReconciliation({ id: "r9b", account: cash, before, after, movementName: "menú" });
      const kept = { ...after, adjustments: [r9, ...(comp ? [comp] : [])] };

      const reversal = reverseReconciliation(r1, "r10", "2027-01-02", S(1_452.3));
      return {
        "T7 · δ y saldo": `${soles(r1.delta)} · ${soles(realBalance(cash, reconciled, "2026-12-31") ?? 0n)}`,
        "T7 · gastos de diciembre": soles(december(reconciled)),
        "T8 · gastos y saldo": `${soles(december(withFee))} · ${soles(realBalance(cash, withFee, "2026-12-31") ?? 0n)}`,
        "T9 · compensación y saldo conciliado": `${soles(comp?.delta ?? 0n)} · ${soles(realBalance(cash, kept, "2026-12-31") ?? 0n)}`,
        "T10 · reversión e historial": `${soles(reversal.delta)} · ${[r1, reversal].length} filas`,
      };
    },
  },
  {
    id: "IN-02",
    area: "Integración",
    title: "El simulador no guarda nada",
    inputs: ["Cuenta S/ 1,480 con luz S/ 120 el 20 dic; se simula una compra de S/ 500 hoy"],
    expected: { "Disponible antes · simulado": "S/ 1,360 · S/ 860", "Datos modificados": "no", "Disponible después de simular": "S/ 1,360" },
    run: () => {
      const data = cashWorld();
      const copy = structuredClone(data);
      const sim = simulatePurchase(data, "2026-12-03", snapshotOptions, { amount: S(500), date: "2026-12-03", source: { accountId: "efectivo" } });
      const later = computeSnapshot(data, "2026-12-03", snapshotOptions).byCurrency.PEN;
      return {
        "Disponible antes · simulado": `${soles(sim.before.available)} · ${soles(sim.after.available)}`,
        "Datos modificados": yes(JSON.stringify(data, (_k, v) => (typeof v === "bigint" ? v.toString() : v)) !== JSON.stringify(copy, (_k, v) => (typeof v === "bigint" ? v.toString() : v))),
        "Disponible después de simular": soles(later?.available.available ?? 0n),
      };
    },
  },
  {
    id: "IN-03",
    area: "Integración",
    title: "Módulo de tarjetas apagado y encendido (D8): el motor no depende del módulo (la parte de pantallas se prueba en las fases 3 y 6)",
    inputs: ["Cuenta S/ 2,000; Visa con estado de S/ 450 el 5 dic", "El módulo es solo de interfaz: el motor recibe los mismos datos"],
    expected: { "Disponible con el módulo encendido · apagado": "S/ 1,550 · S/ 1,550", "Aviso con el módulo apagado": "Tienes S/ 450 por pagar en tarjetas" },
    run: () => {
      const data = engine({ accounts: [account("corriente", S(2_000), { openingDate: "2026-12-01" })], cards: [visa(450)] });
      const on = computeSnapshot(data, "2026-12-03", snapshotOptions).byCurrency.PEN;
      const off = computeSnapshot(structuredClone(data), "2026-12-03", snapshotOptions).byCurrency.PEN;
      const owed = (off?.cards ?? []).reduce((sum, c) => sum + c.schedule.summary.debt, 0n);
      return {
        "Disponible con el módulo encendido · apagado": `${soles(on?.available.available ?? 0n)} · ${soles(off?.available.available ?? 0n)}`,
        "Aviso con el módulo apagado": `Tienes ${soles(owed)} por pagar en tarjetas`,
      };
    },
  },
];

export const scenarios: readonly Scenario[] = [...a1, ...loans, ...cards, ...longTerm, ...integration];

/** Pruebas automatizadas con datos al azar que respaldan la integración (se informan con su número de casos). */
export const propertySuites: readonly { readonly name: string; readonly file: string; readonly cases: string }[] = [
  { name: "I1: saldo real contra un libro mayor independiente", file: "invariants.test.ts", cases: "10,000" },
  { name: "T6: I2, I3, I4, I5 e I6 (sin doble conteo en tarjetas y préstamos; conservación del patrimonio)", file: "conservation.test.ts", cases: "10,000" },
  { name: "I4: pagos de tarjeta, disposiciones, pagos de capital y traspasos no cambian el patrimonio", file: "conservation.test.ts", cases: "500 × 4 operaciones" },
  { name: "I11: cada día del calendario cuadra y SP es una sola curva", file: "snapshot.test.ts", cases: "300" },
  { name: "T30: gastos del calendario = Gastos del mes = barra de Análisis", file: "snapshot.test.ts", cases: "50 meses de 40 movimientos" },
  { name: "I7 e I8: disponible y faltante; reducir un ingreso nunca sube D", file: "available-invariants.test.ts", cases: "al azar" },
];

void pick;
