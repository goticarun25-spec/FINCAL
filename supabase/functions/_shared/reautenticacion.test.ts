import assert from "node:assert/strict";
import { test } from "node:test";
import { leerCarga, reautenticacionReciente, VENTANA_SEGUNDOS } from "./reautenticacion.ts";

const ahora = 1_800_000_000;
const token = (carga: object) => `x.${Buffer.from(JSON.stringify(carga)).toString("base64url")}.y`;

test("contraseña recién confirmada: se puede eliminar", () => {
  assert.equal(reautenticacionReciente({ aal: "aal1", amr: [{ method: "password", timestamp: ahora - 30 }] }, ahora, false), "ok");
});
test("Google recién confirmado: se puede eliminar", () => {
  assert.equal(reautenticacionReciente({ amr: [{ method: "oauth", timestamp: ahora - 120 }] }, ahora, false), "ok");
});
test("sesión vieja renovada (amr antiguo): hay que confirmar", () => {
  assert.equal(reautenticacionReciente({ amr: [{ method: "password", timestamp: ahora - VENTANA_SEGUNDOS - 1 }] }, ahora, false), "confirmar-identidad");
});
test("sin amr o con un método que no confirma identidad: hay que confirmar", () => {
  assert.equal(reautenticacionReciente(null, ahora, false), "confirmar-identidad");
  assert.equal(reautenticacionReciente({ amr: [] }, ahora, false), "confirmar-identidad");
  assert.equal(reautenticacionReciente({ amr: [{ method: "token_refresh", timestamp: ahora }] }, ahora, false), "confirmar-identidad");
});
test("hora del futuro (reloj manipulado): no cuenta", () => {
  assert.equal(reautenticacionReciente({ amr: [{ method: "password", timestamp: ahora + 3600 }] }, ahora, false), "confirmar-identidad");
});
test("con doble factor: además hace falta el código reciente y aal2", () => {
  const pwd = { method: "password", timestamp: ahora - 30 };
  assert.equal(reautenticacionReciente({ aal: "aal1", amr: [pwd] }, ahora, true), "falta-doble-factor");
  assert.equal(reautenticacionReciente({ aal: "aal2", amr: [pwd, { method: "totp", timestamp: ahora - VENTANA_SEGUNDOS - 5 }] }, ahora, true), "falta-doble-factor");
  assert.equal(reautenticacionReciente({ aal: "aal2", amr: [pwd, { method: "totp", timestamp: ahora - 10 }] }, ahora, true), "ok");
});
test("leerCarga lee el token de Supabase y tolera basura", () => {
  assert.deepEqual(leerCarga(token({ aal: "aal1", amr: [{ method: "password", timestamp: 1 }] })), { aal: "aal1", amr: [{ method: "password", timestamp: 1 }] });
  assert.equal(leerCarga("sin-puntos"), null);
  assert.equal(leerCarga("a.%%%.b"), null);
});
