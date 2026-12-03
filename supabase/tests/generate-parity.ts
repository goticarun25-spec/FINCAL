/**
 * Genera supabase/tests/20_paridad_saldos.sql: mundos al azar insertados en la base y, para
 * cada cuenta y tarjeta, el saldo que calcula el motor. La prueba SQL compara ese saldo con
 * account_balance_minor y card_balance_minor (R1 y R7), que deciden si se puede archivar (M6, E3).
 *
 * Uso: node supabase/tests/generate-parity.ts [mundos]
 */
import { writeFileSync } from "node:fs";
import { realBalance } from "../../packages/engine/src/balance.ts";
import { cardBalance, type CardData, type CreditCard, type InstallmentPlan } from "../../packages/engine/src/cards.ts";
import { addDays } from "../../packages/engine/src/dates.ts";
import type { Account, BalanceAdjustment, Movement, Transfer } from "../../packages/engine/src/types.ts";
import { pick, randomInt, rng } from "../../packages/engine/test/random.ts";

const WORLDS = Number(process.argv[2] ?? 200);
const random = rng(3003);
const hex = (n: number, width: number): string => n.toString(16).padStart(width, "0");
const uuid = (world: number, kind: number, i: number): string =>
  `${hex(world, 8)}-${hex(kind, 4)}-4000-8000-${hex(i, 12)}`;
const sqlDate = (d: string): string => `'${d}'`;
const nullable = (v: string | undefined): string => (v === undefined ? "null" : `'${v}'`);

const lines: string[] = ["-- Generado por generate-parity.ts: no editar a mano.", "reset role;"];
let checks = 0;

for (let w = 1; w <= WORLDS; w += 1) {
  const user = uuid(w, 0, 0);
  lines.push(`insert into auth.users (id, email) values ('${user}', 'p${w}@prueba.pe');`);
  const start = "2026-11-01";
  const day = (): string => addDays(start, randomInt(random, 0, 90));

  const accounts: Account[] = [0, 1, 2].map((i) => ({
    id: uuid(w, 1, i),
    currency: "PEN",
    openingBalance: BigInt(randomInt(random, -50_000, 500_000)),
    openingDate: addDays(start, randomInt(random, 0, 20)),
    includeInAvailable: true,
    status: "active",
  }));
  const card: CreditCard = {
    id: uuid(w, 2, 0),
    name: "Tarjeta",
    currency: "PEN",
    openingDebt: BigInt(randomInt(random, 0, 300_000)),
    openingDate: addDays(start, randomInt(random, 0, 20)),
    creditLimit: 900_000n,
    closingDay: 20,
    dueDay: 5,
    status: "active",
  };
  for (const a of accounts) {
    lines.push(
      `insert into public.accounts (id, user_id, name, currency, opening_balance_minor, opening_date) values ('${a.id}', '${user}', 'Cuenta', 'PEN', ${a.openingBalance}, ${sqlDate(a.openingDate)});`,
    );
  }
  lines.push(
    `insert into public.credit_cards (id, user_id, name, currency, opening_debt_minor, opening_debt_date, credit_limit_minor, closing_day, due_day) values ('${card.id}', '${user}', 'Tarjeta', 'PEN', ${card.openingDebt}, ${sqlDate(card.openingDate)}, 900000, 20, 5);`,
  );

  const movements: Movement[] = [];
  const transfers: Transfer[] = [];
  const adjustments: BalanceAdjustment[] = [];
  const plans: InstallmentPlan[] = [];
  const status = (): Movement["status"] => pick(random, ["done", "done", "done", "pending", "planned", "cancelled"] as const);

  for (let i = 0; i < randomInt(random, 5, 40); i += 1) {
    const kind = randomInt(random, 0, 9);
    const amount = BigInt(randomInt(random, 1, 120_000));
    const st = status();
    const due = day();
    const doneDate = st === "done" ? day() : undefined;
    const included = random() < 0.15;
    const id = uuid(w, 3, i);
    if (kind <= 4) {
      const account = pick(random, accounts);
      movements.push({
        id,
        direction: kind <= 2 ? "expense" : "income",
        status: st,
        amount,
        currency: "PEN",
        source: "account",
        accountId: account.id,
        dueDate: due,
        ...(doneDate ? { doneDate } : {}),
        affectsBalance: !included,
        ...(included ? { includedIn: "reconciliation" as const } : {}),
      });
    } else if (kind <= 6) {
      const refund = kind === 6 && random() < 0.4;
      movements.push({
        id,
        direction: refund ? "income" : "expense",
        status: st,
        amount,
        currency: "PEN",
        source: "card",
        cardId: card.id,
        chargeKind: refund ? "refund" : "purchase",
        dueDate: due,
        ...(doneDate ? { doneDate } : {}),
        affectsBalance: !included,
        ...(included ? { includedIn: "opening" as const } : {}),
      });
      if (!refund && random() < 0.35) {
        plans.push({ id: uuid(w, 4, i), cardId: card.id, purchaseMovementId: id, count: randomInt(random, 2, 12), principal: amount, total: amount + BigInt(randomInt(random, 0, 9_000)) });
      }
    } else {
      const from = pick(random, accounts);
      const kinds = ["internal", "card_payment", "card_cash_advance"] as const;
      const k = pick(random, kinds);
      const to = pick(random, accounts.filter((a) => a.id !== from.id));
      transfers.push({
        id,
        kind: k,
        status: st,
        ...(k === "internal" ? { fromAccountId: from.id, toAccountId: to.id } : {}),
        ...(k === "card_payment" ? { fromAccountId: from.id, toCardId: card.id } : {}),
        ...(k === "card_cash_advance" ? { fromCardId: card.id, toAccountId: to.id } : {}),
        amountFrom: amount,
        amountTo: amount,
        dueDate: due,
        ...(doneDate ? { doneDate } : {}),
      });
    }
  }
  for (let i = 0; i < randomInt(random, 0, 5); i += 1) {
    const previous = BigInt(randomInt(random, 0, 400_000));
    const next = BigInt(randomInt(random, 0, 400_000));
    const onCard = random() < 0.4;
    adjustments.push({
      id: uuid(w, 5, i),
      targetKind: onCard ? "card" : "account",
      targetId: onCard ? card.id : pick(random, accounts).id,
      date: day(),
      previous,
      next,
      delta: next - previous,
    });
  }

  for (const m of movements) {
    lines.push(
      `insert into public.movements (id, user_id, direction, status, amount_minor, currency, source, account_id, card_id, charge_kind, due_date, done_date, affects_balance, included_in) values ('${m.id}', '${user}', '${m.direction}', '${m.status}', ${m.amount}, 'PEN', '${m.source}', ${nullable(m.accountId)}, ${nullable(m.cardId)}, ${nullable(m.chargeKind)}, ${sqlDate(m.dueDate)}, ${nullable(m.doneDate)}, ${m.affectsBalance}, ${nullable(m.includedIn)});`,
    );
  }
  for (const p of plans) {
    lines.push(
      `insert into public.card_installment_plans (id, user_id, card_id, purchase_movement_id, n_installments, principal_minor, total_minor) values ('${p.id}', '${user}', '${p.cardId}', '${p.purchaseMovementId}', ${p.count}, ${p.principal}, ${p.total});`,
    );
  }
  for (const t of transfers) {
    lines.push(
      `insert into public.transfers (id, user_id, kind, status, from_account_id, to_account_id, from_card_id, to_card_id, amount_from_minor, amount_to_minor, currency_from, currency_to, due_date, done_date) values ('${t.id}', '${user}', '${t.kind}', '${t.status}', ${nullable(t.fromAccountId)}, ${nullable(t.toAccountId)}, ${nullable(t.fromCardId)}, ${nullable(t.toCardId)}, ${t.amountFrom}, ${t.amountTo}, 'PEN', 'PEN', ${sqlDate(t.dueDate)}, ${nullable(t.doneDate)});`,
    );
  }
  for (const a of adjustments) {
    const column = a.targetKind === "card" ? "card_id" : "account_id";
    lines.push(
      `insert into public.balance_adjustments (id, user_id, target_kind, ${column}, date, previous_minor, new_minor, delta_minor) values ('${a.id}', '${user}', '${a.targetKind}', '${a.targetId}', ${sqlDate(a.date)}, ${a.previous}, ${a.next}, ${a.delta});`,
    );
  }

  const data = { movements, transfers, adjustments };
  const cardData: CardData = { ...data, plans };
  for (const asOf of ["2026-11-25", "2026-12-15", "2027-02-28"]) {
    for (const a of accounts) {
      const expected = realBalance(a, data, asOf);
      lines.push(`select tests.eq(public.account_balance_minor('${a.id}', '${asOf}'), ${expected === null ? "null" : expected}::bigint, 'Paridad R1 · mundo ${w} · cuenta ${a.id.slice(-1)} · ${asOf}');`);
      checks += 1;
    }
    const expected = cardBalance(card, cardData, asOf);
    lines.push(`select tests.eq(public.card_balance_minor('${card.id}', '${asOf}'), ${expected === null ? "null" : expected}::bigint, 'Paridad R7 · mundo ${w} · tarjeta · ${asOf}');`);
    checks += 1;
  }
}

writeFileSync(new URL("./20_paridad_saldos.sql", import.meta.url), lines.join("\n") + "\n");
console.log(`${WORLDS} mundos, ${checks} comparaciones de saldo`);
