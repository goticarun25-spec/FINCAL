import assert from "node:assert/strict";
import { test } from "node:test";
import { codigoNuevo, formatoValido, huella, validarCanje } from "./sesion-nativa.ts";

const ahora = new Date("2026-12-09T17:00:00Z");
const vence = new Date(ahora.getTime() + 60_000).toISOString();

test("los códigos son de 32 bytes al azar y con el formato esperado", () => {
  const a = codigoNuevo(), b = codigoNuevo();
  assert.notEqual(a, b);
  assert.equal(formatoValido(a), true);
  assert.equal(formatoValido("corto"), false);
  assert.equal(formatoValido(a + "="), false);
});

test("huella SHA-256 base64url (como PKCE S256)", async () => {
  // Ejemplo del RFC 7636, apéndice B.
  assert.equal(await huella("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
});

test("solo el verificador correcto, una vez y antes de vencer", async () => {
  const verificador = codigoNuevo();
  const e = { reto: await huella(verificador), vence, usado: null };
  assert.equal(await validarCanje(e, verificador, ahora), "ok");
  assert.equal(await validarCanje(e, codigoNuevo(), ahora), "no-coincide");
  assert.equal(await validarCanje({ ...e, usado: ahora.toISOString() }, verificador, ahora), "usado");
  assert.equal(await validarCanje({ ...e, vence: new Date(ahora.getTime() - 1).toISOString() }, verificador, ahora), "vencido");
  assert.equal(await validarCanje(null, verificador, ahora), "no-existe");
});
