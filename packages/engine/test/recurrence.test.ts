import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays } from "../src/dates.ts";
import { applyWeekendPolicy, occurrences, type Frequency, type RecurrenceRule } from "../src/recurrence.ts";
import { pick, randomInt, rng } from "./random.ts";

const base: RecurrenceRule = {
  frequency: "monthly",
  interval: 1,
  startDate: "2027-01-31",
  weekendPolicy: "keep",
  status: "active",
};

const nominal = (rule: RecurrenceRule, from: string, to: string): string[] =>
  occurrences(rule, from, to).map((o) => o.occurrenceDate);

test("mensual el día 31: febrero normal, febrero bisiesto y meses de 30 días", () => {
  assert.deepEqual(nominal(base, "2027-01-01", "2027-04-30"), ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
  const leap = { ...base, startDate: "2028-01-31" };
  assert.deepEqual(nominal(leap, "2028-02-01", "2028-02-29"), ["2028-02-29"]);
});

test("bimestral, trimestral, semestral y anual", () => {
  const start = { ...base, startDate: "2026-12-05" };
  assert.deepEqual(nominal({ ...start, frequency: "bimonthly" }, "2026-12-01", "2027-06-30"), ["2026-12-05", "2027-02-05", "2027-04-05", "2027-06-05"]);
  assert.deepEqual(nominal({ ...start, frequency: "quarterly" }, "2026-12-01", "2027-12-31"), ["2026-12-05", "2027-03-05", "2027-06-05", "2027-09-05", "2027-12-05"]);
  assert.deepEqual(nominal({ ...start, frequency: "semiannual" }, "2026-12-01", "2027-12-31"), ["2026-12-05", "2027-06-05", "2027-12-05"]);
  const leapDay = { ...base, frequency: "annual" as const, startDate: "2028-02-29" };
  assert.deepEqual(nominal(leapDay, "2028-01-01", "2032-12-31"), ["2028-02-29", "2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29"]);
});

test("diaria, semanal y personalizada cada 10 días", () => {
  const daily = { ...base, frequency: "daily" as const, startDate: "2026-12-30" };
  assert.deepEqual(nominal(daily, "2026-12-01", "2027-01-02"), ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  const weekly = { ...base, frequency: "weekly" as const, interval: 2, startDate: "2026-12-03" };
  assert.deepEqual(nominal(weekly, "2026-12-10", "2027-01-15"), ["2026-12-17", "2026-12-31", "2027-01-14"]);
  const custom = { ...base, frequency: "custom" as const, interval: 10, startDate: "2026-12-03" };
  assert.deepEqual(nominal(custom, "2026-12-03", "2027-01-05"), ["2026-12-03", "2026-12-13", "2026-12-23", "2027-01-02"]);
});

test("quincenal: el 15 y el último día de cada mes (adelanto de quincena y sueldo)", () => {
  const rule = { ...base, frequency: "semimonthly" as const, startDate: "2027-01-15" };
  assert.deepEqual(nominal(rule, "2027-01-01", "2027-03-01"), ["2027-01-15", "2027-01-31", "2027-02-15", "2027-02-28"]);
});

test("política de fin de semana: adelantar o atrasar; la fecha nominal no cambia", () => {
  // 2027-01-31 es domingo
  assert.equal(applyWeekendPolicy("2027-01-31", "before"), "2027-01-29");
  assert.equal(applyWeekendPolicy("2027-01-31", "after"), "2027-02-01");
  assert.equal(applyWeekendPolicy("2027-01-30", "before"), "2027-01-29"); // sábado
  assert.equal(applyWeekendPolicy("2027-01-30", "after"), "2027-02-01");
  assert.equal(applyWeekendPolicy("2027-01-29", "before"), "2027-01-29"); // viernes
  const salary = occurrences({ ...base, weekendPolicy: "before" }, "2027-01-01", "2027-01-31");
  assert.deepEqual(salary, [{ occurrenceDate: "2027-01-31", dueDate: "2027-01-29" }]);
});

test("pausada, cancelada, con fecha de fin y rangos vacíos", () => {
  assert.deepEqual(nominal({ ...base, status: "paused" }, "2027-01-01", "2027-12-31"), []);
  assert.deepEqual(nominal({ ...base, status: "cancelled" }, "2027-01-01", "2027-12-31"), []);
  assert.deepEqual(nominal({ ...base, endDate: "2027-03-15" }, "2027-01-01", "2027-12-31"), ["2027-01-31", "2027-02-28"]);
  assert.deepEqual(nominal(base, "2026-01-01", "2026-12-31"), []);
  assert.throws(() => occurrences({ ...base, interval: 0 }, "2027-01-01", "2027-02-01"), RangeError);
  assert.throws(() => occurrences({ ...base, endDate: "2026-01-01" }, "2027-01-01", "2027-02-01"), RangeError);
});

test("I10: generar por partes da lo mismo que generar de una vez, sin duplicados", () => {
  const random = rng(99);
  const frequencies: Frequency[] = ["daily", "weekly", "semimonthly", "monthly", "bimonthly", "quarterly", "semiannual", "annual", "custom"];
  for (let i = 0; i < 1_500; i += 1) {
    const startDate = addDays("2026-01-01", randomInt(random, 0, 800));
    const rule: RecurrenceRule = {
      frequency: pick(random, frequencies),
      interval: randomInt(random, 1, 4),
      startDate,
      ...(random() > 0.5 ? { byMonthDay: randomInt(random, 1, 31) } : {}),
      weekendPolicy: pick(random, ["keep", "before", "after"] as const),
      status: "active",
    };
    const from = addDays("2026-01-01", randomInt(random, 0, 900));
    const to = addDays(from, randomInt(random, 0, 400));
    const cut = addDays(from, randomInt(random, 0, Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000))));
    const whole = occurrences(rule, from, to);
    const parts = [...occurrences(rule, from, cut), ...occurrences(rule, addDays(cut, 1), to)];
    assert.deepEqual(parts, whole, `caso ${i}`);
    const keys = whole.map((o) => o.occurrenceDate);
    assert.equal(new Set(keys).size, keys.length, `duplicados en el caso ${i}`);
    for (const key of keys) assert.ok(key >= startDate && key >= from && key <= to);
  }
});
