import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addDays,
  dayOfWeek,
  daysBetween,
  daysInMonth,
  endOfMonth,
  isCivilDate,
  makeDateClamped,
  todayInTimeZone,
} from "../src/dates.ts";

test("días por mes, incluidos años bisiestos", () => {
  assert.equal(daysInMonth(2027, 2), 28);
  assert.equal(daysInMonth(2028, 2), 29);
  assert.equal(daysInMonth(2100, 2), 28);
  assert.equal(daysInMonth(2000, 2), 29);
  assert.equal(daysInMonth(2026, 12), 31);
});

test("el día 31 se ajusta al último día del mes", () => {
  assert.equal(makeDateClamped(2027, 2, 31), "2027-02-28");
  assert.equal(makeDateClamped(2028, 2, 31), "2028-02-29");
  assert.equal(makeDateClamped(2026, 4, 31), "2026-04-30");
  assert.equal(makeDateClamped(2026, 13, 5), "2027-01-05");
  assert.equal(makeDateClamped(2026, 0, 5), "2025-12-05");
});

test("aritmética de días", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(addDays("2026-12-03", 92), "2027-03-05");
  assert.equal(daysBetween("2026-12-03", "2027-01-05"), 33);
  assert.equal(endOfMonth("2028-02-10"), "2028-02-29");
  assert.equal(dayOfWeek("2026-12-05"), 6); // sábado
  assert.equal(dayOfWeek("2026-12-06"), 0); // domingo
});

test("validación de fechas", () => {
  assert.equal(isCivilDate("2026-12-03"), true);
  assert.equal(isCivilDate("2027-02-29"), false);
  assert.equal(isCivilDate("2026-13-01"), false);
  assert.equal(isCivilDate("03/12/2026"), false);
});

test("T37 y medianoche en Lima: 'hoy' sigue la zona horaria del perfil", () => {
  const instant = new Date("2026-12-04T03:30:00Z"); // 22:30 del 3 dic en Lima
  assert.equal(todayInTimeZone("America/Lima", instant), "2026-12-03");
  assert.equal(todayInTimeZone("UTC", instant), "2026-12-04");
  assert.equal(todayInTimeZone("America/Lima", new Date("2026-12-04T05:00:00Z")), "2026-12-04");
});
