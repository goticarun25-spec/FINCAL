/**
 * Invariantes contables con datos generados al azar (sección 6, "Invariantes").
 * Cada caso se compara contra un libro mayor independiente que reconstruye los
 * saldos evento por evento, con un código distinto al del motor.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { realBalance } from "../src/balance.ts";
import { addDays } from "../src/dates.ts";
import type { Account, BalanceAdjustment, LedgerData, Movement, MovementStatus, Transfer } from "../src/types.ts";
import { pick, randomInt, rng, type Random } from "./random.ts";

const STATUSES: readonly MovementStatus[] = ["planned", "pending", "done", "done", "done", "cancelled"];

function randomDate(random: Random): string {
  return addDays("2026-11-15", randomInt(random, 0, 120));
}

function generate(random: Random): LedgerData {
  const accounts: Account[] = [
    { id: "a", currency: "PEN", openingBalance: BigInt(randomInt(random, 0, 900_000)), openingDate: randomDate(random), includeInAvailable: true, status: "active" },
    { id: "b", currency: "PEN", openingBalance: BigInt(randomInt(random, 0, 900_000)), openingDate: randomDate(random), includeInAvailable: false, status: "active" },
    { id: "c", currency: "USD", openingBalance: BigInt(randomInt(random, 0, 90_000)), openingDate: randomDate(random), includeInAvailable: true, status: "active" },
  ];
  const movements: Movement[] = [];
  for (let i = 0; i < randomInt(random, 0, 60); i += 1) {
    const account = pick(random, accounts);
    const status = pick(random, STATUSES);
    const date = randomDate(random);
    const affects = random() > 0.1;
    movements.push({
      id: `m${i}`,
      direction: random() > 0.6 ? "income" : "expense",
      status,
      amount: BigInt(randomInt(random, 1, 300_000)),
      currency: account.currency,
      source: "account",
      accountId: account.id,
      dueDate: date,
      ...(status === "done" ? { doneDate: date } : {}),
      affectsBalance: affects,
      ...(affects ? {} : { includedIn: "reconciliation" as const }),
    });
  }
  const transfers: Transfer[] = [];
  for (let i = 0; i < randomInt(random, 0, 25); i += 1) {
    const amount = BigInt(randomInt(random, 1, 200_000));
    const date = randomDate(random);
    const status = pick(random, STATUSES);
    const base = { id: `t${i}`, status, amountFrom: amount, amountTo: amount, dueDate: date, ...(status === "done" ? { doneDate: date } : {}) };
    const kind = randomInt(random, 0, 4);
    if (kind === 0) transfers.push({ ...base, kind: "internal", fromAccountId: "a", toAccountId: "b" });
    if (kind === 1) transfers.push({ ...base, kind: "card_payment", fromAccountId: "a", toCardId: "visa" });
    if (kind === 2) transfers.push({ ...base, kind: "card_cash_advance", fromCardId: "visa", toAccountId: "a" });
    if (kind === 3) transfers.push({ ...base, kind: "loan_disbursement", fromLiabilityId: "p", toAccountId: "b" });
    if (kind === 4) transfers.push({ ...base, kind: "loan_principal", fromAccountId: "c", toLiabilityId: "p2" });
  }
  const adjustments: BalanceAdjustment[] = [];
  for (let i = 0; i < randomInt(random, 0, 6); i += 1) {
    const previous = BigInt(randomInt(random, 0, 500_000));
    const next = BigInt(randomInt(random, 0, 500_000));
    adjustments.push({ id: `c${i}`, targetKind: "account", targetId: pick(random, accounts).id, date: randomDate(random), previous, next, delta: next - previous });
  }
  return { accounts, movements, transfers, adjustments };
}

/** Libro mayor independiente: lista de (cuenta, fecha, importe) y suma acumulada. */
function ledgerReplay(data: LedgerData, accountId: string, asOf: string): bigint | null {
  const account = data.accounts.find((a) => a.id === accountId);
  if (!account || asOf < account.openingDate) return null;
  const entries: Array<[string, bigint]> = [];
  for (const m of data.movements) {
    if (m.accountId !== accountId || m.status !== "done" || !m.affectsBalance || !m.doneDate) continue;
    entries.push([m.doneDate, m.direction === "income" ? m.amount : -m.amount]);
  }
  for (const t of data.transfers) {
    if (t.status !== "done" || !t.doneDate) continue;
    if (t.fromAccountId === accountId) entries.push([t.doneDate, -t.amountFrom]);
    if (t.toAccountId === accountId) entries.push([t.doneDate, t.amountTo]);
  }
  for (const c of data.adjustments) {
    if (c.targetKind === "account" && c.targetId === accountId) entries.push([c.date, c.delta]);
  }
  entries.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
  let balance = account.openingBalance;
  for (const [date, amount] of entries) {
    if (date >= account.openingDate && date <= asOf) balance += amount;
  }
  return balance;
}

test("T6 · I1: el saldo real coincide con un libro mayor independiente (10,000 casos aleatorios)", () => {
  const random = rng(42);
  for (let caseIndex = 0; caseIndex < 10_000; caseIndex += 1) {
    const data = generate(random);
    const asOf = randomDate(random);
    for (const account of data.accounts) {
      assert.equal(realBalance(account, data, asOf), ledgerReplay(data, account.id, asOf), `caso ${caseIndex}, cuenta ${account.id}`);
    }
  }
});

test("I4 (parcial): las transferencias internas no cambian la suma de las cuentas en soles", () => {
  const random = rng(7);
  for (let caseIndex = 0; caseIndex < 1_000; caseIndex += 1) {
    const data = generate(random);
    const onlyInternal: LedgerData = {
      ...data,
      movements: [],
      adjustments: [],
      transfers: data.transfers.filter((t) => t.kind === "internal"),
    };
    // Con ambas cuentas abiertas desde antes de cualquier transferencia, la suma no cambia.
    const accounts = onlyInternal.accounts.map((a) => ({ ...a, openingDate: "2026-11-01" }));
    const ledger = { ...onlyInternal, accounts };
    const total = (asOf: string): bigint =>
      accounts.filter((a) => a.currency === "PEN").reduce((sum, a) => sum + (realBalance(a, ledger, asOf) ?? 0n), 0n);
    assert.equal(total("2027-06-30"), total("2026-11-01"), `caso ${caseIndex}`);
  }
});
