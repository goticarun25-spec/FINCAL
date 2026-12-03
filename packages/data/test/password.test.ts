import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPassword, sha1Hex, type Fetcher } from "../src/password.ts";

/** Respuesta simulada de Have I Been Pwned para un prefijo, con relleno. */
function fakeHibp(lines: Record<string, string>, seen: string[]): Fetcher {
  return async (url, init) => {
    seen.push(url);
    assert.equal(init.headers["Add-Padding"], "true");
    const prefix = url.slice(-5);
    return { ok: true, text: async () => lines[prefix] ?? "0000000000000000000000000000000000A:0" };
  };
}

test("SHA-1: valor de referencia", async () => {
  assert.equal(await sha1Hex("password"), "5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8");
});

test("E4: menos de 10 caracteres se rechaza sin consultar a nadie", async () => {
  const seen: string[] = [];
  assert.deepEqual(await checkPassword("corta123", fakeHibp({}, seen)), { ok: false, reason: "too-short" });
  assert.equal(seen.length, 0);
});

test("E4: una contraseña filtrada se rechaza y solo viajan 5 caracteres del hash", async () => {
  const password = "password1234";
  const hash = await sha1Hex(password);
  const seen: string[] = [];
  const result = await checkPassword(password, fakeHibp({ [hash.slice(0, 5)]: `ABCDEF0000000000000000000000000000:3\r\n${hash.slice(5)}:24230\r\nFFFF000000000000000000000000000000:0` }, seen));
  assert.deepEqual(result, { ok: false, reason: "leaked", timesSeen: 24230 });
  assert.deepEqual(seen, [`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`]);
  assert.ok(!seen[0]?.includes(hash.slice(5)) && !seen[0]?.includes(password), "nunca se envía la contraseña ni el hash completo");
});

test("E4: una línea de relleno (conteo 0) no cuenta como filtración", async () => {
  const password = "una-frase-larga-y-unica-2026";
  const hash = await sha1Hex(password);
  const result = await checkPassword(password, fakeHibp({ [hash.slice(0, 5)]: `${hash.slice(5)}:0` }, []));
  assert.deepEqual(result, { ok: true, verified: true });
});

test("E4: si el servicio no responde, no se bloquea el registro pero se indica", async () => {
  const down: Fetcher = async () => {
    throw new Error("sin red");
  };
  assert.deepEqual(await checkPassword("una-frase-larga-y-unica-2026", down), { ok: true, verified: false, reason: "service-unavailable" });
  const error: Fetcher = async () => ({ ok: false, text: async () => "" });
  assert.deepEqual(await checkPassword("una-frase-larga-y-unica-2026", error), { ok: true, verified: false, reason: "service-unavailable" });
});
