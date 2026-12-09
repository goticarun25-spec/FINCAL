import assert from "node:assert/strict";
import { test } from "node:test";
import { horaLocal, tocaEnviar } from "./horario.ts";

// 13:30 UTC = 8:30 en Lima.
const instante = new Date("2026-12-09T13:30:00Z");

test("hora local en Lima y en Madrid", () => {
  assert.deepEqual(horaLocal("America/Lima", instante), { fecha: "2026-12-09", hora: 8 });
  assert.deepEqual(horaLocal("Europe/Madrid", instante), { fecha: "2026-12-09", hora: 14 });
});
test("a las 8 toca si hoy no se envió; nunca dos veces el mismo día", () => {
  assert.equal(tocaEnviar({ hora: 8, zona_horaria: "America/Lima", ultimo_envio: null }, instante).toca, true);
  assert.equal(tocaEnviar({ hora: 8, zona_horaria: "America/Lima", ultimo_envio: "2026-12-08" }, instante).toca, true);
  assert.equal(tocaEnviar({ hora: 8, zona_horaria: "America/Lima", ultimo_envio: "2026-12-09" }, instante).toca, false);
});
test("antes de la hora elegida no toca; si una corrida se perdió, se envía en la siguiente", () => {
  assert.equal(tocaEnviar({ hora: 9, zona_horaria: "America/Lima", ultimo_envio: null }, instante).toca, false);
  assert.equal(tocaEnviar({ hora: 7, zona_horaria: "America/Lima", ultimo_envio: "2026-12-08" }, instante).toca, true);
});
test("zona horaria desconocida: usa Lima", () => {
  assert.deepEqual(tocaEnviar({ hora: 8, zona_horaria: "Marte/Olimpo", ultimo_envio: null }, instante), { toca: true, fecha: "2026-12-09" });
});
