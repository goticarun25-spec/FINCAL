import assert from "node:assert/strict";
import { test } from "node:test";
import { autorizacionVapid, b64url, cifrar, desdeB64url, enviar } from "./webpush.ts";

/** El navegador: descifra como lo haría Chrome o Safari (RFC 8291), para comprobar el cifrado. */
async function navegador() {
  const par = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
  const publica = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const hk = async (salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, n: number) =>
    new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]), n * 8));
  const e = new TextEncoder();
  return {
    sus: { endpoint: "https://push.ejemplo.com/abc", p256dh: b64url(publica), auth: b64url(auth) },
    async descifrar(cuerpo: Uint8Array): Promise<string> {
      const salt = cuerpo.slice(0, 16);
      const rs = new DataView(cuerpo.buffer, cuerpo.byteOffset).getUint32(16);
      assert.equal(rs, 4096);
      const idlen = cuerpo[20]!;
      const asPublica = cuerpo.slice(21, 21 + idlen);
      const asClave = await crypto.subtle.importKey("raw", asPublica, { name: "ECDH", namedCurve: "P-256" }, false, []);
      const compartido = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: asClave }, par.privateKey, 256));
      const info = new Uint8Array([...e.encode("WebPush: info\0"), ...publica, ...asPublica]);
      const ikm = await hk(auth, compartido, info, 32);
      const cek = await hk(salt, ikm, e.encode("Content-Encoding: aes128gcm\0"), 16);
      const nonce = await hk(salt, ikm, e.encode("Content-Encoding: nonce\0"), 12);
      const plano = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]), cuerpo.slice(21 + idlen)));
      assert.equal(plano.at(-1), 2, "último registro con el delimitador 0x02");
      return new TextDecoder().decode(plano.slice(0, -1));
    },
  };
}

async function llavesVapid() {
  const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey("jwk", par.privateKey);
  const publica = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
  return { llaves: { publica: b64url(publica), privada: jwk.d!, sujeto: "mailto:avisos@fincal.test" }, verificar: par.publicKey };
}

test("el navegador descifra exactamente el aviso cifrado", async () => {
  const n = await navegador();
  const aviso = JSON.stringify({ titulo: "Pagos de hoy", cuerpo: "Hoy vencen 2 pagos.", url: "/calendario" });
  const cuerpo = await cifrar(n.sus, new TextEncoder().encode(aviso));
  assert.equal(await n.descifrar(cuerpo), aviso);
});

test("cada envío usa una sal y una llave efímera nuevas", async () => {
  const n = await navegador();
  const a = await cifrar(n.sus, new TextEncoder().encode("x"));
  const b = await cifrar(n.sus, new TextEncoder().encode("x"));
  assert.notDeepEqual(a.slice(0, 16), b.slice(0, 16));
  assert.notDeepEqual(a.slice(21, 86), b.slice(21, 86));
});

test("VAPID: JWT ES256 con aud del servidor de push, vence en 12 h y firma verificable", async () => {
  const { llaves, verificar } = await llavesVapid();
  const h = await autorizacionVapid("https://fcm.googleapis.com/fcm/send/xyz", llaves, 1_800_000_000);
  const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(h);
  assert.ok(m);
  assert.equal(m[4], llaves.publica);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(desdeB64url(m[1]!))), { typ: "JWT", alg: "ES256" });
  assert.deepEqual(JSON.parse(new TextDecoder().decode(desdeB64url(m[2]!))), { aud: "https://fcm.googleapis.com", exp: 1_800_000_000 + 43_200, sub: "mailto:avisos@fincal.test" });
  const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, verificar, desdeB64url(m[3]!), new TextEncoder().encode(`${m[1]}.${m[2]}`));
  assert.equal(ok, true);
});

test("enviar: encabezados correctos; 410 marca la suscripción como vencida", async () => {
  const n = await navegador();
  const { llaves } = await llavesVapid();
  const pedidos: { url: string; init: RequestInit }[] = [];
  const falso = (estado: number) => (async (url: string | URL | Request, init?: RequestInit) => { pedidos.push({ url: String(url), init: init! }); return new Response(null, { status: estado }); }) as typeof fetch;
  assert.equal(await enviar(n.sus, { titulo: "Prueba" }, llaves, falso(201)), "enviado");
  const h = pedidos[0]!.init.headers as Record<string, string>;
  assert.equal(pedidos[0]!.url, n.sus.endpoint);
  assert.equal(h["Content-Encoding"], "aes128gcm");
  assert.match(h.Authorization!, /^vapid t=/);
  assert.equal(await n.descifrar(pedidos[0]!.init.body as Uint8Array), JSON.stringify({ titulo: "Prueba" }));
  assert.equal(await enviar(n.sus, {}, llaves, falso(410)), "vencida");
  assert.equal(await enviar(n.sus, {}, llaves, falso(404)), "vencida");
  assert.equal(await enviar(n.sus, {}, llaves, falso(500)), "error");
});
